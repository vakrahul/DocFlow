"use client";

import React, { useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Loader2,
  Send,
  ShieldAlert,
  UploadCloud,
  Zap,
} from "lucide-react";
import type { InvoiceRecord, SampleInvoiceInfo } from "@/lib/types";

interface DocumentSidebarProps {
  samples: SampleInvoiceInfo[];
  invoices: InvoiceRecord[];
  activeInvoiceId: string | null;
  activeSampleId: string | null;
  processingSampleId: string | null;
  uploading: boolean;
  onSelectSample: (sampleId: string) => void;
  onUploadFile: (file: File) => void;
  onSelectInvoice: (invoiceId: string) => void;
}

const VENDOR_META: Record<
  string,
  { initials: string; ring: string; dot: string }
> = {
  "apex-cloud": {
    initials: "AC",
    ring: "from-sky-500/25 to-cyan-500/10 text-sky-300 border-sky-500/30",
    dot: "bg-emerald-400",
  },
  "meridian-hardware": {
    initials: "MH",
    ring: "from-emerald-500/25 to-teal-500/10 text-emerald-300 border-emerald-500/30",
    dot: "bg-emerald-400",
  },
  "vanguard-logistics": {
    initials: "VL",
    ring: "from-amber-500/25 to-orange-500/10 text-amber-300 border-amber-500/30",
    dot: "bg-amber-400",
  },
  "nexus-dataops": {
    initials: "ND",
    ring: "from-rose-500/25 to-pink-500/10 text-rose-300 border-rose-500/30",
    dot: "bg-rose-400",
  },
  "quantum-lab": {
    initials: "QL",
    ring: "from-violet-500/25 to-purple-500/10 text-violet-300 border-violet-500/30",
    dot: "bg-violet-400",
  },
};

function scenarioPillText(type: SampleInvoiceInfo["scenario_type"]): string {
  switch (type) {
    case "clean":
      return "text-emerald-300/90";
    case "complex_tax":
      return "text-violet-300/90";
    case "price_variance":
      return "text-amber-300";
    case "qty_variance":
      return "text-rose-300";
  }
}

function QueueStatusBadge({ status }: { status: InvoiceRecord["status"] }) {
  switch (status) {
    case "POSTED_TO_ERP":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-cyan-300">
          <Send className="h-2.5 w-2.5" />
          POSTED
        </span>
      );
    case "VERIFIED_READY":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-emerald-300">
          <CheckCircle2 className="h-2.5 w-2.5" />
          VERIFIED
        </span>
      );
    case "NEEDS_REVIEW":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-amber-300">
          <AlertTriangle className="h-2.5 w-2.5" />
          VARIANCE
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/35 bg-rose-500/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-rose-300">
          <ShieldAlert className="h-2.5 w-2.5" />
          BLOCKED
        </span>
      );
  }
}

