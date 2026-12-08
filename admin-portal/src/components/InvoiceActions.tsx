"use client";

import { useState } from "react";

const GREEN = "#166534";

type InvoiceLine = { label: string; detail: string; amountLabel: string };
type InvoiceTaxBreakdown = {
  sac?: string;
  taxableLabel: string;
  cgstLabel?: string;
  sgstLabel?: string;
  igstLabel?: string;
  totalTaxLabel: string;
  rateLabel?: string;
  note?: string;
};
type InvoiceAllocation = { label: string; amountLabel: string };
type InvoiceReconciliationRow = {
  label: string;
  grossLabel: string;
  taxableLabel: string;
  cgstLabel?: string;
  sgstLabel?: string;
  igstLabel?: string;
  taxLabel: string;
};
type InvoiceTableItem = {
  index: number;
  title: string;
  subtitle?: string;
  sac: string;
  qty: number;
  priceInclLabel: string;
  creditAdjLabel: string;
  payableLabel: string;
};
type RenewalCreditBox = {
  heading: string;
  previousInvoiceLabel: string;
  leftoverLabel: string;
  deductionLabel: string;
  carriedForwardLabel: string;
  note: string;
};
type Invoice = {
  number: string;
  title?: string;
  subtitle?: string;
  isSample?: boolean;
  status: string;
  issuedOn: string;
  placeOfSupply?: string;
  reverseCharge?: string;
  paymentRef?: string;
  linkedDocLabel?: string;
  offerCode?: string;
  isB2B?: boolean;
  recipientGstin?: string;
  irn?: string;
  fromLabel?: string;
  fromName: string;
  fromLines: string[];
  serviceLocationName?: string;
  serviceLocationLines?: string[];
  generatedByName?: string;
  generatedByLines?: string[];
  toLabel?: string;
  toName: string;
  toLines: string[];
  items?: InvoiceTableItem[];
  lines: InvoiceLine[];
  taxSectionHeading?: string;
  taxSummary?: InvoiceTaxBreakdown;
  amountInWords?: string;
  bottomBanner?: string;
  renewalCreditBox?: RenewalCreditBox;
  footerLeft?: string[];
  footerRight?: string[];
  allocations?: InvoiceAllocation[];
  reconciliation?: InvoiceReconciliationRow[];
  totalLabel: string;
  note: string;
};

type Props = {
  kind: "payment" | "wallet" | "shop" | "payout" | "credit-note" | "tax-invoice";
  id: string;
};

