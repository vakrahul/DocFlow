"""Real multi-page vendor invoice PDF generator (ReportLab) + PNG page renderer.

Generates 5 realistic multi-page vendor invoice PDFs in backend/sample_invoices/
plus the matching enterprise Purchase Order seed catalog for 3-way PO validation.
"""

from __future__ import annotations

import io
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas

from config import settings
from models import POLineItem, PurchaseOrder, SampleInvoiceInfo

try:
    import pypdfium2 as pdfium  # type: ignore
except ImportError:  # pragma: no cover
    pdfium = None

from PIL import Image, ImageDraw


@dataclass
class SampleLineSpec:
    sku: str
    description: str
    invoiced_qty: float
    invoiced_unit_price: float
    po_qty: float | None = None
    po_unit_price: float | None = None

    @property
    def expected_po_qty(self) -> float:
        return self.invoiced_qty if self.po_qty is None else self.po_qty

    @property
    def expected_po_unit_price(self) -> float:
        return (
            self.invoiced_unit_price
            if self.po_unit_price is None
            else self.po_unit_price
        )


@dataclass
class SampleInvoiceSpec:
    sample_id: str
    filename: str
    vendor_name: str
    vendor_address: str
    vendor_tax_id: str
    vendor_accent_hex: str
    bill_to: str
    invoice_number: str
    po_number: str
    gr_number: str
    invoice_date: str
    due_date: str
    payment_terms: str
    department: str
    cost_center: str
    gl_account: str
    approver: str
    currency: str
    tax_rate: float
    tax_splits: list[tuple[str, float]] = field(default_factory=list)
    items_per_page: list[int] = field(default_factory=list)
    scenario_badge: str = ""
    scenario_type: str = "clean"
    description: str = ""
    remittance_note: str = ""
    lines: list[SampleLineSpec] = field(default_factory=list)


