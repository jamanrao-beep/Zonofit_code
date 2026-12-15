"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Dumbbell, LifeBuoy, BadgeDollarSign, ShieldCheck, Pencil } from "lucide-react";

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function inr(n: number) {
  return Number(n || 0).toLocaleString("en-IN");
}

async function readApi(res: Response): Promise<Record<string, unknown> | null> {
  const text = await res.text();
  if (!text.trim()) return null;
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export default function AdminDashboardPage() {
  const [data, setData] = useState<any>(null);
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [editingAdSpend, setEditingAdSpend] = useState(false);
  const [adSpendInput, setAdSpendInput] = useState("");
  const [savingSpend, setSavingSpend] = useState(false);
  const [spendError, setSpendError] = useState("");

  const loadDashboard = useCallback(async () => {
    const token = localStorage.getItem("zonofit_portal_token");
    const headers = { Authorization: `Bearer ${token}` };

    const [dashRes, auditRes] = await Promise.all([
      fetch("/api/admin/dashboard", { headers }).catch(() => null),
      fetch("/api/admin/audit-logs", { headers }).catch(() => null),
    ]);
    const dash = dashRes ? await readApi(dashRes) : null;
    const audit = auditRes ? await readApi(auditRes) : null;
    if (!dashRes || !dashRes.ok || !dash || dash.error) {
      setLoadError(
        typeof dash?.message === "string" && dash.message
          ? dash.message
          : "Dashboard numbers did not come back. Try again."
      );
      setData(null);
    } else {
      setLoadError("");
      setData(dash);
    }
    setLogs(Array.isArray(audit?.logs) ? audit.logs.slice(0, 4) : []);
  }, []);

  useEffect(() => {
    loadDashboard().finally(() => setLoading(false));
  }, [loadDashboard]);

  if (loading) {
    return <div className="p-4 text-[#66756B] sm:p-8">Loading dashboard...</div>;
  }

  const unavailable = new Set<string>(Array.isArray(data?.unavailable) ? data.unavailable : []);
  const shown = (key: string, value: unknown) => (!data || unavailable.has(key) ? "—" : Number(value) || 0);
  const economy = data?.economy || {};
  const creditsKnown = Boolean(data) && !unavailable.has("creditsCirculated");
  const credits = creditsKnown ? Number(economy.creditsCirculated ?? data?.creditsCirculated) || 0 : 0;
  const creditPurchasePrice = Number(data?.creditPurchasePrice) || 10;
  const creditConversionValue = Number(data?.creditConversionValue) || 8;
  const creditsFitnessValueInr = Number(economy.creditsFitnessValueInr ?? credits * creditPurchasePrice) || 0;
  const creditsCashValueInr = Number(economy.creditsCashValueInr ?? credits * creditConversionValue) || 0;
  const walletsCount = Number(data?.creditsWalletsCount) || 0;
  const adSpendInr = Number(economy.marketingAdSpendInr) || 0;
  const acquiredCustomers = Number(economy.acquiredCustomers) || 0;
  const cacInr = typeof economy.cacInr === "number" ? economy.cacInr : null;

  const openAdSpendEditor = () => {
    setAdSpendInput(adSpendInr > 0 ? String(adSpendInr) : "");
    setSpendError("");
    setEditingAdSpend(true);
  };

  const handleSaveAdSpend = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(adSpendInput === "" ? 0 : adSpendInput);
    if (!Number.isFinite(numeric) || numeric < 0) {
      setSpendError("Enter a valid non-negative ₹ amount.");
      return;
    }
    setSavingSpend(true);
    setSpendError("");
    try {
      const token = localStorage.getItem("zonofit_portal_token");
      const res = await fetch("/api/admin/settings", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ marketingAdSpendInr: Math.round(numeric) }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || "Failed to save ad spend.");
      }
      await loadDashboard();
      setEditingAdSpend(false);
    } catch (err: any) {
      setSpendError(err?.message || "Failed to save ad spend.");
    } finally {
      setSavingSpend(false);
    }
  };
  const attention = [
    {
      href: "/dashboard/gyms",
      label: "Gym applications",
      count: shown("pendingApplications", data?.pendingApplications),
      icon: Dumbbell,
    },
    {
      href: "/dashboard/support",
      label: "Open support tickets",
      count: shown("pendingTickets", data?.pendingTickets),
      icon: LifeBuoy,
    },
    {
      href: "/dashboard/finance",
      label: "Payouts waiting",
      count: shown("pendingPayouts", data?.pendingPayouts),
      icon: BadgeDollarSign,
    },
    {
      href: "/dashboard/memberships",
      label: "Members waiting for gym approval",
      count: shown("pendingGymApprovals", data?.pendingGymApprovals),
      icon: ShieldCheck,
    },
  ];

  const stats: [string, string | number, string][] = [
    ["Members", shown("totalUsers", data?.totalUsers), unavailable.has("paidUsers") ? "paid count unavailable" : `${shown("paidUsers", data?.paidUsers)} paid`],
    ["Signed up only", shown("signedUpUsers", data?.signedUpUsers), "no paid plan yet"],
    ["Active (30d)", shown("activeUsers", data?.activeUsers), "worked out"],
    ["Partner gyms", shown("totalPartnerGyms", data?.totalPartnerGyms), unavailable.has("activeGyms") ? "live count unavailable" : `${shown("activeGyms", data?.activeGyms)} verified`],
    ["Signups today", shown("newSignupsToday", data?.newSignupsToday), "new member accounts"],
    ["Memberships today", shown("membershipsSoldToday", data?.membershipsSoldToday), "paid plans"],
  ];
  const attentionClear = Boolean(data) && attention.every((item) => item.count === 0);

  return (
    <div className="mx-auto w-full max-w-[1280px] min-w-0 p-4 sm:p-8">
      <div className="mb-6">
        <h1 className="text-[26px] leading-tight text-[#0F2417] min-[900px]:text-[32px]">{greeting()}</h1>
        <p className="mt-1.5 text-[#66756B]">Here is what needs you today.</p>
        {loadError ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
            <p>{loadError}</p>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                loadDashboard().finally(() => setLoading(false));
              }}
              className="rounded-lg bg-white px-3 py-1.5 font-bold text-red-800"
            >
              Try again
            </button>
          </div>
        ) : null}
        {unavailable.size > 0 ? (
          <p className="mt-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
            Some counts could not be loaded. Those show as —.
          </p>
        ) : null}
      </div>

      <div
        className="relative mb-4 overflow-hidden rounded-3xl p-5 text-white min-[900px]:p-6"
        style={{ background: "linear-gradient(160deg, #2B8A4B, #1F7A3F 65%)" }}
      >
        <div className="pointer-events-none absolute -right-14 -top-14 h-48 w-48 rounded-full bg-white/10" />
        <h2 className="relative mb-1 text-[22px]">{attentionClear ? "All clear" : "Needs your attention"}</h2>
        {attentionClear ? <p className="relative mb-3 text-sm text-white/85">Nothing is waiting on you.</p> : null}
        {attention.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="relative mt-2 flex w-full items-center gap-3 rounded-2xl bg-white/15 px-3.5 py-3 text-left text-white hover:bg-white/25"
            >
              <Icon size={20} strokeWidth={1.8} />
              <span className="min-w-0 flex-1 font-semibold">{item.label}</span>
              <b className="zf-num text-xl">{item.count}</b>
            </Link>
          );
        })}
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3.5 min-[700px]:grid-cols-3 xl:grid-cols-6">
        {stats.map(([label, value, hint]) => (
          <div key={label} className="rounded-[20px] border border-[#E4EAE1] bg-white p-4">
            <span className="text-[11.5px] font-bold uppercase tracking-[0.1em] text-[#66756B]">{label}</span>
            <b className="zf-num mt-2 block text-[28px] leading-none text-[#0F2417] min-[900px]:text-[30px]">{value}</b>
            <small className="mt-1 block min-h-4 text-[12.5px] text-[#66756B]">{hint || "\u00A0"}</small>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <div className="rounded-[22px] border border-[#E4EAE1] bg-white p-5">
          <h3 className="mb-3.5 text-lg">Economy</h3>
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <span className="text-[11.5px] font-bold uppercase tracking-[0.1em] text-[#66756B]">Credits in circulation</span>
              <b className="zf-num mt-1 block text-4xl leading-none">{creditsKnown ? inr(credits) : "—"}</b>
              <small className="mt-1.5 block text-[#66756B]">
                ₹{inr(creditsFitnessValueInr)} fitness value (₹{creditPurchasePrice}/cr) · ₹{inr(creditsCashValueInr)} cash eq.
                {walletsCount > 0 ? ` · ${inr(walletsCount)} wallets` : ""}
              </small>
            </div>
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11.5px] font-bold uppercase tracking-[0.1em] text-[#66756B]">Actual CAC</span>
                {!editingAdSpend && (
                  <button
                    type="button"
                    onClick={openAdSpendEditor}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E4EAE1] bg-[#F8FAF7] px-2 py-1 text-xs font-semibold text-[#1F7A3F] hover:bg-[#EEF6EF]"
                  >
                    <Pencil size={12} />
                    {adSpendInr > 0 ? "Edit spend" : "Set ad spend"}
                  </button>
                )}
              </div>
              <b className="zf-num mt-1 block text-4xl leading-none">
                {cacInr !== null ? `₹${inr(cacInr)}` : "—"}
              </b>
              <small className="mt-1.5 block text-[#66756B]">
                {adSpendInr > 0
                  ? `₹${inr(adSpendInr)} ad spend ÷ ${inr(acquiredCustomers)} acquired ${acquiredCustomers === 1 ? "member" : "members"}`
                  : `${inr(acquiredCustomers)} acquired ${acquiredCustomers === 1 ? "member" : "members"} · Enter ad spend to calculate CAC`}
              </small>
              {editingAdSpend && (
                <form onSubmit={handleSaveAdSpend} className="mt-3 rounded-xl border border-[#E4EAE1] bg-[#F8FAF7] p-3">
                  <label className="block text-[11px] font-bold uppercase tracking-[0.08em] text-[#66756B]">
                    Total Marketing / Ad Spend (₹)
                  </label>
                  <div className="mt-1.5 flex items-center gap-2">
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={adSpendInput}
                      onChange={(e) => setAdSpendInput(e.target.value)}
                      placeholder="e.g. 10000"
                      className="w-full rounded-lg border border-[#D4DDD1] bg-white px-2.5 py-1.5 text-sm font-semibold text-[#0F2417] focus:border-[#1F7A3F] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={savingSpend}
                      className="shrink-0 rounded-lg bg-[#1F7A3F] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#176030] disabled:opacity-50"
                    >
                      {savingSpend ? "Saving..." : "Save"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingAdSpend(false)}
                      className="shrink-0 rounded-lg border border-[#D4DDD1] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#66756B]"
                    >
                      Cancel
                    </button>
                  </div>
                  {spendError && <p className="mt-1 text-xs font-medium text-red-600">{spendError}</p>}
                </form>
              )}
            </div>
          </div>
          <div className="mt-4 flex items-start gap-2.5 rounded-2xl bg-[#FFF4D9] px-4 py-3 text-sm font-medium text-[#8A5A00]">
            <ShieldCheck size={18} className="mt-0.5 shrink-0" />
            <span>
              {creditsKnown
                ? `${inr(credits)} unspent credits can cover up to ₹${inr(creditsFitnessValueInr)} of gym visits.`
                : "Credit circulation could not be loaded."}
            </span>
          </div>
        </div>

        <div className="rounded-[22px] border border-[#E4EAE1] bg-white p-5">
          <div className="mb-1.5 flex items-center justify-between gap-3">
            <h3 className="text-lg">Recent activity</h3>
            <Link href="/dashboard/audit" className="text-sm font-bold text-[#1F7A3F]">
              View audit log
            </Link>
          </div>
          {logs.length === 0 ? (
            <p className="py-8 text-center text-[#66756B]">No admin actions recorded yet.</p>
          ) : (
            logs.map((log, index) => (
              <div key={log.id} className={`flex gap-3 py-3.5 ${index ? "border-t border-[#E4EAE1]" : ""}`}>
                <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#E9F0FB] text-[#2B5FB3]">
                  <ShieldCheck size={18} />
                </div>
                <div className="min-w-0 flex-1">
                  <b className="block break-words font-semibold leading-snug" title={log.details || log.actionType || "Admin action"}>
                    {log.details || log.actionType || "Admin action"}
                  </b>
                  <small className="mt-0.5 block break-words text-[#66756B]">
                    {log.actionType || "Admin"} · {log.createdAt ? new Date(log.createdAt).toLocaleString("en-IN") : ""}
                  </small>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
