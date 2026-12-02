"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Edit3,
  History,
  Loader2,
  Send,
  ShieldAlert,
  Sparkles,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import type { InvoiceRecord, LineValidationResult } from "@/lib/types";

interface ExtractionValidationTabProps {
  invoice: InvoiceRecord;
  selectedField: string | null;
  savingEdit: boolean;
  pushingErp: boolean;
  onSelectFieldOnPage: (field: string, page: number) => void;
  onUpdateLine: (
    lineNumber: number,
    quantity: number,
    unitPrice: number,
    reason: string
  ) => Promise<void>;
  onPushErp: () => Promise<void>;
  onOpenErpTab: () => void;
}

function fmtMoney(val: number | null | undefined): string {
  if (val === null || val === undefined) return "—";
  return `$${val.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function MatchRing({
  matched,
  total,
  gate,
  isPosted,
}: {
  matched: number;
  total: number;
  gate: InvoiceRecord["validation"]["gate"];
  isPosted: boolean;
}) {
  const ratio = total > 0 ? matched / total : 0;
  const r = 18;
  const circ = 2 * Math.PI * r;
  const dash = circ * ratio;
  const stroke = isPosted
    ? "#22d3ee"
    : gate === "VERIFIED_READY"
    ? "#34d399"
    : gate === "NEEDS_REVIEW"
    ? "#fbbf24"
    : "#f43f5e";

  return (
    <div className="relative flex h-12 w-12 shrink-0 items-center justify-center">
      <svg className="h-12 w-12 -rotate-90" viewBox="0 0 44 44">
        <circle
          cx="22"
          cy="22"
          r={r}
          fill="none"
          stroke="rgba(148,163,184,0.16)"
          strokeWidth="3.5"
        />
        <circle
          cx="22"
          cy="22"
          r={r}
          fill="none"
          stroke={stroke}
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circ}`}
          className="transition-all duration-500"
        />
      </svg>
      <span className="absolute font-mono text-[10px] font-bold tabular-nums text-slate-100">
        {matched}/{total}
      </span>
    </div>
  );
}