SAMPLE_SPECS: list[SampleInvoiceSpec] = [
    SampleInvoiceSpec(
        sample_id="apex-cloud",
        filename="INV-2026-8841_ApexCloud.pdf",
        vendor_name="Apex Cloud Systems Inc.",
        vendor_address="548 Market Street, Suite 41200, San Francisco, CA 94104",
        vendor_tax_id="US-94-3829104",
        vendor_accent_hex="#0EA5E9",
        bill_to="Meridian AI Corp. — Accounts Payable, 1200 Mission St, San Francisco, CA 94103",
        invoice_number="INV-2026-8841",
        po_number="PO-2026-1041",
        gr_number="GR-2026-5041",
        invoice_date="2026-02-14",
        due_date="2026-03-16",
        payment_terms="NET 30",
        department="Cloud Infrastructure",
        cost_center="CC-4100-INFRA",
        gl_account="6120-Cloud-Compute",
        approver="Elena Rostova (VP Engineering)",
        currency="USD",
        tax_rate=0.0825,
        items_per_page=[5, 3],
        scenario_badge="100% Clean PO Match",
        scenario_type="clean",
        description="2-page multi-region GPU & cloud infrastructure bill matching PO-2026-1041 cleanly. Auto-push ready.",
        remittance_note="ACH Routing: 121000358 | Account: 4882910442 | Ref: INV-2026-8841",
        lines=[
            SampleLineSpec("CLD-GPU-H100", "Dedicated H100 80GB Inference Cluster (Node-Month)", 4, 3250.00),
            SampleLineSpec("CLD-NVME-10T", "Ultra-Low Latency NVMe Block Storage 10TB Tier", 6, 480.00),
            SampleLineSpec("CLD-VPC-PEER", "Private Cross-Region 100Gbps VPC Interconnect", 2, 950.00),
            SampleLineSpec("CLD-PG-HA", "Managed PostgreSQL 16 Multi-AZ HA Cluster", 3, 720.00),
            SampleLineSpec("CLD-K8S-ENT", "Enterprise Kubernetes Control Plane & Mesh", 5, 340.00),
            SampleLineSpec("CLD-WAF-PRO", "Zero-Trust Edge WAF & DDoS Shield (10TB Egress)", 2, 625.00),
            SampleLineSpec("CLD-OBS-LOG", "Centralized OpenTelemetry Observability Ingestion", 4, 295.00),
            SampleLineSpec("CLD-SLA-24X7", "Enterprise 15-Min Response TAM & Support SLA", 1, 1850.00),
        ],
    ),
    SampleInvoiceSpec(
        sample_id="meridian-hardware",
        filename="INV-2026-8842_MeridianHardware.pdf",
        vendor_name="Meridian Enterprise Hardware Corp.",
        vendor_address="901 Congress Ave, Floor 14, Austin, TX 78701",
        vendor_tax_id="US-74-9182736",
        vendor_accent_hex="#10B981",
        bill_to="Meridian AI Corp. — Data Center Operations, 1200 Mission St, San Francisco, CA 94103",
        invoice_number="INV-2026-8842",
        po_number="PO-2026-1042",
        gr_number="GR-2026-5042",
        invoice_date="2026-02-18",
        due_date="2026-03-20",
        payment_terms="NET 30",
        department="AI Hardware & Cluster Ops",
        cost_center="CC-4250-CAPEX",
        gl_account="1540-Server-Hardware",
        approver="Marcus Vance (Director, DC Ops)",
        currency="USD",
        tax_rate=0.065,
        items_per_page=[5, 5, 4],
        scenario_badge="3-Page Clean Match (14 Lines)",
        scenario_type="clean",
        description="3-page, 14-line enterprise GPU server rack & InfiniBand hardware invoice cleanly matching PO-2026-1042.",
        remittance_note="Wire Swift: MRDNUS44 | Account: 9021847710 | Ref: INV-2026-8842",
        lines=[
            SampleLineSpec("HW-SRV-4U8G", "4U Dual-Socket EPYC 8xGPU Bare-Metal Chassis", 2, 18400.00),
            SampleLineSpec("HW-IB-400G", "Quantum-2 64-Port 400G InfiniBand Managed Switch", 2, 9200.00),
            SampleLineSpec("HW-NIC-CX7", "ConnectX-7 400GbE OSFP PCIe Gen5 Adapter", 16, 1150.00),
            SampleLineSpec("HW-RAM-128G", "128GB DDR5-5600 ECC Registered Server DIMM", 32, 465.00),
            SampleLineSpec("HW-NVME-15T", "15.36TB Enterprise Gen5 U.3 NVMe Data Drive", 16, 1380.00),
            SampleLineSpec("HW-RACK-42U", "42U High-Density Liquid-Ready Server Cabinet", 2, 3450.00),
            SampleLineSpec("HW-PDU-3PH", "3-Phase 60A Smart Metered Rack PDU (Redundant)", 4, 1290.00),
            SampleLineSpec("HW-PSU-3200", "3200W Titanium Redundant Hot-Swap Power Module", 8, 540.00),
            SampleLineSpec("HW-OPT-OSFP", "400GBASE-DR4 OSFP Optical Transceiver Module", 24, 385.00),
            SampleLineSpec("HW-CBL-MPO", "MPO-12 Single-Mode Armored Fiber Patch 10m", 24, 95.00),
            SampleLineSpec("HW-RAIL-4U", "Tool-less Sliding Heavy-Duty 4U Rail Kit", 4, 185.00),
            SampleLineSpec("HW-KVM-IP", "32-Port Dual-NIC IP KVM Rack Console Switch", 1, 1420.00),
            SampleLineSpec("HW-SVC-INTG", "Factory Rack Integration & Structured Cabling", 2, 1650.00),
            SampleLineSpec("HW-SVC-BURN", "72-Hour Full-Load Thermal & Linpack Burn-In QA", 2, 975.00),
        ],
    ),
    SampleInvoiceSpec(
        sample_id="vanguard-logistics",
        filename="INV-2026-8843_VanguardLogistics.pdf",
        vendor_name="Vanguard Global Logistics LLC",
        vendor_address="233 S Wacker Drive, Suite 2900, Chicago, IL 60606",
        vendor_tax_id="US-36-4410928",
        vendor_accent_hex="#F59E0B",
        bill_to="Meridian AI Corp. — Supply Chain Finance, 1200 Mission St, San Francisco, CA 94103",
        invoice_number="INV-2026-8843",
        po_number="PO-2026-1043",
        gr_number="GR-2026-5043",
        invoice_date="2026-02-20",
        due_date="2026-03-22",
        payment_terms="NET 30",
        department="Global Supply Chain",
        cost_center="CC-3100-LOGISTICS",
        gl_account="5410-Inbound-Freight",
        approver="Priya Nair (Head of Procurement)",
        currency="USD",
        tax_rate=0.0,
        items_per_page=[4, 2],
        scenario_badge="Price Variance Alert",
        scenario_type="price_variance",
        description="2-page freight invoice where Line 3 bills $485.00/unit vs PO contracted $420.00/unit (+$780 variance).",
        remittance_note="ACH Routing: 071000013 | Account: 6640192837 | Ref: INV-2026-8843",
        lines=[
            SampleLineSpec("FRT-DRAY-40", "Port of Long Beach 40ft Container Drayage", 4, 890.00),
            SampleLineSpec("FRT-CUST-BRK", "Harmonized Customs Brokerage & Entry Filing", 4, 275.00),
            SampleLineSpec(
                "FRT-COLD-400",
                "Climate-Controlled Air Freight Tier-1 (Per Crate)",
                invoiced_qty=12,
                invoiced_unit_price=485.00,
                po_qty=12,
                po_unit_price=420.00,
            ),
            SampleLineSpec("FRT-WHSE-PAL", "Bonded Cross-Dock Pallet Staging & Security", 18, 65.00),
            SampleLineSpec("FRT-INS-HV", "High-Value Semiconductor Cargo Transit Insurance", 2, 640.00),
            SampleLineSpec("FRT-LAST-WGL", "White-Glove Liftgate Data Center Delivery", 2, 520.00),
        ],
    ),
    SampleInvoiceSpec(
        sample_id="nexus-dataops",
        filename="INV-2026-8844_NexusDataOps.pdf",
        vendor_name="Nexus DataOps Technologies Ltd.",
        vendor_address="400 Fairview Ave N, Suite 800, Seattle, WA 98109",
        vendor_tax_id="US-91-5520384",
        vendor_accent_hex="#F43F5E",
        bill_to="Meridian AI Corp. — Data Platform Team, 1200 Mission St, San Francisco, CA 94103",
        invoice_number="INV-2026-8844",
        po_number="PO-2026-1044",
        gr_number="GR-2026-5044",
        invoice_date="2026-02-22",
        due_date="2026-03-24",
        payment_terms="NET 30",
        department="Data Platform & Analytics",
        cost_center="CC-4320-DATAOPS",
        gl_account="6210-SaaS-Subscriptions",
        approver="David Kim (Staff Data Architect)",
        currency="USD",
        tax_rate=0.075,
        items_per_page=[4, 2],
        scenario_badge="Quantity Overage Alert",
        scenario_type="qty_variance",
        description="2-page SaaS & consulting invoice billing 18 orchestrator seats vs 15 authorized on PO-2026-1044 (+3 seats).",
        remittance_note="ACH Routing: 125000024 | Account: 3301984712 | Ref: INV-2026-8844",
        lines=[
            SampleLineSpec("NXS-PLAT-ENT", "Nexus Enterprise DataOps Control Plane (Quarterly)", 1, 4800.00),
            SampleLineSpec(
                "NXS-SEAT-PRO",
                "Enterprise Pipeline Orchestrator Seat License",
                invoiced_qty=18,
                invoiced_unit_price=290.00,
                po_qty=15,
                po_unit_price=290.00,
            ),
            SampleLineSpec("NXS-CDC-CON", "Real-Time ERP-to-Lakehouse CDC Connector Pack", 4, 450.00),
            SampleLineSpec("NXS-GOV-SOC2", "Automated PII Lineage & SOC2 Audit Module", 1, 1650.00),
            SampleLineSpec("NXS-FDE-IMPL", "Forward Deployed Solutions Engineering (Hours)", 16, 225.00),
            SampleLineSpec("NXS-TRN-TEAM", "Dedicated Production Runbook Workshop", 1, 1400.00),
        ],
    ),
    SampleInvoiceSpec(
        sample_id="quantum-lab",
        filename="INV-2026-8845_QuantumLabSupplies.pdf",
        vendor_name="Quantum Precision Lab Supplies Inc.",
        vendor_address="125 High Street, Oliver Tower 19F, Boston, MA 02110",
        vendor_tax_id="US-04-7731290",
        vendor_accent_hex="#8B5CF6",
        bill_to="Meridian AI Corp. — Photonics R&D Lab, 1200 Mission St, San Francisco, CA 94103",
        invoice_number="INV-2026-8845",
        po_number="PO-2026-1045",
        gr_number="GR-2026-5045",
        invoice_date="2026-02-25",
        due_date="2026-03-27",
        payment_terms="NET 30",
        department="Hardware R&D Lab",
        cost_center="CC-5100-RNDLAB",
        gl_account="6340-Lab-Equipment",
        approver="Dr. Hannah Cho (Principal Scientist)",
        currency="USD",
        tax_rate=0.0775,
        tax_splits=[
            ("MA State Lab Tax (6.25%)", 0.0625),
            ("Municipal Hazmat Levy (1.50%)", 0.0150),
        ],
        items_per_page=[5, 3],
        scenario_badge="Clean Match + Complex Tax Split",
        scenario_type="complex_tax",
        description="2-page multi-SKU precision lab equipment invoice with dual tax split (6.25% State + 1.50% Municipal Levy).",
        remittance_note="ACH Routing: 011000015 | Account: 7749201833 | Ref: INV-2026-8845",
        lines=[
            SampleLineSpec("QLS-OSC-40G", "40GHz Mixed-Signal Optical Oscilloscope Probe", 2, 2450.00),
            SampleLineSpec("QLS-THM-CAM", "Radiometric Thermal Imaging Camera FLIR-Pro", 1, 3890.00),
            SampleLineSpec("QLS-ESD-MAT", "Conductive Grounded Cleanroom ESD Workbench Kit", 6, 215.00),
            SampleLineSpec("QLS-LAS-ATT", "Variable Precision Fiber Optic Attenuator 1550nm", 4, 480.00),
            SampleLineSpec("QLS-CLN-ISO", "99.99% Semiconductor-Grade Isopropanol Cases", 10, 145.00),
            SampleLineSpec("QLS-CAL-NIST", "NIST-Traceable Metrology Calibration Certificate", 3, 320.00),
            SampleLineSpec("QLS-AIR-HEPA", "Laminar Flow Bench H14 HEPA Filter Cartridge", 4, 275.00),
            SampleLineSpec("QLS-SENS-DAQ", "24-Bit High-Speed Thermal Sensor DAQ Module", 2, 860.00),
        ],
    ),
]


