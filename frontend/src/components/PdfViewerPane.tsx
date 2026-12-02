"use client";

import React, { useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  FileSearch,
  ScanLine,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { getInvoicePdfUrl, getPageImageUrl } from "@/lib/api";
import type { BoundingBox, InvoiceRecord, LineStatus } from "@/lib/types";

interface PdfViewerPaneProps {
  invoice: InvoiceRecord | null;
  currentPage: number;
  selectedField: string | null;
  isExtracting: boolean;
  onPageChange: (page: number) => void;
  onSelectField: (field: string | null) => void;
}

function getBoxStyle(
  box: BoundingBox,
  lineStatusMap: Record<number, LineStatus>,
  isSelected: boolean
): {
  border: string;
  bg: string;
  badge: string;
  corner: string;
  isVariance: boolean;
} {
  if (box.category === "line_item" && box.field.startsWith("line_")) {
    const lineNo = Number(box.field.split("_")[1]);
    const st = lineStatusMap[lineNo];
    if (st === "PRICE_VARIANCE" || st === "QTY_AND_PRICE_VARIANCE") {
      return {
        border: isSelected
          ? "border-amber-300 shadow-[0_0_0_2px_rgba(251,191,36,0.45)]"
          : "border-amber-400/90",
        bg: isSelected
          ? "bg-amber-400/25"
          : "bg-amber-400/14 hover:bg-amber-400/22",
        badge: "bg-amber-400 text-slate-950",
        corner: "border-amber-300",
        isVariance: true,
      };
    }
    if (st === "QTY_VARIANCE" || st === "UNKNOWN_SKU") {
      return {
        border: isSelected
          ? "border-rose-300 shadow-[0_0_0_2px_rgba(244,63,94,0.5)]"
          : "border-rose-500/90",
        bg: isSelected
          ? "bg-rose-500/25"
          : "bg-rose-500/14 hover:bg-rose-500/22",
        badge: "bg-rose-500 text-white",
        corner: "border-rose-400",
        isVariance: true,
      };
    }
    return {
      border: isSelected
        ? "border-emerald-300 shadow-[0_0_0_2px_rgba(52,211,153,0.45)]"
        : "border-emerald-400/75",
      bg: isSelected
        ? "bg-emerald-400/22"
        : "bg-emerald-400/8 hover:bg-emerald-400/16",
      badge: "bg-emerald-400 text-slate-950",
      corner: "border-emerald-300",
      isVariance: false,
    };
  }

  switch (box.category) {
    case "vendor":
      return {
        border: isSelected
          ? "border-cyan-300 shadow-[0_0_0_2px_rgba(34,211,238,0.45)]"
          : "border-cyan-400/80",
        bg: isSelected
          ? "bg-cyan-400/20"
          : "bg-cyan-400/8 hover:bg-cyan-400/16",
        badge: "bg-cyan-400 text-slate-950",
        corner: "border-cyan-300",
        isVariance: false,
      };
    case "po_ref":
      return {
        border: isSelected
          ? "border-violet-300 shadow-[0_0_0_2px_rgba(167,139,250,0.45)]"
          : "border-violet-400/85",
        bg: isSelected
          ? "bg-violet-400/22"
          : "bg-violet-400/10 hover:bg-violet-400/18",
        badge: "bg-violet-400 text-slate-950",
        corner: "border-violet-300",
        isVariance: false,
      };
    case "total":
      return {
        border: isSelected
          ? "border-sky-300 shadow-[0_0_0_2px_rgba(56,189,248,0.45)]"
          : "border-sky-400/85",
        bg: isSelected
          ? "bg-sky-400/22"
          : "bg-sky-400/10 hover:bg-sky-400/18",
        badge: "bg-sky-400 text-slate-950",
        corner: "border-sky-300",
        isVariance: false,
      };
    default:
      return {
        border: isSelected
          ? "border-cyan-300 shadow-[0_0_0_2px_rgba(34,211,238,0.4)]"
          : "border-cyan-400/65",
        bg: isSelected
          ? "bg-cyan-400/18"
          : "bg-cyan-400/8 hover:bg-cyan-400/15",
        badge: "bg-cyan-400 text-slate-950",
        corner: "border-cyan-300",
        isVariance: false,
      };
  }
}

export function PdfViewerPane({
  invoice,
  currentPage,
  selectedField,
  isExtracting,
  onPageChange,
  onSelectField,
}: PdfViewerPaneProps) {
  const [showBoxes, setShowBoxes] = useState(true);
  const [zoom, setZoom] = useState(100);
  const [hoveredBoxId, setHoveredBoxId] = useState<string | null>(null);

  const lineStatusMap = useMemo(() => {
    const map: Record<number, LineStatus> = {};
    if (!invoice) return map;
    for (const lr of invoice.validation.line_results) {
      map[lr.line_number] = lr.status;
    }
    return map;
  }, [invoice]);

  const pageBoxes = useMemo(() => {
    if (!invoice) return [];
    return invoice.extracted.bounding_boxes.filter(
      (b) => b.page === currentPage
    );
  }, [invoice, currentPage]);

  const activeBox = useMemo(() => {
    if (!pageBoxes.length) return null;
    if (hoveredBoxId) {
      return pageBoxes.find((b) => b.id === hoveredBoxId) ?? null;
    }
    if (selectedField) {
      return pageBoxes.find((b) => b.field === selectedField) ?? null;
    }
    return null;
  }, [pageBoxes, hoveredBoxId, selectedField]);

  if (!invoice) {
    return (
      <section className="glass-panel studio-grid flex h-full flex-col items-center justify-center rounded-2xl p-8 text-center">
        <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-800 bg-[#0D131F] shadow-glow">
          <FileSearch className="h-6 w-6 text-cyan-400" />
        </div>
        <h2 className="text-sm font-semibold text-slate-100">
          Multi-Page Vision Document Canvas
        </h2>
        <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-slate-400">
          Choose a real vendor PDF on the left or drop an invoice to inspect live Vision bounding boxes and 3-way PO validation.
        </p>
      </section>
    );
  }

  const totalPages = Math.max(1, invoice.extracted.page_count);
  const pageUrl = getPageImageUrl(invoice.id, currentPage);

  return (
    <section className="glass-panel flex h-full flex-col overflow-hidden rounded-2xl">
      {/* Floating Precision Studio Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 bg-[#090D15]/95 px-3 py-2">
        {/* Segmented Page Switcher */}
        <div className="flex items-center gap-1.5">
          <div className="flex items-center rounded-lg border border-slate-800 bg-[#0E1420] p-0.5">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => onPageChange(currentPage - 1)}
              className="rounded-md p-1 text-slate-400 transition hover:bg-slate-800 hover:text-white disabled:opacity-30"
              aria-label="Previous page"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>

            {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => onPageChange(p)}
                className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-medium transition ${
                  p === currentPage
                    ? "bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-500/40"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {p}
              </button>
            ))}

            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => onPageChange(currentPage + 1)}
              className="rounded-md p-1 text-slate-400 transition hover:bg-slate-800 hover:text-white disabled:opacity-30"
              aria-label="Next page"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <span className="font-mono text-[10px] text-slate-500">
            of {totalPages}
          </span>
        </div>

        {/* Center: Document Filename */}
        <div className="hidden max-w-[190px] truncate font-mono text-[11px] text-slate-400 xl:block">
          {invoice.filename}
        </div>

        {/* Right: Zoom + Bounding Box Toggle + Raw PDF */}
        <div className="flex items-center gap-1.5">
          <div className="flex items-center rounded-lg border border-slate-800 bg-[#0E1420] p-0.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(70, z - 15))}
              className="rounded-md p-1 text-slate-400 transition hover:bg-slate-800 hover:text-white"
              title="Zoom out"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(100)}
              className="px-1.5 font-mono text-[10px] tabular-nums text-slate-300 hover:text-white"
              title="Reset zoom"
            >
              {zoom}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(160, z + 15))}
              className="rounded-md p-1 text-slate-400 transition hover:bg-slate-800 hover:text-white"
              title="Zoom in"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowBoxes((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
              showBoxes
                ? "border-cyan-500/45 bg-cyan-500/15 text-cyan-200"
                : "border-slate-800 bg-[#0E1420] text-slate-400 hover:text-slate-200"
            }`}
          >
            {showBoxes ? (
              <Eye className="h-3.5 w-3.5" />
            ) : (
              <EyeOff className="h-3.5 w-3.5" />
            )}
            <span>Overlays</span>
            <span className="rounded bg-black/30 px-1 font-mono text-[9px] tabular-nums">
              {pageBoxes.length}
            </span>
          </button>

          <a
            href={getInvoicePdfUrl(invoice.id)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-[#0E1420] px-2 py-1 text-[11px] text-slate-300 transition hover:border-slate-700 hover:text-white"
            title="Open original PDF"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">PDF</span>
          </a>
        </div>
      </div>

      {/* Document Viewport */}
      <div className="studio-grid relative flex-1 overflow-auto p-4">
        <div
          className="relative mx-auto transition-all duration-150"
          style={{
            width: `${zoom}%`,
            maxWidth: zoom <= 100 ? "640px" : "none",
          }}
        >
          <div className="relative overflow-hidden rounded-xl border border-slate-700/60 bg-white shadow-[0_24px_64px_-16px_rgba(0,0,0,0.85)]">
            <img
              src={pageUrl}
              alt={`${invoice.filename} page ${currentPage}`}
              className="block h-auto w-full select-none"
            />

            {/* Animated Vision OCR Scan Beam while extracting */}
            {isExtracting && (
              <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden bg-slate-950/25 backdrop-blur-[1px]">
                <div className="h-10 w-full animate-scanBeam bg-gradient-to-b from-transparent via-cyan-400/35 to-cyan-300/80 shadow-[0_4px_24px_rgba(34,211,238,0.8)]" />
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="flex items-center gap-2 rounded-full border border-cyan-400/50 bg-slate-950/90 px-4 py-2 font-mono text-xs font-medium text-cyan-200 shadow-glow">
                    <ScanLine className="h-4 w-4 animate-pulse text-cyan-400" />
                    <span>Running Vision OCR + PyPDF Geometry...</span>
                  </div>
                </div>
              </div>
            )}

            {/* Vision Extraction Bounding-Box Overlays */}
            {showBoxes &&
              !isExtracting &&
              pageBoxes.map((box) => {
                const isSelected = selectedField === box.field;
                const isHovered = hoveredBoxId === box.id;
                const style = getBoxStyle(box, lineStatusMap, isSelected);
                const placeLabelBelow = box.y < 0.08;

                return (
                  <button
                    key={box.id}
                    type="button"
                    onClick={() =>
                      onSelectField(isSelected ? null : box.field)
                    }
                    onMouseEnter={() => setHoveredBoxId(box.id)}
                    onMouseLeave={() => setHoveredBoxId(null)}
                    style={{
                      left: `${box.x * 100}%`,
                      top: `${box.y * 100}%`,
                      width: `${box.w * 100}%`,
                      height: `${box.h * 100}%`,
                    }}
                    className={`group absolute rounded-[3px] border-[1.5px] transition-all duration-150 ${style.border} ${style.bg}`}
                    title={`${box.label}: ${box.value} (${(box.confidence * 100).toFixed(1)}%)`}
                  >
                    {/* Optical Corner Reticles on active/hovered box */}
                    {(isSelected || isHovered) && (
                      <>
                        <span
                          className={`pointer-events-none absolute -left-[2px] -top-[2px] h-2 w-2 border-l-2 border-t-2 ${style.corner}`}
                        />
                        <span
                          className={`pointer-events-none absolute -right-[2px] -top-[2px] h-2 w-2 border-r-2 border-t-2 ${style.corner}`}
                        />
                        <span
                          className={`pointer-events-none absolute -bottom-[2px] -left-[2px] h-2 w-2 border-b-2 border-l-2 ${style.corner}`}
                        />
                        <span
                          className={`pointer-events-none absolute -bottom-[2px] -right-[2px] h-2 w-2 border-b-2 border-r-2 ${style.corner}`}
                        />
                      </>
                    )}

                    {/* Pulsing Attention Dot on Variance Lines */}
                    {style.isVariance && (
                      <span className="pointer-events-none absolute -right-1.5 -top-1.5 flex h-3 w-3">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-75" />
                        <span className="relative inline-flex h-3 w-3 rounded-full border border-slate-950 bg-amber-400" />
                      </span>
                    )}

                    {/* Smart Non-Clipping Callout Tag */}
                    {(isSelected || isHovered) && (
                      <span
                        className={`pointer-events-none absolute left-0 z-20 whitespace-nowrap rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold shadow-lg ${
                          placeLabelBelow ? "top-full mt-1" : "bottom-full mb-1"
                        } ${style.badge}`}
                      >
                        {box.label} • {(box.confidence * 100).toFixed(1)}%
                      </span>
                    )}
                  </button>
                );
              })}
          </div>
        </div>
      </div>

      {/* Bottom Vision Telemetry HUD */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 bg-[#090D15]/95 px-3 py-1.5 text-[10px]">
        <div className="flex flex-wrap items-center gap-3 text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-cyan-400" />
            Header
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-violet-400" />
            PO Ref
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            Matched
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-amber-400" />
            Price Δ
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-rose-500" />
            Qty Overage
          </span>
        </div>

        {activeBox ? (
          <div className="flex items-center gap-2 font-mono text-[10px]">
            <span className="font-semibold text-cyan-300">{activeBox.label}</span>
            <span className="max-w-[175px] truncate text-slate-200">
              {activeBox.value}
            </span>
            <span className="hidden text-slate-500 sm:inline">
              [{activeBox.x.toFixed(2)}, {activeBox.y.toFixed(2)}]
            </span>
            <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-emerald-300">
              {(activeBox.confidence * 100).toFixed(1)}%
            </span>
          </div>
        ) : (
          <span className="font-mono text-[10px] text-slate-500">
            Hover or click any bounding box to inspect geometry
          </span>
        )}
      </div>
    </section>
  );
}
