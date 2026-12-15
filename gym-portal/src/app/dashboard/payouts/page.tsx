"use client";

import GymGuard from "@/components/GymGuard";
import BranchSwitcher, { BranchItem, readSavedBranch, saveActiveBranch } from "@/components/BranchSwitcher";
import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import InvoiceActions from "@/components/InvoiceActions";

export default function PayoutsPage() {
  const [data, setData] = useState<any>(null);
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [requesting, setRequesting] = useState(false);

  const fetchPayouts = async (branchId = selectedBranchId) => {
    setLoading(true);
    try {
      const token = localStorage.getItem("zonofit_portal_token");
      const qs = branchId && branchId !== "all" ? `?gymId=${encodeURIComponent(branchId)}` : "";
      const res = await fetch(`/api/gyms/analytics/payouts${qs}`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      const text = await res.text();
      const result = text.trim() ? JSON.parse(text) : {};
      if (!res.ok) throw new Error(result.message || "Could not load payouts.");
      setLoadError("");
      setData(result);
      if (Array.isArray(result.branches)) setBranches(result.branches);
      if (typeof result.selectedGymId === "string") setSelectedBranchId(result.selectedGymId);
    } catch (err: any) {
      console.error("Failed to fetch payouts", err);
      setData(null);
      setLoadError(err?.message || "Could not load payouts.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const initialBranch = readSavedBranch();
    setSelectedBranchId(initialBranch);
    fetchPayouts(initialBranch);
  }, []);

  const handleSelectBranch = (branchId: string) => {
    setSelectedBranchId(branchId);
    saveActiveBranch(branchId);
    fetchPayouts(branchId);
  };

  const handleRequestPayout = async () => {
    const available = data?.pendingPayout || data?.earningsThisMonth || 0;
    if (available <= 0) {
      alert("No unsettled earnings available for payout yet. Payouts are generated automatically based on verified completed visits.");
      return;
    }

    const amountStr = prompt(`Enter amount to request (Max: ₹${available.toLocaleString()}):`, available.toString());
    if (!amountStr) return;
    const amountPaise = parseInt(amountStr) * 100;
    if (isNaN(amountPaise) || amountPaise <= 0) return alert("Invalid amount");

    setRequesting(true);
    try {
      const token = localStorage.getItem("zonofit_portal_token");
      const res = await fetch("/api/gyms/payouts/request", {
        method: "POST",
        headers: { 
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ amountPaise })
      });
      const resJson = await res.json();
      if (!res.ok) {
        throw new Error(resJson.message || "Failed to request payout");
      }
      alert("Payout requested successfully!");
      fetchPayouts();
    } catch (err: any) {
      console.error(err);
      alert(err.message || "Failed to request payout");
    } finally {
      setRequesting(false);
    }
  };

  return (
    <GymGuard>
      <div className="max-w-6xl mx-auto w-full px-4 sm:px-6 py-6 md:py-10 min-w-0">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6 sm:mb-8">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-black mb-1.5">Payouts &amp; Earnings</h1>
            <p className="text-sm text-gray-600">
              Track your revenue, commissions, and upcoming payouts.
            </p>
          </div>
          <button 
            onClick={handleRequestPayout}
            disabled={requesting}
            className="w-full sm:w-auto justify-center bg-black text-white px-5 py-2.5 rounded-xl font-bold flex items-center gap-2 hover:bg-gray-800 transition-colors disabled:opacity-50 shadow-md"
          >
            <Plus size={18} /> {requesting ? "Requesting..." : "Request Payout"}
          </button>
        </div>

        <div className="mb-6">
          <BranchSwitcher
            branches={branches}
            selectedBranchId={selectedBranchId}
            onSelect={handleSelectBranch}
          />
        </div>

        {/* Overview Cards */}
        {loadError ? (
          <div className="mb-6 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
            {loadError}
          </div>
        ) : null}

        {loading ? (
          <div className="text-center py-12 text-gray-400 font-medium">Loading Payouts Data...</div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6 mb-8 sm:mb-10">
              <div className="bg-white p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-gray-100 shadow-sm">
                <h3 className="text-xs sm:text-sm font-bold text-gray-500 uppercase mb-1.5">Pending Payout</h3>
                <div className="text-3xl sm:text-4xl font-black text-black">₹{data?.pendingPayout?.toLocaleString() || 0}</div>
                <div className="text-xs sm:text-sm font-medium text-gray-400 mt-1.5">Next settlement in 7 days</div>
              </div>
              <div className="bg-white p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-gray-100 shadow-sm">
                <h3 className="text-xs sm:text-sm font-bold text-gray-500 uppercase mb-1.5">Total Earnings (This Month)</h3>
                <div className="text-3xl sm:text-4xl font-black text-black">₹{data?.earningsThisMonth?.toLocaleString() || 0}</div>
                <div className="text-xs sm:text-sm font-medium text-emerald-600 mt-1.5">Based on completed visits</div>
              </div>
              <div className="bg-white p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-gray-100 shadow-sm">
                <h3 className="text-xs sm:text-sm font-bold text-gray-500 uppercase mb-1.5">Total Visits (This Month)</h3>
                <div className="text-3xl sm:text-4xl font-black text-black">{data?.visitsThisMonth || 0}</div>
                <div className="text-xs sm:text-sm font-medium text-emerald-600 mt-1.5">Checked-in users</div>
              </div>
            </div>

            {/* Payout History */}
            <h2 className="text-lg sm:text-xl font-bold text-black mb-4">Payout History</h2>

            {/* Mobile Payout Cards */}
            <div className="md:hidden space-y-3 mb-4">
              {data?.payouts?.map((payout: any) => (
                <div key={payout.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-mono text-gray-500 truncate">#{payout.id.slice(0, 12)}</div>
                      <div className="font-bold text-black text-sm mt-0.5">{payout.period}</div>
                    </div>
                    <span className={`inline-block px-2.5 py-0.5 text-xs font-bold rounded-full shrink-0 ${payout.status === 'PAID' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                      {payout.status}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-sm bg-gray-50 rounded-xl px-3 py-2.5">
                    <span className="text-xs text-gray-500">{payout.date}</span>
                    <span className="text-right">
                      <span className="font-black text-black text-base block">{payout.amount}</span>
                      {payout.kind ? <span className="text-[11px] text-gray-500">{payout.kind}{payout.visits ? ` · ${payout.visits}` : ""}</span> : null}
                    </span>
                  </div>
                  <InvoiceActions kind="payout" id={payout.id} />
                </div>
              ))}
              {!data?.payouts?.length && (
                <div className="bg-white rounded-2xl border border-gray-100 p-8 text-center text-gray-500 font-medium text-sm">
                  No payout history found.
                </div>
              )}
            </div>

            {/* Desktop Payout Table */}
            <div className="hidden md:block bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] text-left border-collapse">
                  <thead>
                    <tr className="bg-gray-50/50 border-b border-gray-100 text-xs font-semibold text-gray-500 uppercase tracking-wider">
                      <th className="py-4 px-5 whitespace-nowrap">Transaction ID</th>
                      <th className="py-4 px-5 whitespace-nowrap">Settlement Period</th>
                      <th className="py-4 px-5 whitespace-nowrap">Amount</th>
                      <th className="py-4 px-5 whitespace-nowrap">Status</th>
                      <th className="py-4 px-5 whitespace-nowrap">Payout Date</th>
                      <th className="py-4 px-5 text-right whitespace-nowrap">Statement</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {data?.payouts?.map((payout: any) => (
                      <tr key={payout.id} className="hover:bg-gray-50/50 transition-colors">
                        <td className="py-4 px-5 font-mono text-xs text-gray-600 whitespace-nowrap">{payout.id.slice(0, 12)}</td>
                        <td className="py-4 px-5 text-sm font-medium text-black whitespace-nowrap">{payout.period}</td>
                        <td className="py-4 px-5 whitespace-nowrap">
                          <div className="font-bold text-black">{payout.amount}</div>
                          {payout.kind ? (
                            <div className="text-[11px] text-gray-500">{payout.kind}{payout.visits ? ` · ${payout.visits} visit${payout.visits === 1 ? "" : "s"}` : ""}</div>
                          ) : null}
                        </td>
                        <td className="py-4 px-5 whitespace-nowrap">
                          <span className={`inline-block px-3 py-1 text-xs font-bold rounded-full ${payout.status === 'PAID' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                            {payout.status}
                          </span>
                        </td>
                        <td className="py-4 px-5 text-sm text-gray-600 whitespace-nowrap">{payout.date}</td>
                        <td className="py-4 px-5 text-right whitespace-nowrap">
                          <InvoiceActions kind="payout" id={payout.id} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!data?.payouts?.length && (
                <div className="text-center py-12 text-gray-500 font-medium">
                  No payout history found.
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </GymGuard>
  );
}
