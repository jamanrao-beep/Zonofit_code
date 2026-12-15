"use client";

import GymGuard from "@/components/GymGuard";
import BranchSwitcher, { BranchItem, readSavedBranch, saveActiveBranch } from "@/components/BranchSwitcher";
import { useEffect, useState } from "react";

interface MemberRow {
  id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  dob?: string | null;
  address?: string | null;
  avatarUrl?: string | null;
  plan: string;
  gymApprovalStatus?: "PENDING" | "APPROVED" | string;
  gymApprovedAt?: string | null;
  isPrimaryMember?: boolean;
  joined: string;
  visits: number;
  lastVisit: string;
}

export default function MembersPage() {
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchMembers = async (branchId: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const token = localStorage.getItem("zonofit_portal_token");
      const qs = branchId && branchId !== "all" ? `?gymId=${encodeURIComponent(branchId)}` : "";
      const res = await fetch(`/api/gyms/analytics/members${qs}`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      const text = await res.text();
      let data: { members?: MemberRow[]; branches?: BranchItem[]; selectedGymId?: string; message?: string } = {};
      try {
        data = text.trim() ? JSON.parse(text) : {};
      } catch {
        throw new Error("The members list came back empty.");
      }
      if (!res.ok) {
        throw new Error(data.message || "Could not load members.");
      }
      setMembers(Array.isArray(data.members) ? data.members : []);
      if (Array.isArray(data.branches)) setBranches(data.branches);
      if (typeof data.selectedGymId === "string") setSelectedBranchId(data.selectedGymId);
    } catch (err: any) {
      console.error("Failed to fetch members", err);
      setMembers([]);
      setErrorMsg(err?.message || "Could not load members.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const initialBranch = readSavedBranch();
    setSelectedBranchId(initialBranch);
    fetchMembers(initialBranch);
  }, []);

  const handleSelectBranch = (branchId: string) => {
    setSelectedBranchId(branchId);
    saveActiveBranch(branchId);
    fetchMembers(branchId);
  };

  const handleApproveMember = async (member: MemberRow) => {
    setApprovingId(member.id);
    setErrorMsg(null);
    try {
      const token = localStorage.getItem("zonofit_portal_token");
      const res = await fetch(`/api/gyms/members/${encodeURIComponent(member.id)}/approve`, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.message || "Could not approve member. Please try again.");
        return;
      }
      setMembers((prev) =>
        prev.map((m) =>
          m.id === member.id
            ? {
                ...m,
                gymApprovalStatus: "APPROVED",
                gymApprovedAt: data.gymApprovedAt || new Date().toISOString(),
              }
            : m
        )
      );
    } catch (err: any) {
      setErrorMsg(err?.message || "Network error while approving member.");
    } finally {
      setApprovingId(null);
    }
  };

  const pendingMembers = members.filter((m) => m.gymApprovalStatus === "PENDING" && m.isPrimaryMember !== false);

  return (
    <GymGuard>
      <div className="max-w-6xl mx-auto w-full px-4 sm:px-6 py-6 md:py-10 min-w-0">
        <div className="mb-6 sm:mb-8 space-y-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-black mb-1.5">Members</h1>
            <p className="text-sm text-gray-600">
              Verify new primary members and track visits across your gym network.
            </p>
          </div>
          <BranchSwitcher
            branches={branches}
            selectedBranchId={selectedBranchId}
            onSelect={handleSelectBranch}
          />
        </div>

        {errorMsg && (
          <div className="mb-5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 font-medium">
            {errorMsg}
          </div>
        )}

        {/* Pending Approval Queue */}
        {!loading && pendingMembers.length > 0 && (
          <div className="mb-7 rounded-3xl border border-amber-200 bg-amber-50/70 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-amber-800">
                  <span className="h-2 w-2 rounded-full bg-amber-500 animate-pulse" />
                  Awaiting Your Verification ({pendingMembers.length})
                </div>
                <p className="text-sm text-amber-900/80 mt-0.5">
                  Confirm these new primary members against your front-desk records so they can book visits.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {pendingMembers.map((member) => (
                <div
                  key={`pending-${member.id}`}
                  className="bg-white rounded-2xl border border-amber-200/80 p-4 shadow-sm flex flex-col justify-between gap-3.5"
                >
                  <div className="flex items-start gap-3">
                    {member.avatarUrl ? (
                      <img
                        src={member.avatarUrl}
                        alt={member.name}
                        className="w-12 h-12 rounded-xl object-cover border border-gray-200 shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-amber-100 text-amber-800 font-bold text-base flex items-center justify-center shrink-0">
                        {member.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-bold text-black truncate">{member.name}</div>
                        <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold shrink-0">
                          Pending Approval
                        </span>
                      </div>
                      <div className="text-xs text-gray-500 mt-0.5">
                        {member.plan} · Joined {member.joined}
                      </div>
                      <div className="mt-2.5 space-y-1 text-xs text-gray-700">
                        {member.phone && (
                          <div><span className="text-gray-400 font-medium">Mobile:</span> {member.phone}</div>
                        )}
                        {member.email && (
                          <div className="truncate"><span className="text-gray-400 font-medium">Email:</span> {member.email}</div>
                        )}
                        {member.dob && (
                          <div><span className="text-gray-400 font-medium">DOB:</span> {member.dob}</div>
                        )}
                        {member.address && (
                          <div className="line-clamp-2"><span className="text-gray-400 font-medium">Address:</span> {member.address}</div>
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={approvingId === member.id}
                    onClick={() => handleApproveMember(member)}
                    className="w-full py-2.5 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-bold transition-colors cursor-pointer"
                  >
                    {approvingId === member.id ? "Approving..." : "Approve Member"}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Mobile Member Cards */}
        <div className="md:hidden space-y-3">
          {loading ? (
            <div className="bg-white rounded-2xl border border-gray-100 p-8 text-center text-gray-400">Loading...</div>
          ) : members.length === 0 ? (
            <div className="bg-white rounded-2xl border border-gray-100 p-8 text-center text-gray-500 font-medium text-sm">
              No members found yet.
            </div>
          ) : (
            members.map((member) => {
              const isPending = member.gymApprovalStatus === "PENDING" && member.isPrimaryMember !== false;
              return (
                <div key={member.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-black">{member.name}</div>
                      {member.phone && <div className="text-xs text-gray-500">{member.phone}</div>}
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className="inline-block px-2.5 py-0.5 bg-emerald-100 text-emerald-700 text-xs font-bold rounded-full">
                        {member.plan}
                      </span>
                      <span className={`inline-block px-2 py-0.5 text-[10px] font-bold rounded-full ${
                        isPending ? "bg-amber-100 text-amber-800" : member.isPrimaryMember === false ? "bg-gray-100 text-gray-600" : "bg-emerald-50 text-emerald-700"
                      }`}>
                        {isPending ? "Pending Approval" : member.isPrimaryMember === false ? "Visited" : "Approved"}
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-gray-50 p-2.5 text-xs">
                    <div>
                      <div className="text-[10px] font-bold uppercase text-gray-400">Joined</div>
                      <div className="font-semibold text-gray-800 mt-0.5">{member.joined}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold uppercase text-gray-400">Visits</div>
                      <div className="font-bold text-black mt-0.5">{member.visits}</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold uppercase text-gray-400">Last Check-In</div>
                      <div className="font-semibold text-gray-800 mt-0.5 truncate">{member.lastVisit}</div>
                    </div>
                  </div>
                  {isPending && (
                    <button
                      type="button"
                      disabled={approvingId === member.id}
                      onClick={() => handleApproveMember(member)}
                      className="w-full py-2 px-3 rounded-xl bg-emerald-700 text-white text-xs font-bold"
                    >
                      {approvingId === member.id ? "Approving..." : "Approve Member"}
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Member Table */}
        <div className="hidden md:block glass rounded-3xl border border-gray-100 shadow-sm overflow-hidden bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left border-collapse">
              <thead>
                <tr className="bg-gray-50/50 border-b border-gray-100 text-xs font-semibold text-gray-500 uppercase tracking-wider">
                  <th className="py-4 px-5 whitespace-nowrap">Member</th>
                  <th className="py-4 px-5 whitespace-nowrap">Verification</th>
                  <th className="py-4 px-5 whitespace-nowrap">Active Plan</th>
                  <th className="py-4 px-5 whitespace-nowrap">Joined Date</th>
                  <th className="py-4 px-5 whitespace-nowrap">Total Visits</th>
                  <th className="py-4 px-5 whitespace-nowrap">Last Check-In</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {loading ? (
                  <tr><td colSpan={6} className="text-center py-12 text-gray-400">Loading...</td></tr>
                ) : (
                  members.map((member) => {
                    const isPending = member.gymApprovalStatus === "PENDING" && member.isPrimaryMember !== false;
                    return (
                      <tr key={member.id} className="hover:bg-gray-50/50 transition-colors">
                        <td className="py-4 px-5 whitespace-nowrap">
                          <div className="font-bold text-black">{member.name}</div>
                          {(member.phone || member.email) && (
                            <div className="text-xs text-gray-500 mt-0.5">
                              {[member.phone, member.email].filter(Boolean).join(" · ")}
                            </div>
                          )}
                        </td>
                        <td className="py-4 px-5 whitespace-nowrap">
                          {isPending ? (
                            <div className="flex items-center gap-2">
                              <span className="inline-block px-2.5 py-0.5 bg-amber-100 text-amber-800 text-xs font-bold rounded-full">
                                Pending
                              </span>
                              <button
                                type="button"
                                disabled={approvingId === member.id}
                                onClick={() => handleApproveMember(member)}
                                className="px-3 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-bold transition-colors cursor-pointer"
                              >
                                {approvingId === member.id ? "Approving..." : "Approve"}
                              </button>
                            </div>
                          ) : member.isPrimaryMember === false ? (
                            <span className="inline-block px-2.5 py-0.5 bg-gray-100 text-gray-600 text-xs font-bold rounded-full">
                              Visited
                            </span>
                          ) : (
                            <span className="inline-block px-2.5 py-0.5 bg-emerald-50 text-emerald-700 text-xs font-bold rounded-full">
                              Approved
                            </span>
                          )}
                        </td>
                        <td className="py-4 px-5 whitespace-nowrap">
                          <span className="inline-block px-3 py-1 bg-emerald-100 text-emerald-700 text-xs font-bold rounded-full">
                            {member.plan}
                          </span>
                        </td>
                        <td className="py-4 px-5 text-sm text-gray-600 whitespace-nowrap">{member.joined}</td>
                        <td className="py-4 px-5 text-sm text-gray-600 whitespace-nowrap">{member.visits}</td>
                        <td className="py-4 px-5 text-sm whitespace-nowrap">
                          {member.lastVisit === "Visit Scheduled" ? (
                            <span className="inline-block px-2.5 py-0.5 bg-blue-50 text-blue-700 border border-blue-200 text-xs font-bold rounded-full">
                              Visit Scheduled
                            </span>
                          ) : member.lastVisit === "No check-ins yet" ? (
                            <span className="text-gray-400 text-xs font-medium">No check-ins yet</span>
                          ) : (
                            <span className="text-gray-900 font-semibold">{member.lastVisit}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          {!loading && members.length === 0 && (
            <div className="text-center py-12 text-gray-500 font-medium">
              No members found yet.
            </div>
          )}
        </div>
      </div>
    </GymGuard>
  );
}
