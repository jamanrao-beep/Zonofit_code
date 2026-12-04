"use client";

import { useEffect, useState } from "react";
import { Clock, Plus, Trash2, X, CalendarOff } from "lucide-react";

const DAYS = [
  { key: "mon", label: "Mon" },
  { key: "tue", label: "Tue" },
  { key: "wed", label: "Wed" },
  { key: "thu", label: "Thu" },
  { key: "fri", label: "Fri" },
  { key: "sat", label: "Sat" },
  { key: "sun", label: "Sun" },
] as const;

type DayKey = (typeof DAYS)[number]["key"];

type SlotDraft = {
  slotId: string;
  startTime: string;
  endTime: string;
  capacity: string;
  isEnabled: boolean;
};

type DayOverrideDraft = {
  mode: "default" | "closed" | "custom";
  slots: SlotDraft[];
};

function parseSlotRows(raw: unknown): SlotDraft[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((row, index) => {
    if (!row || typeof row !== "object") return [];
    const slot = row as { slotId?: unknown; startTime?: unknown; endTime?: unknown; capacity?: unknown; isEnabled?: unknown };
    const startTime = typeof slot.startTime === "string" ? slot.startTime : "";
    if (!startTime.trim()) return [];
    return [{
      slotId: typeof slot.slotId === "string" && slot.slotId ? slot.slotId : `slot-${index + 1}`,
      startTime,
      endTime: typeof slot.endTime === "string" ? slot.endTime : "",
      capacity: slot.capacity === null || slot.capacity === undefined || slot.capacity === "" ? "" : String(slot.capacity),
      isEnabled: slot.isEnabled !== false,
    }];
  });
}

function emptyDayOverrides(): Record<DayKey, DayOverrideDraft> {
  return {
    mon: { mode: "default", slots: [] },
    tue: { mode: "default", slots: [] },
    wed: { mode: "default", slots: [] },
    thu: { mode: "default", slots: [] },
    fri: { mode: "default", slots: [] },
    sat: { mode: "default", slots: [] },
    sun: { mode: "default", slots: [] },
  };
}

function readSchedule(raw: unknown): { defaultSlots: SlotDraft[]; days: Record<DayKey, DayOverrideDraft> } {
  let parsed = raw;
  if (typeof raw === "string" && raw.trim()) {
    try { parsed = JSON.parse(raw); } catch { return { defaultSlots: [], days: emptyDayOverrides() }; }
  }
  const days = emptyDayOverrides();
  if (Array.isArray(parsed)) {
    return { defaultSlots: parseSlotRows(parsed), days };
  }
  if (!parsed || typeof parsed !== "object") {
    return { defaultSlots: [], days };
  }
  const obj = parsed as { default?: unknown; days?: Record<string, { closed?: unknown; slots?: unknown }> };
  const defaultSlots = parseSlotRows(obj.default);
  if (obj.days && typeof obj.days === "object") {
    for (const d of DAYS) {
      const entry = obj.days[d.key];
      if (!entry || typeof entry !== "object") continue;
      if (entry.closed === true) {
        days[d.key] = { mode: "closed", slots: parseSlotRows(entry.slots) };
      } else if (Array.isArray(entry.slots)) {
        days[d.key] = { mode: "custom", slots: parseSlotRows(entry.slots) };
      }
    }
  }
  return { defaultSlots, days };
}

