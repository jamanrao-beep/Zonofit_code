"use client";

import { useEffect, useState } from "react";
import { X, Plus, Trash2, Shield, Eye, Building2, MapPin, Clock, DollarSign, Layers, Image as ImageIcon } from "lucide-react";

interface GymFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  initialData?: any; // For edit mode
}

const AVAILABLE_FACILITIES = [
  "Strength Training",
  "Cardio",
  "CrossFit",
  "Steam Room",
  "Sauna",
  "Shower",
  "Locker Room",
  "Air Conditioning",
  "Personal Trainer",
  "Yoga",
  "Boxing",
  "Free Parking",
  "Nutrition Cafe"
];

function cleanUsername(value: string): string | null {
  const username = value.trim();
  if (username.length < 3 || username.length > 64) return null;
  if (/[\u0000-\u001F\u007F\s]/.test(username)) return null;
  return username;
}

const DEFAULT_SLOTS = [
  { slotId: "1", startTime: "06:00 AM", endTime: "07:00 AM", capacity: 8, isEnabled: true },
  { slotId: "2", startTime: "07:00 AM", endTime: "08:00 AM", capacity: 10, isEnabled: true },
  { slotId: "3", startTime: "08:00 AM", endTime: "09:00 AM", capacity: 10, isEnabled: true },
  { slotId: "4", startTime: "05:00 PM", endTime: "06:00 PM", capacity: 8, isEnabled: true },
  { slotId: "5", startTime: "06:00 PM", endTime: "07:00 PM", capacity: 10, isEnabled: true },
  { slotId: "6", startTime: "07:00 PM", endTime: "08:00 PM", capacity: 8, isEnabled: true },
];

