"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  FileCheck,
  Server,
  X,
} from "lucide-react";
import { BenchmarkTab } from "@/components/BenchmarkTab";
import { DocumentSidebar } from "@/components/DocumentSidebar";
import { ErpInspectorTab } from "@/components/ErpInspectorTab";
import { ExtractionValidationTab } from "@/components/ExtractionValidationTab";
import { KpiRibbon } from "@/components/KpiRibbon";
import { PdfViewerPane } from "@/components/PdfViewerPane";
import { api } from "@/lib/api";
import type {
  BenchmarkReport,
  ERPLedgerEntry,
  HealthStatus,
  InvoiceRecord,
  PurchaseOrder,
  SampleInvoiceInfo,
} from "@/lib/types";

type RightTab = "validation" | "erp" | "benchmark";

export default function DocFlowWorkbench() {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [samples, setSamples] = useState<SampleInvoiceInfo[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [activeInvoiceId, setActiveInvoiceId] = useState<string | null>(null);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [ledger, setLedger] = useState<ERPLedgerEntry[]>([]);
  const [benchmarkReport, setBenchmarkReport] =
    useState<BenchmarkReport | null>(null);

  const [currentPage, setCurrentPage] = useState<number>(1);
  const [selectedField, setSelectedField] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<RightTab>("validation");

  const [processingSampleId, setProcessingSampleId] = useState<string | null>(
    null
  );
  const [uploading, setUploading] = useState<boolean>(false);
  const [savingEdit, setSavingEdit] = useState<boolean>(false);
  const [pushingErp, setPushingErp] = useState<boolean>(false);
  const [runningBenchmark, setRunningBenchmark] = useState<boolean>(false);
  const [toast, setToast] = useState<{
    type: "error" | "success";
    message: string;
  } | null>(null);

  const initializedRef = useRef(false);

  const activeInvoice =
    invoices.find((inv) => inv.id === activeInvoiceId) ?? null;
  const isExtracting = Boolean(processingSampleId) || uploading;

  const showToast = useCallback(
    (type: "error" | "success", message: string) => {
      setToast({ type, message });
      setTimeout(() => {
        setToast((prev) => (prev?.message === message ? null : prev));
      }, 4500);
    },
    []
  );

  const refreshSystemState = useCallback(async () => {
    const [h, invs, ledg] = await Promise.all([
      api.getHealth(),
      api.listInvoices(),
      api.getErpLedger(),
    ]);
    setHealth(h);
    setInvoices(invs);
    setLedger(ledg);
    return invs;
  }, []);

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;

    async function boot() {
      try {
        const [h, s, invs, pos, ledg, latestBench] = await Promise.all([
          api.getHealth(),
          api.getSamples(),
          api.listInvoices(),
          api.getPurchaseOrders(),
          api.getErpLedger(),
          api.getLatestBenchmark(),
        ]);
        setHealth(h);
        setSamples(s);
        setInvoices(invs);
        setPurchaseOrders(pos);
        setLedger(ledg);
        if (latestBench) setBenchmarkReport(latestBench);

        if (invs.length > 0) {
          setActiveInvoiceId(invs[0].id);
          setCurrentPage(1);
        } else if (s.length > 0) {
          setProcessingSampleId(s[0].sample_id);
          try {
            const rec = await api.processSample(s[0].sample_id);
            await refreshSystemState();
            setActiveInvoiceId(rec.id);
            setCurrentPage(1);
          } finally {
            setProcessingSampleId(null);
          }
        }
      } catch (err) {
        showToast(
          "error",
          err instanceof Error
            ? `Backend connection error: ${err.message}`
            : "Could not reach DocFlow backend on port 8003."
        );
      }
    }

    boot();
  }, [refreshSystemState, showToast]);

  const handleSelectSample = async (sampleId: string) => {
    setProcessingSampleId(sampleId);
    try {
      const rec = await api.processSample(sampleId);
      await refreshSystemState();
      setActiveInvoiceId(rec.id);
      setCurrentPage(1);
      setSelectedField(null);
      setActiveTab("validation");
      showToast(
        "success",
        `Extracted ${rec.extracted.invoice_number} (${rec.extracted.page_count}p, ${rec.extracted.line_items.length} lines) in ${rec.extracted.extraction_time_ms.toFixed(0)}ms${
          rec.extracted.redis_cache_hit ? " • Cache Hit" : ""
        }`
      );
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Failed to process sample PDF."
      );
    } finally {
      setProcessingSampleId(null);
    }
  };

  const handleUploadFile = async (file: File) => {
    setUploading(true);
    try {
      const rec = await api.uploadPdf(file);
      await refreshSystemState();
      setActiveInvoiceId(rec.id);
      setCurrentPage(1);
      setSelectedField(null);
      setActiveTab("validation");
      showToast(
        "success",
        `Parsed uploaded PDF "${file.name}" (${rec.extracted.page_count}p)`
      );
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Failed to upload PDF."
      );
    } finally {
      setUploading(false);
    }
  };

  const handleSelectInvoice = (invoiceId: string) => {
    setActiveInvoiceId(invoiceId);
    setCurrentPage(1);
    setSelectedField(null);
  };

  const handleUpdateLine = async (
    lineNumber: number,
    quantity: number,
    unitPrice: number,
    reason: string
  ) => {
    if (!activeInvoice) return;
    setSavingEdit(true);
    try {
      const updated = await api.updateLines(
        activeInvoice.id,
        [{ line_number: lineNumber, quantity, unit_price: unitPrice }],
        reason
      );
      setInvoices((prev) =>
        prev.map((inv) => (inv.id === updated.id ? updated : inv))
      );
      await refreshSystemState();
      showToast(
        "success",
        updated.validation.gate === "VERIFIED_READY"
          ? `Line ${lineNumber} reconciled — 3-Way PO Validation PASSED! Ready for ERP Push.`
          : `Line ${lineNumber} updated & re-validated.`
      );
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Failed to update invoice line."
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handlePushErp = async () => {
    if (!activeInvoice) return;
    setPushingErp(true);
    try {
      const posted = await api.pushErp(activeInvoice.id);
      setInvoices((prev) =>
        prev.map((inv) => (inv.id === posted.id ? posted : inv))
      );
      await refreshSystemState();
      showToast(
        "success",
        `HTTP 201 Created — Journal Entry ${posted.erp_entry?.journal_entry_id} committed to ERP!`
      );
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "ERP REST API push failed."
      );
    } finally {
      setPushingErp(false);
    }
  };

  const handleRunBenchmark = async () => {
    setRunningBenchmark(true);
    try {
      const report = await api.runBenchmark();
      setBenchmarkReport(report);
      await refreshSystemState();
      showToast(
        "success",
        `Live benchmark verified: ${report.overall_accuracy_pct.toFixed(2)}% exact field accuracy (${report.total_fields_matched}/${report.total_fields_evaluated} fields)`
      );
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Benchmark execution failed."
      );
    } finally {
      setRunningBenchmark(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col text-slate-100">
      <KpiRibbon
        health={health}
        benchmarkAccuracy={benchmarkReport?.overall_accuracy_pct ?? null}
        activeInvoice={activeInvoice}
        isExtracting={isExtracting}
      />

      {/* Crisp Floating Notification Toast */}
      {toast && (
        <div
          className={`fixed bottom-4 right-4 z-50 flex max-w-md items-center gap-2.5 rounded-2xl border px-4 py-2.5 text-xs font-medium shadow-2xl backdrop-blur-xl ${
            toast.type === "error"
              ? "border-rose-500/40 bg-[#180E14]/95 text-rose-200"
              : "border-emerald-500/35 bg-[#0B1715]/95 text-emerald-200"
          }`}
        >
          {toast.type === "error" ? (
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          )}
          <span>{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="ml-1 text-slate-400 transition hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 3-Pane Studio Document AI & ERP Workbench */}
      <main className="mx-auto grid w-full max-w-[1960px] flex-1 grid-cols-1 gap-3.5 p-3.5 lg:h-[calc(100vh-64px)] lg:grid-cols-[296px_minmax(0,1fr)_minmax(0,1.18fr)] lg:overflow-hidden">
        {/* Left Sidebar */}
        <DocumentSidebar
          samples={samples}
          invoices={invoices}
          activeInvoiceId={activeInvoiceId}
          activeSampleId={activeInvoice?.sample_id ?? null}
          processingSampleId={processingSampleId}
          uploading={uploading}
          onSelectSample={handleSelectSample}
          onUploadFile={handleUploadFile}
          onSelectInvoice={handleSelectInvoice}
        />

        {/* Center Pane: Interactive Multi-Page PDF Canvas */}
        <PdfViewerPane
          invoice={activeInvoice}
          currentPage={currentPage}
          selectedField={selectedField}
          isExtracting={isExtracting}
          onPageChange={setCurrentPage}
          onSelectField={setSelectedField}
        />

        {/* Right Pane: Reconciliation / REST Inspector / Benchmark */}
        <section className="glass-panel flex h-full flex-col overflow-hidden rounded-2xl">
          {/* Segmented Tab Strip */}
          <div className="flex items-center gap-1 border-b border-slate-800/80 bg-[#090D15]/95 p-1.5">
            <button
              type="button"
              onClick={() => setActiveTab("validation")}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition ${
                activeTab === "validation"
                  ? "bg-cyan-500/15 text-cyan-200 ring-1 ring-cyan-500/35"
                  : "text-slate-400 hover:bg-slate-800/50 hover:text-slate-200"
              }`}
            >
              <FileCheck className="h-3.5 w-3.5" />
              <span>Fields &amp; 3-Way PO</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("erp")}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition ${
                activeTab === "erp"
                  ? "bg-violet-500/15 text-violet-200 ring-1 ring-violet-500/35"
                  : "text-slate-400 hover:bg-slate-800/50 hover:text-slate-200"
              }`}
            >
              <Server className="h-3.5 w-3.5" />
              <span>ERP REST Inspector</span>
              {ledger.length > 0 && (
                <span className="rounded-full bg-violet-500/25 px-1.5 font-mono text-[10px] tabular-nums text-violet-200">
                  {ledger.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("benchmark")}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition ${
                activeTab === "benchmark"
                  ? "bg-emerald-500/15 text-emerald-200 ring-1 ring-emerald-500/35"
                  : "text-slate-400 hover:bg-slate-800/50 hover:text-slate-200"
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              <span>97.4%+ Benchmark</span>
            </button>
          </div>

          {/* Active Tab Content */}
          <div className="flex-1 overflow-y-auto p-3.5">
            {activeTab === "validation" &&
              (activeInvoice ? (
                <ExtractionValidationTab
                  invoice={activeInvoice}
                  selectedField={selectedField}
                  savingEdit={savingEdit}
                  pushingErp={pushingErp}
                  onSelectFieldOnPage={(field, page) => {
                    setSelectedField(field);
                    setCurrentPage(page);
                  }}
                  onUpdateLine={handleUpdateLine}
                  onPushErp={handlePushErp}
                  onOpenErpTab={() => setActiveTab("erp")}
                />
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-slate-500">
                  Select or upload a multi-page PDF invoice to begin.
                </div>
              ))}

            {activeTab === "erp" && (
              <ErpInspectorTab
                invoice={activeInvoice}
                ledger={ledger}
                purchaseOrders={purchaseOrders}
              />
            )}

            {activeTab === "benchmark" && (
              <BenchmarkTab
                report={benchmarkReport}
                running={runningBenchmark}
                onRunBenchmark={handleRunBenchmark}
              />
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