function ConfidenceBar({ score }: { score: number }) {
  const pct = Math.min(100, Math.max(0, score * 100));
  const color =
    pct >= 98
      ? "bg-emerald-400"
      : pct >= 94
      ? "bg-cyan-400"
      : "bg-amber-400";
  return (
    <div className="flex items-center gap-1.5">
      <div className="h-1 w-10 overflow-hidden rounded-full bg-slate-800">
        <div
          className={`h-full rounded-full ${color}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="font-mono text-[10px] tabular-nums text-slate-400">
        {pct.toFixed(1)}%
      </span>
    </div>
  );
}

function LineStatusPill({ status }: { status: LineValidationResult["status"] }) {
  switch (status) {
    case "MATCHED":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[9px] font-semibold text-emerald-300">
          <Check className="h-2.5 w-2.5" />
          MATCH
        </span>
      );
    case "PRICE_VARIANCE":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-mono text-[9px] font-semibold text-amber-300">
          <AlertTriangle className="h-2.5 w-2.5" />
          PRICE Δ
        </span>
      );
    case "QTY_VARIANCE":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 font-mono text-[9px] font-semibold text-rose-300">
          <AlertTriangle className="h-2.5 w-2.5" />
          QTY +
        </span>
      );
    case "QTY_AND_PRICE_VARIANCE":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 font-mono text-[9px] font-semibold text-rose-300">
          <AlertTriangle className="h-2.5 w-2.5" />
          QTY+PRICE
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/45 bg-rose-500/20 px-2 py-0.5 font-mono text-[9px] font-semibold text-rose-200">
          <ShieldAlert className="h-2.5 w-2.5" />
          NO SKU
        </span>
      );
  }
}

export function ExtractionValidationTab({
  invoice,
  selectedField,
  savingEdit,
  pushingErp,
  onSelectFieldOnPage,
  onUpdateLine,
  onPushErp,
  onOpenErpTab,
}: ExtractionValidationTabProps) {
  const [editingLine, setEditingLine] = useState<number | null>(null);
  const [editQty, setEditQty] = useState<string>("");
  const [editPrice, setEditPrice] = useState<string>("");

  const { extracted, validation } = invoice;
  const isPosted = invoice.status === "POSTED_TO_ERP";
  const isReady = validation.gate === "VERIFIED_READY";

  const linePageMap: Record<number, number> = {};
  for (const li of extracted.line_items) {
    linePageMap[li.line_number] = li.page_number;
  }

  const startEdit = (lr: LineValidationResult) => {
    setEditingLine(lr.line_number);
    setEditQty(String(lr.invoiced_qty));
    setEditPrice(String(lr.invoiced_unit_price));
  };

  const commitEdit = async (lineNumber: number) => {
    const q = Number(editQty);
    const p = Number(editPrice);
    if (!Number.isFinite(q) || q <= 0 || !Number.isFinite(p) || p < 0) return;
    await onUpdateLine(
      lineNumber,
      q,
      p,
      "Inline AP analyst reconciliation against Purchase Order"
    );
    setEditingLine(null);
  };

  const quickAlignToPo = async (lr: LineValidationResult) => {
    if (lr.po_qty === null || lr.po_unit_price === null) return;
    await onUpdateLine(
      lr.line_number,
      lr.po_qty,
      lr.po_unit_price,
      `1-click alignment of ${lr.sku} to ${validation.po_number} contracted rate & qty`
    );
    setEditingLine(null);
  };

  const headerFields = [
    {
      field: "vendor_name",
      label: "Vendor",
      value: extracted.vendor_name,
      conf: extracted.field_confidences.vendor_name ?? 0.992,
    },
    {
      field: "invoice_number",
      label: "Invoice #",
      value: extracted.invoice_number,
      conf: extracted.field_confidences.invoice_number ?? 0.996,
    },
    {
      field: "po_number",
      label: "Purchase Order",
      value: extracted.po_number || "Missing",
      conf: extracted.field_confidences.po_number ?? 0.994,
    },
    {
      field: "vendor_tax_id",
      label: "Tax ID / EIN",
      value: extracted.vendor_tax_id || "—",
      conf: extracted.field_confidences.vendor_tax_id ?? 0.986,
    },
    {
      field: "invoice_date",
      label: "Invoice Date",
      value: extracted.invoice_date || "—",
      conf: extracted.field_confidences.invoice_date ?? 0.988,
    },
    {
      field: "due_date",
      label: "Due Date",
      value: `${extracted.due_date || "—"} • ${extracted.payment_terms}`,
      conf: extracted.field_confidences.due_date ?? 0.985,
    },
  ];

  return (
    <div className="flex flex-col gap-3.5">
      {/* Executive 3-Way Verification Hero Banner */}
      <div
        className={`rounded-2xl border p-3.5 shadow-sm ${
          isPosted
            ? "border-cyan-500/35 bg-gradient-to-r from-cyan-950/40 via-[#0E1624] to-[#0B111C]"
            : isReady
            ? "border-emerald-500/30 bg-gradient-to-r from-emerald-950/35 via-[#0D1622] to-[#0B111C]"
            : validation.gate === "NEEDS_REVIEW"
            ? "border-amber-500/35 bg-gradient-to-r from-amber-950/35 via-[#161314] to-[#0C1018]"
            : "border-rose-500/40 bg-gradient-to-r from-rose-950/35 via-[#181016] to-[#0C1018]"
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <MatchRing
              matched={validation.matched_lines}
              total={validation.total_lines}
              gate={validation.gate}
              isPosted={isPosted}
            />

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold tracking-tight text-white">
                  {isPosted
                    ? `Posted to ERP • ${invoice.erp_entry?.journal_entry_id}`
                    : isReady
                    ? "3-Way PO Validation Passed"
                    : validation.gate === "NEEDS_REVIEW"
                    ? "PO Discrepancy Flagged"
                    : "Validation Blocked"}
                </h3>
                {validation.gr_number && (
                  <span className="rounded-full border border-slate-700/80 bg-slate-900/90 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                    {validation.po_number} ↔ {validation.gr_number}
                  </span>
                )}
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[10px] text-slate-400">
                <span className="truncate">{extracted.extraction_engine}</span>
                <span>•</span>
                <span className="tabular-nums">
                  {extracted.extraction_time_ms.toFixed(1)} ms
                </span>
                {extracted.redis_cache_hit && (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-amber-300">
                    <Zap className="h-2.5 w-2.5" />
                    Redis Hit
                  </span>
                )}
              </div>
            </div>
          </div>

          {isPosted && (
            <button
              type="button"
              onClick={onOpenErpTab}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/25"
            >
              <span>REST Receipt</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {validation.warnings.length > 0 && !isPosted && (
          <div className="mt-3 space-y-1 rounded-xl border border-amber-500/20 bg-black/25 px-3 py-2">
            {validation.warnings.map((w, idx) => (
              <div
                key={idx}
                className="flex items-start gap-2 text-[11px] leading-relaxed text-amber-200/95"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Extracted Header Metadata Grid */}
      <div className="surface-card rounded-2xl p-3">
        <div className="mb-2.5 flex items-center justify-between px-0.5">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
            <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-300">
              Extracted Document Header
            </span>
          </div>
          <span className="font-mono text-[10px] text-slate-500">
            sha256:{extracted.pdf_sha256.slice(0, 10)}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {headerFields.map((hf) => {
            const active = selectedField === hf.field;
            return (
              <button
                key={hf.field}
                type="button"
                onClick={() => onSelectFieldOnPage(hf.field, 1)}
                className={`rounded-xl border px-2.5 py-2 text-left transition ${
                  active
                    ? "border-cyan-400/65 bg-cyan-950/35"
                    : "border-slate-800/80 bg-[#0A0E16]/85 hover:border-slate-700"
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[9px] font-medium uppercase tracking-wider text-slate-500">
                    {hf.label}
                  </span>
                  <ConfidenceBar score={hf.conf} />
                </div>
                <div
                  className="mt-1 truncate font-mono text-[11px] font-medium text-slate-100"
                  title={hf.value}
                >
                  {hf.value}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3-Way Line-Item Reconciliation Ledger */}
      <div className="surface-card rounded-2xl p-3">
        <div className="mb-2.5 flex items-center justify-between px-0.5">
          <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-300">
            3-Way Line-Item Reconciliation
          </span>
          <span className="font-mono text-[10px] tabular-nums text-slate-400">
            {extracted.line_items.length} lines • {extracted.page_count} pages
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800/90 text-[9px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2 pr-2">Ln</th>
                <th className="py-2 pr-2">SKU &amp; Item</th>
                <th className="py-2 pr-2 text-right">Qty</th>
                <th className="py-2 pr-2 text-right">Unit Price</th>
                <th className="py-2 pr-2 text-right">Total / Δ</th>
                <th className="py-2 pr-2">Gate</th>
                {!isPosted && <th className="py-2 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/55">
              {validation.line_results.map((lr) => {
                const fieldKey = `line_${lr.line_number}`;
                const isSelected = selectedField === fieldKey;
                const isEditing = editingLine === lr.line_number;
                const linePage = linePageMap[lr.line_number] ?? 1;
                const isFlagged = lr.status !== "MATCHED";

                return (
                  <tr
                    key={lr.line_number}
                    onClick={() => onSelectFieldOnPage(fieldKey, linePage)}
                    className={`cursor-pointer transition ${
                      isSelected
                        ? "bg-cyan-500/12"
                        : isFlagged
                        ? "bg-amber-500/[0.06] hover:bg-amber-500/[0.11]"
                        : "hover:bg-slate-800/35"
                    }`}
                  >
                    <td className="py-2.5 pr-2 align-top font-mono text-[10px] tabular-nums text-slate-400">
                      <div>{String(lr.line_number).padStart(2, "0")}</div>
                      <div className="text-[9px] text-slate-600">p{linePage}</div>
                    </td>

                    <td className="max-w-[190px] py-2.5 pr-2 align-top">
                      <div className="font-mono text-[11px] font-semibold text-cyan-300">
                        {lr.sku}
                      </div>
                      <div
                        className="truncate text-[11px] text-slate-300"
                        title={lr.description}
                      >
                        {lr.description}
                      </div>
                      {isFlagged && (
                        <div className="mt-0.5 text-[10px] text-amber-300/90">
                          {lr.message}
                        </div>
                      )}
                    </td>

                    <td
                      className="py-2.5 pr-2 text-right align-top font-mono text-[11px] tabular-nums"
                      onClick={(e) => isEditing && e.stopPropagation()}
                    >
                      {isEditing ? (
                        <input
                          type="number"
                          step="1"
                          min="0.01"
                          value={editQty}
                          onChange={(e) => setEditQty(e.target.value)}
                          className="w-14 rounded-md border border-cyan-500/70 bg-slate-950 px-1.5 py-0.5 text-right font-mono text-xs text-white focus:outline-none"
                        />
                      ) : (
                        <>
                          <div
                            className={
                              lr.status === "QTY_VARIANCE" ||
                              lr.status === "QTY_AND_PRICE_VARIANCE"
                                ? "font-bold text-rose-300"
                                : "text-slate-100"
                            }
                          >
                            {lr.invoiced_qty}
                          </div>
                          {lr.po_qty !== null && lr.po_qty !== lr.invoiced_qty && (
                            <div className="text-[9px] text-emerald-300/80">
                              PO {lr.po_qty}
                            </div>
                          )}
                        </>
                      )}
                    </td>

                    <td
                      className="py-2.5 pr-2 text-right align-top font-mono text-[11px] tabular-nums"
                      onClick={(e) => isEditing && e.stopPropagation()}
                    >
                      {isEditing ? (
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={editPrice}
                          onChange={(e) => setEditPrice(e.target.value)}
                          className="w-20 rounded-md border border-cyan-500/70 bg-slate-950 px-1.5 py-0.5 text-right font-mono text-xs text-white focus:outline-none"
                        />
                      ) : (
                        <>
                          <div
                            className={
                              lr.status === "PRICE_VARIANCE" ||
                              lr.status === "QTY_AND_PRICE_VARIANCE"
                                ? "font-bold text-amber-300"
                                : "text-slate-100"
                            }
                          >
                            {fmtMoney(lr.invoiced_unit_price)}
                          </div>
                          {lr.po_unit_price !== null &&
                            Math.abs(lr.po_unit_price - lr.invoiced_unit_price) > 0.01 && (
                              <div className="text-[9px] text-emerald-300/80">
                                PO {fmtMoney(lr.po_unit_price)}
                              </div>
                            )}
                        </>
                      )}
                    </td>

                    <td className="py-2.5 pr-2 text-right align-top font-mono text-[11px] tabular-nums">
                      <div className="font-medium text-slate-100">
                        {fmtMoney(lr.invoiced_line_total)}
                      </div>
                      {Math.abs(lr.variance_amount) > 0.01 ? (
                        <div className="text-[9px] font-semibold text-amber-300">
                          {lr.variance_amount > 0 ? "+" : ""}
                          {fmtMoney(lr.variance_amount)}
                        </div>
                      ) : (
                        <div className="text-[9px] text-emerald-400/70">
                          $0.00 Δ
                        </div>
                      )}
                    </td>

                    <td className="py-2.5 pr-2 align-top">
                      <LineStatusPill status={lr.status} />
                    </td>

                    {!isPosted && (
                      <td
                        className="py-2.5 text-right align-top"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={savingEdit}
                              onClick={() => commitEdit(lr.line_number)}
                              className="rounded-md bg-emerald-500/20 p-1 text-emerald-300 hover:bg-emerald-500/35"
                              title="Save changes"
                            >
                              {savingEdit ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Check className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingLine(null)}
                              className="rounded-md bg-slate-800 p-1 text-slate-400 hover:text-white"
                              title="Cancel"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            {isFlagged &&
                              lr.po_qty !== null &&
                              lr.po_unit_price !== null && (
                                <button
                                  type="button"
                                  disabled={savingEdit}
                                  onClick={() => quickAlignToPo(lr)}
                                  className="inline-flex items-center gap-1 rounded-md border border-amber-400/45 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-200 transition hover:bg-amber-500/30"
                                  title="Reconcile directly to PO contracted values"
                                >
                                  <Wrench className="h-2.5 w-2.5" />
                                  Match PO
                                </button>
                              )}
                            <button
                              type="button"
                              onClick={() => startEdit(lr)}
                              className="rounded-md border border-slate-800 bg-[#0D131F] p-1 text-slate-400 transition hover:border-cyan-500/45 hover:text-cyan-300"
                              title="Edit line inline"
                            >
                              <Edit3 className="h-3 w-3" />
                            </button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Financial Totals & Tax Split Summary */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="surface-card rounded-2xl p-3">
          <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
            Invoice Accounting Totals
          </div>
          <div className="space-y-1.5 font-mono text-xs tabular-nums">
            <div className="flex justify-between text-slate-300">
              <span>Subtotal</span>
              <span>{fmtMoney(extracted.subtotal)}</span>
            </div>
            {extracted.tax_breakdown.length > 0 ? (
              extracted.tax_breakdown.map((tb, idx) => (
                <div
                  key={idx}
                  className="flex justify-between text-[11px] text-violet-300/90"
                >
                  <span>{tb.name}</span>
                  <span>{fmtMoney(tb.amount)}</span>
                </div>
              ))
            ) : (
              <div className="flex justify-between text-slate-400">
                <span>Tax ({(extracted.tax_rate * 100).toFixed(2)}%)</span>
                <span>{fmtMoney(extracted.tax_amount)}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-slate-800/90 pt-2 text-sm font-semibold text-white">
              <span>Total ({extracted.currency})</span>
              <span className="text-cyan-300">
                {fmtMoney(extracted.total_amount)}
              </span>
            </div>
          </div>
        </div>

        <div className="surface-card rounded-2xl p-3">
          <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
            Purchase Order Variance Ledger
          </div>
          <div className="space-y-1.5 font-mono text-xs tabular-nums">
            <div className="flex justify-between text-slate-400">
              <span>PO Authorized Total</span>
              <span className="text-slate-200">
                {validation.po_found ? fmtMoney(validation.expected_total) : "—"}
              </span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>Subtotal Delta</span>
              <span
                className={
                  Math.abs(validation.subtotal_variance) > 0.01
                    ? "text-amber-300"
                    : "text-emerald-300"
                }
              >
                {validation.subtotal_variance > 0 ? "+" : ""}
                {fmtMoney(validation.subtotal_variance)}
              </span>
            </div>
            <div className="flex justify-between border-t border-slate-800/90 pt-2 text-sm font-semibold">
              <span className="text-slate-200">Net Variance</span>
              <span
                className={
                  Math.abs(validation.total_variance) > 0.01
                    ? "text-amber-300"
                    : "text-emerald-400"
                }
              >
                {validation.total_variance > 0 ? "+" : ""}
                {fmtMoney(validation.total_variance)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Reconciliation Edit Audit Trail */}
      {invoice.edit_history.length > 0 && (
        <div className="surface-card rounded-2xl p-3">
          <div className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-300">
            <History className="h-3.5 w-3.5 text-amber-400" />
            <span>Reconciliation Audit Log ({invoice.edit_history.length})</span>
          </div>
          <div className="space-y-1">
            {invoice.edit_history.map((ed, i) => (
              <div
                key={i}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#090D15] px-2.5 py-1.5 font-mono text-[11px] tabular-nums text-slate-300"
              >
                <span>
                  Ln {ed.line_number} ({ed.sku}) • {ed.field}:{" "}
                  <span className="text-rose-300 line-through">
                    {ed.old_value}
                  </span>{" "}
                  → <span className="text-emerald-300">{ed.new_value}</span>
                </span>
                <span className="font-sans text-[10px] text-slate-500">
                  {ed.reason}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tactile Sticky ERP Push CTA Bar */}
      <div className="sticky bottom-0 z-10 rounded-2xl border border-slate-800/90 bg-[#080C13]/95 p-3 shadow-[0_-12px_28px_rgba(0,0,0,0.6)] backdrop-blur-xl">
        {isPosted ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-cyan-200">
              <CheckCircle2 className="h-4 w-4 text-cyan-400" />
              <span>
                Committed to ERP as{" "}
                <strong className="font-mono text-white">
                  {invoice.erp_entry?.journal_entry_id}
                </strong>{" "}
                <span className="font-mono text-emerald-300">
                  (HTTP {invoice.erp_audit?.status_code ?? 201})
                </span>
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenErpTab}
              className="rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/25"
            >
              Inspect REST Audit →
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={!isReady || pushingErp}
            onClick={onPushErp}
            className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold tracking-tight transition-all ${
              isReady
                ? "bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400 text-slate-950 shadow-emeraldGlow hover:brightness-110 active:scale-[0.995]"
                : "cursor-not-allowed border border-slate-800 bg-[#0D121B] text-slate-500"
            }`}
          >
            {pushingErp ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Posting Verified Bill to ERP REST API...</span>
              </>
            ) : isReady ? (
              <>
                <Send className="h-4 w-4" />
                <span>Push Verified Entry to ERP (REST API)</span>
              </>
            ) : (
              <>
                <AlertTriangle className="h-4 w-4 text-amber-400" />
                <span>
                  Resolve {validation.total_lines - validation.matched_lines} Variance Line(s) to Unlock ERP Posting
                </span>
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
