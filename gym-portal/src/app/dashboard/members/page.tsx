"use client";

import GymGuard from "@/components/GymGuard";
import BranchSwitcher, { BranchItem, readSavedBranch, saveActiveBranch } from "@/components/BranchSwitcher";
import { useEffect, useState } from "react";

export default function MembersPage() {
  const [members, setMembers] = useState<any[]>([]);
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string>("all");
  const [loading, setLoading] = useState(true);

  const fetchMembers = async (branchId: string) => {
    setLoading(true);
    try {
      const token = localStorage.getItem("zonofit_portal_token");
      const qs = branchId && branchId !== "all" ? `?gymId=${encodeURIComponent(branchId)}` : "";
      const res = await fetch(`/api/gyms/analytics/members${qs}`, {
        headers: { "Authorization": `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.members) setMembers(data.members);
      if (Array.isArray(data.branches)) setBranches(data.branches);
      if (typeof data.selectedGymId === "string") setSelectedBranchId(data.selectedGymId);
    } catch (err) {
      console.error("Failed to fetch members", err);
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

  return (
    <GymGuard>
      <div className="max-w-6xl mx-auto w-full px-4 sm:px-6 py-6 md:py-10 min-w-0">
        <div className="mb-6 sm:mb-8 space-y-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-black mb-1.5">Members</h1>
            <p className="text-sm text-gray-600">
              View and manage users acquired through the ZonoFit network.
            </p>
          </div>
          <BranchSwitcher
            branches={branches}
            selectedBranchId={selectedBranchId}
            onSelect={handleSelectBranch}
          />
        </div>

        {/* Mobile Member Cards */}
        <div className="md:hidden space-y-3">
          {loading ? (
            <div className="bg-white rounded-2xl border border-gray-100 p-8 text-center text-gray-400">Loading...</div>
          ) : members.length === 0 ? (
            <div className="bg-white rounded-2xl border border-gray-100 p-8 text-center text-gray-500 font-medium text-sm">
              No members found yet.
            </div>
          ) : (
            members.map((member) => (
              <div key={member.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-bold text-black">{member.name}</div>
                  <span className="inline-block px-2.5 py-0.5 bg-emerald-100 text-emerald-700 text-xs font-bold rounded-full shrink-0">
                    {member.plan}
                  </span>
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
              </div>
            ))
          )}
        </div>

        {/* Desktop Member Table */}
        <div className="hidden md:block glass rounded-3xl border border-gray-100 shadow-sm overflow-hidden bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[660px] text-left border-collapse">
              <thead>
                <tr className="bg-gray-50/50 border-b border-gray-100 text-xs font-semibold text-gray-500 uppercase tracking-wider">
                  <th className="py-4 px-5 whitespace-nowrap">Member Name</th>
                  <th className="py-4 px-5 whitespace-nowrap">Active Plan</th>
                  <th className="py-4 px-5 whitespace-nowrap">Joined Date</th>
                  <th className="py-4 px-5 whitespace-nowrap">Total Visits</th>
                  <th className="py-4 px-5 whitespace-nowrap">Last Check-In</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {loading ? (
                  <tr><td colSpan={5} className="text-center py-12 text-gray-400">Loading...</td></tr>
                ) : (
                  members.map((member) => (
                    <tr key={member.id} className="hover:bg-gray-50/50 transition-colors">
                      <td className="py-4 px-5 whitespace-nowrap">
                        <div className="font-bold text-black">{member.name}</div>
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
                  ))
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
