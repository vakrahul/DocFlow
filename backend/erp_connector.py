"""REST ERP Connector (NetSuite / SAP AP Ledger) with real httpx POST + full HTTP audit trace."""

from __future__ import annotations

import hashlib
import time
from datetime import datetime, timezone
from typing import Any

import httpx

from config import settings
from models import ERPHttpAudit, ERPLedgerEntry, InvoiceRecord
from po_validator import po_validator


class ERPConnector:
    """Sends verified invoice payloads via real HTTP POST to ERP REST API."""

    def __init__(self) -> None:
        self._ledger: list[ERPLedgerEntry] = []
        self._by_idempotency: dict[str, ERPLedgerEntry] = {}
        self._seq = 1000

    def list_ledger(self) -> list[ERPLedgerEntry]:
        return list(reversed(self._ledger))

    def receive_mock_erp_invoice(
        self,
        payload: dict[str, Any],
        idempotency_key: str,
        api_key: str,
    ) -> tuple[int, dict[str, Any]]:
        """Built-in NetSuite/SAP REST v1 receiver backing /api/mock-erp/v1/invoices."""
        if not api_key:
            return 401, {"error": "Missing X-API-Key header"}

        if idempotency_key in self._by_idempotency:
            existing = self._by_idempotency[idempotency_key]
            return 200, {
                "status": "IDEMPOTENT_REPLAY",
                "message": "Entry already posted for this idempotency key.",
                "erp_system": settings.ERP_TARGET_SYSTEM,
                "journal_entry_id": existing.journal_entry_id,
                "vendor_bill_id": existing.vendor_bill_id,
                "posted_at": existing.posted_at,
                "ledger_entry": existing.model_dump(),
            }

        self._seq += 1
        now_iso = datetime.now(timezone.utc).isoformat()
        je_id = f"ERP-JE-2026-{self._seq:04d}"
        vb_id = f"VB-2026-{self._seq:04d}"

        entry = ERPLedgerEntry(
            journal_entry_id=je_id,
            vendor_bill_id=vb_id,
            invoice_id=str(payload.get("externalId") or ""),
            invoice_number=str(payload.get("invoiceNumber") or ""),
            po_number=str(payload.get("purchaseOrderRef") or ""),
            vendor_name=str(payload.get("vendor", {}).get("name") or ""),
            currency=str(payload.get("currency") or "USD"),
            subtotal=float(payload.get("subtotal") or 0.0),
            tax_amount=float(payload.get("taxAmount") or 0.0),
            total_amount=float(payload.get("totalAmount") or 0.0),
            gl_account=str(payload.get("glAccount") or "6100-AP-General"),
            cost_center=str(payload.get("costCenter") or "CC-1000-CORP"),
            status="POSTED",
            idempotency_key=idempotency_key,
            posted_at=now_iso,
            erp_system=settings.ERP_TARGET_SYSTEM,
        )
        self._ledger.append(entry)
        self._by_idempotency[idempotency_key] = entry

        return 201, {
            "status": "CREATED",
            "erp_system": settings.ERP_TARGET_SYSTEM,
            "journal_entry_id": je_id,
            "vendor_bill_id": vb_id,
            "idempotency_key": idempotency_key,
            "three_way_match_audit": "VERIFIED",
            "posting_period": payload.get("postingPeriod"),
            "posted_at": now_iso,
            "ledger_entry": entry.model_dump(),
        }

    async def push_invoice(
        self,
        record: InvoiceRecord,
        asgi_app: Any = None,
        override_reason: str | None = None,
    ) -> tuple[ERPLedgerEntry, ERPHttpAudit]:
        """Build ERP vendor bill JSON and send real HTTP POST via httpx."""
        ext = record.extracted
        po = po_validator.get_purchase_order(ext.po_number)

        idem_seed = f"{ext.invoice_number}:{ext.po_number}:{ext.total_amount:.2f}:{record.id}"
        idempotency_key = "docflow-" + hashlib.sha256(idem_seed.encode()).hexdigest()[:20]

        posting_period = ext.invoice_date[:7] if len(ext.invoice_date) >= 7 else "2026-02"
        payload: dict[str, Any] = {
            "externalId": record.id,
            "idempotencyKey": idempotency_key,
            "documentType": "VENDOR_BILL",
            "invoiceNumber": ext.invoice_number,
            "purchaseOrderRef": ext.po_number,
            "goodsReceiptRef": po.gr_number if po else None,
            "invoiceDate": ext.invoice_date,
            "dueDate": ext.due_date,
            "paymentTerms": ext.payment_terms,
            "postingPeriod": posting_period,
            "currency": ext.currency,
            "vendor": {
                "name": ext.vendor_name,
                "taxId": ext.vendor_tax_id,
                "address": ext.vendor_address,
            },
            "glAccount": po.gl_account if po else "6100-AP-Unclassified",
            "costCenter": po.cost_center if po else "CC-1000-CORP",
            "department": po.department if po else "Accounts Payable",
            "approver": po.approver if po else "AP Controller",
            "subtotal": ext.subtotal,
            "taxAmount": ext.tax_amount,
            "totalAmount": ext.total_amount,
            "threeWayMatch": {
                "verified": record.validation.gate == "VERIFIED_READY",
                "gate": record.validation.gate,
                "totalVariance": record.validation.total_variance,
                "overrideReason": override_reason,
            },
            "lines": [
                {
                    "lineNumber": li.line_number,
                    "sku": li.sku,
                    "description": li.description,
                    "quantity": li.quantity,
                    "unitPrice": li.unit_price,
                    "lineTotal": li.line_total,
                    "glAccount": po.gl_account if po else "6100-AP-Unclassified",
                }
                for li in ext.line_items
            ],
        }

        target_url = settings.resolved_erp_url
        req_headers = {
            "Content-Type": "application/json",
            "Accept": "application/json",
            "X-API-Key": settings.ERP_API_KEY,
            "X-Idempotency-Key": idempotency_key,
            "X-DocFlow-Source": "DocFlow-Automation-Engine/1.0",
        }
        masked_headers = {
            **req_headers,
            "X-API-Key": f"{settings.ERP_API_KEY[:6]}***{settings.ERP_API_KEY[-4:]}"
            if len(settings.ERP_API_KEY) >= 10
            else "***",
        }

        t0 = time.perf_counter()
        response: httpx.Response | None = None

        # Use real HTTP POST over TCP first; if calling built-in mock ERP under in-process ASGI tests,
        # transparently route real HTTP POST over httpx.ASGITransport(app=asgi_app).
        if not settings.using_mock_erp:
            async with httpx.AsyncClient(timeout=20.0) as client:
                response = await client.post(target_url, json=payload, headers=req_headers)
        else:
            try:
                async with httpx.AsyncClient(timeout=5.0) as client:
                    response = await client.post(target_url, json=payload, headers=req_headers)
            except httpx.ConnectError:
                if asgi_app is None:
                    raise
                transport = httpx.ASGITransport(app=asgi_app)
                async with httpx.AsyncClient(
                    transport=transport,
                    base_url=f"http://127.0.0.1:{settings.BACKEND_PORT}",
                    timeout=10.0,
                ) as client:
                    response = await client.post(
                        "/api/mock-erp/v1/invoices", json=payload, headers=req_headers
                    )

        duration_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        try:
            resp_body = response.json()
        except Exception:
            resp_body = {"raw": response.text}

        audit = ERPHttpAudit(
            method="POST",
            url=target_url,
            request_headers=masked_headers,
            request_body=payload,
            status_code=response.status_code,
            response_headers=dict(response.headers),
            response_body=resp_body,
            duration_ms=duration_ms,
            timestamp=datetime.now(timezone.utc).isoformat(),
        )

        if response.status_code not in (200, 201):
            raise RuntimeError(
                f"ERP REST API rejected invoice with HTTP {response.status_code}: {resp_body}"
            )

        if "ledger_entry" in resp_body:
            entry = ERPLedgerEntry.model_validate(resp_body["ledger_entry"])
        else:
            # Normalize external ERP response into ERPLedgerEntry
            self._seq += 1
            entry = ERPLedgerEntry(
                journal_entry_id=str(
                    resp_body.get("journal_entry_id")
                    or resp_body.get("id")
                    or f"ERP-JE-2026-{self._seq:04d}"
                ),
                vendor_bill_id=str(
                    resp_body.get("vendor_bill_id") or f"VB-2026-{self._seq:04d}"
                ),
                invoice_id=record.id,
                invoice_number=ext.invoice_number,
                po_number=ext.po_number,
                vendor_name=ext.vendor_name,
                currency=ext.currency,
                subtotal=ext.subtotal,
                tax_amount=ext.tax_amount,
                total_amount=ext.total_amount,
                gl_account=po.gl_account if po else "6100-AP-General",
                cost_center=po.cost_center if po else "CC-1000-CORP",
                status="POSTED",
                idempotency_key=idempotency_key,
                posted_at=datetime.now(timezone.utc).isoformat(),
                erp_system=settings.ERP_TARGET_SYSTEM,
            )
            self._ledger.append(entry)

        return entry, audit


erp_connector = ERPConnector()
