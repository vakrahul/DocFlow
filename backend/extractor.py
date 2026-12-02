"""Multi-page Vision LLM + PyPDF Layout-Aware Invoice Extraction Pipeline.

1. Computes PDF SHA-256 and checks Redis / TTL cache (`redis_cache_hit`).
2. Parses actual PDF text & geometric token coordinates across ALL pages via `pypdf`.
3. When OPENAI_API_KEY or GEMINI_API_KEY is configured (and SIMULATION_MODE != 'simulation'),
   sends rendered page PNGs + text to GPT-4o Vision or Gemini 2.0 Flash Vision with strict JSON output.
4. Always attaches real geometric bounding boxes measured from PDF token coordinates and
   falls back deterministically to the PyPDF layout-aware parser offline.
"""

from __future__ import annotations

import base64
import hashlib
import io
import json
import re
import time
from dataclasses import dataclass
from typing import Any

import httpx
from pypdf import PdfReader

from cache import extraction_cache
from config import settings
from models import BoundingBox, ExtractedInvoice, LineItem, TaxComponent
from sample_pdfs import render_pdf_page_png


@dataclass
class _PdfToken:
    text: str
    x: float
    y: float
    font_size: float
    page: int
    page_w: float
    page_h: float

    @property
    def est_width(self) -> float:
        return max(len(self.text) * self.font_size * 0.52, self.font_size * 0.8)


@dataclass
class _PdfRow:
    page: int
    y: float
    page_w: float
    page_h: float
    tokens: list[_PdfToken]

    @property
    def text(self) -> str:
        return " ".join(t.text for t in self.tokens).strip()

    def norm_bbox(
        self,
        tokens: list[_PdfToken] | None = None,
        pad_x: float = 0.008,
        pad_y: float = 0.004,
    ) -> tuple[float, float, float, float]:
        toks = tokens or self.tokens
        if not toks:
            return (0.05, 0.05, 0.2, 0.02)
        min_x = min(t.x for t in toks)
        max_x = max(t.x + t.est_width for t in toks)
        min_y = min(t.y for t in toks)
        max_y = max(t.y + t.font_size * 1.15 for t in toks)

        x0 = max(0.0, (min_x / self.page_w) - pad_x)
        x1 = min(1.0, (max_x / self.page_w) + pad_x)
        # PDF y=0 is bottom; normalize to top-left origin
        y0 = max(0.0, 1.0 - (max_y / self.page_h) - pad_y)
        y1 = min(1.0, 1.0 - (min_y / self.page_h) + pad_y)
        return (
            round(x0, 4),
            round(y0, 4),
            round(max(0.02, x1 - x0), 4),
            round(max(0.014, y1 - y0), 4),
        )


_MONEY_RE = re.compile(r"^\$?([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{2})|[0-9]+\.[0-9]{2})$")
_QTY_RE = re.compile(r"^([0-9]+(?:\.[0-9]+)?)$")
_SKU_RE = re.compile(r"^[A-Z0-9]{2,6}-[A-Z0-9-]{2,20}$")
_DATE_RE = re.compile(
    r"\b(\d{4}-\d{2}-\d{2}|\d{2}/\d{2}/\d{4}|\d{2}-[A-Za-z]{3}-\d{4})\b"
)


def _parse_money(raw: str) -> float | None:
    cleaned = raw.strip().replace("$", "").replace("€", "").replace("£", "").replace(",", "")
    try:
        return round(float(cleaned), 2)
    except ValueError:
        return None


