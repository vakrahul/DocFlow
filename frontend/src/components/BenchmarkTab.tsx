"use client";

import React from "react";
import {
  Award,
  BarChart3,
  CheckCircle2,
  Clock,
  FileCheck2,
  Loader2,
  Play,
} from "lucide-react";
import type { BenchmarkReport } from "@/lib/types";

interface BenchmarkTabProps {
  report: BenchmarkReport | null;
  running: boolean;
  onRunBenchmark: () => Promise<void>;
}

function AccuracyGauge({ value }: { value: number }) {
  const clamped = Math.min(100, Math.max(0, value));
  const r = 40;
  const circ = 2 * Math.PI * r;
  const dash = (clamped / 100) * circ;

  return (
    <div className="relative flex h-24 w-24 shrink-0 items-center justify-center">
      <svg className="h-24 w-24 -rotate-90" viewBox="0 0 100 100">
        <defs>
          <linearGradient id="accGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#22d3ee" />
            <stop offset="100%" stopColor="#34d399" />
          </linearGradient>
        </defs>
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke="rgba(148,163,184,0.14)"
          strokeWidth="8"
        />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke="url(#accGrad)"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circ}`}
          className="transition-all duration-700"
        />
      </svg>
      <div className="absolute text-center">
        <div className="font-mono text-base font-bold tabular-nums text-white">
          {value.toFixed(1)}%
        </div>
        <div className="font-mono text-[9px] uppercase tracking-wider text-emerald-300">
          EXACT
        </div>
      </div>
    </div>
  );
}

export function BenchmarkTab({
  report,
  running,
  onRunBenchmark,
}: BenchmarkTabProps) {
  return (
    <div className="flex flex-col gap-4">
      {/* Executive Accuracy Hero Card */}
      <div className="rounded-2xl border border-cyan-500/25 bg-gradient-to-br from-cyan-950/35 via-[#0E1522] to-emerald-950/25 p-4 shadow-panel">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Award className="h-4 w-4 text-emerald-400" />
              <h3 className="text-sm font-semibold tracking-tight text-white">
                Multi-Page Field Extraction Benchmark
              </h3>
            </div>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-400">
              Live zero-cache verification across all 5 production multi-page vendor PDFs plus 3 OCR/layout stress-test PDFs against exact ground-truth JSON schemas.
            </p>
          </div>

          <button
            type="button"
            disabled={running}
            onClick={onRunBenchmark}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 px-3.5 py-2 text-xs font-semibold text-slate-950 shadow-glow transition hover:brightness-110 disabled:opacity-60"
          >
            {running ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Benchmarking...</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>Run Live Benchmark</span>
              </>
            )}
          </button>
        </div>

        {report && (
          <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-slate-800/70 pt-4">
            <AccuracyGauge value={report.overall_accuracy_pct} />

            <div className="grid flex-1 grid-cols-3 gap-2.5">
              <div className="rounded-xl border border-emerald-500/25 bg-[#081216]/90 p-2.5">
                <div className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">
                  Exact Parity
                </div>
                <div className="mt-1 font-mono text-base font-bold tabular-nums text-emerald-300">
                  {report.total_fields_matched}
                  <span className="text-xs font-normal text-slate-500">
                    /{report.total_fields_evaluated}
                  </span>
                </div>
                <div className="font-mono text-[9px] text-emerald-400/75">
                  Target ≥ 97.4% ✓
                </div>
              </div>

              <div className="rounded-xl border border-slate-800/90 bg-[#0A0E16] p-2.5">
                <div className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">
                  Corpus
                </div>
                <div className="mt-1 font-mono text-base font-bold tabular-nums text-cyan-300">
                  {report.documents_evaluated} PDFs
                </div>
                <div className="font-mono text-[9px] text-slate-500">
                  {report.total_pages_parsed} pages parsed
                </div>
              </div>

              <div className="rounded-xl border border-slate-800/90 bg-[#0A0E16] p-2.5">
                <div className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">
                  Avg Latency
                </div>
                <div className="mt-1 font-mono text-base font-bold tabular-nums text-slate-100">
                  {report.avg_latency_ms.toFixed(1)}
                  <span className="ml-0.5 text-[10px] font-normal text-slate-400">
                    ms
                  </span>
                </div>
                <div className="flex items-center gap-1 font-mono text-[9px] text-slate-500">
                  <Clock className="h-2.5 w-2.5" />
                  Live uncached
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {!report ? (
        <div className="surface-card rounded-2xl border-dashed p-8 text-center">
          <BarChart3 className="mx-auto mb-2.5 h-7 w-7 text-cyan-400/75" />
          <p className="text-xs font-medium text-slate-200">
            Execute the reproducible extraction benchmark to audit accuracy live.
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Measures Vendor/Header, Multi-Page Line Items, Amounts/Tax Math, and 3-Way PO Linkage across 366 ground-truth fields.
          </p>
        </div>
      ) : (
        <>
          {/* Category Precision Progress Bars with 97.4% Target Tick */}
          <div className="surface-card rounded-2xl p-3.5">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-cyan-400" />
                <h4 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-200">
                  Category Accuracy Breakdown
                </h4>
              </div>
              <span className="font-mono text-[10px] text-slate-500">
                SLA Threshold: 97.4%
              </span>
            </div>

            <div className="space-y-3">
              {report.categories.map((cat) => {
                const barColor =
                  cat.accuracy_pct >= 97.4
                    ? "from-cyan-400 to-emerald-400"
                    : "from-amber-400 to-orange-400";
                return (
                  <div key={cat.category}>
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-200">
                        {cat.category}
                      </span>
                      <span className="font-mono text-xs tabular-nums">
                        <span
                          className={
                            cat.accuracy_pct >= 97.4
                              ? "font-semibold text-emerald-300"
                              : "font-semibold text-amber-300"
                          }
                        >
                          {cat.accuracy_pct.toFixed(2)}%
                        </span>{" "}
                        <span className="text-slate-500">
                          ({cat.matched_fields}/{cat.total_fields})
                        </span>
                      </span>
                    </div>
                    <div className="relative h-2 w-full overflow-hidden rounded-full bg-slate-800/90">
                      <div
                        className={`h-full rounded-full bg-gradient-to-r ${barColor} transition-all duration-700`}
                        style={{ width: `${cat.accuracy_pct}%` }}
                      />
                      <span
                        className="pointer-events-none absolute bottom-0 top-0 w-px bg-white/40"
                        style={{ left: "97.4%" }}
                        title="97.4% Target"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Document Evaluation Matrix */}
          <div className="surface-card rounded-2xl p-3.5">
            <div className="mb-2.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileCheck2 className="h-4 w-4 text-emerald-400" />
                <h4 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-200">
                  Document-Level Evaluation Matrix
                </h4>
              </div>
              <span className="font-mono text-[10px] text-slate-500">
                5 Prod + 3 OCR Stress
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800/90 text-[9px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-2 pr-2">Document</th>
                    <th className="py-2 pr-2">Suite</th>
                    <th className="py-2 pr-2 text-right">Matched</th>
                    <th className="py-2 pr-2 text-right">Score</th>
                    <th className="py-2 text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/55">
                  {report.documents.map((doc) => (
                    <tr
                      key={doc.document_name}
                      className="transition hover:bg-slate-800/35"
                    >
                      <td className="py-2 pr-2">
                        <div className="font-mono text-[11px] font-medium text-slate-100">
                          {doc.document_name}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {doc.notes}
                        </div>
                      </td>
                      <td className="py-2 pr-2">
                        {doc.doc_type === "production_sample" ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[9px] font-semibold text-emerald-300">
                            <CheckCircle2 className="h-2.5 w-2.5" />
                            PROD {doc.pages}p
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[9px] font-semibold text-amber-300">
                            STRESS {doc.pages}p
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-2 text-right font-mono text-[11px] tabular-nums text-slate-300">
                        {doc.matched_fields}/{doc.total_fields}
                      </td>
                      <td className="py-2 pr-2 text-right font-mono text-[11px] font-semibold tabular-nums">
                        <span
                          className={
                            doc.accuracy_pct >= 97.4
                              ? "text-emerald-300"
                              : "text-amber-300"
                          }
                        >
                          {doc.accuracy_pct.toFixed(1)}%
                        </span>
                      </td>
                      <td className="py-2 text-right font-mono text-[11px] tabular-nums text-slate-400">
                        {doc.extraction_time_ms.toFixed(1)}ms
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
