# DocFlow — Unstructured-to-ERP Invoice Automation Engine

Full-stack Document AI & AP Automation workbench that extracts structured fields from real multi-page vendor PDFs using **Vision LLMs (GPT-4o Vision / Gemini 2.5 Flash Vision) + PyPDF geometric layout verification**, performs deterministic **3-Way Purchase Order matching (Invoice ↔ PO ↔ Goods Receipt)**, caches extraction results in **Redis** (with automatic in-memory TTL fallback), and posts verified vendor bills to an **ERP via REST APIs** (`HTTP 201 Created`).

![DocFlow AP Studio Workbench](demo/03-docflow-thumb.png)

> **Narrated Demo Walkthrough:** Watch [`demo/DocFlow-Demo.mp4`](demo/DocFlow-Demo.mp4) (`2m 27s`, 1440×900 with voiceover) · Subtitles: [`demo/DocFlow-Demo.srt`](demo/DocFlow-Demo.srt) · Transcript: [`demo/DocFlow-Demo-script.txt`](demo/DocFlow-Demo-script.txt)

## Highlights & Capabilities

- **Real Multi-Page Vendor PDF Pipeline**: Generates and parses 5 realistic 2–3 page enterprise vendor invoice PDFs (`ReportLab` + `pypdf` + `pypdfium2`), plus supports arbitrary multipart PDF drag-and-drop uploads.
- **Vision LLM + Geometric Bounding-Box Verification**: Automatically uses `OPENAI_API_KEY` (GPT-4o Vision) or `GEMINI_API_KEY` (Gemini 2.5 Flash Vision) when configured in `.env`, paired with `pypdf` `visitor_text` coordinates for pixel-accurate translucent bounding-box overlays across every page — and works 100% offline deterministically without API keys.
- **3-Way Purchase Order Validation Engine**: Reconciles vendor identity, SKU catalog, ordered vs. Goods Receipt received quantities, contracted unit prices, tax splits, and arithmetic cross-footing. Supports inline AP analyst edits and 1-click PO alignment with an immutable audit trail.
- **Live REST ERP Posting & Inspector**: Executes real `httpx` HTTP `POST` requests with `X-Idempotency-Key` and `X-API-Key` headers to either an external `ERP_API_URL` or the built-in NetSuite/SAP simulator (`/api/mock-erp/v1/invoices`), returning `ERP-JE-2026-xxxx` journal receipts and full request/response JSON audit traces.
- **Reproducible 98.09% Accuracy Benchmark (`≥ 97.4%` Target)**: Evaluates the live extraction pipeline (zero cache) across 8 multi-page PDFs (17 pages, 366 ground-truth fields across 5 production vendor PDFs + 3 OCR/layout edge-case stress PDFs).

## Sample Multi-Page Vendor Scenarios

| Sample ID | File | Pages | Lines | Scenario |
|---|---|---:|---:|---|
| `apex-cloud` | `INV-2026-8841_ApexCloud.pdf` | 2 | 8 | 100% Clean PO Match (Auto-push ready) |
| `meridian-hardware` | `INV-2026-8842_MeridianHardware.pdf` | 3 | 14 | 3-Page Clean Match across 14 hardware SKUs |
| `vanguard-logistics` | `INV-2026-8843_VanguardLogistics.pdf` | 2 | 6 | Price Variance Alert on Line 3 ($485 vs PO $420) |
| `nexus-dataops` | `INV-2026-8844_NexusDataOps.pdf` | 2 | 6 | Quantity Overage Alert on Line 2 (18 vs PO 15 seats) |
| `quantum-lab` | `INV-2026-8845_QuantumLabSupplies.pdf` | 2 | 8 | Clean Match + Complex Dual Tax Split (6.25% + 1.50%) |

## Quick Start (Local Development)

### 1. Backend (FastAPI — Port `8003`)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
.\.venv\Scripts\uvicorn main:app --host 127.0.0.1 --port 8003
```

### 2. Frontend (Next.js App Router — Port `3003`)
```powershell
cd frontend
npm install
npm run dev
```
Open **http://127.0.0.1:3003**.

### 3. Run Tests & Production Build
```powershell
# Backend pytest suite
cd backend
.\.venv\Scripts\pytest -v

# Frontend TypeScript & Next.js production build
cd frontend
npm run build
```

### 4. Docker Compose (Redis 7 + Backend + Frontend)
```bash
docker compose up --build
```