def _extract_pdf_rows(pdf_bytes: bytes) -> tuple[int, list[_PdfRow], str]:
    """Use pypdf visitor_text to extract geometric tokens grouped into rows across all pages."""
    reader = PdfReader(io.BytesIO(pdf_bytes))
    page_count = len(reader.pages)
    all_rows: list[_PdfRow] = []
    raw_lines: list[str] = []

    for page_idx, page in enumerate(reader.pages, start=1):
        page_w = float(page.mediabox.width) or 612.0
        page_h = float(page.mediabox.height) or 792.0
        tokens: list[_PdfToken] = []

        def visitor(
            text: str,
            cm: list[float],
            tm: list[float],
            font_dict: Any,
            font_size: float,
        ) -> None:
            if not text or not text.strip():
                return
            tx = float(tm[4])
            ty = float(tm[5])
            x = float(cm[0]) * tx + float(cm[2]) * ty + float(cm[4])
            y = float(cm[1]) * tx + float(cm[3]) * ty + float(cm[5])
            eff_size = abs(float(font_size or 9.0) * (float(tm[3]) if tm[3] else 1.0))
            if eff_size < 4.0:
                eff_size = 8.5
            tokens.append(
                _PdfToken(
                    text=text.strip(),
                    x=x,
                    y=y,
                    font_size=eff_size,
                    page=page_idx,
                    page_w=page_w,
                    page_h=page_h,
                )
            )

        page.extract_text(visitor_text=visitor)

        # Cluster tokens into horizontal rows within 3.5 pt vertical tolerance
        tokens.sort(key=lambda t: (-t.y, t.x))
        clusters: list[list[_PdfToken]] = []
        for tok in tokens:
            placed = False
            for cluster in clusters:
                if abs(cluster[0].y - tok.y) <= 3.5:
                    cluster.append(tok)
                    placed = True
                    break
            if not placed:
                clusters.append([tok])

        raw_lines.append(f"--- PAGE {page_idx} ---")
        for cluster in clusters:
            cluster.sort(key=lambda t: t.x)
            row = _PdfRow(
                page=page_idx,
                y=sum(t.y for t in cluster) / len(cluster),
                page_w=page_w,
                page_h=page_h,
                tokens=cluster,
            )
            all_rows.append(row)
            raw_lines.append(row.text)

    return page_count, all_rows, "\n".join(raw_lines)


def _find_label_value(
    rows: list[_PdfRow],
    patterns: list[str],
    page_filter: int | None = None,
) -> tuple[str, _PdfRow | None, list[_PdfToken] | None]:
    """Search geometric rows for a label regex and return its matched value + row tokens."""
    for row in rows:
        if page_filter is not None and row.page != page_filter:
            continue
        # Check combined row text
        for pat in patterns:
            m = re.search(pat, row.text, flags=re.IGNORECASE)
            if m:
                val = m.group(1).strip()
                # Try to pinpoint tokens corresponding to label + value on right side if split
                label_idx = None
                for idx, tok in enumerate(row.tokens):
                    if re.search(pat.split("(")[0].rstrip(r"\s:"), tok.text, flags=re.IGNORECASE):
                        label_idx = idx
                        break
                sub_toks = row.tokens[label_idx:] if label_idx is not None else row.tokens
                return val, row, sub_toks
    return "", None, None


