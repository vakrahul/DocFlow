"use client";

import React from "react";
import {
  Check,
  Cpu,
  Database,
  Sparkles,
  Workflow,
} from "lucide-react";
import type { HealthStatus, InvoiceRecord } from "@/lib/types";

interface KpiRibbonProps {
  health: HealthStatus | null;
  benchmarkAccuracy: number | null;
  activeInvoice: InvoiceRecord | null;
  isExtracting: boolean;
}

function PipelineStepper({
  activeInvoice,
  isExtracting,
}: {
  activeInvoice: InvoiceRecord | null;
  isExtracting: boolean;
}) {
  const step1Done = Boolean(activeInvoice) || isExtracting;
  const step2Done = Boolean(activeInvoice) && !isExtracting;
  const step3State = !activeInvoice
    ? "idle"
    : activeInvoice.validation.gate === "VERIFIED_READY" ||
      activeInvoice.status === "POSTED_TO_ERP"
    ? "done"
    : "warn";
  const step4Done = activeInvoice?.status === "POSTED_TO_ERP";

  const steps = [
    { label: "PDF Ingest", state: step1Done ? "done" : "idle" },
    {
      label: "Vision OCR",
      state: isExtracting ? "active" : step2Done ? "done" : "idle",
    },
    { label: "3-Way PO", state: step3State },
    {
      label: "ERP REST",
      state: step4Done
        ? "done"
        : step3State === "done"
        ? "ready"
        : "idle",
    },
  ] as const;

  return (
    <div className="hidden items-center gap-1 rounded-full border border-slate-800/90 bg-[#0B0F17]/90 px-2.5 py-1 2xl:flex">
      {steps.map((s, idx) => (
        <React.Fragment key={s.label}>
          <div className="flex items-center gap-1.5">
            <span
              className={`flex h-4 w-4 items-center justify-center rounded-full font-mono text-[9px] font-bold transition-all ${
                s.state === "done"
                  ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/50"
                  : s.state === "warn"
                  ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/50"
                  : s.state === "active"
                  ? "bg-cyan-500/25 text-cyan-300 ring-1 ring-cyan-400 animate-pulse"
                  : s.state === "ready"
                  ? "bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-500/40"
                  : "bg-slate-800/80 text-slate-500"
              }`}
            >
              {s.state === "done" ? <Check className="h-2.5 w-2.5" /> : idx + 1}
            </span>
            <span
              className={`text-[11px] font-medium ${
                s.state === "done"
                  ? "text-slate-200"
                  : s.state === "warn"
                  ? "text-amber-300"
                  : s.state === "active" || s.state === "ready"
                  ? "text-cyan-300"
                  : "text-slate-500"
              }`}
            >
              {s.label}
            </span>
          </div>
          {idx < steps.length - 1 && (
            <div
              className={`mx-1 h-px w-4 ${
                s.state === "done" ? "bg-emerald-500/40" : "bg-slate-800"
              }`}
            />
          )}
        </React.Fragment>
      ))}
    </div>
  );
}

export function KpiRibbon({
  health,
  benchmarkAccuracy,
  activeInvoice,
  isExtracting,
}: KpiRibbonProps) {
  const accuracy =
    benchmarkAccuracy ?? health?.metrics.benchmark_accuracy_pct ?? 98.09;
  const processed = health?.metrics.invoices_processed ?? 0;
  const matchRate = health?.metrics.po_match_rate_pct ?? 100;
  const erpPosted = health?.metrics.erp_entries_posted ?? 0;
  const cacheHits = health?.cache.hits ?? 0;
  const redisLive = health?.cache.redis_connected ?? false;
  const engineLabel =
    health?.vision_engine ?? "Vision LLM + PyPDF Layout Engine";
  const isLlm =
    health?.vision_provider === "openai" ||
    health?.vision_provider === "gemini";

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/75 bg-[#06080C]/90 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1960px] flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        {/* Left: Refined Brand Identity + Pipeline Stepper */}
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2.5">
            <div className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-400/30 bg-gradient-to-br from-cyan-500/20 via-sky-500/10 to-emerald-500/20 shadow-glow">
              <Workflow className="h-[18px] w-[18px] text-cyan-300" />
              <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#06080C] bg-emerald-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-[15px] font-semibold tracking-tight text-white">
                  DocFlow
                </h1>
                <span className="rounded-full border border-cyan-500/25 bg-cyan-500/10 px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-widest text-cyan-300">
                  AP Studio
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Unstructured-to-ERP Invoice Automation Engine
              </p>
            </div>
          </div>

          <PipelineStepper
            activeInvoice={activeInvoice}
            isExtracting={isExtracting}
          />
        </div>

        {/* Right: Clean Institutional Telemetry Bar */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Unified KPI Strip */}
          <div className="flex items-center divide-x divide-slate-800/90 rounded-xl border border-slate-800/90 bg-[#0B0F17]/90 shadow-inner">
            <div className="px-3 py-1.5">
              <div className="flex items-center gap-1 text-[9px] font-medium uppercase tracking-wider text-slate-400">
                <Sparkles className="h-2.5 w-2.5 text-emerald-400" />
                <span>Accuracy</span>
              </div>
              <div className="flex items-baseline gap-1 font-mono text-xs font-semibold tabular-nums text-emerald-300">
                {accuracy.toFixed(2)}%
                <span className="text-[9px] font-normal text-emerald-400/65">
                  ≥97.4%
                </span>
              </div>
            </div>

            <div className="px-3 py-1.5">
              <div className="text-[9px] font-medium uppercase tracking-wider text-slate-400">
                Processed
              </div>
              <div className="font-mono text-xs font-semibold tabular-nums text-slate-100">
                {processed}
              </div>
            </div>

            <div className="px-3 py-1.5">
              <div className="text-[9px] font-medium uppercase tracking-wider text-slate-400">
                PO Match
              </div>
              <div className="font-mono text-xs font-semibold tabular-nums text-sky-300">
                {matchRate.toFixed(1)}%
              </div>
            </div>

            <div className="px-3 py-1.5">
              <div className="text-[9px] font-medium uppercase tracking-wider text-slate-400">
                ERP Posted
              </div>
              <div className="font-mono text-xs font-semibold tabular-nums text-violet-300">
                {erpPosted}
              </div>
            </div>

            <div className="px-3 py-1.5">
              <div className="flex items-center gap-1 text-[9px] font-medium uppercase tracking-wider text-slate-400">
                <Database className="h-2.5 w-2.5 text-amber-400" />
                <span>{redisLive ? "Redis" : "TTL"}</span>
              </div>
              <div className="font-mono text-xs font-semibold tabular-nums text-amber-200">
                {cacheHits} <span className="text-[9px] font-normal text-slate-500">hits</span>
              </div>
            </div>
          </div>

          {/* Vision Engine Live Pill */}
          <div className="hidden items-center gap-2 rounded-xl border border-cyan-500/25 bg-gradient-to-r from-cyan-950/40 to-slate-900/70 px-3 py-1.5 xl:flex">
            <div className="relative flex h-6 w-6 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-300">
              <Cpu className="h-3.5 w-3.5" />
              <span
                className={`absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full ${
                  isLlm
                    ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]"
                    : "bg-cyan-400"
                }`}
              />
            </div>
            <div>
              <div className="text-[9px] font-medium uppercase tracking-wider text-cyan-300/75">
                Active Vision Pipeline
              </div>
              <div className="max-w-[215px] truncate font-mono text-[11px] font-medium text-slate-100">
                {engineLabel}
              </div>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
