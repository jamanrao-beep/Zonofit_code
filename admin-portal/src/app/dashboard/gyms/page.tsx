"use client";

import { useEffect, useState } from "react";
import { Search, CheckCircle, XCircle, TrendingUp, Ban, Check, X, Trash, Plus, Edit3, Shield, Clock, KeyRound } from "lucide-react";
import GymFormModal from "@/components/admin/GymFormModal";
import GymPasswordModal from "@/components/admin/GymPasswordModal";
import SlotManagerModal from "@/components/admin/SlotManagerModal";

export default function AdminGymsPage() {
  const [gyms, setGyms] = useState<any[]>([]);
  const [applications, setApplications] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [editingGym, setEditingGym] = useState<any>(null);
  const [slotGym, setSlotGym] = useState<any>(null);
  const [passwordGym, setPasswordGym] = useState<any>(null);

  const fetchGyms = async () => {
    try {
      const token = localStorage.getItem("zonofit_portal_token");
      const res = await fetch("/api/admin/gyms", {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      setGyms(data.gyms || []);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchApplications = async () => {
    try {
      const token = localStorage.getItem("zonofit_portal_token");
      const res = await fetch("/api/admin/gym-applications", {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      setApplications(data.applications || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchGyms();
    fetchApplications();
  }, []);

  const handleStatusUpdate = async (gymId: string, isVerified: boolean, isActive: boolean) => {
    const token = localStorage.getItem("zonofit_portal_token");
    try {
      await fetch(`/api/admin/gyms/${gymId}/status`, {
        method: "PUT",
        headers: { 
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ isVerified, isActive })
      });
      fetchGyms();
    } catch (err) {
      console.error(err);
      alert("Failed to update status.");
    }
  };

  const handleDeleteGym = async (gymId: string) => {
    if (!confirm("Are you sure you want to completely delete this gym? This action cannot be undone.")) return;
    
    const token = localStorage.getItem("zonofit_portal_token");
    try {
      await fetch(`/api/admin/gyms/${gymId}`, {
        method: "DELETE",
        headers: { 
          "Authorization": `Bearer ${token}`
        }
      });
      fetchGyms();
    } catch (err) {
      console.error(err);
      alert("Failed to delete gym.");
    }
  };

  const handleAppUpdate = async (appId: string, status: string) => {
    const token = localStorage.getItem("zonofit_portal_token");
    try {
      const res = await fetch(`/api/admin/gym-applications/${appId}`, {
        method: "PUT",
        headers: { 
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ status })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Failed");
      if (data.message) alert(data.message);
      fetchApplications();
      fetchGyms();
    } catch (err) {
      console.error(err);
      alert("Failed to update application.");
    }
  };

  const filteredGyms = gyms.filter(g =>
    g.name?.toLowerCase().includes(search.toLowerCase()) ||
    g.city?.toLowerCase().includes(search.toLowerCase()) ||
    g.customGymId?.toLowerCase().includes(search.toLowerCase()) ||
    g.owner?.portalUsername?.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="p-4 sm:p-8 max-w-7xl mx-auto space-y-8 min-w-0">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-black mb-2">Gym Management</h1>
          <p className="text-gray-600">
            Add partner gyms, configure exclusive capping & payout models, and manage public discovery.
          </p>
        </div>
        <button
          onClick={() => {
            setEditingGym(null);
            setShowModal(true);
          }}
          className="bg-black hover:bg-gray-800 text-white px-5 py-2.5 rounded-xl font-bold flex items-center gap-2 shadow-md transition-all text-sm"
        >
          <Plus size={18} /> Add New Gym
        </button>
      </div>

      {applications.length > 0 && (
        <div className="bg-orange-50 p-6 rounded-3xl border border-orange-100 shadow-sm">
          <h2 className="text-xl font-bold text-orange-900 mb-4">Pending Applications</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {applications.map(app => (
              <div key={app.id} className="bg-white p-4 rounded-2xl shadow-sm border border-orange-200">
                <div className="font-bold text-black text-lg">{app.gym?.name}</div>
                <div className="text-sm text-gray-600">{app.gym?.city} &bull; {app.gym?.address}</div>
                <div className="text-sm text-gray-500 mt-2">Owner: {app.gym?.owner?.name} ({app.gym?.owner?.email})</div>
                <div className="flex gap-2 mt-4">
                  <button 
                    onClick={() => handleAppUpdate(app.id, "APPROVED")}
                    className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white py-2 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-colors"
                  >
                    <Check size={16} /> Approve
                  </button>
                  <button 
                    onClick={() => handleAppUpdate(app.id, "REJECTED")}
                    className="flex-1 bg-red-100 hover:bg-red-200 text-red-700 py-2 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-colors"
                  >
                    <X size={16} /> Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="bg-white p-4 sm:p-6 rounded-3xl border border-gray-100 shadow-sm min-w-0">
        <div className="flex items-center gap-4 mb-6">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
            <input 
              type="text" 
              placeholder="Search by Gym Name, ID, or City..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-12 pr-4 py-3 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-black text-sm"
            />
          </div>
        </div>

        {loading ? (
          <div className="text-center py-12 text-gray-500">Loading Gyms...</div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden space-y-3">
              {filteredGyms.map((gym) => (
                <div key={gym.id} className="rounded-2xl border border-gray-100 bg-gray-50/70 p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-gray-900 flex flex-wrap items-center gap-1.5">
                        <span>{gym.name}</span>
                        {gym.customGymId && (
                          <span className="text-[10px] font-mono px-2 py-0.5 bg-slate-100 text-slate-700 rounded-md border border-slate-200">
                            *{gym.customGymId}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-gray-500 mt-0.5">{gym.city}, {gym.address}</div>
                      {gym.owner?.portalUsername ? (
                        <div className="text-xs text-slate-600 mt-1">Owner login: {gym.owner.portalUsername}</div>
                      ) : gym.owner ? (
                        <div className="text-xs text-amber-700 mt-1">Owner login: not set</div>
                      ) : null}
                    </div>
                    {gym.isVerified ? (
                      <span className="px-2.5 py-1 bg-emerald-50 text-emerald-700 border border-emerald-100 rounded-lg text-xs font-bold inline-flex items-center gap-1 shrink-0">
                        <CheckCircle size={12} /> Verified
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 bg-orange-50 text-orange-700 border border-orange-100 rounded-lg text-xs font-bold shrink-0">
                        Pending
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 rounded-xl bg-white p-3 border border-gray-100 text-xs">
                    <div>
                      <div className="text-[10px] font-bold uppercase text-gray-400">Monthly Price</div>
                      <div className="font-bold text-gray-900 text-sm mt-0.5">
                        {typeof gym.monthlyPrice === "number" && gym.monthlyPrice > 0
                          ? `₹${gym.monthlyPrice.toLocaleString("en-IN")}`
                          : "Not set"}
                      </div>
                      <div className="text-[11px] text-emerald-700 font-medium">
                        {typeof gym.creditCost === "number" ? `${gym.creditCost} Credits/visit` : "Credits/visit not set"}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold uppercase text-gray-400">Cap &amp; Bookings</div>
                      <div className="font-bold text-gray-900 mt-0.5">
                        {gym.cappingMode === "PER_SLOT" ? `${gym.maxSlotVisits || 5} / slot` : `${gym.maxDailyVisits || 25} / day`}
                      </div>
                      <div className="text-[11px] text-gray-500">{gym._count?.bookings || 0} bookings</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-xs font-bold text-amber-700 bg-amber-50 border border-amber-100 px-2.5 py-1 rounded-lg">
                      {gym.payoutModel === "FIXED_PER_VISIT"
                        ? (typeof gym.payoutFixedPerVisit === "number"
                          ? `Fixed ₹${gym.payoutFixedPerVisit}/visit`
                          : "Fixed payout not set")
                        : `${gym.payoutCommissionRate ?? 20}% Comm.`}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => setPasswordGym(gym)}
                        className="p-2 text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                        title="Change gym password"
                      >
                        <KeyRound size={16} />
                      </button>
                      <button
                        onClick={() => setSlotGym(gym)}
                        className="p-2 text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors"
                        title="Add, edit, or remove slots"
                      >
                        <Clock size={16} />
                      </button>
                      <button
                        onClick={() => {
                          setEditingGym(gym);
                          setShowModal(true);
                        }}
                        className="p-2 text-gray-700 bg-white border border-gray-200 hover:bg-gray-100 rounded-lg transition-colors"
                        title="Edit Profile & Internal Config"
                      >
                        <Edit3 size={16} />
                      </button>
                      <a
                        href={`/dashboard/gyms/${gym.id}`}
                        className="p-2 text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors inline-block"
                        title="Economy & Plan Details"
                      >
                        <TrendingUp size={16} />
                      </a>
                      {!gym.isVerified ? (
                        <button
                          onClick={() => handleStatusUpdate(gym.id, true, true)}
                          className="p-2 text-emerald-600 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors"
                          title="Approve Gym"
                        >
                          <CheckCircle size={16} />
                        </button>
                      ) : (
                        <button
                          onClick={() => handleStatusUpdate(gym.id, false, false)}
                          className="p-2 text-red-600 bg-red-50 hover:bg-red-100 rounded-lg transition-colors"
                          title="Revoke Verification"
                        >
                          <XCircle size={16} />
                        </button>
                      )}
                      <button
                        onClick={() => handleDeleteGym(gym.id)}
                        className="p-2 text-red-600 bg-red-50 hover:bg-red-100 rounded-lg transition-colors"
                        title="Delete Gym Entirely"
                      >
                        <Trash size={16} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[880px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-gray-100 text-xs text-gray-500 uppercase tracking-wider">
                    <th className="pb-4 pr-4 font-bold whitespace-nowrap">Gym Info</th>
                    <th className="pb-4 px-3 font-bold whitespace-nowrap">Monthly Price</th>
                    <th className="pb-4 px-3 font-bold whitespace-nowrap">Visit Capping</th>
                    <th className="pb-4 px-3 font-bold whitespace-nowrap">Payout Model</th>
                    <th className="pb-4 px-3 font-bold whitespace-nowrap">Bookings</th>
                    <th className="pb-4 px-3 font-bold whitespace-nowrap">Status</th>
                    <th className="pb-4 pl-3 font-bold text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50 text-sm">
                  {filteredGyms.map((gym) => (
                    <tr key={gym.id} className="hover:bg-gray-50 transition-colors">
                      <td className="py-4 pr-4">
                        <div className="font-bold text-gray-900 flex items-center gap-2">
                          {gym.name}
                          {gym.customGymId && (
                            <span className="text-[10px] font-mono px-2 py-0.5 bg-slate-100 text-slate-700 rounded-md border border-slate-200 whitespace-nowrap">
                              *{gym.customGymId}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-gray-500 mt-0.5">{gym.city}, {gym.address}</div>
                        {gym.owner?.portalUsername ? (
                          <div className="text-xs text-slate-600 mt-0.5">Owner login: {gym.owner.portalUsername}</div>
                        ) : gym.owner ? (
                          <div className="text-xs text-amber-700 mt-0.5">Owner login: not set. Add a username, password, and passkey.</div>
                        ) : null}
                      </td>
                      <td className="py-4 px-3 whitespace-nowrap">
                        <div className="font-bold text-gray-900">
                          {typeof gym.monthlyPrice === "number" && gym.monthlyPrice > 0
                            ? `₹${gym.monthlyPrice.toLocaleString("en-IN")}`
                            : "Not set"}
                        </div>
                        <div className="text-xs text-emerald-700 font-medium">
                          {typeof gym.creditCost === "number" ? `${gym.creditCost} Credits/visit` : "Credits/visit not set"}
                        </div>
                      </td>
                      <td className="py-4 px-3 whitespace-nowrap">
                        {gym.cappingMode === "PER_SLOT" ? (
                          <span className="text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-100 px-2.5 py-1 rounded-lg inline-block">
                            {gym.maxSlotVisits || 5} visits / slot
                          </span>
                        ) : (
                          <span className="text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-100 px-2.5 py-1 rounded-lg inline-block">
                            {gym.maxDailyVisits || 25} visits / day
                          </span>
                        )}
                      </td>
                      <td className="py-4 px-3 whitespace-nowrap">
                        {gym.payoutModel === "FIXED_PER_VISIT" ? (
                          <span className="text-xs font-bold text-blue-700 bg-blue-50 border border-blue-100 px-2.5 py-1 rounded-lg inline-block">
                            {typeof gym.payoutFixedPerVisit === "number"
                              ? `Fixed ₹${gym.payoutFixedPerVisit}/visit`
                              : "Fixed payout not set"}
                          </span>
                        ) : (
                          <span className="text-xs font-bold text-amber-700 bg-amber-50 border border-amber-100 px-2.5 py-1 rounded-lg inline-block">
                            {gym.payoutCommissionRate ?? 20}% Comm.
                          </span>
                        )}
                      </td>
                      <td className="py-4 px-3 font-semibold text-gray-900 whitespace-nowrap">
                        {gym._count?.bookings || 0}
                      </td>
                      <td className="py-4 px-3 whitespace-nowrap">
                        {gym.isVerified ? (
                          <span className="px-2.5 py-1 bg-emerald-50 text-emerald-700 border border-emerald-100 rounded-lg text-xs font-bold inline-flex items-center gap-1">
                            <CheckCircle size={13} /> Verified
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 bg-orange-50 text-orange-700 border border-orange-100 rounded-lg text-xs font-bold inline-flex items-center gap-1">
                            Pending Approval
                          </span>
                        )}
                      </td>
                      <td className="py-4 pl-3 whitespace-nowrap">
                        <div className="flex justify-end gap-1.5">
                          <button
                            onClick={() => setPasswordGym(gym)}
                            className="p-2 text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                            title="Change gym password"
                          >
                            <KeyRound size={16} />
                          </button>
                          <button
                            onClick={() => setSlotGym(gym)}
                            className="p-2 text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors"
                            title="Add, edit, or remove slots"
                          >
                            <Clock size={16} />
                          </button>
                          <button
                            onClick={() => {
                              setEditingGym(gym);
                              setShowModal(true);
                            }}
                            className="p-2 text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors"
                            title="Edit Profile & Internal Config"
                          >
                            <Edit3 size={16} />
                          </button>
                          {!gym.isVerified ? (
                            <button 
                              onClick={() => handleStatusUpdate(gym.id, true, true)}
                              className="p-2 text-emerald-600 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors"
                              title="Approve Gym"
                            >
                              <CheckCircle size={16} />
                            </button>
                          ) : (
                            <button 
                              onClick={() => handleStatusUpdate(gym.id, false, false)}
                              className="p-2 text-red-600 bg-red-50 hover:bg-red-100 rounded-lg transition-colors"
                              title="Revoke Verification"
                            >
                              <XCircle size={16} />
                            </button>
                          )}
                          <a 
                            href={`/dashboard/gyms/${gym.id}`}
                            className="p-2 text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors inline-block" 
                            title="Economy & Plan Details"
                          >
                            <TrendingUp size={16} />
                          </a>
                          {gym.isActive ? (
                            <button 
                              onClick={() => handleStatusUpdate(gym.id, gym.isVerified, false)}
                              className="p-2 text-orange-600 bg-orange-50 hover:bg-orange-100 rounded-lg transition-colors"
                              title="Suspend Gym (Hide in App)"
                            >
                              <Ban size={16} />
                            </button>
                          ) : (
                            <button 
                              onClick={() => handleStatusUpdate(gym.id, gym.isVerified, true)}
                              className="p-2 text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors"
                              title="Unsuspend Gym (Show in App)"
                            >
                              <Ban size={16} />
                            </button>
                          )}
                          <button 
                            onClick={() => handleDeleteGym(gym.id)}
                            className="p-2 text-red-600 bg-red-50 hover:bg-red-100 rounded-lg transition-colors"
                            title="Delete Gym Entirely"
                          >
                            <Trash size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Comprehensive Add / Edit Gym Modal */}
      <GymFormModal
        key={editingGym?.id || "new-gym"}
        isOpen={showModal}
        onClose={() => {
          setShowModal(false);
          setEditingGym(null);
        }}
        onSuccess={fetchGyms}
        initialData={editingGym}
      />
      <SlotManagerModal
        gym={slotGym}
        onClose={() => setSlotGym(null)}
        onSaved={fetchGyms}
      />
      <GymPasswordModal
        key={passwordGym?.id || "closed"}
        gym={passwordGym}
        onClose={() => setPasswordGym(null)}
      />
    </div>
  );
}
