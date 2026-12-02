"""Pydantic v2 domain models for DocFlow."""

from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, Field


class BoundingBox(BaseModel):
    id: str
    field: str
    label: str
    value: str
    page: int = Field(ge=1)
    x: float = Field(ge=0.0, le=1.0)
    y: float = Field(ge=0.0, le=1.0)
    w: float = Field(ge=0.0, le=1.0)
    h: float = Field(ge=0.0, le=1.0)
    confidence: float = Field(ge=0.0, le=1.0)
    category: Literal["vendor", "header", "line_item", "total", "po_ref"] = "header"


class TaxComponent(BaseModel):
    name: str
    rate: float
    amount: float


class LineItem(BaseModel):
    line_number: int
    sku: str
    description: str
    quantity: float
    unit_price: float
    line_total: float
    page_number: int = 1
    confidence: float = 0.985


class ExtractedInvoice(BaseModel):
    vendor_name: str
    vendor_address: str = ""
    vendor_tax_id: str = ""
    invoice_number: str
    po_number: str
    invoice_date: str
    due_date: str
    payment_terms: str = "NET 30"
    currency: str = "USD"
    line_items: list[LineItem] = Field(default_factory=list)
    subtotal: float
    tax_rate: float = 0.0
    tax_amount: float = 0.0
    tax_breakdown: list[TaxComponent] = Field(default_factory=list)
    total_amount: float
    field_confidences: dict[str, float] = Field(default_factory=dict)
    bounding_boxes: list[BoundingBox] = Field(default_factory=list)
    page_count: int = 1
    extraction_engine: str = "PyPDF Layout-Aware Vision Engine"
    extraction_time_ms: float = 0.0
    pdf_sha256: str = ""
    redis_cache_hit: bool = False
    raw_text_preview: str = ""


class POLineItem(BaseModel):
    sku: str
    description: str
    ordered_qty: float
    received_qty: float
    unit_price: float
    line_total: float


class PurchaseOrder(BaseModel):
    po_number: str
    gr_number: str
    vendor_name: str
    department: str
    cost_center: str
    gl_account: str
    approver: str
    currency: str = "USD"
    tax_rate: float = 0.0
    subtotal: float
    tax_amount: float
    total_amount: float
    lines: list[POLineItem]


LineStatus = Literal[
    "MATCHED",
    "PRICE_VARIANCE",
    "QTY_VARIANCE",
    "QTY_AND_PRICE_VARIANCE",
    "UNKNOWN_SKU",
]

ValidationGate = Literal["VERIFIED_READY", "NEEDS_REVIEW", "BLOCKED"]


class LineValidationResult(BaseModel):
    line_number: int
    sku: str
    description: str
    invoiced_qty: float
    po_qty: float | None = None
    gr_qty: float | None = None
    invoiced_unit_price: float
    po_unit_price: float | None = None
    invoiced_line_total: float
    po_line_total: float | None = None
    variance_amount: float = 0.0
    status: LineStatus
    message: str


class POValidationSummary(BaseModel):
    po_found: bool
    po_number: str
    gr_number: str | None = None
    vendor_match: bool
    math_verified: bool
    gate: ValidationGate
    matched_lines: int
    total_lines: int
    subtotal_variance: float
    tax_variance: float
    total_variance: float
    expected_total: float
    invoiced_total: float
    warnings: list[str] = Field(default_factory=list)
    line_results: list[LineValidationResult] = Field(default_factory=list)


class ERPHttpAudit(BaseModel):
    method: str = "POST"
    url: str
    request_headers: dict[str, str]
    request_body: dict[str, Any]
    status_code: int
    response_headers: dict[str, str]
    response_body: dict[str, Any]
    duration_ms: float
    timestamp: str


class ERPLedgerEntry(BaseModel):
    journal_entry_id: str
    vendor_bill_id: str
    invoice_id: str
    invoice_number: str
    po_number: str
    vendor_name: str
    currency: str
    subtotal: float
    tax_amount: float
    total_amount: float
    gl_account: str
    cost_center: str
    status: str = "POSTED"
    idempotency_key: str
    posted_at: str
    erp_system: str


class EditAuditEntry(BaseModel):
    timestamp: str
    line_number: int
    sku: str
    field: str
    old_value: float
    new_value: float
    reason: str


class InvoiceRecord(BaseModel):
    id: str
    filename: str
    sample_id: str | None = None
    uploaded_at: str
    status: Literal[
        "EXTRACTED", "VERIFIED_READY", "NEEDS_REVIEW", "BLOCKED", "POSTED_TO_ERP"
    ]
    extracted: ExtractedInvoice
    validation: POValidationSummary
    erp_entry: ERPLedgerEntry | None = None
    erp_audit: ERPHttpAudit | None = None
    edit_history: list[EditAuditEntry] = Field(default_factory=list)


class LineEditItem(BaseModel):
    line_number: int
    quantity: float = Field(gt=0)
    unit_price: float = Field(ge=0)


class UpdateLinesRequest(BaseModel):
    lines: list[LineEditItem]
    reason: str = "AP analyst reconciliation against Purchase Order"


class PushERPRequest(BaseModel):
    force_override: bool = False
    override_reason: str | None = None


class SampleInvoiceInfo(BaseModel):
    sample_id: str
    filename: str
    vendor_name: str
    invoice_number: str
    po_number: str
    page_count: int
    line_count: int
    total_amount: float
    currency: str = "USD"
    scenario_badge: str
    scenario_type: Literal["clean", "price_variance", "qty_variance", "complex_tax"]
    description: str


class BenchmarkCategoryResult(BaseModel):
    category: str
    matched_fields: int
    total_fields: int
    accuracy_pct: float


class BenchmarkDocResult(BaseModel):
    document_name: str
    pages: int
    doc_type: Literal["production_sample", "stress_edge_case"]
    matched_fields: int
    total_fields: int
    accuracy_pct: float
    extraction_time_ms: float
    notes: str


class BenchmarkReport(BaseModel):
    run_at: str
    engine: str
    documents_evaluated: int
    total_pages_parsed: int
    total_fields_evaluated: int
    total_fields_matched: int
    overall_accuracy_pct: float
    avg_latency_ms: float
    categories: list[BenchmarkCategoryResult]
    documents: list[BenchmarkDocResult]