def _hex_to_rgb(hex_str: str) -> tuple[float, float, float]:
    h = hex_str.lstrip("#")
    return (int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0)


def _compute_spec_totals(spec: SampleInvoiceSpec) -> tuple[float, float, list[tuple[str, float, float]], float]:
    subtotal = round(
        sum(round(l.invoiced_qty * l.invoiced_unit_price, 2) for l in spec.lines), 2
    )
    splits_out: list[tuple[str, float, float]] = []
    if spec.tax_splits:
        tax_sum = 0.0
        for name, rate in spec.tax_splits:
            amt = round(subtotal * rate, 2)
            splits_out.append((name, rate, amt))
            tax_sum = round(tax_sum + amt, 2)
        tax_amount = tax_sum
    else:
        tax_amount = round(subtotal * spec.tax_rate, 2)
    total = round(subtotal + tax_amount, 2)
    return subtotal, tax_amount, splits_out, total


def build_invoice_pdf_bytes(spec: SampleInvoiceSpec) -> bytes:
    """Render an authentic, enterprise-grade multi-page vendor invoice PDF."""
    buf = io.BytesIO()
    width, height = letter  # 612 x 792
    c = canvas.Canvas(buf, pagesize=letter)
    c.setTitle(f"{spec.invoice_number} - {spec.vendor_name}")
    c.setAuthor(spec.vendor_name)

    r, g, b = _hex_to_rgb(spec.vendor_accent_hex)
    accent = colors.Color(r, g, b)
    dark_ink = colors.HexColor("#0F172A")
    muted_ink = colors.HexColor("#475569")
    border_col = colors.HexColor("#CBD5E1")
    row_alt = colors.HexColor("#F8FAFC")
    header_bg = colors.HexColor("#1E293B")

    # Split lines across pages according to items_per_page
    chunks: list[list[tuple[int, SampleLineSpec]]] = []
    idx = 0
    for count in spec.items_per_page:
        chunk = []
        for _ in range(count):
            if idx < len(spec.lines):
                chunk.append((idx + 1, spec.lines[idx]))
                idx += 1
        if chunk:
            chunks.append(chunk)
    if idx < len(spec.lines):
        chunks.append([(i + 1, spec.lines[i]) for i in range(idx, len(spec.lines))])

    total_pages = len(chunks)
    subtotal, tax_amount, splits_out, grand_total = _compute_spec_totals(spec)

    # Column x positions (left margin 42, right margin 570)
    col_line = 48
    col_sku = 78
    col_desc = 166
    col_qty = 428
    col_unit = 492
    col_tot = 564

    def draw_table_header(y_top: float) -> float:
        c.setFillColor(header_bg)
        c.rect(42, y_top - 22, 528, 22, fill=1, stroke=0)
        c.setFillColor(colors.white)
        c.setFont("Helvetica-Bold", 8.5)
        c.drawString(col_line, y_top - 14, "LN")
        c.drawString(col_sku, y_top - 14, "SKU CODE")
        c.drawString(col_desc, y_top - 14, "ITEM DESCRIPTION")
        c.drawRightString(col_qty, y_top - 14, "QTY")
        c.drawRightString(col_unit, y_top - 14, "UNIT PRICE")
        c.drawRightString(col_tot, y_top - 14, "LINE TOTAL")
        return y_top - 22

    def draw_footer(page_num: int) -> None:
        c.setStrokeColor(border_col)
        c.setLineWidth(0.75)
        c.line(42, 46, 570, 46)
        c.setFillColor(muted_ink)
        c.setFont("Helvetica", 8)
        c.drawString(
            42,
            32,
            f"{spec.vendor_name}  |  Tax ID: {spec.vendor_tax_id}  |  PO Ref: {spec.po_number}",
        )
        c.drawRightString(570, 32, f"Page {page_num} of {total_pages}")

    for p_idx, page_lines in enumerate(chunks, start=1):
        # Top accent bar
        c.setFillColor(accent)
        c.rect(0, height - 10, width, 10, fill=1, stroke=0)

        if p_idx == 1:
            # Full Page 1 Header
            c.setFillColor(dark_ink)
            c.setFont("Helvetica-Bold", 18)
            c.drawString(42, height - 46, spec.vendor_name)

            c.setFillColor(muted_ink)
            c.setFont("Helvetica", 9)
            c.drawString(42, height - 62, spec.vendor_address)
            c.drawString(42, height - 76, f"Tax ID: {spec.vendor_tax_id}")

            # Right INVOICE Badge
            c.setFillColor(accent)
            c.setFont("Helvetica-Bold", 22)
            c.drawRightString(570, height - 48, "INVOICE")

            # Metadata Card on right
            c.setFillColor(row_alt)
            c.setStrokeColor(border_col)
            c.setLineWidth(0.8)
            c.roundRect(352, height - 178, 218, 114, 5, fill=1, stroke=1)

            meta_rows = [
                ("Invoice Number:", spec.invoice_number),
                ("Purchase Order:", spec.po_number),
                ("Invoice Date:", spec.invoice_date),
                ("Due Date:", spec.due_date),
                ("Payment Terms:", spec.payment_terms),
                ("Currency:", spec.currency),
            ]
            my = height - 80
            for label, val in meta_rows:
                c.setFillColor(muted_ink)
                c.setFont("Helvetica-Bold", 8.5)
                c.drawString(362, my, label)
                c.setFillColor(dark_ink)
                c.setFont("Helvetica-Bold" if "Invoice Number" in label or "Purchase Order" in label else "Helvetica", 9)
                c.drawRightString(560, my, val)
                my -= 16

            # Bill To block on left
            c.setFillColor(row_alt)
            c.roundRect(42, height - 178, 294, 86, 5, fill=1, stroke=1)
            c.setFillColor(accent)
            c.setFont("Helvetica-Bold", 8.5)
            c.drawString(52, height - 108, "BILL TO")
            c.setFillColor(dark_ink)
            c.setFont("Helvetica-Bold", 9.5)
            bill_parts = spec.bill_to.split(" — ")
            c.drawString(52, height - 124, bill_parts[0])
            c.setFillColor(muted_ink)
            c.setFont("Helvetica", 8.5)
            if len(bill_parts) > 1:
                c.drawString(52, height - 139, bill_parts[1])
            c.drawString(52, height - 154, f"Department: {spec.department}  |  Cost Center: {spec.cost_center}")
            c.drawString(52, height - 168, f"Goods Receipt Ref: {spec.gr_number}")

            y_cursor = draw_table_header(height - 202)
        else:
            # Continuation Header on Pages 2..N
            c.setFillColor(dark_ink)
            c.setFont("Helvetica-Bold", 13)
            c.drawString(42, height - 42, f"{spec.vendor_name} — Invoice Continuation")
            c.setFillColor(muted_ink)
            c.setFont("Helvetica", 9)
            c.drawString(
                42,
                height - 58,
                f"Invoice Number: {spec.invoice_number}   |   Purchase Order: {spec.po_number}   |   Invoice Date: {spec.invoice_date}",
            )
            c.setStrokeColor(accent)
            c.setLineWidth(1.2)
            c.line(42, height - 68, 570, height - 68)
            y_cursor = draw_table_header(height - 84)

        # Render Line Items for this page
        row_h = 28
        for idx_on_page, (line_no, item) in enumerate(page_lines):
            line_tot = round(item.invoiced_qty * item.invoiced_unit_price, 2)
            if idx_on_page % 2 == 1:
                c.setFillColor(row_alt)
                c.rect(42, y_cursor - row_h, 528, row_h, fill=1, stroke=0)

            c.setStrokeColor(colors.HexColor("#E2E8F0"))
            c.setLineWidth(0.5)
            c.line(42, y_cursor - row_h, 570, y_cursor - row_h)

            text_y = y_cursor - 18
            c.setFillColor(muted_ink)
            c.setFont("Helvetica-Bold", 8.5)
            c.drawString(col_line, text_y, f"{line_no:02d}")

            c.setFillColor(dark_ink)
            c.setFont("Courier-Bold", 8.5)
            c.drawString(col_sku, text_y, item.sku)

            c.setFont("Helvetica", 8)
            c.drawString(col_desc, text_y, item.description)

            qty_str = (
                f"{int(item.invoiced_qty)}"
                if float(item.invoiced_qty).is_integer()
                else f"{item.invoiced_qty:.2f}"
            )
            c.setFont("Helvetica", 8.5)
            c.drawRightString(col_qty, text_y, qty_str)
            c.drawRightString(col_unit, text_y, f"${item.invoiced_unit_price:,.2f}")
            c.setFont("Helvetica-Bold", 8.5)
            c.drawRightString(col_tot, text_y, f"${line_tot:,.2f}")

            y_cursor -= row_h

        # Continuation notice if not last page
        if p_idx < total_pages:
            c.setFillColor(muted_ink)
            c.setFont("Helvetica-Oblique", 8.5)
            c.drawRightString(
                570,
                y_cursor - 22,
                f"Continued on Page {p_idx + 1} of {total_pages} — See final page for Subtotal, Tax, and Total Due",
            )
        else:
            # Final page: Summary Box & Remittance Instructions
            summary_top = min(y_cursor - 26, 290)
            if summary_top < 175:
                summary_top = 195

            # Left Remittance box
            c.setFillColor(row_alt)
            c.setStrokeColor(border_col)
            c.setLineWidth(0.8)
            c.roundRect(42, summary_top - 108, 286, 108, 5, fill=1, stroke=1)
            c.setFillColor(accent)
            c.setFont("Helvetica-Bold", 8.5)
            c.drawString(52, summary_top - 18, "REMITTANCE & ERP COMPLIANCE NOTES")
            c.setFillColor(dark_ink)
            c.setFont("Helvetica", 8)
            c.drawString(52, summary_top - 36, spec.remittance_note)
            c.setFillColor(muted_ink)
            c.drawString(52, summary_top - 52, f"Authorized Approver: {spec.approver}")
            c.drawString(52, summary_top - 66, f"GL Account Target: {spec.gl_account}")
            c.drawString(52, summary_top - 80, "Please reference both Invoice # and PO # on payment.")
            c.drawString(52, summary_top - 94, "Disputes must be raised within 15 days of receipt.")

            # Right Totals box
            box_h = 112 if splits_out else 94
            c.setFillColor(row_alt)
            c.roundRect(344, summary_top - box_h, 226, box_h, 5, fill=1, stroke=1)

            ty = summary_top - 20
            c.setFillColor(muted_ink)
            c.setFont("Helvetica-Bold", 9)
            c.drawString(356, ty, "Subtotal:")
            c.setFillColor(dark_ink)
            c.setFont("Helvetica-Bold", 9.5)
            c.drawRightString(560, ty, f"${subtotal:,.2f}")
            ty -= 18

            if splits_out:
                for split_name, _rate, split_amt in splits_out:
                    c.setFillColor(muted_ink)
                    c.setFont("Helvetica", 8)
                    c.drawString(356, ty, f"{split_name}:")
                    c.setFillColor(dark_ink)
                    c.setFont("Helvetica", 8.5)
                    c.drawRightString(560, ty, f"${split_amt:,.2f}")
                    ty -= 15
                c.setFillColor(muted_ink)
                c.setFont("Helvetica-Bold", 8.5)
                c.drawString(356, ty, f"Total Tax ({spec.tax_rate * 100:.2f}%):")
                c.setFillColor(dark_ink)
                c.setFont("Helvetica-Bold", 9)
                c.drawRightString(560, ty, f"${tax_amount:,.2f}")
                ty -= 20
            else:
                tax_label = f"Sales Tax ({spec.tax_rate * 100:.2f}%):"
                c.setFillColor(muted_ink)
                c.setFont("Helvetica-Bold", 9)
                c.drawString(356, ty, tax_label)
                c.setFillColor(dark_ink)
                c.setFont("Helvetica-Bold", 9.5)
                c.drawRightString(560, ty, f"${tax_amount:,.2f}")
                ty -= 24

            # Highlighted Total Due Banner
            c.setFillColor(header_bg)
            c.roundRect(348, summary_top - box_h + 6, 218, 28, 4, fill=1, stroke=0)
            c.setFillColor(colors.white)
            c.setFont("Helvetica-Bold", 10.5)
            c.drawString(358, summary_top - box_h + 16, "TOTAL DUE:")
            c.drawRightString(556, summary_top - box_h + 16, f"${grand_total:,.2f}")

        draw_footer(p_idx)
        c.showPage()

    c.save()
    return buf.getvalue()


