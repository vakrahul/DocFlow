"use client";

import React, { useState } from "react";
import {
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Server,
  Terminal,
} from "lucide-react";
import type {
  ERPLedgerEntry,
  InvoiceRecord,
  PurchaseOrder,
} from "@/lib/types";

interface ErpInspectorTabProps {
  invoice: InvoiceRecord | null;
  ledger: ERPLedgerEntry[];
  purchaseOrders: PurchaseOrder[];
}

function SyntaxJson({ data }: { data: unknown }) {
  const formatted = JSON.stringify(data, null, 2);
  const lines = formatted.split("\n");

  return (
    <div className="font-mono text-[11px] leading-[1.6]">
      {lines.map((line, i) => {
        const keyVal = line.match(/^(\s*)("[^"]+")(:\s*)(.*)$/);
        if (keyVal) {
          const [, indent, key, colon, rawVal] = keyVal;
          let valClass = "text-slate-300";
          if (rawVal.startsWith('"')) valClass = "text-emerald-300";
          else if (/^-?\d/.test(rawVal)) valClass = "text-amber-300";
          else if (rawVal.startsWith("true") || rawVal.startsWith("false"))
            valClass = "text-violet-300";
          else if (rawVal.startsWith("null")) valClass = "text-slate-500";

          return (
            <div key={i} className="whitespace-pre">
              <span className="mr-3 inline-block w-5 select-none text-right text-[10px] text-slate-600">
                {i + 1}
              </span>
              <span>{indent}</span>
              <span className="text-sky-300">{key}</span>
              <span className="text-slate-500">{colon}</span>
              <span className={valClass}>{rawVal}</span>
            </div>
          );
        }

        return (
          <div key={i} className="whitespace-pre text-slate-400">
            <span className="mr-3 inline-block w-5 select-none text-right text-[10px] text-slate-600">
              {i + 1}
            </span>
            <span>{line}</span>
          </div>
        );
      })}
    </div>
  );
}

export function ErpInspectorTab({
  invoice,
  ledger,
  purchaseOrders,
}: ErpInspectorTabProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [payloadView, setPayloadView] = useState<"response" | "request">(
    "response"
  );
  const [expandedPo, setExpandedPo] = useState<string | null>(null);
  const [showPoMaster, setShowPoMaster] = useState(false);

  const audit = invoice?.erp_audit ?? null;

  const copyJson = (key: string, obj: unknown) => {
    navigator.clipboard.writeText(JSON.stringify(obj, null, 2));
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Terminal-Grade HTTP REST Inspector */}
      <div className="overflow-hidden rounded-2xl border border-slate-800/90 bg-[#080C14] shadow-panel">
        {/* Terminal Chrome Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/90 bg-[#0D131F] px-3.5 py-2.5">
          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-500/70" />
              <span className="h-2.5 w-2.5 rounded-full bg-amber-500/70" />
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500/70" />
            </div>
            <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold text-slate-200">
              <Terminal className="h-3.5 w-3.5 text-cyan-400" />
              <span>ERP REST Transaction Inspector</span>
            </div>
          </div>

          {audit && (
            <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
              <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                HTTP {audit.status_code}{" "}
                {audit.status_code === 201 ? "Created" : "OK"}
              </span>
              <span className="text-[10px] text-slate-400">
                {audit.duration_ms.toFixed(1)} ms
              </span>
            </div>
          )}
        </div>

        {!audit ? (
          <div className="p-8 text-center">
            <Server className="mx-auto mb-2.5 h-7 w-7 text-slate-600" />
            <p className="text-xs font-medium text-slate-300">
              No outbound REST ERP call executed for the active invoice yet.
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              Verify 3-way PO matching on Tab 1 and click{" "}
              <span className="text-cyan-300">Push Verified Entry to ERP</span>{" "}
              to inspect the live HTTP POST payload &amp; 201 receipt.
            </p>
          </div>
        ) : (
          <div className="p-3.5">
            {/* Endpoint & View Switcher */}
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2 rounded-lg border border-slate-800 bg-[#0B101A] px-2.5 py-1.5 font-mono text-[11px]">
                <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 font-bold text-cyan-300">
                  {audit.method}
                </span>
                <span className="truncate text-slate-200">{audit.url}</span>
              </div>

              <div className="flex items-center gap-1.5">
                <div className="flex rounded-lg border border-slate-800 bg-[#0B101A] p-0.5 font-mono text-[10px]">
                  <button
                    type="button"
                    onClick={() => setPayloadView("response")}
                    className={`rounded-md px-2.5 py-1 font-semibold transition ${
                      payloadView === "response"
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    Response {audit.status_code}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayloadView("request")}
                    className={`rounded-md px-2.5 py-1 font-semibold transition ${
                      payloadView === "request"
                        ? "bg-cyan-500/20 text-cyan-200"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    Request JSON
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    copyJson(
                      payloadView,
                      payloadView === "response"
                        ? audit.response_body
                        : {
                            headers: audit.request_headers,
                            body: audit.request_body,
                          }
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-[#0B101A] px-2 py-1.5 font-mono text-[10px] text-slate-300 transition hover:border-slate-700 hover:text-white"
                >
                  {copiedKey === payloadView ? (
                    <Check className="h-3 w-3 text-emerald-400" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  <span>{copiedKey === payloadView ? "Copied" : "Copy"}</span>
                </button>
              </div>
            </div>

            {/* Syntax-Highlighted JSON Viewport */}
            <div className="max-h-72 overflow-auto rounded-xl border border-slate-800/90 bg-[#05080E] p-3">
              <SyntaxJson
                data={
                  payloadView === "response"
                    ? audit.response_body
                    : {
                        headers: audit.request_headers,
                        body: audit.request_body,
                      }
                }
              />
            </div>
          </div>
        )}
      </div>

      {/* Institutional ERP AP Ledger */}
      <div className="surface-card rounded-2xl p-3.5">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-violet-400" />
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-200">
              Posted ERP AP General Ledger
            </h3>
          </div>
          <span className="rounded-full bg-violet-500/15 px-2 py-0.5 font-mono text-[10px] tabular-nums text-violet-300">
            {ledger.length} {ledger.length === 1 ? "entry" : "entries"}
          </span>
        </div>

        {ledger.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 bg-[#090D15] p-5 text-center text-xs text-slate-500">
            Verified vendor bills committed via REST API will appear here with immutable Journal Entry IDs.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800/90 text-[9px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-2 pr-2">Journal / Bill ID</th>
                  <th className="py-2 pr-2">Vendor &amp; References</th>
                  <th className="py-2 pr-2">GL / Cost Center</th>
                  <th className="py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono text-[11px] tabular-nums">
                {ledger.map((entry) => (
                  <tr
                    key={entry.journal_entry_id}
                    className="transition hover:bg-slate-800/35"
                  >
                    <td className="py-2.5 pr-2">
                      <div className="font-semibold text-cyan-300">
                        {entry.journal_entry_id}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {entry.vendor_bill_id}
                      </div>
                    </td>
                    <td className="py-2.5 pr-2">
                      <div className="font-sans text-xs font-medium text-slate-100">
                        {entry.vendor_name}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {entry.invoice_number} • {entry.po_number}
                      </div>
                    </td>
                    <td className="py-2.5 pr-2">
                      <span className="inline-block rounded bg-slate-800/90 px-1.5 py-0.5 text-[10px] text-slate-200">
                        {entry.gl_account}
                      </span>
                      <div className="mt-0.5 text-[10px] text-slate-500">
                        {entry.cost_center}
                      </div>
                    </td>
                    <td className="py-2.5 text-right">
                      <div className="font-semibold text-emerald-300">
                        $
                        {entry.total_amount.toLocaleString("en-US", {
                          minimumFractionDigits: 2,
                        })}
                      </div>
                      <div className="text-[9px] uppercase text-slate-500">
                        {entry.currency} • {entry.status}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Expandable Purchase Order & Goods Receipt Master */}
      <div className="surface-card rounded-2xl p-3">
        <button
          type="button"
          onClick={() => setShowPoMaster((v) => !v)}
          className="flex w-full items-center justify-between text-left"
        >
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-slate-400" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-300">
              ERP Purchase Order &amp; Goods Receipt Master ({purchaseOrders.length})
            </span>
          </div>
          {showPoMaster ? (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronRight className="h-4 w-4 text-slate-400" />
          )}
        </button>

        {showPoMaster && (
          <div className="mt-3 space-y-2">
            {purchaseOrders.map((po) => {
              const isOpen = expandedPo === po.po_number;
              return (
                <div
                  key={po.po_number}
                  className="overflow-hidden rounded-xl border border-slate-800/90 bg-[#090D15]"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedPo(isOpen ? null : po.po_number)
                    }
                    className="flex w-full items-center justify-between gap-2 p-2.5 text-left transition hover:bg-slate-800/40"
                  >
                    <div>
                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="font-mono font-semibold text-violet-300">
                          {po.po_number}
                        </span>
                        <span className="text-slate-600">•</span>
                        <span className="font-medium text-slate-100">
                          {po.vendor_name}
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap gap-x-3 font-mono text-[10px] text-slate-500">
                        <span>GR: {po.gr_number}</span>
                        <span>GL: {po.gl_account}</span>
                        <span>{po.lines.length} SKUs</span>
                      </div>
                    </div>
                    <span className="font-mono text-xs font-semibold tabular-nums text-slate-200">
                      $
                      {po.total_amount.toLocaleString("en-US", {
                        minimumFractionDigits: 2,
                      })}
                    </span>
                  </button>

                  {isOpen && (
                    <div className="border-t border-slate-800/80 bg-[#06090F] px-3 py-2">
                      <div className="space-y-1 font-mono text-[10px] tabular-nums">
                        {po.lines.map((pl) => (
                          <div
                            key={pl.sku}
                            className="flex items-center justify-between gap-2 text-slate-400"
                          >
                            <span className="truncate">
                              <span className="text-cyan-300">{pl.sku}</span>{" "}
                              <span className="font-sans text-slate-400">
                                {pl.description}
                              </span>
                            </span>
                            <span className="shrink-0 text-slate-300">
                              {pl.ordered_qty} × ${pl.unit_price.toFixed(2)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