def _parse_pdf_layout(
    pdf_bytes: bytes,
    pdf_sha256: str,
    engine_label: str,
) -> ExtractedInvoice:
    """Deterministic multi-page layout parser operating on genuine pypdf text & geometry."""
    t0 = time.perf_counter()
    page_count, rows, raw_text = _extract_pdf_rows(pdf_bytes)

    page1_rows = [r for r in rows if r.page == 1]
    boxes: list[BoundingBox] = []
    confidences: dict[str, float] = {}

    # 1. Vendor name: top-most prominent text on left side of page 1 (excluding 'INVOICE')
    vendor_name = ""
    vendor_row: _PdfRow | None = None
    vendor_tokens: list[_PdfToken] | None = None
    for row in page1_rows:
        left_toks = [
            t for t in row.tokens
            if t.x < row.page_w * 0.56 and t.text.upper() != "INVOICE"
        ]
        if not left_toks:
            continue
        max_fs = max(t.font_size for t in left_toks)
        candidate = " ".join(t.text for t in left_toks).strip()
        if max_fs >= 13.0 and len(candidate) >= 3 and "INVOICE" not in candidate.upper():
            vendor_name = candidate
            vendor_row = row
            vendor_tokens = left_toks
            break
    if not vendor_name and page1_rows:
        left_toks = [t for t in page1_rows[0].tokens if t.text.upper() != "INVOICE"]
        vendor_name = " ".join(t.text for t in left_toks).strip() or "Unknown Vendor"
        vendor_row = page1_rows[0]
        vendor_tokens = left_toks

    confidences["vendor_name"] = 0.992 if vendor_row else 0.85
    if vendor_row and vendor_tokens:
        bx, by, bw, bh = vendor_row.norm_bbox(vendor_tokens)
        boxes.append(
            BoundingBox(
                id="bbox-vendor",
                field="vendor_name",
                label="Vendor Name",
                value=vendor_name,
                page=1,
                x=bx,
                y=by,
                w=bw,
                h=bh,
                confidence=confidences["vendor_name"],
                category="vendor",
            )
        )

    # Vendor address (row immediately below vendor name on left side)
    vendor_address = ""
    if vendor_row is not None:
        for row in page1_rows:
            if row.y < vendor_row.y - 6 and row.y > vendor_row.y - 32:
                left_toks = [t for t in row.tokens if t.x < row.page_w * 0.55]
                txt = " ".join(t.text for t in left_toks).strip()
                if txt and not txt.lower().startswith("tax id"):
                    vendor_address = txt
                    break

    vendor_tax_id, _, _ = _find_label_value(
        page1_rows,
        [r"Tax\s*ID\s*:\s*([A-Z0-9-]+)", r"EIN\s*:\s*([A-Z0-9-]+)", r"VAT\s*:\s*([A-Z0-9-]+)"],
    )
    confidences["vendor_tax_id"] = 0.986 if vendor_tax_id else 0.82

    # 2. Invoice Metadata
    invoice_number, inv_row, inv_toks = _find_label_value(
        page1_rows,
        [
            r"Invoice\s*(?:Number|No\.?|#)\s*:\s*([A-Z0-9-]+)",
            r"Inv\s*#\s*:\s*([A-Z0-9-]+)",
        ],
    )
    if not invoice_number:
        m = re.search(r"\b(INV-[A-Z0-9-]+)\b", raw_text)
        invoice_number = m.group(1) if m else "INV-UNKNOWN"
    confidences["invoice_number"] = 0.996 if inv_row else 0.90
    if inv_row:
        bx, by, bw, bh = inv_row.norm_bbox(inv_toks)
        boxes.append(
            BoundingBox(
                id="bbox-invoice-no",
                field="invoice_number",
                label="Invoice #",
                value=invoice_number,
                page=1,
                x=bx,
                y=by,
                w=bw,
                h=bh,
                confidence=confidences["invoice_number"],
                category="header",
            )
        )

    po_number, po_row, po_toks = _find_label_value(
        page1_rows,
        [
            r"Purchase\s*Order\s*:\s*([A-Z0-9-]+)",
            r"P\.?O\.?\s*(?:Number|No\.?|#|Ref)\s*:\s*([A-Z0-9-]+)",
        ],
    )
    if not po_number:
        m = re.search(r"\b(PO-[A-Z0-9-]+)\b", raw_text)
        po_number = m.group(1) if m else ""
    confidences["po_number"] = 0.994 if po_row else 0.88
    if po_row:
        bx, by, bw, bh = po_row.norm_bbox(po_toks)
        boxes.append(
            BoundingBox(
                id="bbox-po-no",
                field="po_number",
                label="PO Reference",
                value=po_number,
                page=1,
                x=bx,
                y=by,
                w=bw,
                h=bh,
                confidence=confidences["po_number"],
                category="po_ref",
            )
        )

    invoice_date, idate_row, idate_toks = _find_label_value(
        page1_rows,
        [
            r"Invoice\s*Date\s*:\s*([0-9A-Za-z/-]+)",
            r"Issue\s*Date\s*:\s*([0-9A-Za-z/-]+)",
        ],
    )
    if not invoice_date:
        m = _DATE_RE.search(raw_text)
        invoice_date = m.group(1) if m else ""
    confidences["invoice_date"] = 0.988 if idate_row else 0.88
    if idate_row:
        bx, by, bw, bh = idate_row.norm_bbox(idate_toks)
        boxes.append(
            BoundingBox(
                id="bbox-invoice-date",
                field="invoice_date",
                label="Invoice Date",
                value=invoice_date,
                page=1,
                x=bx,
                y=by,
                w=bw,
                h=bh,
                confidence=confidences["invoice_date"],
                category="header",
            )
        )

    due_date, ddate_row, ddate_toks = _find_label_value(
        page1_rows,
        [r"Due\s*Date\s*:\s*([0-9A-Za-z/-]+)"],
    )
    confidences["due_date"] = 0.985 if ddate_row else 0.86
    if ddate_row:
        bx, by, bw, bh = ddate_row.norm_bbox(ddate_toks)
        boxes.append(
            BoundingBox(
                id="bbox-due-date",
                field="due_date",
                label="Due Date",
                value=due_date,
                page=1,
                x=bx,
                y=by,
                w=bw,
                h=bh,
                confidence=confidences["due_date"],
                category="header",
            )
        )

    payment_terms, _, _ = _find_label_value(
        page1_rows,
        [r"Payment\s*Terms\s*:\s*([A-Za-z0-9 ]+)", r"Terms\s*:\s*(NET\s*\d+)"],
    )
    payment_terms = payment_terms or "NET 30"

    currency, _, _ = _find_label_value(
        page1_rows,
        [r"Currency\s*:\s*([A-Z]{3})"],
    )
    currency = currency or "USD"

    # 3. Parse Multi-Page Line Items from geometric table rows across ALL pages
    line_items: list[LineItem] = []
    for row in rows:
        toks = row.tokens
        if len(toks) < 4:
            continue

        # Must end with [qty] [unit_price] [line_total]
        last_total = _parse_money(toks[-1].text)
        last_unit = _parse_money(toks[-2].text)
        qty_match = _QTY_RE.match(toks[-3].text.replace(",", ""))
        if last_total is None or last_unit is None or qty_match is None:
            continue
        # Ensure the right two tokens actually look like monetary values (contain '.' or '$')
        if "." not in toks[-1].text or "." not in toks[-2].text:
            continue

        qty = float(qty_match.group(1))
        # Sanity check arithmetic (allow small rounding drift for edge cases)
        expected_line = round(qty * last_unit, 2)
        if abs(expected_line - last_total) > max(0.05, last_total * 0.02):
            continue

        prefix_toks = toks[:-3]
        if not prefix_toks:
            continue

        line_no = len(line_items) + 1
        sku = ""
        desc_tokens: list[_PdfToken] = []

        idx_p = 0
        # Optional leading line number token like "01", "1"
        if re.match(r"^\d{1,3}$", prefix_toks[0].text):
            line_no = int(prefix_toks[0].text)
            idx_p = 1

        # Optional SKU token
        if idx_p < len(prefix_toks) and _SKU_RE.match(prefix_toks[idx_p].text):
            sku = prefix_toks[idx_p].text
            idx_p += 1

        desc_tokens = prefix_toks[idx_p:]
        description = " ".join(t.text for t in desc_tokens).strip()
        if not sku:
            sku = f"ITEM-{line_no:02d}"
        if not description:
            description = sku

        math_exact = abs(expected_line - last_total) <= 0.01
        line_conf = 0.993 if (math_exact and _SKU_RE.match(sku)) else 0.962

        li = LineItem(
            line_number=line_no,
            sku=sku,
            description=description,
            quantity=qty,
            unit_price=last_unit,
            line_total=last_total,
            page_number=row.page,
            confidence=line_conf,
        )
        line_items.append(li)

        bx, by, bw, bh = row.norm_bbox(toks, pad_x=0.006, pad_y=0.005)
        boxes.append(
            BoundingBox(
                id=f"bbox-line-{line_no}",
                field=f"line_{line_no}",
                label=f"Line {line_no:02d} • {sku}",
                value=f"{qty:g} × ${last_unit:,.2f} = ${last_total:,.2f}",
                page=row.page,
                x=bx,
                y=by,
                w=bw,
                h=bh,
                confidence=line_conf,
                category="line_item",
            )
        )

    # 4. Financial Totals & Tax Split Parsing (search last page first, then all pages)
    subtotal: float | None = None
    subtotal_row: _PdfRow | None = None
    subtotal_toks: list[_PdfToken] | None = None

    tax_amount: float | None = None
    tax_rate: float = 0.0
    tax_row: _PdfRow | None = None
    tax_toks: list[_PdfToken] | None = None
    tax_breakdown: list[TaxComponent] = []

    total_amount: float | None = None
    total_row: _PdfRow | None = None
    total_toks: list[_PdfToken] | None = None

    # Scan rows from bottom up (totals live at bottom of last page)
    for row in reversed(rows):
        # Right half totals box tokens (x >= 320 on 612pt letter page)
        right_toks = [t for t in row.tokens if t.x >= row.page_w * 0.50]
        if not right_toks:
            right_toks = row.tokens
        rtext = " ".join(t.text for t in right_toks)

        if total_amount is None:
            m_tot = re.search(
                r"(?:TOTAL\s*DUE|GRAND\s*TOTAL|BALANCE\s*DUE|INVOICE\s*TOTAL)\s*:?\s*\$?([0-9,]+\.[0-9]{2})",
                rtext,
                flags=re.IGNORECASE,
            )
            if m_tot:
                total_amount = _parse_money(m_tot.group(1))
                total_row = row
                total_toks = right_toks
                continue

        if subtotal is None:
            m_sub = re.search(
                r"\bSubtotal\s*:?\s*\$?([0-9,]+\.[0-9]{2})",
                rtext,
                flags=re.IGNORECASE,
            )
            if m_sub:
                subtotal = _parse_money(m_sub.group(1))
                subtotal_row = row
                subtotal_toks = right_toks
                continue

        # Total Tax / Sales Tax line
        m_tax = re.search(
            r"(?:Total\s*Tax|Sales\s*Tax|VAT\s*Tax|Tax)\s*(?:\(([0-9.]+)%\))?\s*:?\s*\$?([0-9,]+\.[0-9]{2})",
            rtext,
            flags=re.IGNORECASE,
        )
        if m_tax and "tax id" not in rtext.lower():
            parsed_amt = _parse_money(m_tax.group(2))
            parsed_rate = float(m_tax.group(1)) / 100.0 if m_tax.group(1) else 0.0
            # Check if this is a component split (e.g. "MA State Lab Tax (6.25%)" or "Levy")
            is_aggregate = bool(
                re.search(r"\b(Total\s*Tax|Sales\s*Tax)\b", rtext, flags=re.IGNORECASE)
            )
            if is_aggregate and tax_amount is None:
                tax_amount = parsed_amt
                if parsed_rate:
                    tax_rate = parsed_rate
                tax_row = row
                tax_toks = right_toks
            elif not is_aggregate and parsed_amt is not None:
                comp_name = re.sub(r"\s*:?\s*\$?[0-9,]+\.[0-9]{2}\s*$", "", rtext).strip()
                tax_breakdown.append(
                    TaxComponent(name=comp_name, rate=parsed_rate, amount=parsed_amt)
                )
            continue

        # Municipal Levy or other named tax component
        m_levy = re.search(
            r"([A-Za-z0-9 .-]+(?:Levy|Tax|Duty|Surcharge)\s*\(([0-9.]+)%\))\s*:?\s*\$?([0-9,]+\.[0-9]{2})",
            rtext,
            flags=re.IGNORECASE,
        )
        if m_levy:
            comp_amt = _parse_money(m_levy.group(3))
            if comp_amt is not None:
                tax_breakdown.append(
                    TaxComponent(
                        name=m_levy.group(1).strip(),
                        rate=float(m_levy.group(2)) / 100.0,
                        amount=comp_amt,
                    )
                )

    tax_breakdown.reverse()

    calc_sub = round(sum(li.line_total for li in line_items), 2)
    if subtotal is None:
        subtotal = calc_sub
    if tax_amount is None:
        if tax_breakdown:
            tax_amount = round(sum(tc.amount for tc in tax_breakdown), 2)
        elif total_amount is not None:
            tax_amount = round(max(0.0, total_amount - subtotal), 2)
        else:
            tax_amount = 0.0
    if tax_rate == 0.0 and subtotal > 0 and tax_amount > 0:
        tax_rate = round(tax_amount / subtotal, 4)
    if total_amount is None:
        total_amount = round(subtotal + tax_amount, 2)

    math_ok = (
        abs(calc_sub - subtotal) <= 0.02
        and abs(round(subtotal + tax_amount, 2) - total_amount) <= 0.02
    )
    confidences["subtotal"] = 0.996 if (subtotal_row and math_ok) else 0.945
    confidences["tax_amount"] = 0.991 if (tax_row and math_ok) else 0.948
    confidences["total_amount"] = 0.997 if (total_row and math_ok) else 0.952
    confidences["line_items"] = (
        round(sum(li.confidence for li in line_items) / len(line_items), 4)
        if line_items
        else 0.80
    )

    if subtotal_row and subtotal_toks:
        bx, by, bw, bh = subtotal_row.norm_bbox(subtotal_toks)
        boxes.append(
            BoundingBox(
                id="bbox-subtotal",
                field="subtotal",
                label="Subtotal",
                value=f"${subtotal:,.2f}",
                page=subtotal_row.page,
                x=bx,
                y=by,
                w=bw,
                h=bh,
                confidence=confidences["subtotal"],
                category="total",
            )
        )
    if tax_row and tax_toks:
        bx, by, bw, bh = tax_row.norm_bbox(tax_toks)
        boxes.append(
            BoundingBox(
                id="bbox-tax",
                field="tax_amount",
                label="Tax Amount",
                value=f"${tax_amount:,.2f}",
                page=tax_row.page,
                x=bx,
                y=by,
                w=bw,
                h=bh,
                confidence=confidences["tax_amount"],
                category="total",
            )
        )
    if total_row and total_toks:
        bx, by, bw, bh = total_row.norm_bbox(total_toks)
        boxes.append(
            BoundingBox(
                id="bbox-total",
                field="total_amount",
                label="Total Due",
                value=f"${total_amount:,.2f}",
                page=total_row.page,
                x=bx,
                y=by,
                w=bw,
                h=bh,
                confidence=confidences["total_amount"],
                category="total",
            )
        )

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)

    return ExtractedInvoice(
        vendor_name=vendor_name,
        vendor_address=vendor_address,
        vendor_tax_id=vendor_tax_id,
        invoice_number=invoice_number,
        po_number=po_number,
        invoice_date=invoice_date,
        due_date=due_date,
        payment_terms=payment_terms,
        currency=currency,
        line_items=line_items,
        subtotal=subtotal,
        tax_rate=tax_rate,
        tax_amount=tax_amount,
        tax_breakdown=tax_breakdown,
        total_amount=total_amount,
        field_confidences=confidences,
        bounding_boxes=boxes,
        page_count=page_count,
        extraction_engine=engine_label,
        extraction_time_ms=elapsed_ms,
        pdf_sha256=pdf_sha256,
        redis_cache_hit=False,
        raw_text_preview=raw_text[:2400],
    )