export default function GymFormModal({ isOpen, onClose, onSuccess, initialData }: GymFormModalProps) {
  const isEdit = !!initialData?.id;

  // Internal Admin Fields (* star marked)
  const [customGymId, setCustomGymId] = useState(initialData?.customGymId || "");
  const [ownerName, setOwnerName] = useState(initialData?.ownerName || "");
  const [geofenceRadiusMeters, setGeofenceRadiusMeters] = useState(
    initialData?.geofenceRadiusMeters ? String(initialData.geofenceRadiusMeters) : ""
  );
  const [ownerUsername, setOwnerUsername] = useState(initialData?.owner?.portalUsername || "");
  const [ownerPassword, setOwnerPassword] = useState("");
  const [deskPin, setDeskPin] = useState(initialData?.deskPin || "");
  const [authMode, setAuthMode] = useState<"BOTH" | "PASSWORD" | "PIN">(
    initialData?.authMode === "PASSWORD" || initialData?.authMode === "PIN" ? initialData.authMode : "BOTH"
  );
  const [loginLinkMode, setLoginLinkMode] = useState<"new" | "existing">("new");
  const [existingOwnerId, setExistingOwnerId] = useState<string>(initialData?.ownerId || initialData?.owner?.id || "");
  const [existingOwners, setExistingOwners] = useState<Array<{ id: string; portalUsername: string; name: string; branches: string[] }>>([]);
  const hasExistingLogin = Boolean(initialData?.owner?.portalUsername);
  const storedBank = (() => {
    const raw = initialData?.bankDetails || initialData?.bankDetailsJson;
    if (!raw) return {};
    if (typeof raw === "string") {
      try { return JSON.parse(raw); } catch { return {}; }
    }
    return raw;
  })();
  const [bankDetails, setBankDetails] = useState({
    accountHolder: storedBank.accountHolder || "",
    bankName: storedBank.bankName || "",
    accountNumber: storedBank.accountNumber || "",
    ifsc: storedBank.ifsc || "",
    upiId: storedBank.upiId || "",
  });

  // Exclusive Visit Capping Model: "DAILY_TOTAL" or "PER_SLOT" (Never overlap)
  const [cappingMode, setCappingMode] = useState<"DAILY_TOTAL" | "PER_SLOT">(
    initialData?.cappingMode === "PER_SLOT" ? "PER_SLOT" : "DAILY_TOTAL"
  );
  const [maxDailyVisits, setMaxDailyVisits] = useState(initialData?.maxDailyVisits || 25);
  const [maxSlotVisits, setMaxSlotVisits] = useState(initialData?.maxSlotVisits || 5);

  // Exclusive Payout Model: "COMMISSION_PERCENTAGE" or "FIXED_PER_VISIT" (Never overlap)
  const [payoutModel, setPayoutModel] = useState<"COMMISSION_PERCENTAGE" | "FIXED_PER_VISIT">(
    initialData?.payoutModel === "FIXED_PER_VISIT" ? "FIXED_PER_VISIT" : "COMMISSION_PERCENTAGE"
  );
  const [payoutCommissionRate, setPayoutCommissionRate] = useState(initialData?.payoutCommissionRate || 20);
  const [payoutFixedPerVisit, setPayoutFixedPerVisit] = useState(initialData?.payoutFixedPerVisit || 80);
  const [paymentCycle, setPaymentCycle] = useState(initialData?.paymentCycle || "WEEKLY");

  // GST & Invoice (* internal)
  const [isGstRegistered, setIsGstRegistered] = useState(initialData?.isGstRegistered || false);
  const [gstNumber, setGstNumber] = useState(initialData?.gstNumber || "");
  const [invoicePrefix, setInvoicePrefix] = useState(initialData?.invoicePrefix || "INV-ZF-");

  // Public Gym Fields (Displayed to User)
  const [name, setName] = useState(initialData?.name || "");
  const [description, setDescription] = useState(initialData?.description || "");
  const [address, setAddress] = useState(initialData?.address || "");
  const [city, setCity] = useState(initialData?.city || "Udaipur");
  const [state, setState] = useState(() => {
    if (initialData?.state) return initialData.state;
    const c = (initialData?.city || "Udaipur").toLowerCase();
    if (c.includes("mumbai") || c.includes("pune") || c.includes("nagpur") || c.includes("nashik")) {
      return "Maharashtra";
    }
    return "Rajasthan";
  });
  const [landmark, setLandmark] = useState(initialData?.landmark || "");
  const [googleMapsUrl, setGoogleMapsUrl] = useState(initialData?.googleMapsUrl || "");
  const [lat, setLat] = useState(initialData?.lat || 24.5854);
  const [lng, setLng] = useState(initialData?.lng || 73.7125);
  const [contactPhone, setContactPhone] = useState(initialData?.contactPhone || "");
  const [monthlyPrice, setMonthlyPrice] = useState<number | string>(
    typeof initialData?.monthlyPrice === "number" && initialData.monthlyPrice > 0 ? initialData.monthlyPrice : ""
  );
  const [weekdayHours, setWeekdayHours] = useState(initialData?.weekdayHours || "06:00 AM - 10:00 PM");
  const [weekendHours, setWeekendHours] = useState(initialData?.weekendHours || "07:00 AM - 08:00 PM");

  // Facilities
  const [facilities, setFacilities] = useState<string[]>(
    initialData?.facilities || ["Strength Training", "Cardio", "Locker Room", "Air Conditioning"]
  );

  // Slots & per-day overrides
  const [slots, setSlots] = useState<any[]>(() => {
    const raw = initialData?.slotsJson;
    if (!raw) return DEFAULT_SLOTS;
    try {
      const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      if (parsed && typeof parsed === "object" && Array.isArray(parsed.default) && parsed.default.length > 0) {
        return parsed.default;
      }
      return DEFAULT_SLOTS;
    } catch {
      return DEFAULT_SLOTS;
    }
  });
  const [dayOverrides, setDayOverrides] = useState<Record<string, { closed?: boolean; slots?: any[] }>>(() => {
    const raw = initialData?.slotsJson;
    if (!raw) return {};
    try {
      const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && parsed.days && typeof parsed.days === "object") {
        return parsed.days;
      }
    } catch {}
    return {};
  });

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const token = localStorage.getItem("zonofit_portal_token");
    if (!token) return;
    fetch("/api/admin/gyms", { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !Array.isArray(data?.gyms)) return;
        const map = new Map<string, { id: string; portalUsername: string; name: string; branches: string[] }>();
        for (const g of data.gyms) {
          if (!g?.owner?.id) continue;
          const prev = map.get(g.owner.id);
          if (prev) {
            prev.branches.push(g.name);
          } else {
            map.set(g.owner.id, {
              id: g.owner.id,
              portalUsername: g.owner.portalUsername || "",
              name: g.owner.name || g.ownerName || g.name,
              branches: [g.name],
            });
          }
        }
        setExistingOwners(Array.from(map.values()));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isOpen]);

  // Images
  const [logoUrl, setLogoUrl] = useState(initialData?.logoUrl || "");
  const [exteriorImageUrl, setExteriorImageUrl] = useState(initialData?.exteriorImageUrl || "");
  const [interiorImageUrls, setInteriorImageUrls] = useState<string[]>(
    initialData?.interiorImageUrls?.length ? initialData.interiorImageUrls : ["", ""]
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  if (!isOpen) return null;

  const toggleFacility = (facility: string) => {
    if (facilities.includes(facility)) {
      setFacilities(facilities.filter(f => f !== facility));
    } else {
      setFacilities([...facilities, facility]);
    }
  };

  const addSlot = () => {
    setSlots([
      ...slots,
      {
        slotId: String(Date.now()),
        startTime: "09:00 AM",
        endTime: "10:00 AM",
        capacity: cappingMode === "PER_SLOT" ? Number(maxSlotVisits) : 8,
        isEnabled: true
      }
    ]);
  };

  const removeSlot = (index: number) => {
    setSlots(slots.filter((_, i) => i !== index));
  };

  const updateSlot = (index: number, field: string, value: any) => {
    const updated = [...slots];
    updated[index] = { ...updated[index], [field]: value };
    setSlots(updated);
  };

  const addInteriorUrl = () => {
    if (interiorImageUrls.length < 6) {
      setInteriorImageUrls([...interiorImageUrls, ""]);
    }
  };

  const removeInteriorUrl = (index: number) => {
    setInteriorImageUrls(interiorImageUrls.filter((_, i) => i !== index));
  };

  const updateInteriorUrl = (index: number, val: string) => {
    const updated = [...interiorImageUrls];
    updated[index] = val;
    setInteriorImageUrls(updated);
  };

  // PRD v2.0 Formula Calculations
  const parsedPrice = monthlyPrice === "" ? 0 : Number(monthlyPrice);
  const numericPrice = Number.isFinite(parsedPrice) && parsedPrice >= 0 ? Math.round(parsedPrice) : 0;
  const derivedVisitRateU = Math.round((numericPrice / 25) * 100) / 100;
  const derivedGymPayoutG = Math.round(((numericPrice / 30) * 0.8) * 100) / 100;
  const derivedCredits = numericPrice > 0 ? Math.max(1, Math.round(derivedVisitRateU / 10)) : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!name.trim()) {
      setError("Gym Name is required");
      return;
    }
    if (!address.trim()) {
      setError("Full Address is required");
      return;
    }
    const linkingExisting = loginLinkMode === "existing";
    const username = cleanUsername(ownerUsername);
    const trimmedPin = deskPin.trim();
    const activePassword = authMode === "PIN" ? "" : ownerPassword;
    const activePin = authMode === "PASSWORD" ? "" : trimmedPin;
    const passwordSet = activePassword.length > 0;
    const pinSet = activePin.length > 0;
    const anyCredential = ownerUsername.trim().length > 0 || passwordSet || pinSet;
    const requireCredentials = !linkingExisting && (!isEdit || (!hasExistingLogin && anyCredential));

    if (linkingExisting && !existingOwnerId.trim()) {
      setError("Select an existing partner gym login to link this branch.");
      return;
    }
    if (!linkingExisting) {
      if (requireCredentials && !username) {
        setError("Portal Username / ID must be 3 to 64 characters with no spaces (symbols allowed).");
        return;
      }
      if (hasExistingLogin && !username) {
        setError("Username must be 3 to 64 characters, with no spaces. Symbols are allowed.");
        return;
      }
      if (passwordSet && (activePassword.length < 8 || activePassword.length > 72)) {
        setError("Manager password must be 8 to 72 characters.");
        return;
      }
      if (pinSet && (activePin.length < 4 || activePin.length > 72)) {
        setError("Quick Desk PIN must be at least 4 characters (e.g. 4 to 6 digits).");
        return;
      }
      if (requireCredentials) {
        if (authMode === "PASSWORD" && !passwordSet) {
          setError("Manager password of 8 to 72 characters is required for Password Only mode.");
          return;
        }
        if (authMode === "PIN" && !pinSet) {
          setError("Quick Desk PIN (4 to 6 digits) is required for PIN Only mode.");
          return;
        }
        if (authMode === "BOTH" && !passwordSet && !pinSet) {
          setError("Set a Manager Password (8–72 chars), a Quick Desk PIN (4–6 digits), or both.");
          return;
        }
      }
    }

    const hasDayOverrides = Object.values(dayOverrides).some((d) => d && (d.closed || Array.isArray(d.slots)));
    const slotsPayload = hasDayOverrides ? { default: slots, days: dayOverrides } : slots;

    setSaving(true);
    try {
      const token = localStorage.getItem("zonofit_portal_token");
      const url = isEdit ? `/api/admin/gyms/${initialData.id}` : "/api/admin/gyms";
      const method = isEdit ? "PUT" : "POST";

      const payload = {
        // Internal Admin (* star)
        customGymId: customGymId.trim() || undefined,
        ownerName: ownerName.trim() || undefined,
        geofenceRadiusMeters: geofenceRadiusMeters.trim() ? Number(geofenceRadiusMeters) : null,
        existingOwnerId: linkingExisting ? existingOwnerId.trim() : undefined,
        ownerUsername: linkingExisting ? undefined : (username || undefined),
        ownerPassword: linkingExisting ? undefined : (activePassword || undefined),
        ownerPasskey: linkingExisting ? undefined : (activePin || undefined),
        ownerPin: linkingExisting ? undefined : (activePin || undefined),
        deskPin: linkingExisting ? undefined : (trimmedPin || undefined),
        authMode,
        bankDetails,
        cappingMode,
        maxDailyVisits: cappingMode === "DAILY_TOTAL" ? Number(maxDailyVisits) : null,
        maxSlotVisits: cappingMode === "PER_SLOT" ? Number(maxSlotVisits) : null,
        payoutModel,
        payoutCommissionRate: payoutModel === "COMMISSION_PERCENTAGE" ? Number(payoutCommissionRate) : null,
        payoutFixedPerVisit: payoutModel === "FIXED_PER_VISIT" ? Number(payoutFixedPerVisit) : null,
        paymentCycle,
        isGstRegistered,
        gstNumber: isGstRegistered ? gstNumber.trim() : null,
        invoicePrefix: invoicePrefix.trim() || null,

        // Public Facing (Displayed to user)
        name: name.trim(),
        description: description.trim(),
        address: address.trim(),
        city: city.trim(),
        state: state.trim(),
        landmark: landmark.trim() || null,
        googleMapsUrl: googleMapsUrl.trim() || null,
        lat: Number(lat) || 24.5854,
        lng: Number(lng) || 73.7125,
        contactPhone: contactPhone.trim() || null,
        monthlyPrice: numericPrice > 0 ? numericPrice : null,
        weekdayHours: weekdayHours.trim(),
        weekendHours: weekendHours.trim(),
        facilities,
        slots: slotsPayload,
        logoUrl: logoUrl.trim() || null,
        exteriorImageUrl: exteriorImageUrl.trim() || null,
        interiorImageUrls: interiorImageUrls.map(u => u.trim()).filter(Boolean),
        isVerified: true,
        isActive: true,
      };

      const res = await fetch(url, {
        method,
        headers: {
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      });

      const resJson = await res.json();
      if (!res.ok) {
        throw new Error(resJson.message || "Failed to save gym profile");
      }

      if (linkingExisting) {
        window.alert(resJson.message || "Branch linked to existing partner login. Both branches now appear under that partner dashboard.");
      } else {
        const gaveLogin = !isEdit || passwordSet || pinSet || (!hasExistingLogin && Boolean(username));
        if (gaveLogin) {
          const secretMsg =
            authMode === "PIN"
              ? "Quick Desk PIN"
              : authMode === "PASSWORD"
                ? "password"
                : "password or Quick Desk PIN";
          window.alert(`Give the gym owner the username and ${secretMsg} from this form. They sign in on the gym portal with that username and secret. No email code is sent.`);
        }
      }
      onSuccess();
      onClose();
    } catch (err: any) {
      console.error(err);
      setError(err.message || "An error occurred while saving.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
      <div className="bg-white w-full max-w-4xl rounded-t-3xl sm:rounded-3xl shadow-2xl border border-gray-100 my-0 sm:my-8 overflow-hidden flex flex-col max-h-[100dvh] sm:max-h-[92vh]">
        {/* Modal Header */}
        <div className="p-4 sm:p-6 border-b border-gray-100 flex items-start justify-between gap-3 bg-slate-50/80 sticky top-0 z-10 backdrop-blur-md">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 shrink-0 rounded-xl bg-emerald-700 text-white flex items-center justify-center font-bold">
              <Building2 size={20} />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg sm:text-xl font-bold text-gray-900">
                {isEdit ? "Edit Partner Gym" : "Add New Partner Gym"}
              </h2>
              <p className="text-xs text-gray-500">
                Fields marked with <span className="text-amber-700 font-semibold">* (Internal)</span> are strictly visible to Admin only.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 shrink-0 rounded-full bg-white border border-gray-200 text-gray-400 hover:text-gray-700 hover:bg-gray-100 flex items-center justify-center transition-all"
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Scrollable Body */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-8 overflow-y-auto overflow-x-hidden flex-1 min-w-0">
          {error && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm font-medium">
              {error}
            </div>
          )}

          {/* ───────────────────────────────────────────────────────────── */}
          {/* SECTION 1: INTERNAL ADMIN CONTROLS (* Starred Fields) */}
          {/* ───────────────────────────────────────────────────────────── */}
          <div className="p-5 rounded-2xl bg-slate-900 text-white space-y-6 border border-slate-800 shadow-sm">
            <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between pb-3 border-b border-slate-800">
              <div className="flex items-start gap-2 min-w-0">
                <Shield size={18} className="text-amber-400 shrink-0 mt-0.5" />
                <h3 className="font-bold text-sm sm:text-base text-white">
                  Internal Admin Configuration (* Strictly Admin Only)
                </h3>
              </div>
              <span className="text-[11px] font-bold px-2.5 py-1 bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-lg shrink-0">
                Hidden from Public App
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* * Gym ID */}
              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase mb-1.5">
                  * Gym ID (Unique Partner Identifier)
                </label>
                <input
                  type="text"
                  placeholder="e.g. ZONO-001 (Leave empty to auto-generate)"
                  value={customGymId}
                  onChange={(e) => setCustomGymId(e.target.value)}
                  className="w-full px-4 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                />
              </div>

              {/* * Owner Name */}
              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase mb-1.5">
                  * Owner / Authorized Person Name
                </label>
                <input
                  type="text"
                  placeholder="e.g. Vikramaditya Sharma"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  className="w-full px-4 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              {/* * Custom Geofence Radius */}
              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-slate-300 uppercase mb-1.5">
                  * Geofence Radius Override (Meters)
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="number"
                    min={10}
                    max={200}
                    placeholder="Default (30m)"
                    value={geofenceRadiusMeters}
                    onChange={(e) => setGeofenceRadiusMeters(e.target.value)}
                    className="w-44 px-4 py-2 bg-slate-800 border border-slate-700 rounded-xl text-white text-sm font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <span className="text-[11px] text-slate-400">
                    Leave blank to use the global default (30m). Set 20–50m for tight standalone or mall gyms.
                  </span>
                </div>
              </div>
              {/* Branch Account Ownership Mode */}
              <div className="md:col-span-2 bg-slate-800/60 p-3.5 rounded-xl border border-slate-700/60 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <label className="block text-xs font-bold text-slate-200 uppercase">
                      * Partner Login Account (Single vs Multi-Branch)
                    </label>
                    <span className="text-[11px] text-slate-400">
                      Create a standalone login or link this branch to an existing partner so they share one dashboard.
                    </span>
                  </div>
                  <div className="flex items-center gap-1 bg-slate-900 p-1 rounded-lg border border-slate-700 shrink-0">
                    <button
                      type="button"
                      onClick={() => setLoginLinkMode("new")}
                      className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${
                        loginLinkMode === "new" ? "bg-emerald-600 text-white" : "text-slate-400 hover:text-white"
                      }`}
                    >
                      {hasExistingLogin ? "Current / Edit Login" : "New Partner Login"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setLoginLinkMode("existing")}
                      className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${
                        loginLinkMode === "existing" ? "bg-emerald-600 text-white" : "text-slate-400 hover:text-white"
                      }`}
                    >
                      Link Existing Branch Owner
                    </button>
                  </div>
                </div>

                {loginLinkMode === "existing" && (
                  <div>
                    <label className="block text-[11px] font-bold text-emerald-300 uppercase mb-1">
                      Select Existing Partner Login
                    </label>
                    <select
                      value={existingOwnerId}
                      onChange={(e) => setExistingOwnerId(e.target.value)}
                      className="w-full px-4 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      <option value="">Choose an existing partner account...</option>
                      {existingOwners.map((owner) => (
                        <option key={owner.id} value={owner.id}>
                          {owner.portalUsername || owner.name} — {owner.branches.join(", ")}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {loginLinkMode === "new" && (
                <>
              {/* Login Method / Auth Mode Selection */}
              <div className="md:col-span-2 bg-slate-800/60 p-3.5 rounded-xl border border-slate-700/60">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <label className="block text-xs font-bold text-slate-200 uppercase">
                      * Desk Login Authentication Mode
                    </label>
                    <span className="text-[11px] text-slate-400">
                      Choose whether gym staff log in using Password, Quick Desk PIN, or Both.
                    </span>
                  </div>

                  <div className="flex items-center gap-1 bg-slate-900 p-1 rounded-lg border border-slate-700">
                    <button
                      type="button"
                      onClick={() => setAuthMode("BOTH")}
                      className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${
                        authMode === "BOTH"
                          ? "bg-emerald-600 text-white shadow-sm"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      Password OR PIN
                    </button>
                    <button
                      type="button"
                      onClick={() => setAuthMode("PASSWORD")}
                      className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${
                        authMode === "PASSWORD"
                          ? "bg-emerald-600 text-white shadow-sm"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      Password Only
                    </button>
                    <button
                      type="button"
                      onClick={() => setAuthMode("PIN")}
                      className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${
                        authMode === "PIN"
                          ? "bg-emerald-600 text-white shadow-sm"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      PIN Only
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase mb-1.5">
                  * Portal Username / ID
                </label>
                <input
                  type="text"
                  autoComplete="off"
                  placeholder="e.g. Iron#01 or ZONO-001"
                  value={ownerUsername}
                  onChange={(e) => setOwnerUsername(e.target.value)}
                  className="w-full px-4 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                />
              </div>

              {authMode !== "PIN" && (
                <div>
                  <label className="block text-xs font-bold text-slate-300 uppercase mb-1.5">
                    * Manager Password {authMode === "BOTH" ? "(Optional if PIN set)" : ""}
                  </label>
                  <input
                    type="text"
                    autoComplete="off"
                    placeholder={hasExistingLogin ? "Leave blank to keep current password" : "8 to 72 characters"}
                    value={ownerPassword}
                    onChange={(e) => setOwnerPassword(e.target.value)}
                    className="w-full px-4 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              )}

              {authMode !== "PASSWORD" && (
                <div>
                  <label className="block text-xs font-bold text-slate-300 uppercase mb-1.5">
                    * Quick Desk PIN {authMode === "BOTH" ? "(Optional if password set)" : ""}
                  </label>
                  <input
                    type="text"
                    autoComplete="off"
                    maxLength={10}
                    placeholder={initialData?.deskPin ? `Current PIN: ${initialData.deskPin} (or new 4-6 digit)` : "4 to 6 digit quick entry PIN (e.g. 1234)"}
                    value={deskPin}
                    onChange={(e) => setDeskPin(e.target.value)}
                    className="w-full px-4 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono tracking-widest"
                  />
                </div>
              )}
                </>
              )}
            </div>
            <p className="text-[11px] text-slate-400 -mt-2">
              Staff and managers can log in using their username and {authMode === "BOTH" ? "either their password OR their quick desk PIN" : authMode === "PIN" ? "their quick 4-6 digit desk PIN" : "their secure password"}.
            </p>

            {/* * Visit Capping Model: Mutually Exclusive (NO overlap) */}
            <div className="bg-slate-800/80 p-4 rounded-xl border border-slate-700/80 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-200 uppercase flex items-center gap-1.5">
                  * ZonoFit Visit Capping Model (Non-Overlapping)
                </label>
                {/* Mode Selector Tabs */}
                <div className="grid grid-cols-2 w-full sm:flex sm:w-auto bg-slate-900 p-1 rounded-lg border border-slate-700">
                  <button
                    type="button"
                    onClick={() => setCappingMode("DAILY_TOTAL")}
                    className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${
                      cappingMode === "DAILY_TOTAL"
                        ? "bg-emerald-600 text-white shadow-sm"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    Daily Total Capped
                  </button>
                  <button
                    type="button"
                    onClick={() => setCappingMode("PER_SLOT")}
                    className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${
                      cappingMode === "PER_SLOT"
                        ? "bg-emerald-600 text-white shadow-sm"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    Per Slot Capped
                  </button>
                </div>
              </div>

              {cappingMode === "DAILY_TOTAL" ? (
                <div>
                  <div className="text-[11px] text-slate-400 mb-2">
                    Active Mode: <strong>Max Daily ZonoFit Visits</strong>. Per-slot capping is disabled.
                  </div>
                  <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:gap-3">
                    <input
                      type="number"
                      min="1"
                      max="500"
                      value={maxDailyVisits}
                      onChange={(e) => setMaxDailyVisits(Number(e.target.value))}
                      className="w-40 px-4 py-2 bg-slate-900 border border-slate-700 rounded-xl text-white text-sm font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <span className="text-xs text-slate-300 font-medium">Max visits allowed per day across all slots</span>
                  </div>
                </div>
              ) : (
                <div>
                  <div className="text-[11px] text-slate-400 mb-2">
                    Active Mode: <strong>Capped Per Slot</strong>. Daily total limit is disabled.
                  </div>
                  <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:gap-3">
                    <input
                      type="number"
                      min="1"
                      max="100"
                      value={maxSlotVisits}
                      onChange={(e) => setMaxSlotVisits(Number(e.target.value))}
                      className="w-40 px-4 py-2 bg-slate-900 border border-slate-700 rounded-xl text-white text-sm font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <span className="text-xs text-slate-300 font-medium">Max visits allowed in each individual time slot</span>
                  </div>
                </div>
              )}
            </div>

            {/* * Payout Model: Mutually Exclusive (NO overlap) */}
            <div className="bg-slate-800/80 p-4 rounded-xl border border-slate-700/80 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-200 uppercase flex items-center gap-1.5">
                  * Partner Payout Settlement Model (Non-Overlapping)
                </label>
                <div className="grid grid-cols-2 w-full sm:flex sm:w-auto bg-slate-900 p-1 rounded-lg border border-slate-700">
                  <button
                    type="button"
                    onClick={() => setPayoutModel("COMMISSION_PERCENTAGE")}
                    className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${
                      payoutModel === "COMMISSION_PERCENTAGE"
                        ? "bg-emerald-600 text-white shadow-sm"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    Commission %
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayoutModel("FIXED_PER_VISIT")}
                    className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${
                      payoutModel === "FIXED_PER_VISIT"
                        ? "bg-emerald-600 text-white shadow-sm"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    Fixed ₹ Per Visit
                  </button>
                </div>
              </div>

              {payoutModel === "COMMISSION_PERCENTAGE" ? (
                <div>
                  <div className="text-[11px] text-slate-400 mb-2">
                    Active Mode: <strong>ZonoFit Commission %</strong> (Gym receives remaining share). Fixed payout is disabled.
                  </div>
                  <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:gap-3">
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max="100"
                      value={payoutCommissionRate}
                      onChange={(e) => setPayoutCommissionRate(Number(e.target.value))}
                      className="w-32 px-4 py-2 bg-slate-900 border border-slate-700 rounded-xl text-white text-sm font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <span className="text-xs text-slate-300 font-medium">
                      % Commission (Gym receives {(100 - (Number(payoutCommissionRate) || 0)).toFixed(1)}%)
                    </span>
                  </div>
                </div>
              ) : (
                <div>
                  <div className="text-[11px] text-slate-400 mb-2">
                    Active Mode: <strong>Fixed ₹ Payout Per Visit</strong>. Commission % is disabled.
                  </div>
                  <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:gap-3">
                    <input
                      type="number"
                      min="1"
                      value={payoutFixedPerVisit}
                      onChange={(e) => setPayoutFixedPerVisit(Number(e.target.value))}
                      className="w-32 px-4 py-2 bg-slate-900 border border-slate-700 rounded-xl text-white text-sm font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    <span className="text-xs text-slate-300 font-medium">
                      ₹ flat payout to gym per verified visit (PRD v2.0 Formula G default: ₹{derivedGymPayoutG})
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* * Payment Cycle & Bank/UPI */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase mb-1.5">
                  * Payment Cycle
                </label>
                <select
                  value={paymentCycle}
                  onChange={(e) => setPaymentCycle(e.target.value)}
                  className="w-full px-4 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                >
                  <option value="WEEKLY">Weekly (Every Monday)</option>
                  <option value="BI_WEEKLY">Bi-Weekly (1st & 16th)</option>
                  <option value="MONTHLY">Monthly (1st of Month)</option>
                  <option value="48_HOURS">Rolling 48 Hours Settlement</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 uppercase mb-1.5">
                  * Bank UPI ID (Fast Payouts)
                </label>
                <input
                  type="text"
                  placeholder="e.g. gymname@okaxis"
                  value={bankDetails.upiId}
                  onChange={(e) => setBankDetails({ ...bankDetails, upiId: e.target.value })}
                  className="w-full px-4 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            {/* Bank Account Fields */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-400 uppercase mb-1">
                  * Account Holder Name
                </label>
                <input
                  type="text"
                  placeholder="As per bank passbook"
                  value={bankDetails.accountHolder}
                  onChange={(e) => setBankDetails({ ...bankDetails, accountHolder: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-400 uppercase mb-1">
                  * Account Number
                </label>
                <input
                  type="text"
                  placeholder="Bank A/C number"
                  value={bankDetails.accountNumber}
                  onChange={(e) => setBankDetails({ ...bankDetails, accountNumber: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-400 uppercase mb-1">
                  * IFSC Code
                </label>
                <input
                  type="text"
                  placeholder="e.g. HDFC0001234"
                  value={bankDetails.ifsc}
                  onChange={(e) => setBankDetails({ ...bankDetails, ifsc: e.target.value.toUpperCase() })}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 uppercase font-mono"
                />
              </div>
            </div>

            {/* * GST & Invoicing */}
            <div className="pt-2 border-t border-slate-800 grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isGstRegistered}
                  onChange={(e) => setIsGstRegistered(e.target.checked)}
                  className="w-4 h-4 rounded text-emerald-500 focus:ring-emerald-400 bg-slate-800 border-slate-700"
                />
                <span className="text-xs font-bold text-slate-200 uppercase">
                  * GST Registered Gym
                </span>
              </label>

              <div>
                <label className="block text-[11px] font-bold text-slate-400 uppercase mb-1">
                  * GSTIN Number
                </label>
                <input
                  type="text"
                  disabled={!isGstRegistered}
                  placeholder="e.g. 27AAAAA0000A1Z5"
                  value={gstNumber}
                  onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 uppercase disabled:opacity-40 font-mono"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-400 uppercase mb-1">
                  * Invoice Prefix
                </label>
                <input
                  type="text"
                  placeholder="e.g. INV-ZF-"
                  value={invoicePrefix}
                  onChange={(e) => setInvoicePrefix(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded-xl text-white text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                />
              </div>
            </div>
          </div>

          {/* ───────────────────────────────────────────────────────────── */}
          {/* SECTION 2: PUBLIC PROFILE (Displayed to App Users) */}
          {/* ───────────────────────────────────────────────────────────── */}
          <div className="space-y-6">
            <div className="flex items-center gap-2 pb-2 border-b border-gray-100">
              <Eye size={18} className="text-emerald-700" />
              <h3 className="font-bold text-base text-gray-900">
                Public Gym Profile (Displayed to App Users)
              </h3>
            </div>

            {/* Gym Name & Monthly Cost */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-gray-700 uppercase mb-1.5">
                  Gym Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. PowerHouse Elite Fitness"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-gray-900 text-sm focus:outline-none focus:ring-2 focus:ring-black font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase mb-1.5">
                  Monthly Membership Cost (M)
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-bold text-gray-500 text-sm">₹</span>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    placeholder="Enter the gym's monthly price"
                    value={monthlyPrice}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (raw === "") {
                        setMonthlyPrice("");
                        return;
                      }
                      const num = Number(raw);
                      setMonthlyPrice(Number.isFinite(num) && num >= 0 ? num : 0);
                    }}
                    className="w-full pl-8 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-gray-900 text-sm font-black focus:outline-none focus:ring-2 focus:ring-black"
                  />
                </div>
                {/* Real-time PRD v2.0 Indicator */}
                <div className="text-[11px] text-emerald-800 mt-1 font-medium bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-100">
                  U = M/25: <strong>₹{derivedVisitRateU}</strong> ({derivedCredits} Cr) &bull; G = 80%: <strong>₹{derivedGymPayoutG}</strong>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 uppercase mb-1.5">
                About the gym
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={4}
                placeholder="What members should know before they visit. Leave blank to hide this section in the app."
                className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-gray-900 text-sm focus:outline-none focus:ring-2 focus:ring-black"
              />
            </div>

            {/* Address, Landmark, City & State */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-gray-700 uppercase mb-1.5">
                  Full Address <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="Shop 101, 1st Floor, Fitness Avenue"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-gray-900 text-sm focus:outline-none focus:ring-2 focus:ring-black"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase mb-1.5">
                  Landmark
                </label>
                <input
                  type="text"
                  placeholder="Near Metro Station"
                  value={landmark}
                  onChange={(e) => setLandmark(e.target.value)}
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-gray-900 text-sm focus:outline-none focus:ring-2 focus:ring-black"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase mb-1.5">
                  City <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Udaipur, Mumbai"
                  value={city}
                  onChange={(e) => {
                    const nextCity = e.target.value;
                    setCity(nextCity);
                    const lower = nextCity.toLowerCase().trim();
                    if (lower === "udaipur" || lower === "jaipur" || lower === "jodhpur" || lower === "kota" || lower === "ajmer" || lower === "bhilwara") {
                      if (!state || state === "Maharashtra") setState("Rajasthan");
                    } else if (lower === "mumbai" || lower === "pune" || lower === "nagpur" || lower === "nashik") {
                      if (!state || state === "Rajasthan") setState("Maharashtra");
                    } else if (lower.includes("delhi") || lower.includes("ncr") || lower === "noida" || lower === "gurgaon") {
                      setState("Delhi NCR");
                    } else if (lower === "bengaluru" || lower === "bangalore") {
                      setState("Karnataka");
                    } else if (lower === "hyderabad") {
                      setState("Telangana");
                    } else if (lower === "ahmedabad") {
                      setState("Gujarat");
                    }
                  }}
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-gray-900 text-sm focus:outline-none focus:ring-2 focus:ring-black font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase mb-1.5">
                  State <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Rajasthan, Maharashtra"
                  value={state}
                  onChange={(e) => setState(e.target.value)}
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-gray-900 text-sm focus:outline-none focus:ring-2 focus:ring-black font-medium"
                />
              </div>
            </div>

            {/* Google Maps Link & Contact Phone */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase mb-1.5">
                  Google Maps Link
                </label>
                <input
                  type="url"
                  placeholder="https://maps.google.com/?q=..."
                  value={googleMapsUrl}
                  onChange={(e) => setGoogleMapsUrl(e.target.value)}
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-gray-900 text-sm focus:outline-none focus:ring-2 focus:ring-black font-mono text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase mb-1.5">
                  Contact Number
                </label>
                <input
                  type="tel"
                  placeholder="+91 98765 43210"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-gray-900 text-sm focus:outline-none focus:ring-2 focus:ring-black"
                />
              </div>
            </div>

            {/* Weekday & Weekend Hours */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase mb-1.5">
                  Weekday Hours (Mon - Sat)
                </label>
                <input
                  type="text"
                  placeholder="e.g. 06:00 AM - 10:00 PM"
                  value={weekdayHours}
                  onChange={(e) => setWeekdayHours(e.target.value)}
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-gray-900 text-sm focus:outline-none focus:ring-2 focus:ring-black"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase mb-1.5">
                  Weekend Hours (Sun)
                </label>
                <input
                  type="text"
                  placeholder="e.g. 07:00 AM - 08:00 PM (or Closed on Sundays)"
                  value={weekendHours}
                  onChange={(e) => setWeekendHours(e.target.value)}
                  className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-gray-900 text-sm focus:outline-none focus:ring-2 focus:ring-black"
                />
              </div>
            </div>

            {/* Facilities Selection */}
            <div>
              <label className="block text-xs font-bold text-gray-700 uppercase mb-2">
                Available Facilities ({facilities.length} selected)
              </label>
              <div className="flex flex-wrap gap-2">
                {AVAILABLE_FACILITIES.map((facility) => {
                  const isSelected = facilities.includes(facility);
                  return (
                    <button
                      key={facility}
                      type="button"
                      onClick={() => toggleFacility(facility)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${
                        isSelected
                          ? "bg-emerald-700 text-white border-emerald-700 shadow-sm"
                          : "bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100"
                      }`}
                    >
                      {isSelected ? "✓ " : "+ "}
                      {facility}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Slots / Booking Management */}
            <div className="bg-gray-50 p-4 rounded-2xl border border-gray-200 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-bold text-gray-900 uppercase">
                    Slots / Booking Schedule ({slots.length} Slots)
                  </h4>
                  <p className="text-[11px] text-gray-500">
                    Define active time blocks and user booking capacity.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addSlot}
                  className="px-3 py-1 bg-white border border-gray-300 text-gray-700 hover:bg-gray-100 rounded-lg text-xs font-bold flex items-center gap-1 shadow-xs transition-colors"
                >
                  <Plus size={14} /> Add Slot
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 bg-white p-3 rounded-xl border border-gray-200">
                <span className="text-[11px] font-bold uppercase text-gray-600 mr-1">Weekly Closed / Off Days:</span>
                {([
                  { key: "mon", label: "Mon" },
                  { key: "tue", label: "Tue" },
                  { key: "wed", label: "Wed" },
                  { key: "thu", label: "Thu" },
                  { key: "fri", label: "Fri" },
                  { key: "sat", label: "Sat" },
                  { key: "sun", label: "Sun" },
                ] as const).map((d) => {
                  const isClosed = Boolean(dayOverrides[d.key]?.closed);
                  return (
                    <button
                      key={d.key}
                      type="button"
                      onClick={() =>
                        setDayOverrides((prev) => {
                          const curr = prev[d.key];
                          if (curr?.closed) {
                            const next = { ...prev };
                            if (Array.isArray(curr.slots)) {
                              next[d.key] = { closed: false, slots: curr.slots };
                            } else {
                              delete next[d.key];
                            }
                            return next;
                          }
                          return {
                            ...prev,
                            [d.key]: { ...(curr ?? {}), closed: true },
                          };
                        })
                      }
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors ${
                        isClosed
                          ? "bg-red-600 text-white border-red-600"
                          : "bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100"
                      }`}
                    >
                      {d.label} {isClosed ? "(Off)" : ""}
                    </button>
                  );
                })}
                <span className="text-[11px] text-gray-500 ml-auto">Click &ldquo;Slots&rdquo; in the gym list to set per-day custom slot times.</span>
              </div>

              <div className="space-y-2">
                {slots.map((slot, index) => (
                  <div key={slot.slotId || index} className="flex flex-wrap items-center gap-3 bg-white p-3 rounded-xl border border-gray-200">
                    <input
                      type="text"
                      value={slot.startTime}
                      onChange={(e) => updateSlot(index, "startTime", e.target.value)}
                      placeholder="Start Time"
                      className="w-28 px-2.5 py-1.5 border border-gray-200 rounded-lg text-xs font-medium"
                    />
                    <span className="text-xs text-gray-400">to</span>
                    <input
                      type="text"
                      value={slot.endTime}
                      onChange={(e) => updateSlot(index, "endTime", e.target.value)}
                      placeholder="End Time"
                      className="w-28 px-2.5 py-1.5 border border-gray-200 rounded-lg text-xs font-medium"
                    />
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-gray-500 font-bold uppercase">Cap:</span>
                      <input
                        type="number"
                        min="1"
                        max="100"
                        value={slot.capacity}
                        onChange={(e) => updateSlot(index, "capacity", Number(e.target.value))}
                        className="w-16 px-2 py-1.5 border border-gray-200 rounded-lg text-xs font-bold"
                      />
                    </div>
                    <label className="flex items-center gap-1.5 cursor-pointer ml-auto text-xs text-gray-600 font-medium">
                      <input
                        type="checkbox"
                        checked={slot.isEnabled}
                        onChange={(e) => updateSlot(index, "isEnabled", e.target.checked)}
                        className="rounded text-emerald-600"
                      />
                      Active
                    </label>
                    <button
                      type="button"
                      onClick={() => removeSlot(index)}
                      className="text-red-500 hover:text-red-700 p-1"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Image Links (Logo, Exterior, Interior) */}
            <div className="space-y-4">
              <h4 className="text-xs font-bold text-gray-900 uppercase pb-1 border-b border-gray-100 flex items-center gap-1.5">
                <ImageIcon size={14} className="text-emerald-700" /> Photos members see
              </h4>
              <p className="text-[11px] text-gray-500 -mt-2">
                Paste a link for each photo. The exterior photo is the first image on the gym profile. The logo is used on the card, and as the profile photo only when no other photo is set.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 uppercase mb-1">
                    Gym Logo URL
                  </label>
                  <input
                    type="url"
                    placeholder="https://... logo"
                    value={logoUrl}
                    onChange={(e) => setLogoUrl(e.target.value)}
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-gray-900 text-xs font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-600 uppercase mb-1">
                    Exterior Photo URL
                  </label>
                  <input
                    type="url"
                    placeholder="https://... exterior, shown first"
                    value={exteriorImageUrl}
                    onChange={(e) => setExteriorImageUrl(e.target.value)}
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-gray-900 text-xs font-mono"
                  />
                </div>
              </div>

              {/* Interior Image URLs (2-4 links) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-[11px] font-bold text-gray-600 uppercase">
                    Interior Photos ({interiorImageUrls.length} photos)
                  </label>
                  {interiorImageUrls.length < 6 && (
                    <button
                      type="button"
                      onClick={addInteriorUrl}
                      className="text-xs text-emerald-700 font-bold hover:underline flex items-center gap-1"
                    >
                      <Plus size={12} /> Add Photo Link
                    </button>
                  )}
                </div>

                {interiorImageUrls.map((url, i) => (
                  <div key={i} className="flex items-center gap-2 min-w-0">
                    <input
                      type="url"
                      placeholder={`Interior photo ${i + 1} URL`}
                      value={url}
                      onChange={(e) => updateInteriorUrl(i, e.target.value)}
                      className="min-w-0 flex-1 px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-gray-900 text-xs font-mono"
                    />
                    {interiorImageUrls.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeInteriorUrl(i)}
                        className="text-gray-400 hover:text-red-500 p-1"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Modal Actions */}
          <div className="pt-4 border-t border-gray-100 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-3 sticky bottom-0 bg-white py-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl border border-gray-200 font-bold text-sm text-gray-600 hover:bg-gray-100 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="w-full sm:w-auto justify-center px-6 py-2.5 rounded-xl bg-black text-white font-bold text-sm hover:bg-gray-800 transition-colors disabled:opacity-50 shadow-md flex items-center gap-2"
            >
              {saving ? "Saving Partner Gym..." : isEdit ? "Update Gym Profile" : "Create Partner Gym"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