export default function InvoiceActions({ kind, id }: Props) {
  const [open, setOpen] = useState(false);
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [busy, setBusy] = useState<"view" | "download" | null>(null);
  const [error, setError] = useState("");

  const token = () => localStorage.getItem("zonofit_portal_token") || "";

  const viewInvoice = async (event: React.MouseEvent) => {
    event.stopPropagation();
    event.preventDefault();
    if (busy || !id) return;
    setBusy("view");
    setError("");
    try {
      const res = await fetch(`/api/invoices/${kind}/${encodeURIComponent(id)}`, {
        headers: { Authorization: `Bearer ${token()}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.invoice) {
        throw new Error(data.message || "That invoice is not available yet.");
      }
      setInvoice(data.invoice);
      setOpen(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "That invoice is not available yet.");
    } finally {
      setBusy(null);
    }
  };

  const downloadInvoice = async (event: React.MouseEvent) => {
    event.stopPropagation();
    event.preventDefault();
    if (busy || !id) return;
    setBusy("download");
    setError("");
    try {
      const res = await fetch(`/api/invoices/${kind}/${encodeURIComponent(id)}?format=pdf`, {
        headers: { Authorization: `Bearer ${token()}` },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || "That invoice is not available yet.");
      }
      const blob = await res.blob();
      const header = res.headers.get("Content-Disposition") || "";
      const named = /filename="([^"]+)"/.exec(header)?.[1];
      const filename = named || `${invoice?.number || "ZonoFit-invoice"}.pdf`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not download the invoice.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <div className="inline-flex flex-wrap items-center justify-end gap-2" onClick={(event) => event.stopPropagation()}>
        <button
          type="button"
          onClick={viewInvoice}
          disabled={busy !== null}
          className="rounded-xl border-[1.5px] bg-white px-3 py-1.5 text-xs font-extrabold disabled:opacity-60"
          style={{ borderColor: GREEN, color: GREEN }}
        >
          {busy === "view" ? "Opening…" : "View invoice"}
        </button>
        <button
          type="button"
          onClick={downloadInvoice}
          disabled={busy !== null}
          className="rounded-xl px-3 py-1.5 text-xs font-extrabold text-white disabled:opacity-60"
          style={{ backgroundColor: GREEN }}
        >
          {busy === "download" ? "Saving…" : "Download"}
        </button>
      </div>
      {error ? <p className="mt-1 text-right text-[11px] font-semibold text-red-600">{error}</p> : null}
      {open && invoice ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center"
          onClick={(event) => {
            event.stopPropagation();
            setOpen(false);
          }}
        >
          <div
            className="max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-6 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <p className="text-xl font-black" style={{ color: GREEN }}>ZonoFit</p>
            {invoice.isSample ? (
              <p className="mt-1 rounded-md bg-amber-50 px-2 py-1 text-xs font-extrabold text-amber-800">
                SAMPLE — Pending CA approval (not for live billing)
              </p>
            ) : null}
            <p className="mt-2 text-base font-extrabold text-gray-900">
              {invoice.title ? `${invoice.title} · ` : ""}
              {invoice.number}
            </p>
            {invoice.subtitle ? <p className="mt-0.5 text-xs font-bold text-gray-700">{invoice.subtitle}</p> : null}
            <p className="mt-1 text-sm font-semibold text-gray-500">{invoice.status} · {invoice.issuedOn}</p>
            {invoice.placeOfSupply ? (
              <p className="mt-1 text-xs text-gray-600">
                Place of supply: {invoice.placeOfSupply} · Reverse charge: {invoice.reverseCharge || "No"}
                {invoice.isB2B ? " · B2B" : ""}
              </p>
            ) : null}
            {invoice.linkedDocLabel ? <p className="text-xs text-gray-600">Linked: {invoice.linkedDocLabel}</p> : null}
            {invoice.offerCode ? <p className="text-xs text-gray-600">Offer: {invoice.offerCode}</p> : null}
            {invoice.irn ? <p className="text-xs text-gray-600">IRN: {invoice.irn}</p> : null}
            <p className="mt-5 text-xs font-extrabold uppercase tracking-wide text-gray-500">{invoice.fromLabel || "From"}</p>
            <p className="mt-1 font-extrabold text-gray-900">{invoice.fromName}</p>
            {invoice.fromLines.map((line) => (
              <p key={line} className="text-sm text-gray-600">{line}</p>
            ))}
            {invoice.serviceLocationName ? (
              <>
                <p className="mt-4 text-xs font-extrabold uppercase tracking-wide text-gray-500">Service Location</p>
                <p className="mt-1 font-extrabold text-gray-900">{invoice.serviceLocationName}</p>
                {(invoice.serviceLocationLines || []).map((line) => (
                  <p key={line} className="text-sm text-gray-600">{line}</p>
                ))}
              </>
            ) : null}
            {invoice.generatedByName ? (
              <>
                <p className="mt-4 text-xs font-extrabold uppercase tracking-wide text-gray-500">Facilitator</p>
                <p className="mt-1 font-extrabold text-gray-900">{invoice.generatedByName}</p>
                {(invoice.generatedByLines || []).map((line) => (
                  <p key={line} className="text-sm text-gray-600">{line}</p>
                ))}
              </>
            ) : null}
            <p className="mt-4 text-xs font-extrabold uppercase tracking-wide text-gray-500">{invoice.toLabel || "Billed to"}</p>
            <p className="mt-1 font-extrabold text-gray-900">{invoice.toName}</p>
            {invoice.recipientGstin ? <p className="text-xs font-semibold text-gray-700">GSTIN: {invoice.recipientGstin}</p> : null}
            {invoice.toLines.map((line) => (
              <p key={line} className="text-sm text-gray-600">{line}</p>
            ))}
            <div className="mt-4 divide-y divide-gray-100 border-t border-gray-100">
              {invoice.lines.map((line) => (
                <div key={`${line.label}-${line.amountLabel}`} className="flex items-start justify-between gap-4 py-3">
                  <div>
                    <p className="font-bold text-gray-900">{line.label}</p>
                    {line.detail ? <p className="text-sm text-gray-500">{line.detail}</p> : null}
                  </div>
                  <p className="font-extrabold text-gray-900">{line.amountLabel}</p>
                </div>
              ))}
            </div>
            {invoice.taxSummary ? (
              <div className="mt-4 rounded-xl border border-gray-200 bg-gray-50 p-3 text-xs">
                <p className="font-extrabold uppercase tracking-wide text-gray-600">
                  {invoice.taxSectionHeading || "Tax Details"}
                </p>
                <div className="mt-2 space-y-1">
                  {invoice.taxSummary.sac ? (
                    <div className="flex justify-between gap-2">
                      <span className="text-gray-600">SAC / Rate</span>
                      <span className="font-semibold text-gray-900">
                        {invoice.taxSummary.sac} · {invoice.taxSummary.rateLabel || "5%"}
                      </span>
                    </div>
                  ) : null}
                  <div className="flex justify-between gap-2">
                    <span className="text-gray-600">Taxable value</span>
                    <span className="font-semibold text-gray-900">{invoice.taxSummary.taxableLabel}</span>
                  </div>
                  {invoice.taxSummary.cgstLabel ? (
                    <div className="flex justify-between gap-2">
                      <span className="text-gray-600">CGST (2.5%)</span>
                      <span className="font-semibold text-gray-900">{invoice.taxSummary.cgstLabel}</span>
                    </div>
                  ) : null}
                  {invoice.taxSummary.sgstLabel ? (
                    <div className="flex justify-between gap-2">
                      <span className="text-gray-600">SGST (2.5%)</span>
                      <span className="font-semibold text-gray-900">{invoice.taxSummary.sgstLabel}</span>
                    </div>
                  ) : null}
                  <div className="flex justify-between gap-2 border-t border-gray-200 pt-1">
                    <span className="font-bold text-gray-800">Total tax (5%)</span>
                    <span className="font-extrabold text-gray-900">{invoice.taxSummary.totalTaxLabel}</span>
                  </div>
                  {invoice.taxSummary.note ? <p className="pt-1 text-gray-500">{invoice.taxSummary.note}</p> : null}
                </div>
              </div>
            ) : null}
            {invoice.amountInWords ? (
              <p className="mt-3 text-xs font-bold text-gray-800">Amount in words: {invoice.amountInWords}</p>
            ) : null}
            {invoice.bottomBanner ? (
              <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-bold text-emerald-950">
                {invoice.bottomBanner}
              </div>
            ) : null}
            {invoice.renewalCreditBox ? (
              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs">
                <p className="font-extrabold uppercase tracking-wide text-amber-900">{invoice.renewalCreditBox.heading}</p>
                <div className="mt-2 space-y-1">
                  <div className="flex justify-between gap-2">
                    <span className="text-gray-700">{invoice.renewalCreditBox.previousInvoiceLabel}</span>
                    <span className="font-semibold text-gray-900">{invoice.renewalCreditBox.leftoverLabel}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-gray-700">Less: 20% expiry deduction</span>
                    <span className="font-semibold text-gray-900">{invoice.renewalCreditBox.deductionLabel}</span>
                  </div>
                  <div className="flex justify-between gap-2 border-t border-amber-200 pt-1">
                    <span className="font-bold text-gray-900">Credit carried forward / adjusted on this invoice</span>
                    <span className="font-extrabold text-gray-900">{invoice.renewalCreditBox.carriedForwardLabel}</span>
                  </div>
                  <p className="pt-1 text-[11px] text-amber-900">{invoice.renewalCreditBox.note}</p>
                </div>
              </div>
            ) : null}
            {invoice.allocations && invoice.allocations.length > 0 ? (
              <div className="mt-3 rounded-xl border border-gray-200 bg-gray-50 p-3 text-xs">
                <p className="font-extrabold uppercase tracking-wide text-gray-600">Payment Allocations</p>
                <div className="mt-2 space-y-1">
                  {invoice.allocations.map((alloc) => (
                    <div key={`${alloc.label}-${alloc.amountLabel}`} className="flex justify-between gap-2">
                      <span className="text-gray-600">{alloc.label}</span>
                      <span className="font-bold text-gray-900">{alloc.amountLabel}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
            {invoice.reconciliation && invoice.reconciliation.length > 0 ? (
              <div className="mt-3 rounded-xl border border-gray-200 bg-gray-50 p-3 text-xs">
                <p className="font-extrabold uppercase tracking-wide text-gray-600">Tax Reconciliation</p>
                <div className="mt-2 space-y-1.5">
                  {invoice.reconciliation.map((row) => (
                    <div key={row.label} className="border-b border-gray-100 pb-1 last:border-0">
                      <p className="font-bold text-gray-800">{row.label}</p>
                      <p className="text-gray-600">
                        Gross {row.grossLabel} · Taxable {row.taxableLabel} · Tax {row.taxLabel}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
            <div className="mt-4 flex items-center justify-between">
              <p className="text-lg font-black text-gray-900">Total</p>
              <p className="text-lg font-black" style={{ color: GREEN }}>{invoice.totalLabel}</p>
            </div>
            <p className="mt-3 text-sm leading-5 text-gray-500">{invoice.note}</p>
            <button
              type="button"
              onClick={downloadInvoice}
              disabled={busy !== null}
              className="mt-5 w-full rounded-xl py-3 text-sm font-extrabold text-white disabled:opacity-60"
              style={{ backgroundColor: GREEN }}
            >
              {busy === "download" ? "Saving…" : "Download"}
            </button>
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                setOpen(false);
              }}
              className="mt-2 w-full rounded-xl border-[1.5px] bg-white py-3 text-sm font-extrabold"
              style={{ borderColor: GREEN, color: GREEN }}
            >
              Close
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