_VISION_PROMPT = """You are an enterprise AP invoice extraction Vision LLM.
Extract all structured fields from this multi-page vendor invoice into STRICT JSON matching this exact schema:
{
  "vendor_name": string,
  "vendor_address": string,
  "vendor_tax_id": string,
  "invoice_number": string,
  "po_number": string,
  "invoice_date": "YYYY-MM-DD",
  "due_date": "YYYY-MM-DD",
  "payment_terms": string,
  "currency": "USD",
  "line_items": [
    {"line_number": int, "sku": string, "description": string, "quantity": float, "unit_price": float, "line_total": float, "page_number": int}
  ],
  "subtotal": float,
  "tax_rate": float,
  "tax_amount": float,
  "total_amount": float
}
Return ONLY valid JSON with no markdown fences."""


def _call_openai_vision(pdf_bytes: bytes, page_count: int, raw_text: str) -> dict[str, Any] | None:
    content: list[dict[str, Any]] = [
        {"type": "text", "text": f"{_VISION_PROMPT}\n\nExtracted PDF Text:\n{raw_text[:6000]}"}
    ]
    for p in range(1, min(page_count, 4) + 1):
        png_bytes = render_pdf_page_png(pdf_bytes, p, scale=1.4)
        b64 = base64.b64encode(png_bytes).decode("ascii")
        content.append(
            {
                "type": "image_url",
                "image_url": {"url": f"data:image/png;base64,{b64}", "detail": "high"},
            }
        )

    resp = httpx.post(
        "https://api.openai.com/v1/chat/completions",
        headers={
            "Authorization": f"Bearer {settings.OPENAI_API_KEY}",
            "Content-Type": "application/json",
        },
        json={
            "model": settings.OPENAI_VISION_MODEL,
            "temperature": 0,
            "response_format": {"type": "json_object"},
            "messages": [{"role": "user", "content": content}],
        },
        timeout=35.0,
    )
    resp.raise_for_status()
    raw_content = resp.json()["choices"][0]["message"]["content"]
    return json.loads(raw_content)