def render_pdf_page_png(pdf_bytes: bytes, page_num: int, scale: float = 2.0) -> bytes:
    """Render a 1-indexed PDF page to crisp PNG bytes via pypdfium2 (with Pillow fallback)."""
    if pdfium is not None:
        doc = pdfium.PdfDocument(pdf_bytes)
        try:
            if page_num < 1 or page_num > len(doc):
                raise ValueError(f"Page {page_num} out of range (1..{len(doc)})")
            page = doc[page_num - 1]
            bitmap = page.render(scale=scale)
            pil_image = bitmap.to_pil()
            out = io.BytesIO()
            pil_image.save(out, format="PNG", optimize=True)
            return out.getvalue()
        finally:
            doc.close()

    # Fallback Pillow renderer if pypdfium2 unavailable
    img = Image.new("RGB", (1224, 1584), (255, 255, 255))
    draw = ImageDraw.Draw(img)
    draw.rectangle([40, 40, 1184, 1544], outline=(203, 213, 225), width=2)
    draw.text((80, 100), f"DocFlow PDF Page {page_num}", fill=(15, 23, 42))
    out = io.BytesIO()
    img.save(out, format="PNG")
    return out.getvalue()


def ensure_sample_pdfs() -> dict[str, Path]:
    """Generate all 5 real multi-page vendor invoice PDFs on disk if missing."""
    settings.SAMPLE_DIR.mkdir(parents=True, exist_ok=True)
    paths: dict[str, Path] = {}
    for spec in SAMPLE_SPECS:
        pdf_path = settings.SAMPLE_DIR / spec.filename
        if not pdf_path.exists() or pdf_path.stat().st_size == 0:
            pdf_bytes = build_invoice_pdf_bytes(spec)
            pdf_path.write_bytes(pdf_bytes)
        paths[spec.sample_id] = pdf_path
    return paths


