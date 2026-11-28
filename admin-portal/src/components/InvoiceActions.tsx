"use client";

import { useState } from "react";

const GREEN = "#166534";

type InvoiceLine = { label: string; detail: string; amountLabel: string };
type Invoice = {
  number: string;
  status: string;
  issuedOn: string;
  fromName: string;
  fromLines: string[];
  toName: string;
  toLines: string[];
  lines: InvoiceLine[];
  totalLabel: string;
  note: string;
};

type Props = {
  kind: "payment" | "wallet" | "shop" | "payout";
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
            <p className="mt-2 text-base font-extrabold text-gray-900">{invoice.number}</p>
            <p className="mt-1 text-sm font-semibold text-gray-500">{invoice.status} · {invoice.issuedOn}</p>
            <p className="mt-5 text-xs font-extrabold uppercase tracking-wide text-gray-500">From</p>
            <p className="mt-1 font-extrabold text-gray-900">{invoice.fromName}</p>
            {invoice.fromLines.map((line) => (
              <p key={line} className="text-sm text-gray-600">{line}</p>
            ))}
            <p className="mt-4 text-xs font-extrabold uppercase tracking-wide text-gray-500">Billed to</p>
            <p className="mt-1 font-extrabold text-gray-900">{invoice.toName}</p>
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
            <div className="mt-2 flex items-center justify-between">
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