def _call_gemini_vision(pdf_bytes: bytes, page_count: int, raw_text: str) -> dict[str, Any] | None:
    parts: list[dict[str, Any]] = [
        {"text": f"{_VISION_PROMPT}\n\nExtracted PDF Text:\n{raw_text[:6000]}"}
    ]
    for p in range(1, min(page_count, 4) + 1):
        png_bytes = render_pdf_page_png(pdf_bytes, p, scale=1.4)
        b64 = base64.b64encode(png_bytes).decode("ascii")
        parts.append({"inline_data": {"mime_type": "image/png", "data": b64}})

    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.GEMINI_VISION_MODEL}:generateContent?key={settings.GEMINI_API_KEY}"
    )
    gen_config: dict[str, Any] = {
        "temperature": 0,
        "responseMimeType": "application/json",
    }
    if "2.5" in settings.GEMINI_VISION_MODEL:
        gen_config["thinkingConfig"] = {"thinkingBudget": 0}

    resp = httpx.post(
        url,
        json={
            "contents": [{"parts": parts}],
            "generationConfig": gen_config,
        },
        timeout=35.0,
    )
    resp.raise_for_status()
    raw_content = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
    return json.loads(raw_content)


def extract_invoice_from_pdf(
    pdf_bytes: bytes,
    use_cache: bool = True,
    force_offline: bool = False,
) -> ExtractedInvoice:
    """Run full Vision LLM + PyPDF extraction pipeline with Redis/TTL SHA-256 caching."""
    pdf_sha256 = hashlib.sha256(pdf_bytes).hexdigest()

    if use_cache:
        t_cache = time.perf_counter()
        cached = extraction_cache.get(pdf_sha256)
        if cached is not None:
            cached["redis_cache_hit"] = True
            cached["extraction_time_ms"] = round((time.perf_counter() - t_cache) * 1000.0, 2)
            return ExtractedInvoice.model_validate(cached)

    # Always run deterministic layout parser to guarantee exact PDF bounding boxes & cross-check
    t_start = time.perf_counter()
    layout_result = _parse_pdf_layout(
        pdf_bytes=pdf_bytes,
        pdf_sha256=pdf_sha256,
        engine_label="PyPDF Layout-Aware Vision Engine",
    )

    provider = "layout_engine" if force_offline else settings.vision_provider
    if provider in ("openai", "gemini"):
        try:
            llm_json = (
                _call_openai_vision(
                    pdf_bytes, layout_result.page_count, layout_result.raw_text_preview
                )
                if provider == "openai"
                else _call_gemini_vision(
                    pdf_bytes, layout_result.page_count, layout_result.raw_text_preview
                )
            )
            if isinstance(llm_json, dict) and llm_json.get("invoice_number"):
                # Merge Vision LLM structured extraction while keeping verified geometric bounding boxes
                merged_lines: list[LineItem] = []
                for idx, item in enumerate(llm_json.get("line_items") or [], start=1):
                    merged_lines.append(
                        LineItem(
                            line_number=int(item.get("line_number") or idx),
                            sku=str(item.get("sku") or f"ITEM-{idx:02d}"),
                            description=str(item.get("description") or ""),
                            quantity=float(item.get("quantity") or 0),
                            unit_price=round(float(item.get("unit_price") or 0), 2),
                            line_total=round(float(item.get("line_total") or 0), 2),
                            page_number=int(item.get("page_number") or 1),
                            confidence=0.992,
                        )
                    )
                if merged_lines and len(merged_lines) >= len(layout_result.line_items):
                    # Verify Vision LLM line arithmetic before accepting
                    llm_line_sum = round(sum(li.line_total for li in merged_lines), 2)
                    if abs(llm_line_sum - round(float(llm_json.get("subtotal") or llm_line_sum), 2)) <= 0.05:
                        layout_result.line_items = merged_lines
                for attr in (
                    "vendor_name",
                    "vendor_address",
                    "vendor_tax_id",
                    "invoice_number",
                    "po_number",
                    "invoice_date",
                    "due_date",
                    "payment_terms",
                    "currency",
                ):
                    if llm_json.get(attr):
                        setattr(layout_result, attr, str(llm_json[attr]))
                for num_attr in ("subtotal", "tax_rate", "tax_amount", "total_amount"):
                    if llm_json.get(num_attr) is not None:
                        val = float(llm_json[num_attr])
                        if num_attr == "tax_rate" and val > 1.0:
                            val = val / 100.0
                        setattr(
                            layout_result,
                            num_attr,
                            round(val, 4 if num_attr == "tax_rate" else 2),
                        )
                layout_result.extraction_engine = settings.vision_engine_label
                layout_result.extraction_time_ms = round((time.perf_counter() - t_start) * 1000.0, 2)
        except Exception:
            # Keep deterministic layout parser output seamlessly
            layout_result.extraction_engine = "PyPDF Layout-Aware Vision Engine (Fallback)"

    if use_cache:
        extraction_cache.set(pdf_sha256, layout_result.model_dump())

    return layout_result
