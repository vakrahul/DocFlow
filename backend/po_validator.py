"""Deterministic 3-Way Purchase Order Validation Engine (Invoice ↔ PO ↔ Goods Receipt)."""

from __future__ import annotations

from models import (
    ExtractedInvoice,
    LineValidationResult,
    POValidationSummary,
    PurchaseOrder,
)
from sample_pdfs import build_seed_purchase_orders


class POValidator:
    def __init__(self) -> None:
        self._purchase_orders: dict[str, PurchaseOrder] = build_seed_purchase_orders()

    def list_purchase_orders(self) -> list[PurchaseOrder]:
        return list(self._purchase_orders.values())

    def get_purchase_order(self, po_number: str) -> PurchaseOrder | None:
        return self._purchase_orders.get(po_number.strip().upper())

    @staticmethod
    def _normalize_vendor(name: str) -> str:
        cleaned = "".join(ch.lower() for ch in name if ch.isalnum() or ch.isspace())
        for suffix in (" inc", " corp", " llc", " ltd", " co", " corporation"):
            if cleaned.endswith(suffix):
                cleaned = cleaned[: -len(suffix)]
        return " ".join(cleaned.split())

    def validate(self, invoice: ExtractedInvoice) -> POValidationSummary:
        po = self.get_purchase_order(invoice.po_number)
        warnings: list[str] = []

        # Verify internal arithmetic cross-footing
        calc_subtotal = round(sum(li.line_total for li in invoice.line_items), 2)
        calc_total = round(invoice.subtotal + invoice.tax_amount, 2)
        math_verified = (
            abs(calc_subtotal - invoice.subtotal) <= 0.02
            and abs(calc_total - invoice.total_amount) <= 0.02
        )
        if not math_verified:
            warnings.append(
                f"Arithmetic check: line sum ${calc_subtotal:,.2f} vs subtotal ${invoice.subtotal:,.2f} / total ${invoice.total_amount:,.2f}."
            )

        if po is None:
            line_results = [
                LineValidationResult(
                    line_number=li.line_number,
                    sku=li.sku,
                    description=li.description,
                    invoiced_qty=li.quantity,
                    po_qty=None,
                    gr_qty=None,
                    invoiced_unit_price=li.unit_price,
                    po_unit_price=None,
                    invoiced_line_total=li.line_total,
                    po_line_total=None,
                    variance_amount=li.line_total,
                    status="UNKNOWN_SKU",
                    message=f"Purchase Order {invoice.po_number or '(missing)'} not found in ERP master.",
                )
                for li in invoice.line_items
            ]
            warnings.append(
                f"Purchase Order '{invoice.po_number}' does not exist in ERP Purchase Order master."
            )
            return POValidationSummary(
                po_found=False,
                po_number=invoice.po_number,
                gr_number=None,
                vendor_match=False,
                math_verified=math_verified,
                gate="BLOCKED",
                matched_lines=0,
                total_lines=len(invoice.line_items),
                subtotal_variance=round(invoice.subtotal, 2),
                tax_variance=round(invoice.tax_amount, 2),
                total_variance=round(invoice.total_amount, 2),
                expected_total=0.0,
                invoiced_total=invoice.total_amount,
                warnings=warnings,
                line_results=line_results,
            )

        vendor_match = self._normalize_vendor(invoice.vendor_name) == self._normalize_vendor(
            po.vendor_name
        )
        if not vendor_match:
            warnings.append(
                f"Vendor mismatch: invoice '{invoice.vendor_name}' vs PO '{po.vendor_name}'."
            )

        po_by_sku = {pl.sku.upper(): pl for pl in po.lines}
        line_results: list[LineValidationResult] = []
        matched_lines = 0
        has_unknown_sku = False
        has_variance = False

        for li in invoice.line_items:
            po_line = po_by_sku.get(li.sku.upper())
            if po_line is None:
                has_unknown_sku = True
                line_results.append(
                    LineValidationResult(
                        line_number=li.line_number,
                        sku=li.sku,
                        description=li.description,
                        invoiced_qty=li.quantity,
                        po_qty=None,
                        gr_qty=None,
                        invoiced_unit_price=li.unit_price,
                        po_unit_price=None,
                        invoiced_line_total=li.line_total,
                        po_line_total=None,
                        variance_amount=li.line_total,
                        status="UNKNOWN_SKU",
                        message=f"SKU {li.sku} is not authorized on {po.po_number}.",
                    )
                )
                warnings.append(f"Line {li.line_number}: SKU {li.sku} not found on {po.po_number}.")
                continue

            qty_diff = round(li.quantity - po_line.ordered_qty, 4)
            price_diff = round(li.unit_price - po_line.unit_price, 2)
            line_var = round(li.line_total - po_line.line_total, 2)

            qty_bad = abs(qty_diff) > 1e-4 or abs(li.quantity - po_line.received_qty) > 1e-4
            price_bad = abs(price_diff) > 0.01

            if qty_bad and price_bad:
                has_variance = True
                status = "QTY_AND_PRICE_VARIANCE"
                msg = (
                    f"Qty {li.quantity:g} vs PO/GR {po_line.ordered_qty:g} AND "
                    f"Unit ${li.unit_price:,.2f} vs PO ${po_line.unit_price:,.2f} "
                    f"(Variance {'+' if line_var >= 0 else ''}${line_var:,.2f})"
                )
                warnings.append(f"Line {li.line_number} ({li.sku}): {msg}")
            elif price_bad:
                has_variance = True
                status = "PRICE_VARIANCE"
                msg = (
                    f"Invoiced ${li.unit_price:,.2f} vs PO contracted ${po_line.unit_price:,.2f} "
                    f"({'+' if price_diff >= 0 else ''}${price_diff:,.2f}/unit, total {'+' if line_var >= 0 else ''}${line_var:,.2f})"
                )
                warnings.append(f"Line {li.line_number} ({li.sku}): Price variance — {msg}")
            elif qty_bad:
                has_variance = True
                status = "QTY_VARIANCE"
                msg = (
                    f"Billed {li.quantity:g} units vs PO/GR {po_line.ordered_qty:g} received "
                    f"({'+' if qty_diff >= 0 else ''}{qty_diff:g} units, total {'+' if line_var >= 0 else ''}${line_var:,.2f})"
                )
                warnings.append(f"Line {li.line_number} ({li.sku}): Quantity overage — {msg}")
            else:
                matched_lines += 1
                status = "MATCHED"
                msg = f"3-way matched (PO {po_line.ordered_qty:g} / GR {po_line.received_qty:g} @ ${po_line.unit_price:,.2f})"

            line_results.append(
                LineValidationResult(
                    line_number=li.line_number,
                    sku=li.sku,
                    description=li.description,
                    invoiced_qty=li.quantity,
                    po_qty=po_line.ordered_qty,
                    gr_qty=po_line.received_qty,
                    invoiced_unit_price=li.unit_price,
                    po_unit_price=po_line.unit_price,
                    invoiced_line_total=li.line_total,
                    po_line_total=po_line.line_total,
                    variance_amount=line_var,
                    status=status,  # type: ignore[arg-type]
                    message=msg,
                )
            )

        subtotal_variance = round(invoice.subtotal - po.subtotal, 2)
        tax_variance = round(invoice.tax_amount - po.tax_amount, 2)
        total_variance = round(invoice.total_amount - po.total_amount, 2)

        if not vendor_match or has_unknown_sku:
            gate = "BLOCKED"
        elif has_variance or abs(total_variance) > 0.02 or not math_verified:
            gate = "NEEDS_REVIEW"
        else:
            gate = "VERIFIED_READY"

        return POValidationSummary(
            po_found=True,
            po_number=po.po_number,
            gr_number=po.gr_number,
            vendor_match=vendor_match,
            math_verified=math_verified,
            gate=gate,  # type: ignore[arg-type]
            matched_lines=matched_lines,
            total_lines=len(invoice.line_items),
            subtotal_variance=subtotal_variance,
            tax_variance=tax_variance,
            total_variance=total_variance,
            expected_total=po.total_amount,
            invoiced_total=invoice.total_amount,
            warnings=warnings,
            line_results=line_results,
        )


po_validator = POValidator()