def list_sample_catalog() -> list[SampleInvoiceInfo]:
    """Return metadata for the 5 real multi-page sample PDFs."""
    ensure_sample_pdfs()
    items: list[SampleInvoiceInfo] = []
    for spec in SAMPLE_SPECS:
        _, _, _, total = _compute_spec_totals(spec)
        items.append(
            SampleInvoiceInfo(
                sample_id=spec.sample_id,
                filename=spec.filename,
                vendor_name=spec.vendor_name,
                invoice_number=spec.invoice_number,
                po_number=spec.po_number,
                page_count=len(spec.items_per_page),
                line_count=len(spec.lines),
                total_amount=total,
                currency=spec.currency,
                scenario_badge=spec.scenario_badge,
                scenario_type=spec.scenario_type,  # type: ignore[arg-type]
                description=spec.description,
            )
        )
    return items


def get_sample_spec(sample_id: str) -> SampleInvoiceSpec | None:
    for spec in SAMPLE_SPECS:
        if spec.sample_id == sample_id:
            return spec
    return None


def build_seed_purchase_orders() -> dict[str, PurchaseOrder]:
    """Build deterministic Purchase Order + Goods Receipt database for 3-way matching."""
    pos: dict[str, PurchaseOrder] = {}
    for spec in SAMPLE_SPECS:
        po_lines: list[POLineItem] = []
        for l in spec.lines:
            qty = l.expected_po_qty
            unit_price = l.expected_po_unit_price
            po_lines.append(
                POLineItem(
                    sku=l.sku,
                    description=l.description,
                    ordered_qty=qty,
                    received_qty=qty,
                    unit_price=unit_price,
                    line_total=round(qty * unit_price, 2),
                )
            )
        subtotal = round(sum(pl.line_total for pl in po_lines), 2)
        if spec.tax_splits:
            tax_amount = round(
                sum(round(subtotal * rate, 2) for _, rate in spec.tax_splits), 2
            )
        else:
            tax_amount = round(subtotal * spec.tax_rate, 2)
        total_amount = round(subtotal + tax_amount, 2)

        pos[spec.po_number] = PurchaseOrder(
            po_number=spec.po_number,
            gr_number=spec.gr_number,
            vendor_name=spec.vendor_name,
            department=spec.department,
            cost_center=spec.cost_center,
            gl_account=spec.gl_account,
            approver=spec.approver,
            currency=spec.currency,
            tax_rate=spec.tax_rate,
            subtotal=subtotal,
            tax_amount=tax_amount,
            total_amount=total_amount,
            lines=po_lines,
        )
    return pos


def get_sample_ground_truth(spec: SampleInvoiceSpec) -> dict[str, Any]:
    """Return ground-truth expected extraction fields for benchmark verification."""
    subtotal, tax_amount, splits_out, total = _compute_spec_totals(spec)
    return {
        "vendor_name": spec.vendor_name,
        "vendor_tax_id": spec.vendor_tax_id,
        "invoice_number": spec.invoice_number,
        "po_number": spec.po_number,
        "invoice_date": spec.invoice_date,
        "due_date": spec.due_date,
        "payment_terms": spec.payment_terms,
        "currency": spec.currency,
        "subtotal": subtotal,
        "tax_rate": spec.tax_rate,
        "tax_amount": tax_amount,
        "total_amount": total,
        "tax_splits": splits_out,
        "lines": [
            {
                "line_number": idx + 1,
                "sku": l.sku,
                "description": l.description,
                "quantity": l.invoiced_qty,
                "unit_price": l.invoiced_unit_price,
                "line_total": round(l.invoiced_qty * l.invoiced_unit_price, 2),
            }
            for idx, l in enumerate(spec.lines)
        ],
    }
