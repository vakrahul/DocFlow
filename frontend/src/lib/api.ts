import type {
  BenchmarkReport,
  ERPLedgerEntry,
  HealthStatus,
  InvoiceRecord,
  PurchaseOrder,
  SampleInvoiceInfo,
} from "./types";

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://127.0.0.1:8003";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    cache: "no-store",
  });
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const payload = await res.json();
      if (payload?.detail) {
        detail =
          typeof payload.detail === "string"
            ? payload.detail
            : JSON.stringify(payload.detail);
      }
    } catch {
      // ignore json parse failure
    }
    throw new Error(detail);
  }
  return (await res.json()) as T;
}

export function getPageImageUrl(invoiceId: string, pageNum: number): string {
  return `${API_BASE}/api/invoices/${encodeURIComponent(invoiceId)}/page/${pageNum}`;
}

export function getInvoicePdfUrl(invoiceId: string): string {
  return `${API_BASE}/api/invoices/${encodeURIComponent(invoiceId)}/pdf`;
}

export const api = {
  getHealth: () => request<HealthStatus>("/api/health"),
  getSamples: () => request<SampleInvoiceInfo[]>("/api/samples"),
  listInvoices: () => request<InvoiceRecord[]>("/api/invoices"),
  getInvoice: (id: string) =>
    request<InvoiceRecord>(`/api/invoices/${encodeURIComponent(id)}`),
  processSample: (sampleId: string) =>
    request<InvoiceRecord>(
      `/api/invoices/process-sample/${encodeURIComponent(sampleId)}`,
      { method: "POST" }
    ),
  uploadPdf: async (file: File): Promise<InvoiceRecord> => {
    const form = new FormData();
    form.append("file", file);
    return request<InvoiceRecord>("/api/invoices/upload", {
      method: "POST",
      body: form,
    });
  },
  updateLines: (
    invoiceId: string,
    lines: { line_number: number; quantity: number; unit_price: number }[],
    reason: string
  ) =>
    request<InvoiceRecord>(
      `/api/invoices/${encodeURIComponent(invoiceId)}/lines`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lines, reason }),
      }
    ),
  pushErp: (invoiceId: string) =>
    request<InvoiceRecord>(
      `/api/invoices/${encodeURIComponent(invoiceId)}/push-erp`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force_override: false }),
      }
    ),
  getPurchaseOrders: () => request<PurchaseOrder[]>("/api/purchase-orders"),
  getErpLedger: () => request<ERPLedgerEntry[]>("/api/erp-ledger"),
  runBenchmark: () =>
    request<BenchmarkReport>("/api/benchmark/run", { method: "POST" }),
  getLatestBenchmark: () =>
    request<BenchmarkReport | null>("/api/benchmark/latest"),
};