export function DocumentSidebar({
  samples,
  invoices,
  activeInvoiceId,
  activeSampleId,
  processingSampleId,
  uploading,
  onSelectSample,
  onUploadFile,
  onSelectInvoice,
}: DocumentSidebarProps) {
  const [dragActive, setDragActive] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) onUploadFile(file);
  };

  return (
    <aside className="flex h-full flex-col gap-3 overflow-y-auto pr-0.5">
      {/* Compact Precision PDF Dropzone */}
      <div className="glass-panel rounded-2xl p-3">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
          className={`group relative cursor-pointer overflow-hidden rounded-xl border border-dashed px-3 py-3 text-center transition-all ${
            dragActive
              ? "border-cyan-400 bg-cyan-500/10 shadow-glow"
              : "border-slate-700/75 bg-[#090D14]/80 hover:border-cyan-500/50 hover:bg-[#0D131F]"
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                onUploadFile(file);
                e.target.value = "";
              }
            }}
          />
          {uploading ? (
            <div className="flex items-center justify-center gap-2 py-1">
              <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
              <span className="text-xs font-medium text-cyan-200">
                Parsing multi-page PDF...
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-3 text-left">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-700/80 bg-slate-900/90 text-slate-400 transition group-hover:border-cyan-500/40 group-hover:text-cyan-300">
                <UploadCloud className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-100 group-hover:text-white">
                  Upload Multi-Page PDF
                </div>
                <div className="text-[10px] text-slate-400">
                  Drag &amp; drop or browse • SHA-256 cached
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 5 Realistic Multi-Page Vendor Sample PDFs */}
      <div className="glass-panel rounded-2xl p-3">
        <div className="mb-2.5 flex items-center justify-between px-0.5">
          <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
            Vendor Invoice Corpus
          </span>
          <span className="rounded-full bg-slate-800/80 px-2 py-0.5 font-mono text-[9px] text-slate-400">
            5 REAL PDFs
          </span>
        </div>

        <div className="flex flex-col gap-1.5">
          {samples.map((sample) => {
            const isLoading = processingSampleId === sample.sample_id;
            const isCurrent = activeSampleId === sample.sample_id;
            const meta = VENDOR_META[sample.sample_id] ?? {
              initials: "VN",
              ring: "from-cyan-500/20 to-slate-800 text-cyan-300 border-cyan-500/30",
              dot: "bg-cyan-400",
            };

            return (
              <button
                key={sample.sample_id}
                type="button"
                disabled={isLoading || uploading}
                onClick={() => onSelectSample(sample.sample_id)}
                className={`group relative w-full rounded-xl border p-2.5 text-left transition-all disabled:cursor-wait disabled:opacity-65 ${
                  isCurrent
                    ? "border-cyan-500/45 bg-gradient-to-r from-cyan-950/40 via-[#101826] to-[#0D1320] shadow-glow"
                    : "border-slate-800/75 bg-[#0B1019]/75 hover:border-slate-700 hover:bg-[#111827]/90"
                }`}
              >
                {isCurrent && (
                  <span className="absolute bottom-2 left-0 top-2 w-[3px] rounded-r-full bg-cyan-400" />
                )}

                <div className="flex items-start gap-2.5">
                  {/* Monogram Avatar */}
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border bg-gradient-to-br font-mono text-[11px] font-bold ${meta.ring}`}
                  >
                    {isLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      meta.initials
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-1.5">
                      <span className="truncate text-xs font-semibold text-slate-100 group-hover:text-white">
                        {sample.vendor_name.replace(
                          /\s+(Inc\.|Corp\.|LLC|Ltd\.)$/,
                          ""
                        )}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] font-semibold tabular-nums text-slate-200">
                        $
                        {sample.total_amount.toLocaleString("en-US", {
                          minimumFractionDigits: 0,
                          maximumFractionDigits: 0,
                        })}
                      </span>
                    </div>

                    <div className="mt-0.5 flex items-center justify-between font-mono text-[10px] text-slate-500">
                      <span>{sample.invoice_number}</span>
                      <span>
                        {sample.page_count}p • {sample.line_count} ln
                      </span>
                    </div>

                    <div className="mt-1.5 flex items-center gap-1.5">
                      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
                      <span
                        className={`truncate text-[10px] font-medium ${scenarioPillText(
                          sample.scenario_type
                        )}`}
                      >
                        {sample.scenario_badge}
                      </span>
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Session Processing Queue */}
      <div className="glass-panel flex-1 rounded-2xl p-3">
        <div className="mb-2 flex items-center justify-between px-0.5">
          <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
            Session Queue
          </span>
          <span className="font-mono text-[10px] tabular-nums text-slate-500">
            {invoices.length}
          </span>
        </div>

        {invoices.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800/80 bg-[#090D14]/60 p-4 text-center text-[11px] text-slate-500">
            Select a vendor sample above to run extraction &amp; 3-way match.
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            {invoices.map((inv) => {
              const selected = inv.id === activeInvoiceId;
              return (
                <button
                  key={inv.id}
                  type="button"
                  onClick={() => onSelectInvoice(inv.id)}
                  className={`w-full rounded-xl border px-2.5 py-2 text-left transition-all ${
                    selected
                      ? "border-cyan-500/50 bg-cyan-950/25"
                      : "border-slate-800/70 bg-[#0B1018]/65 hover:border-slate-700 hover:bg-[#101724]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <FileText className="h-3 w-3 shrink-0 text-cyan-400" />
                      <span className="truncate font-mono text-[11px] font-semibold text-slate-100">
                        {inv.extracted.invoice_number}
                      </span>
                    </div>
                    <QueueStatusBadge status={inv.status} />
                  </div>

                  <div className="mt-1 flex items-center justify-between font-mono text-[10px] tabular-nums text-slate-400">
                    <span className="flex items-center gap-1">
                      {inv.extracted.redis_cache_hit && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1 py-0.2 text-[9px] text-amber-300">
                          <Zap className="h-2.5 w-2.5" />
                          HIT
                        </span>
                      )}
                      <span>{inv.extracted.extraction_time_ms.toFixed(0)}ms</span>
                    </span>
                    <span className="text-slate-200">
                      $
                      {inv.extracted.total_amount.toLocaleString("en-US", {
                        minimumFractionDigits: 2,
                      })}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}