export default function SlotManagerModal({
  gym,
  onClose,
  onSaved,
}: {
  gym: { id: string; name: string; slotsJson?: string | null } | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [activeTab, setActiveTab] = useState<"default" | DayKey>("default");
  const [defaultSlots, setDefaultSlots] = useState<SlotDraft[]>([]);
  const [dayOverrides, setDayOverrides] = useState<Record<DayKey, DayOverrideDraft>>(emptyDayOverrides);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!gym) return;
    const loaded = readSchedule(gym.slotsJson);
    setDefaultSlots(loaded.defaultSlots);
    setDayOverrides(loaded.days);
    setActiveTab("default");
    setError("");
  }, [gym]);

  if (!gym) return null;

  const isDefault = activeTab === "default";
  const currentDayOverride = !isDefault ? dayOverrides[activeTab] : null;
  const visibleSlots = isDefault
    ? defaultSlots
    : currentDayOverride?.mode === "custom"
      ? currentDayOverride.slots
      : [];

  const setVisibleSlots = (updater: (curr: SlotDraft[]) => SlotDraft[]) => {
    if (isDefault) {
      setDefaultSlots(updater);
      return;
    }
    const dayKey = activeTab;
    setDayOverrides((prev) => ({
      ...prev,
      [dayKey]: {
        mode: "custom",
        slots: updater(prev[dayKey].slots),
      },
    }));
  };

  const setDayMode = (dayKey: DayKey, mode: DayOverrideDraft["mode"]) => {
    setDayOverrides((prev) => {
      const existing = prev[dayKey];
      const nextSlots =
        mode === "custom" && existing.slots.length === 0
          ? defaultSlots.map((s) => ({ ...s }))
          : existing.slots;
      return {
        ...prev,
        [dayKey]: { mode, slots: nextSlots },
      };
    });
  };

  const update = (index: number, patch: Partial<SlotDraft>) => {
    setVisibleSlots((current) => current.map((slot, i) => (i === index ? { ...slot, ...patch } : slot)));
  };

  const addSlot = () => {
    setVisibleSlots((current) => [
      ...current,
      {
        slotId: `slot-${Date.now().toString(36)}-${current.length + 1}`,
        startTime: "",
        endTime: "",
        capacity: "",
        isEnabled: true,
      },
    ]);
  };

  const serializeRow = (slot: SlotDraft) => ({
    slotId: slot.slotId,
    startTime: slot.startTime.trim(),
    endTime: slot.endTime.trim(),
    capacity: slot.capacity.trim() === "" ? null : Number(slot.capacity),
    isEnabled: slot.isEnabled,
  });

  const save = async () => {
    setError("");
    if (defaultSlots.some((slot) => !slot.startTime.trim())) {
      setError("Each default slot needs a start time.");
      return;
    }
    for (const d of DAYS) {
      if (dayOverrides[d.key].mode === "custom" && dayOverrides[d.key].slots.some((s) => !s.startTime.trim())) {
        setError(`Each custom slot for ${d.label} needs a start time.`);
        return;
      }
    }
    if (defaultSlots.length === 0 && !window.confirm("Save with no default slots? Members will not see default times until you add one.")) {
      return;
    }

    const daysPayload: Record<string, { closed?: boolean; slots?: ReturnType<typeof serializeRow>[] }> = {};
    for (const d of DAYS) {
      const ov = dayOverrides[d.key];
      if (ov.mode === "closed") {
        daysPayload[d.key] = { closed: true };
      } else if (ov.mode === "custom") {
        daysPayload[d.key] = { closed: false, slots: ov.slots.map(serializeRow) };
      }
    }

    setSaving(true);
    try {
      const token = localStorage.getItem("zonofit_portal_token");
      const res = await fetch(`/api/admin/gyms/${gym.id}/slots`, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          schedule: {
            default: defaultSlots.map(serializeRow),
            days: daysPayload,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Could not save slots.");
      onSaved();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not save slots.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full max-w-2xl rounded-t-3xl sm:rounded-3xl shadow-2xl border border-gray-100 flex flex-col max-h-[100dvh] sm:max-h-[92vh]">
        <div className="p-4 sm:p-6 border-b border-gray-100 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 shrink-0 rounded-xl bg-[#111111] text-white flex items-center justify-center">
              <Clock size={18} />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-gray-900">Slots for {gym.name}</h2>
              <p className="text-xs text-gray-500">Fill Default slots once, then optionally mark days Closed (like Sunday Off) or customize a day.</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-xl text-gray-500 hover:bg-gray-100 shrink-0" aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {/* Day Tabs */}
        <div className="px-4 sm:px-6 pt-3 pb-2 border-b border-gray-100 flex items-center gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab("default")}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 border transition-all ${
              activeTab === "default"
                ? "bg-black text-white border-black"
                : "bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100"
            }`}
          >
            Default (All Days)
          </button>
          {DAYS.map((d) => {
            const ov = dayOverrides[d.key];
            const active = activeTab === d.key;
            return (
              <button
                key={d.key}
                type="button"
                onClick={() => setActiveTab(d.key)}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-bold shrink-0 border transition-all flex items-center gap-1 ${
                  active
                    ? "bg-emerald-700 text-white border-emerald-700"
                    : ov.mode === "closed"
                      ? "bg-red-50 text-red-700 border-red-200"
                      : ov.mode === "custom"
                        ? "bg-amber-50 text-amber-800 border-amber-200"
                        : "bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100"
                }`}
              >
                {d.label}
                {ov.mode === "closed" ? <span className="text-[10px]">Off</span> : ov.mode === "custom" ? <span className="text-[10px]">•</span> : null}
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3 min-w-0">
          {!isDefault && currentDayOverride ? (
            <div className="rounded-2xl border border-gray-200 bg-gray-50 p-3 flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-gray-700 mr-auto">
                Schedule for {DAYS.find((d) => d.key === activeTab)?.label}:
              </span>
              <button
                type="button"
                onClick={() => setDayMode(activeTab, "default")}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                  currentDayOverride.mode === "default" ? "bg-black text-white border-black" : "bg-white text-gray-700 border-gray-200"
                }`}
              >
                Same as Default
              </button>
              <button
                type="button"
                onClick={() => setDayMode(activeTab, "closed")}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                  currentDayOverride.mode === "closed" ? "bg-red-600 text-white border-red-600" : "bg-white text-red-700 border-red-200"
                }`}
              >
                Closed / Off
              </button>
              <button
                type="button"
                onClick={() => setDayMode(activeTab, "custom")}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                  currentDayOverride.mode === "custom" ? "bg-emerald-700 text-white border-emerald-700" : "bg-white text-emerald-700 border-emerald-200"
                }`}
              >
                Custom Slots
              </button>
            </div>
          ) : null}

          {!isDefault && currentDayOverride?.mode === "closed" ? (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-center space-y-1">
              <CalendarOff size={22} className="mx-auto text-red-600" />
              <p className="text-sm font-bold text-red-800">Gym marked Closed / Off on {DAYS.find((d) => d.key === activeTab)?.label}</p>
              <p className="text-xs text-red-700">Members will see &ldquo;Closed on this day&rdquo; and cannot book slots for this weekday.</p>
            </div>
          ) : !isDefault && currentDayOverride?.mode === "default" ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-900">
              Using the <strong>Default ({defaultSlots.length})</strong> slots automatically. Switch to <strong>Closed / Off</strong> or <strong>Custom Slots</strong> above if {DAYS.find((d) => d.key === activeTab)?.label} differs.
            </div>
          ) : (
            <>
              {visibleSlots.length === 0 ? (
                <p className="text-sm text-gray-600">No slots are saved yet. Add the times members can book.</p>
              ) : null}
              {visibleSlots.map((slot, index) => (
                <div key={`${slot.slotId}-${index}`} className="rounded-2xl border border-gray-200 p-3 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <label className="block min-w-0">
                      <span className="text-[11px] font-bold uppercase text-gray-500">Start</span>
                      <input
                        value={slot.startTime}
                        onChange={(event) => update(index, { startTime: event.target.value })}
                        placeholder="6:00 AM"
                        className="mt-1 w-full min-w-0 px-3 py-2 border border-gray-200 rounded-xl text-sm"
                      />
                    </label>
                    <label className="block min-w-0">
                      <span className="text-[11px] font-bold uppercase text-gray-500">End</span>
                      <input
                        value={slot.endTime}
                        onChange={(event) => update(index, { endTime: event.target.value })}
                        placeholder="7:00 AM"
                        className="mt-1 w-full min-w-0 px-3 py-2 border border-gray-200 rounded-xl text-sm"
                      />
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-2 text-xs font-semibold text-gray-600">
                      Cap
                      <input
                        type="number"
                        min={1}
                        max={500}
                        value={slot.capacity}
                        onChange={(event) => update(index, { capacity: event.target.value })}
                        placeholder="Gym cap"
                        className="w-24 px-2 py-1.5 border border-gray-200 rounded-lg text-sm"
                      />
                    </label>
                    <label className="flex items-center gap-2 text-xs font-semibold text-gray-600">
                      <input
                        type="checkbox"
                        checked={slot.isEnabled}
                        onChange={(event) => update(index, { isEnabled: event.target.checked })}
                      />
                      Open
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm("Remove this slot? Bookings already made stay on the books.")) {
                          setVisibleSlots((current) => current.filter((_, i) => i !== index));
                        }
                      }}
                      className="ml-auto p-2 text-red-600 hover:bg-red-50 rounded-lg"
                      aria-label="Remove slot"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              ))}
              <button
                type="button"
                onClick={addSlot}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-gray-300 text-sm font-bold text-gray-800"
              >
                <Plus size={16} /> Add slot
              </button>
            </>
          )}
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
        </div>

        <div className="p-4 sm:p-6 border-t border-gray-100 flex flex-col-reverse sm:flex-row gap-2 sm:justify-end">
          <button type="button" onClick={onClose} className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-semibold">
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-black text-white text-sm font-bold disabled:opacity-60"
          >
            {saving ? "Saving…" : "Save slots"}
          </button>
        </div>
      </div>
    </div>
  );
}
