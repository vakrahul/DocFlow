export type ValidationGate = "VERIFIED_READY" | "NEEDS_REVIEW" | "BLOCKED";

export type LineStatus =
  | "MATCHED"
  | "PRICE_VARIANCE"
  | "QTY_VARIANCE"
  | "QTY_AND_PRICE_VARIANCE"
  | "UNKNOWN_SKU";

export type InvoiceStatus =
  | "EXTRACTED"
  | "VERIFIED_READY"
  | "NEEDS_REVIEW"
  | "BLOCKED"
  | "POSTED_TO_ERP";

export interface BoundingBox {
  id: string;
  field: string;
  label: string;
  value: string;
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
  confidence: number;
  category: "vendor" | "header" | "line_item" | "total" | "po_ref";
}

export interface TaxComponent {
  name: string;
  rate: number;
  amount: number;
}

export interface LineItem {
  line_number: number;
  sku: string;
  description: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  page_number: number;
  confidence: number;
}

export interface ExtractedInvoice {
  vendor_name: string;
  vendor_address: string;
  vendor_tax_id: string;
  invoice_number: string;
  po_number: string;
  invoice_date: string;
  due_date: string;
  payment_terms: string;
  currency: string;
  line_items: LineItem[];
  subtotal: number;
  tax_rate: number;
  tax_amount: number;
  tax_breakdown: TaxComponent[];
  total_amount: number;
  field_confidences: Record<string, number>;
  bounding_boxes: BoundingBox[];
  page_count: number;
  extraction_engine: string;
  extraction_time_ms: number;
  pdf_sha256: string;
  redis_cache_hit: boolean;
  raw_text_preview: string;
}

export interface LineValidationResult {
  line_number: number;
  sku: string;
  description: string;
  invoiced_qty: number;
  po_qty: number | null;
  gr_qty: number | null;
  invoiced_unit_price: number;
  po_unit_price: number | null;
  invoiced_line_total: number;
  po_line_total: number | null;
  variance_amount: number;
  status: LineStatus;
  message: string;
}

export interface POValidationSummary {
  po_found: boolean;
  po_number: string;
  gr_number: string | null;
  vendor_match: boolean;
  math_verified: boolean;
  gate: ValidationGate;
  matched_lines: number;
  total_lines: number;
  subtotal_variance: number;
  tax_variance: number;
  total_variance: number;
  expected_total: number;
  invoiced_total: number;
  warnings: string[];
  line_results: LineValidationResult[];
}

export interface ERPHttpAudit {
  method: string;
  url: string;
  request_headers: Record<string, string>;
  request_body: Record<string, unknown>;
  status_code: number;
  response_headers: Record<string, string>;
  response_body: Record<string, unknown>;
  duration_ms: number;
  timestamp: string;
}

export interface ERPLedgerEntry {
  journal_entry_id: string;
  vendor_bill_id: string;
  invoice_id: string;
  invoice_number: string;
  po_number: string;
  vendor_name: string;
  currency: string;
  subtotal: number;
  tax_amount: number;
  total_amount: number;
  gl_account: string;
  cost_center: string;
  status: string;
  idempotency_key: string;
  posted_at: string;
  erp_system: string;
}

export interface EditAuditEntry {
  timestamp: string;
  line_number: number;
  sku: string;
  field: string;
  old_value: number;
  new_value: number;
  reason: string;
}

export interface InvoiceRecord {
  id: string;
  filename: string;
  sample_id: string | null;
  uploaded_at: string;
  status: InvoiceStatus;
  extracted: ExtractedInvoice;
  validation: POValidationSummary;
  erp_entry: ERPLedgerEntry | null;
  erp_audit: ERPHttpAudit | null;
  edit_history: EditAuditEntry[];
}

export interface SampleInvoiceInfo {
  sample_id: string;
  filename: string;
  vendor_name: string;
  invoice_number: string;
  po_number: string;
  page_count: number;
  line_count: number;
  total_amount: number;
  currency: string;
  scenario_badge: string;
  scenario_type: "clean" | "price_variance" | "qty_variance" | "complex_tax";
  description: string;
}

export interface POLineItem {
  sku: string;
  description: string;
  ordered_qty: number;
  received_qty: number;
  unit_price: number;
  line_total: number;
}

export interface PurchaseOrder {
  po_number: string;
  gr_number: string;
  vendor_name: string;
  department: string;
  cost_center: string;
  gl_account: string;
  approver: string;
  currency: string;
  tax_rate: number;
  subtotal: number;
  tax_amount: number;
  total_amount: number;
  lines: POLineItem[];
}

export interface HealthStatus {
  status: string;
  service: string;
  port: number;
  vision_provider: string;
  vision_engine: string;
  simulation_mode: string;
  erp_target: string;
  erp_url: string;
  using_mock_erp: boolean;
  cache: {
    backend: string;
    redis_connected: boolean;
    ttl_seconds: number;
    hits: number;
    misses: number;
    keys_stored: number;
  };
  metrics: {
    invoices_processed: number;
    po_match_rate_pct: number;
    erp_entries_posted: number;
    benchmark_accuracy_pct: number;
  };
}

export interface BenchmarkCategoryResult {
  category: string;
  matched_fields: number;
  total_fields: number;
  accuracy_pct: number;
}

export interface BenchmarkDocResult {
  document_name: string;
  pages: number;
  doc_type: "production_sample" | "stress_edge_case";
  matched_fields: number;
  total_fields: number;
  accuracy_pct: number;
  extraction_time_ms: number;
  notes: string;
}

export interface BenchmarkReport {
  run_at: string;
  engine: string;
  documents_evaluated: number;
  total_pages_parsed: number;
  total_fields_evaluated: number;
  total_fields_matched: number;
  overall_accuracy_pct: number;
  avg_latency_ms: number;
  categories: BenchmarkCategoryResult[];
  documents: BenchmarkDocResult[];
}
