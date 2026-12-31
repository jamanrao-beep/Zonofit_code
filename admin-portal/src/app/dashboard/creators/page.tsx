"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Megaphone, Pencil, Plus, Power, Trash2, X } from "lucide-react";

type CreatorUse = {
  id: string;
  memberName: string;
  memberPhone: string;
  createdAt: string;
  billPaise: number;
  discountPaise: number;
  chargedPaise: number;
  commissionPaise: number;
  status: string;
};

type CreatorRow = {
  id: string;
  code: string;
  creatorName: string;
  city: string;
  discountPercent: number;
  commissionPercent: number;
  isActive: boolean;
  expiresAt?: string | null;
  isExpired?: boolean;
  paidUses: number;
  billPaise: number;
  discountPaise: number;
  chargedPaise: number;
  commissionPaise: number;
  legacyUses: number;
  legacyNote: string | null;
  uses: CreatorUse[];
};

function rupees(paise: number): string {
  const whole = paise % 100 === 0;
  return `₹${(paise / 100).toLocaleString("en-IN", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function when(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

async function readApi(res: Response): Promise<{ message?: string; creators?: CreatorRow[]; [key: string]: unknown }> {
  const text = await res.text();
  if (!text.trim()) {
    throw new Error(
      res.ok
        ? "The creator list came back empty. Try again."
        : "The creator service did not respond. Try again."
    );
  }
  try {
    return JSON.parse(text) as { message?: string; creators?: CreatorRow[]; [key: string]: unknown };
  } catch {
    throw new Error("The creator service sent a broken response. Try again.");
  }
}

function billExampleNote(name: string, discountPct: number, commissionPct: number) {
  const sampleBill = 1500;
  const userSaves = Math.floor((sampleBill * Math.max(0, Math.min(95, discountPct))) / 100);
  const creatorEarns = Math.floor((sampleBill * Math.max(0, Math.min(100, commissionPct))) / 100);
  const who = name.trim() || "Creator";
  return `Members get ${discountPct}% off the membership bill. ${who} earns ${commissionPct}% after confirmed payment (e.g. on ₹1,500 bill: member saves ₹${userSaves}, ${who} earns ₹${creatorEarns}).`;
}

export default function AdminCreatorsPage() {
  const [creators, setCreators] = useState<CreatorRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: "",
    code: "",
    city: "Udaipur",
    discountPercent: "10",
    commissionPercent: "5",
    validDays: "7",
  });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editForm, setEditForm] = useState({
    name: "",
    code: "",
    city: "Udaipur",
    discountPercent: "10",
    commissionPercent: "5",
    validDays: "",
  });

  const load = async () => {
    try {
      const token = localStorage.getItem("zonofit_portal_token");
      const res = await fetch("/api/admin/creators", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await readApi(res);
      if (!res.ok) throw new Error(data?.message || "Could not load creator codes.");
      setLoadError(null);
      setCreators(data.creators || []);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not load creator codes.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const token = localStorage.getItem("zonofit_portal_token");
        const res = await fetch("/api/admin/creators", {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await readApi(res);
        if (cancelled) return;
        if (!res.ok) throw new Error(data?.message || "Could not load creator codes.");
        setLoadError(null);
        setCreators(data.creators || []);
      } catch (err) {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : "Could not load creator codes.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const createCode = async (event: FormEvent) => {
    event.preventDefault();
    const discountNum = Number(form.discountPercent);
    const commissionNum = Number(form.commissionPercent);
    if (!Number.isInteger(discountNum) || discountNum < 0 || discountNum > 95) {
      alert("Member discount % must be a whole number between 0 and 95.");
      return;
    }
    if (!Number.isInteger(commissionNum) || commissionNum < 0 || commissionNum > 100) {
      alert("Creator commission % must be a whole number between 0 and 100.");
      return;
    }
    setSaving(true);
    try {
      const token = localStorage.getItem("zonofit_portal_token");
      const res = await fetch("/api/admin/creators", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: form.name,
          code: form.code,
          city: form.city || "Udaipur",
          discountPercent: discountNum,
          commissionPercent: commissionNum,
          allowedPlanTypes: "MONTHLY",
          ...(form.validDays.trim() !== "" ? { validDays: Number(form.validDays) } : {}),
        }),
      });
      const data = await readApi(res);
      if (!res.ok) throw new Error(data?.message || "Could not create that creator code.");
      setForm({ name: "", code: "", city: "Udaipur", discountPercent: "10", commissionPercent: "5", validDays: "7" });
      setShowForm(false);
      await load();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Could not create that creator code.");
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (creator: CreatorRow) => {
    setEditingId(creator.id);
    setEditForm({
      name: creator.creatorName,
      code: creator.code,
      city: creator.city || "Udaipur",
      discountPercent: String(creator.discountPercent),
      commissionPercent: String(creator.commissionPercent),
      validDays: "",
    });
  };

  const saveEdit = async (event: FormEvent, creatorId: string) => {
    event.preventDefault();
    const discountNum = Number(editForm.discountPercent);
    const commissionNum = Number(editForm.commissionPercent);
    if (!Number.isInteger(discountNum) || discountNum < 0 || discountNum > 95) {
      alert("Member discount % must be a whole number between 0 and 95.");
      return;
    }
    if (!Number.isInteger(commissionNum) || commissionNum < 0 || commissionNum > 100) {
      alert("Creator commission % must be a whole number between 0 and 100.");
      return;
    }
    setEditSaving(true);
    try {
      const token = localStorage.getItem("zonofit_portal_token");
      const res = await fetch(`/api/admin/creators/${creatorId}`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: editForm.name,
          code: editForm.code,
          city: editForm.city || "Udaipur",
          discountPercent: discountNum,
          commissionPercent: commissionNum,
          ...(editForm.validDays.trim() !== ""
            ? editForm.validDays === "0"
              ? { expiresAt: null }
              : { validDays: Number(editForm.validDays) }
            : {}),
        }),
      });
      const data = await readApi(res);
      if (!res.ok) throw new Error(data?.message || "Could not update that creator code.");
      setEditingId(null);
      await load();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Could not update that creator code.");
    } finally {
      setEditSaving(false);
    }
  };

  const toggle = async (creator: CreatorRow) => {
    if (!confirm(`${creator.isActive ? "Pause" : "Turn on"} ${creator.code} for ${creator.creatorName}?`)) return;
    try {
      const token = localStorage.getItem("zonofit_portal_token");
      const res = await fetch(`/api/admin/creators/${creator.id}`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ isActive: !creator.isActive }),
      });
      const data = await readApi(res);
      if (!res.ok) throw new Error(data?.message || "Could not update that code.");
      await load();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Could not update that code.");
    }
  };

  const removeCode = async (creator: CreatorRow) => {
    if (!confirm(`Delete ${creator.code} permanently?`)) return;
    try {
      const token = localStorage.getItem("zonofit_portal_token");
      const res = await fetch(`/api/admin/creators/${creator.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await readApi(res);
      if (!res.ok) throw new Error(data?.message || "Could not delete that code.");
      await load();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Could not delete that code.");
    }
  };

  const copy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      alert(code);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-8 p-8">
      <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="mb-2 text-3xl font-bold text-black">Creators</h1>
          <p className="max-w-2xl text-gray-600">
            Personal codes for people marketing ZonoFit. Set each creator&apos;s member discount % and commission % — commissions credit after the payment is confirmed.
          </p>
        </div>
        <button
          onClick={() => setShowForm((open) => !open)}
          className="flex items-center gap-2 rounded-xl bg-black px-5 py-2.5 font-bold text-white shadow-md transition-colors hover:bg-gray-800"
        >
          <Plus size={18} /> New creator
        </button>
      </div>

      {showForm && (
        <form onSubmit={createCode} className="rounded-3xl border border-gray-200 bg-white p-6 shadow-lg">
          <h2 className="mb-4 text-lg font-bold text-black">Send a code to a creator</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-6">
            <label className="block text-sm font-bold text-gray-700">
              Creator name
              <input
                required
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                placeholder="Creator name"
                className="mt-2 w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-black"
              />
            </label>
            <label className="block text-sm font-bold text-gray-700">
              Code
              <input
                value={form.code}
                onChange={(event) => setForm({ ...form, code: event.target.value.toUpperCase() })}
                placeholder="Leave blank to auto-generate"
                className="mt-2 w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm uppercase focus:outline-none focus:ring-2 focus:ring-black"
              />
            </label>
            <label className="block text-sm font-bold text-gray-700">
              City
              <input
                value={form.city}
                onChange={(event) => setForm({ ...form, city: event.target.value })}
                className="mt-2 w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-black"
              />
            </label>
            <label className="block text-sm font-bold text-gray-700">
              User discount (%)
              <input
                type="number"
                required
                min={0}
                max={95}
                step={1}
                value={form.discountPercent}
                onChange={(event) => setForm({ ...form, discountPercent: event.target.value })}
                className="mt-2 w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-black"
              />
            </label>
            <label className="block text-sm font-bold text-gray-700">
              Creator earn (%)
              <input
                type="number"
                required
                min={0}
                max={100}
                step={1}
                value={form.commissionPercent}
                onChange={(event) => setForm({ ...form, commissionPercent: event.target.value })}
                className="mt-2 w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-black"
              />
            </label>
            <label className="block text-sm font-bold text-gray-700">
              Expires in (days)
              <input
                type="number"
                min={0}
                max={3650}
                step={1}
                value={form.validDays}
                onChange={(event) => setForm({ ...form, validDays: event.target.value })}
                placeholder="7 (0 = never)"
                className="mt-2 w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-black"
              />
            </label>
          </div>
          <p className="mt-3 text-sm text-emerald-800 bg-emerald-50 rounded-xl px-3.5 py-2 border border-emerald-100">
            {billExampleNote(form.name, Number(form.discountPercent) || 0, Number(form.commissionPercent) || 0)}
          </p>
          <button
            type="submit"
            disabled={saving}
            className="mt-4 rounded-xl bg-black px-5 py-2.5 font-bold text-white disabled:opacity-50"
          >
            {saving ? "Saving…" : "Create code"}
          </button>
        </form>
      )}

      {loadError ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-800">
          <p>{loadError}</p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void load();
            }}
            className="rounded-lg bg-white px-3 py-1.5 font-bold text-red-800"
          >
            Try again
          </button>
        </div>
      ) : null}

      {loading ? (
        <p className="text-gray-500">Loading creator bills…</p>
      ) : loadError ? null : creators.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-gray-300 bg-white p-8 text-gray-600">
          No creator codes yet. Create a code above to get started.
        </div>
      ) : (
        creators.map((creator) => (
          <section key={creator.id} className="rounded-3xl border border-gray-200 bg-white p-6 shadow-sm">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Megaphone size={18} />
                  <h2 className="text-xl font-bold text-black">{creator.creatorName}</h2>
                  <button
                    type="button"
                    onClick={() => void copy(creator.code)}
                    className="rounded-full bg-gray-100 px-3 py-1 text-sm font-bold tracking-wide text-black"
                  >
                    {creator.code}
                  </button>
                  <span className="text-sm text-gray-500">{creator.city}</span>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-800 border border-emerald-200">
                    Monthly only
                  </span>
                  <span className={`text-sm font-bold ${creator.isExpired ? "text-red-600" : creator.isActive ? "text-green-700" : "text-gray-400"}`}>
                    {creator.isExpired ? "Expired" : creator.isActive ? "Active" : "Paused"}
                  </span>
                  {creator.expiresAt ? (
                    <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 border border-amber-200">
                      {creator.isExpired ? "Expired" : `Ends ${when(creator.expiresAt)}`}
                    </span>
                  ) : null}
                </div>
                <p className="mt-2 text-sm text-gray-600">
                  Members get {creator.discountPercent}% off (once per account). {creator.creatorName} earns {creator.commissionPercent}% after payment.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 self-start">
                <button
                  type="button"
                  onClick={() => (editingId === creator.id ? setEditingId(null) : startEdit(creator))}
                  className="flex items-center gap-1.5 rounded-xl border border-gray-200 px-3.5 py-2 text-sm font-bold hover:bg-gray-50"
                >
                  {editingId === creator.id ? <X size={15} /> : <Pencil size={15} />}
                  {editingId === creator.id ? "Close edit" : "Edit"}
                </button>
                <button
                  type="button"
                  onClick={() => void toggle(creator)}
                  className="flex items-center gap-2 rounded-xl border border-gray-200 px-4 py-2 text-sm font-bold hover:bg-gray-50"
                >
                  <Power size={16} /> {creator.isActive ? "Pause" : "Turn on"}
                </button>
                {creator.paidUses === 0 && (
                  <button
                    type="button"
                    onClick={() => void removeCode(creator)}
                    className="flex items-center gap-1.5 rounded-xl border border-red-200 px-3.5 py-2 text-sm font-bold text-red-700 hover:bg-red-50"
                  >
                    <Trash2 size={15} /> Delete
                  </button>
                )}
              </div>
            </div>

            {editingId === creator.id && (
              <form
                onSubmit={(event) => saveEdit(event, creator.id)}
                className="mt-5 rounded-2xl border border-gray-200 bg-gray-50 p-4 space-y-4"
              >
                <div className="grid grid-cols-1 gap-3 md:grid-cols-6">
                  <label className="block text-xs font-bold uppercase tracking-wide text-gray-600">
                    Creator name
                    <input
                      required
                      value={editForm.name}
                      onChange={(event) => setEditForm({ ...editForm, name: event.target.value })}
                      className="mt-1.5 w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-black focus:outline-none focus:ring-2 focus:ring-black"
                    />
                  </label>
                  <label className="block text-xs font-bold uppercase tracking-wide text-gray-600">
                    Code
                    <input
                      required
                      value={editForm.code}
                      onChange={(event) => setEditForm({ ...editForm, code: event.target.value.toUpperCase() })}
                      className="mt-1.5 w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-semibold uppercase text-black focus:outline-none focus:ring-2 focus:ring-black"
                    />
                  </label>
                  <label className="block text-xs font-bold uppercase tracking-wide text-gray-600">
                    City
                    <input
                      value={editForm.city}
                      onChange={(event) => setEditForm({ ...editForm, city: event.target.value })}
                      className="mt-1.5 w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-black focus:outline-none focus:ring-2 focus:ring-black"
                    />
                  </label>
                  <label className="block text-xs font-bold uppercase tracking-wide text-gray-600">
                    User discount (%)
                    <input
                      type="number"
                      required
                      min={0}
                      max={95}
                      step={1}
                      value={editForm.discountPercent}
                      onChange={(event) => setEditForm({ ...editForm, discountPercent: event.target.value })}
                      className="mt-1.5 w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-black focus:outline-none focus:ring-2 focus:ring-black"
                    />
                  </label>
                  <label className="block text-xs font-bold uppercase tracking-wide text-gray-600">
                    Creator earn (%)
                    <input
                      type="number"
                      required
                      min={0}
                      max={100}
                      step={1}
                      value={editForm.commissionPercent}
                      onChange={(event) => setEditForm({ ...editForm, commissionPercent: event.target.value })}
                      className="mt-1.5 w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-black focus:outline-none focus:ring-2 focus:ring-black"
                    />
                  </label>
                  <label className="block text-xs font-bold uppercase tracking-wide text-gray-600">
                    Set expiry (days)
                    <input
                      type="number"
                      min={0}
                      max={3650}
                      step={1}
                      value={editForm.validDays}
                      onChange={(event) => setEditForm({ ...editForm, validDays: event.target.value })}
                      placeholder="Keep (0 = clear)"
                      className="mt-1.5 w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-semibold text-black focus:outline-none focus:ring-2 focus:ring-black"
                    />
                  </label>
                </div>
                <p className="text-xs text-emerald-800 bg-emerald-50 rounded-xl px-3 py-2 border border-emerald-100">
                  {billExampleNote(editForm.name, Number(editForm.discountPercent) || 0, Number(editForm.commissionPercent) || 0)}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={editSaving}
                    className="rounded-xl bg-black px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
                  >
                    {editSaving ? "Saving…" : "Save changes"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-gray-700"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-5">
              <Stat label="Paid uses" value={String(creator.paidUses)} />
              <Stat label="Bills" value={rupees(creator.billPaise)} />
              <Stat label="Discounts" value={rupees(creator.discountPaise)} />
              <Stat label="Collected" value={rupees(creator.chargedPaise)} />
              <Stat label="Commission owed" value={rupees(creator.commissionPaise)} />
            </div>

            {creator.legacyNote ? (
              <p className="mt-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">{creator.legacyNote}</p>
            ) : null}

            <div className="mt-5 overflow-x-auto">
              <table className="min-w-[760px] w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-gray-100 text-xs uppercase tracking-wide text-gray-500">
                    <th className="py-2 pr-3 font-semibold">Member</th>
                    <th className="py-2 pr-3 font-semibold">Phone</th>
                    <th className="py-2 pr-3 font-semibold">When</th>
                    <th className="py-2 pr-3 font-semibold">Bill</th>
                    <th className="py-2 pr-3 font-semibold">Discount</th>
                    <th className="py-2 pr-3 font-semibold">Paid</th>
                    <th className="py-2 pr-3 font-semibold">Commission</th>
                    <th className="py-2 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(creator.uses || []).length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-4 text-gray-500">
                        No confirmed membership payments with this code yet.
                      </td>
                    </tr>
                  ) : (
                    (creator.uses || []).map((use) => (
                      <tr key={use.id} className="border-b border-gray-50">
                        <td className="py-3 pr-3 font-semibold text-black">{use.memberName}</td>
                        <td className="py-3 pr-3 text-gray-700">{use.memberPhone}</td>
                        <td className="py-3 pr-3 text-gray-700">{when(use.createdAt)}</td>
                        <td className="py-3 pr-3">{rupees(use.billPaise)}</td>
                        <td className="py-3 pr-3 text-green-700">-{rupees(use.discountPaise)}</td>
                        <td className="py-3 pr-3">{rupees(use.chargedPaise)}</td>
                        <td className="py-3 pr-3 font-semibold">{rupees(use.commissionPaise)}</td>
                        <td className="py-3">{use.status}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        ))
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-gray-50 px-4 py-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{label}</p>
      <p className="mt-1 text-lg font-bold text-black">{value}</p>
    </div>
  );
}
