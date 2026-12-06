"use client";

import GymGuard from "@/components/GymGuard";
import { useEffect, useState } from "react";
import { Save, Building2, CheckCircle2, MapPin, Plus, X, ArrowRightLeft } from "lucide-react";
import Link from "next/link";

interface GymBranchProfile {
  id: string;
  customGymId?: string | null;
  name: string;
  description?: string | null;
  address?: string | null;
  city?: string | null;
  landmark?: string | null;
  contactPhone?: string | null;
  openingTime?: string | null;
  closingTime?: string | null;
  weekdayHours?: string | null;
  weekendHours?: string | null;
  facilities?: string[];
  monthlyPrice?: number | null;
  creditCost?: number | null;
  logoUrl?: string | null;
  exteriorImageUrl?: string | null;
  imageUrls?: string[];
}

const ACTIVE_BRANCH_KEY = "zonofit_active_branch";

async function readJsonSafe(res: Response): Promise<any> {
  const raw = await res.text();
  if (!raw || !raw.trim()) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return { message: raw.slice(0, 180) };
  }
}

export default function GymProfilePage() {
  const [branches, setBranches] = useState<GymBranchProfile[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string>("");
  const [gym, setGym] = useState<GymBranchProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [newFacility, setNewFacility] = useState("");
  const [addingFacility, setAddingFacility] = useState(false);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const fetchProfile = async (branchId?: string) => {
    setLoading(true);
    setNotice(null);
    try {
      const token = localStorage.getItem("zonofit_portal_token");
      const preferredId = branchId || localStorage.getItem(ACTIVE_BRANCH_KEY) || "";
      const qs = preferredId && preferredId !== "all" ? `?gymId=${encodeURIComponent(preferredId)}` : "";
      const res = await fetch(`/api/gyms/profile${qs}`, {
        cache: "no-store",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await readJsonSafe(res);
      if (!res.ok) {
        throw new Error(data?.message || `Failed to load gym profile (HTTP ${res.status}).`);
      }
      if (!data?.gym) {
        throw new Error("Server returned an empty gym profile response. Please retry.");
      }
      if (Array.isArray(data.branches)) {
        setBranches(data.branches);
      }
      setGym(data.gym);
      setSelectedBranchId(data.gym.id);
    } catch (err: any) {
      console.error("Failed to fetch profile", err);
      setNotice({ type: "error", text: err?.message || "Failed to load gym profile." });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProfile();
  }, []);

  const handleSwitchBranch = (branchId: string) => {
    if (!branchId || branchId === selectedBranchId) return;
    localStorage.setItem(ACTIVE_BRANCH_KEY, branchId);
    setSelectedBranchId(branchId);
    const existing = branches.find((b) => b.id === branchId);
    if (existing) {
      setGym(existing);
    }
    fetchProfile(branchId);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (!gym) return;
    setGym({ ...gym, [e.target.name]: e.target.value });
  };

  const handleAddFacility = () => {
    const trimmed = newFacility.trim();
    if (!trimmed || !gym) return;
    const existing = Array.isArray(gym.facilities) ? gym.facilities : [];
    if (!existing.some((f) => f.toLowerCase() === trimmed.toLowerCase())) {
      setGym({ ...gym, facilities: [...existing, trimmed] });
    }
    setNewFacility("");
    setAddingFacility(false);
  };

  const handleRemoveFacility = (index: number) => {
    if (!gym) return;
    const existing = Array.isArray(gym.facilities) ? gym.facilities : [];
    setGym({ ...gym, facilities: existing.filter((_, idx) => idx !== index) });
  };

  const handleSave = async () => {
    if (!gym) return;
    setSaving(true);
    setNotice(null);
    try {
      const token = localStorage.getItem("zonofit_portal_token");
      const res = await fetch("/api/gyms/profile", {
        method: "PUT",
        cache: "no-store",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          gymId: gym.id,
          name: gym.name,
          description: gym.description,
          contactPhone: gym.contactPhone,
          openingTime: gym.openingTime,
          closingTime: gym.closingTime,
          facilities: Array.isArray(gym.facilities) ? gym.facilities : [],
        }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) {
        throw new Error(data?.message || `Failed to update profile (HTTP ${res.status}).`);
      }
      setNotice({ type: "success", text: `${gym.name} profile updated successfully.` });
      setBranches((prev) => prev.map((b) => (b.id === gym.id ? { ...b, ...gym } : b)));
    } catch (err: any) {
      console.error("Failed to save profile", err);
      setNotice({ type: "error", text: err?.message || "Failed to save profile." });
    } finally {
      setSaving(false);
    }
  };

  const previewPhoto =
    gym?.exteriorImageUrl ||
    (Array.isArray(gym?.imageUrls) && gym.imageUrls[0]) ||
    gym?.logoUrl ||
    "";

  return (
    <GymGuard>
      <div className="max-w-4xl mx-auto w-full px-6 py-10 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-black mb-1">Gym Profile & Branches</h1>
            <p className="text-gray-600">
              Manage your public appearance and switch between linked branch accounts.
            </p>
          </div>
          <button
            onClick={handleSave}
            disabled={loading || saving || !gym}
            className="bg-black hover:bg-gray-800 text-white px-5 py-2.5 rounded-xl font-semibold transition-all flex items-center gap-2 shadow-md w-fit disabled:opacity-50"
          >
            <Save size={18} /> {saving ? "Saving..." : "Save Changes"}
          </button>
        </div>

        {/* Linked Branches Switcher (Account Switcher) */}
        {!loading && branches.length > 0 && (
          <div className="bg-white rounded-3xl border border-gray-100 shadow-sm p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-base font-bold text-black flex items-center gap-2">
                  <ArrowRightLeft size={16} className="text-emerald-600" />
                  {branches.length > 1
                    ? `Linked Branch Accounts (${branches.length})`
                    : "Partner Branch Account"}
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  {branches.length > 1
                    ? "Switch which branch profile you are editing, or view combined branch classification on your Dashboard."
                    : "Need a second branch linked under this login? Ask ZonoFit Support to link your additional branch."}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  href="/dashboard"
                  className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-colors"
                >
                  View Combined Dashboard
                </Link>
                <Link
                  href="/dashboard/support"
                  className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200 transition-colors"
                >
                  + Link Another Branch
                </Link>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {branches.map((branch) => {
                const isActive = branch.id === (gym?.id || selectedBranchId);
                return (
                  <button
                    key={branch.id}
                    type="button"
                    onClick={() => handleSwitchBranch(branch.id)}
                    className={`text-left p-4 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
                      isActive
                        ? "border-black bg-gray-50 ring-1 ring-black/10"
                        : "border-gray-200 bg-white hover:border-gray-300"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-black truncate">{branch.name}</span>
                        {branch.customGymId && (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-gray-200 text-gray-700 shrink-0">
                            {branch.customGymId}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-gray-500 mt-1 flex items-center gap-1 truncate">
                        <MapPin size={12} className="shrink-0" />
                        {[branch.address, branch.city].filter(Boolean).join(", ") || "Location not set"}
                      </p>
                    </div>
                    {isActive ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full shrink-0">
                        <CheckCircle2 size={14} /> Active
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-gray-600 px-2.5 py-1 rounded-full border border-gray-200 shrink-0">
                        Switch
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {notice && (
          <div
            className={`px-4 py-3 rounded-2xl text-sm font-medium border ${
              notice.type === "success"
                ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                : "bg-red-50 text-red-700 border-red-200"
            }`}
          >
            {notice.text}
          </div>
        )}

        {loading ? (
          <div className="text-center py-12 text-gray-400 font-medium">Loading Profile...</div>
        ) : !gym ? (
          <div className="bg-white rounded-3xl border border-gray-100 shadow-sm p-8 text-center space-y-3">
            <p className="text-gray-500">
              {notice?.type === "error"
                ? "Could not load your gym profile right now."
                : "No gym profile found for this account."}
            </p>
            <button
              type="button"
              onClick={() => fetchProfile()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-black text-white text-sm font-semibold hover:bg-gray-800 transition-colors"
            >
              Retry
            </button>
          </div>
        ) : (
          <div className="bg-white rounded-3xl border border-gray-100 shadow-sm p-8 space-y-6">
            <div className="flex items-center gap-6 pb-6 border-b border-gray-100">
              <div className="w-24 h-24 bg-gray-100 rounded-2xl flex items-center justify-center relative overflow-hidden shrink-0 border border-gray-200">
                {previewPhoto ? (
                  <img src={previewPhoto} alt={gym.name} className="w-full h-full object-cover" />
                ) : (
                  <Building2 size={32} className="text-gray-400" />
                )}
              </div>
              <div className="min-w-0">
                <h2 className="text-xl font-bold text-black mb-1 truncate">{gym.name}</h2>
                <p className="text-sm text-gray-500 mb-1">
                  {[gym.address, gym.landmark, gym.city].filter(Boolean).join(" · ") || "Partner Gym"}
                </p>
                <p className="text-xs text-gray-400">
                  {gym.creditCost ? `${gym.creditCost} Credits / visit` : "Credits set by ZonoFit"}
                  {gym.weekdayHours ? ` · Mon–Sat: ${gym.weekdayHours}` : ""}
                  {gym.weekendHours ? ` · Sun: ${gym.weekendHours}` : ""}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-bold text-black mb-2">Gym / Branch Name</label>
                <input
                  type="text"
                  name="name"
                  value={gym.name || ""}
                  onChange={handleChange}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-black"
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-black mb-2">Contact Phone</label>
                <input
                  type="text"
                  name="contactPhone"
                  value={gym.contactPhone || ""}
                  onChange={handleChange}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-black"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-sm font-bold text-black mb-2">Description</label>
                <textarea
                  rows={4}
                  name="description"
                  value={gym.description || ""}
                  onChange={handleChange}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-black resize-none"
                ></textarea>
              </div>
              <div>
                <label className="block text-sm font-bold text-black mb-2">Opening Time</label>
                <input
                  type="text"
                  name="openingTime"
                  value={gym.openingTime || ""}
                  onChange={handleChange}
                  placeholder="e.g. 06:00 AM"
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-black"
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-black mb-2">Closing Time</label>
                <input
                  type="text"
                  name="closingTime"
                  value={gym.closingTime || ""}
                  onChange={handleChange}
                  placeholder="e.g. 10:00 PM"
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-black"
                />
              </div>
            </div>

            <div className="pt-6 border-t border-gray-100">
              <h2 className="text-lg font-bold text-black mb-4">Facilities</h2>
              <div className="flex flex-wrap gap-2 items-center">
                {(Array.isArray(gym.facilities) ? gym.facilities : []).map((facility: string, index: number) => (
                  <span
                    key={`${facility}-${index}`}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-50 text-emerald-700 font-medium text-sm rounded-xl border border-emerald-100"
                  >
                    {facility}
                    <button
                      type="button"
                      onClick={() => handleRemoveFacility(index)}
                      className="text-emerald-600 hover:text-emerald-900"
                      aria-label={`Remove ${facility}`}
                    >
                      <X size={14} />
                    </button>
                  </span>
                ))}
                {addingFacility ? (
                  <div className="inline-flex items-center gap-2">
                    <input
                      type="text"
                      value={newFacility}
                      onChange={(e) => setNewFacility(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddFacility();
                        }
                      }}
                      placeholder="e.g. Steam Room"
                      className="px-3 py-1.5 text-sm bg-gray-50 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-black"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={handleAddFacility}
                      className="px-3 py-1.5 bg-black text-white text-xs font-bold rounded-xl"
                    >
                      Add
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAddingFacility(false);
                        setNewFacility("");
                      }}
                      className="px-2 py-1.5 text-xs text-gray-500 hover:text-black"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setAddingFacility(true)}
                    className="inline-flex items-center gap-1 px-4 py-2 bg-gray-50 text-gray-600 hover:text-black font-medium text-sm rounded-xl border border-dashed border-gray-300 hover:border-gray-400 transition-colors"
                  >
                    <Plus size={14} /> Add Facility
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </GymGuard>
  );
}
