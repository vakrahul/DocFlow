"""End-to-end pytest suite for DocFlow backend."""

from __future__ import annotations

import sys
from pathlib import Path

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from cache import extraction_cache  # noqa: E402
from main import app  # noqa: E402
from sample_pdfs import ensure_sample_pdfs  # noqa: E402


client = TestClient(app)


def test_health_and_sample_catalog():
    resp = client.get("/api/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["port"] == 8003
    assert "cache" in data

    samples_resp = client.get("/api/samples")
    assert samples_resp.status_code == 200
    samples = samples_resp.json()
    assert len(samples) == 5
    by_id = {s["sample_id"]: s for s in samples}
    assert by_id["apex-cloud"]["page_count"] == 2
    assert by_id["meridian-hardware"]["page_count"] == 3
    assert by_id["meridian-hardware"]["line_count"] == 14
    assert by_id["vanguard-logistics"]["scenario_type"] == "price_variance"
    assert by_id["nexus-dataops"]["scenario_type"] == "qty_variance"
    assert by_id["quantum-lab"]["scenario_type"] == "complex_tax"


def test_multipage_extraction_and_3way_po_clean_match():
    extraction_cache.clear()
    # Process 3-page, 14-line Meridian Hardware PDF
    resp = client.post("/api/invoices/process-sample/meridian-hardware")
    assert resp.status_code == 200
    rec = resp.json()
    ext = rec["extracted"]
    val = rec["validation"]

    assert ext["vendor_name"] == "Meridian Enterprise Hardware Corp."
    assert ext["invoice_number"] == "INV-2026-8842"
    assert ext["po_number"] == "PO-2026-1042"
    assert ext["page_count"] == 3
    assert len(ext["line_items"]) == 14
    assert ext["redis_cache_hit"] is False
    assert len(ext["bounding_boxes"]) >= 16

    # Verify lines span all 3 pages
    pages_seen = {li["page_number"] for li in ext["line_items"]}
    assert pages_seen == {1, 2, 3}

    # Verify 3-way PO validation
    assert val["po_found"] is True
    assert val["vendor_match"] is True
    assert val["math_verified"] is True
    assert val["gate"] == "VERIFIED_READY"
    assert val["matched_lines"] == 14
    assert val["total_variance"] == 0.0

    # Verify PNG page rendering for all 3 pages
    for page_num in (1, 2, 3):
        png_resp = client.get(f"/api/invoices/{rec['id']}/page/{page_num}")
        assert png_resp.status_code == 200
        assert png_resp.headers["content-type"] == "image/png"
        assert png_resp.content[:8] == b"\x89PNG\r\n\x1a\n"
        assert len(png_resp.content) > 5000


def test_redis_or_ttl_cache_hit_on_reprocess():
    extraction_cache.clear()
    r1 = client.post("/api/invoices/process-sample/apex-cloud")
    assert r1.status_code == 200
    assert r1.json()["extracted"]["redis_cache_hit"] is False

    r2 = client.post("/api/invoices/process-sample/apex-cloud")
    assert r2.status_code == 200
    assert r2.json()["extracted"]["redis_cache_hit"] is True
    assert r2.json()["extracted"]["pdf_sha256"] == r1.json()["extracted"]["pdf_sha256"]


def test_complex_tax_split_quantum_lab():
    resp = client.post("/api/invoices/process-sample/quantum-lab")
    assert resp.status_code == 200
    rec = resp.json()
    ext = rec["extracted"]
    assert ext["invoice_number"] == "INV-2026-8845"
    assert len(ext["line_items"]) == 8
    assert len(ext["tax_breakdown"]) == 2
    assert abs(ext["tax_rate"] - 0.0775) < 0.0005
    assert rec["validation"]["gate"] == "VERIFIED_READY"


def test_price_variance_detection_inline_fix_and_erp_push():
    resp = client.post("/api/invoices/process-sample/vanguard-logistics")
    assert resp.status_code == 200
    rec = resp.json()
    assert rec["validation"]["gate"] == "NEEDS_REVIEW"

    # Line 3 should be PRICE_VARIANCE ($485 vs $420)
    line3 = next(
        lr for lr in rec["validation"]["line_results"] if lr["line_number"] == 3
    )
    assert line3["sku"] == "FRT-COLD-400"
    assert line3["status"] == "PRICE_VARIANCE"
    assert line3["invoiced_unit_price"] == 485.0
    assert line3["po_unit_price"] == 420.0
    assert line3["variance_amount"] == 780.0

    # Pushing before resolution must be rejected (422)
    blocked_push = client.post(f"/api/invoices/{rec['id']}/push-erp")
    assert blocked_push.status_code == 422

    # Fix Line 3 unit price to PO contracted $420.00
    patch_resp = client.patch(
        f"/api/invoices/{rec['id']}/lines",
        json={
            "lines": [{"line_number": 3, "quantity": 12, "unit_price": 420.00}],
            "reason": "Adjusted to PO-2026-1043 contracted freight rate",
        },
    )
    assert patch_resp.status_code == 200
    fixed = patch_resp.json()
    assert fixed["validation"]["gate"] == "VERIFIED_READY"
    assert fixed["validation"]["total_variance"] == 0.0
    assert len(fixed["edit_history"]) == 1

    # Now push verified entry via REST API to ERP
    push_resp = client.post(f"/api/invoices/{rec['id']}/push-erp")
    assert push_resp.status_code == 200
    posted = push_resp.json()
    assert posted["status"] == "POSTED_TO_ERP"
    assert posted["erp_audit"]["status_code"] == 201
    assert posted["erp_entry"]["journal_entry_id"].startswith("ERP-JE-2026-")

    ledger_resp = client.get("/api/erp-ledger")
    assert ledger_resp.status_code == 200
    ids = {e["journal_entry_id"] for e in ledger_resp.json()}
    assert posted["erp_entry"]["journal_entry_id"] in ids


def test_quantity_variance_detection_and_resolution():
    resp = client.post("/api/invoices/process-sample/nexus-dataops")
    assert resp.status_code == 200
    rec = resp.json()
    assert rec["validation"]["gate"] == "NEEDS_REVIEW"

    line2 = next(
        lr for lr in rec["validation"]["line_results"] if lr["line_number"] == 2
    )
    assert line2["sku"] == "NXS-SEAT-PRO"
    assert line2["status"] == "QTY_VARIANCE"
    assert line2["invoiced_qty"] == 18.0
    assert line2["po_qty"] == 15.0

    # Resolve qty 18 -> 15
    patch_resp = client.patch(
        f"/api/invoices/{rec['id']}/lines",
        json={"lines": [{"line_number": 2, "quantity": 15, "unit_price": 290.00}]},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["validation"]["gate"] == "VERIFIED_READY"


def test_multipart_pdf_upload_endpoint():
    paths = ensure_sample_pdfs()
    pdf_bytes = paths["apex-cloud"].read_bytes()
    resp = client.post(
        "/api/invoices/upload",
        files={"file": ("Uploaded_ApexCloud.pdf", pdf_bytes, "application/pdf")},
    )
    assert resp.status_code == 200
    rec = resp.json()
    assert rec["filename"] == "Uploaded_ApexCloud.pdf"
    assert rec["extracted"]["invoice_number"] == "INV-2026-8841"
    assert rec["validation"]["gate"] == "VERIFIED_READY"


def test_reproducible_accuracy_benchmark_meets_target():
    resp = client.post("/api/benchmark/run")
    assert resp.status_code == 200
    report = resp.json()
    assert report["documents_evaluated"] == 8
    assert report["total_pages_parsed"] >= 16
    assert report["overall_accuracy_pct"] >= 97.4
    assert len(report["categories"]) == 4
