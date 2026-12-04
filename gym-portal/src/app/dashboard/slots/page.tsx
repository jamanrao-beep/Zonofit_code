"use client";

import GymGuard from "@/components/GymGuard";
import SlotEnquiry from "@/components/SlotEnquiry";
import { useEffect, useState } from "react";

const DAYS = [
  { key: "default", label: "Default" },
  { key: "mon", label: "Mon" },
  { key: "tue", label: "Tue" },
  { key: "wed", label: "Wed" },
  { key: "thu", label: "Thu" },
  { key: "fri", label: "Fri" },
  { key: "sat", label: "Sat" },
  { key: "sun", label: "Sun" },
] as const;

type DayTab = (typeof DAYS)[number]["key"];

type SlotRow = {
  slotId: string;
  startTime: string;
  endTime: string;
  capacity: number | null;
  isEnabled: boolean;
};

type GymSlots = {
  id: string;
  name: string;
  cappingMode: "DAILY_TOTAL" | "PER_SLOT";
  maxDailyVisits: number | null;
  maxSlotVisits: number | null;
  weekendHours?: string | null;
  slots: SlotRow[];
  schedule?: {
    default: SlotRow[];
    days: Partial<Record<Exclude<DayTab, "default">, { closed?: boolean; slots?: SlotRow[] | null }>>;
  };
  daySchedules?: Partial<Record<Exclude<DayTab, "default">, { closed: boolean; slots: { startTime: string; endTime: string }[] }>>;
};

export default function GymSlotsPage() {
  const [gyms, setGyms] = useState<GymSlots[]>([]);
  const [dayTabs, setDayTabs] = useState<Record<string, DayTab>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [note, setNote] = useState("");
  const [toggleError, setToggleError] = useState("");

  useEffect(() => {
    const load = async () => {
      try {
        const token = localStorage.getItem("zonofit_portal_token");
        const res = await fetch("/api/gyms/slots", {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.message || "Could not load the schedule.");
          return;
        }
        setGyms(Array.isArray(data.gyms) ? data.gyms : []);
      } catch {
        setError("Could not reach the server.");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const toggleDayClosed = async (gymId: string, dayKey: Exclude<DayTab, "default">, closed: boolean) => {
    if (busyId) return;
    setBusyId(`${gymId}:${dayKey}`);
    setNote("");
    setToggleError("");
    try {
      const token = localStorage.getItem("zonofit_portal_token");
      const res = await fetch("/api/gyms/slots/day", {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ gymId, dayKey, closed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Could not update day status.");
      setGyms((current) =>
        current.map((gym) =>
          gym.id !== gymId
            ? gym
            : { ...gym, schedule: data.schedule || gym.schedule, daySchedules: data.daySchedules || gym.daySchedules }
        )
      );
      setNote(typeof data.message === "string" ? data.message : "");
    } catch (err) {
      setToggleError(err instanceof Error ? err.message : "Could not update day status.");
    } finally {
      setBusyId("");
    }
  };

  const toggleSlot = async (gymId: string, slot: SlotRow, dayKey: DayTab) => {
    if (busyId) return;
    const next = !slot.isEnabled;
    setBusyId(slot.slotId);
    setNote("");
    setToggleError("");
    try {
      const token = localStorage.getItem("zonofit_portal_token");
      const res = await fetch(`/api/gyms/slots/${encodeURIComponent(slot.slotId)}`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ gymId, dayKey, isEnabled: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Could not update that slot.");
      setGyms((current) =>
        current.map((gym) =>
          gym.id !== gymId
            ? gym
            : {
                ...gym,
                slots: dayKey === "default" && data.schedule?.default ? data.schedule.default : gym.slots,
                schedule: data.schedule || gym.schedule,
                daySchedules: data.daySchedules || gym.daySchedules,
              }
        )
      );
      setNote(typeof data.message === "string" ? data.message : "");
    } catch (err) {
      setToggleError(err instanceof Error ? err.message : "Could not update that slot.");
    } finally {
      setBusyId("");
    }
  };

  return (
    <GymGuard>
      <div className="mx-auto w-full max-w-5xl min-w-0 space-y-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Slots</h1>
          <p className="mt-1 text-sm text-gray-600">
            Turn a booking time on or off. A closed time is hidden from new bookings. Visits already booked stay. To add or change a time, send an enquiry below.
          </p>
        </div>

        {loading ? (
          <p className="text-sm text-gray-500">Loading the schedule…</p>
        ) : error ? (
          <p className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>
        ) : gyms.length === 0 ? (
          <p className="rounded-2xl border border-gray-100 bg-white px-4 py-6 text-sm text-gray-600">
            No active gym is linked to this login.
          </p>
        ) : (
          gyms.map((gym) => {
            const activeTab: DayTab = dayTabs[gym.id] || "default";
            const defaultRows = gym.schedule?.default || gym.slots;
            const dayClosed = activeTab !== "default" && Boolean(gym.daySchedules?.[activeTab]?.closed);
            const activeSlots =
              activeTab === "default"
                ? defaultRows
                : Array.isArray(gym.schedule?.days?.[activeTab]?.slots)
                  ? gym.schedule!.days[activeTab]!.slots!
                  : defaultRows;

            return (
            <section key={gym.id} className="rounded-3xl border border-gray-100 bg-white p-4 sm:p-6 shadow-sm min-w-0">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <h2 className="text-lg font-bold text-gray-900 break-words">{gym.name}</h2>
                <p className="text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-100 rounded-full px-3 py-1 w-fit">
                  {gym.cappingMode === "PER_SLOT"
                    ? `${gym.maxSlotVisits ?? "—"} visits per slot`
                    : `${gym.maxDailyVisits ?? "—"} visits per day`}
                </p>
              </div>

              {/* Day Filter Pills */}
              <div className="mt-4 flex flex-wrap items-center gap-1.5 pb-3 border-b border-gray-100">
                {DAYS.map((d) => {
                  const isSelected = activeTab === d.key;
                  const isClosed = d.key !== "default" && Boolean(gym.daySchedules?.[d.key]?.closed);
                  return (
                    <button
                      key={d.key}
                      type="button"
                      onClick={() => setDayTabs((prev) => ({ ...prev, [gym.id]: d.key }))}
                      className={`px-2.5 py-1 rounded-xl text-xs font-bold border transition-colors ${
                        isSelected
                          ? "bg-black text-white border-black"
                          : isClosed
                            ? "bg-red-50 text-red-700 border-red-200"
                            : "bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100"
                      }`}
                    >
                      {d.label} {isClosed ? "Off" : ""}
                    </button>
                  );
                })}
                {activeTab !== "default" && (
                  <button
                    type="button"
                    disabled={busyId === `${gym.id}:${activeTab}`}
                    onClick={() => toggleDayClosed(gym.id, activeTab, !dayClosed)}
                    className={`ml-auto px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                      dayClosed
                        ? "bg-emerald-700 text-white border-emerald-700"
                        : "bg-red-50 text-red-700 border-red-200 hover:bg-red-100"
                    }`}
                  >
                    {busyId === `${gym.id}:${activeTab}`
                      ? "Saving..."
                      : dayClosed
                        ? `Re-open ${DAYS.find((d) => d.key === activeTab)?.label}`
                        : `Mark ${DAYS.find((d) => d.key === activeTab)?.label} Closed`}
                  </button>
                )}
              </div>

              {dayClosed ? (
                <div className="mt-4 rounded-2xl border border-red-100 bg-red-50/70 px-4 py-5 text-sm font-medium text-red-800">
                  Marked Closed / Off on {DAYS.find((d) => d.key === activeTab)?.label}. Members cannot book slots on this day.
                </div>
              ) : activeSlots.length === 0 ? (
                <p className="mt-4 text-sm text-gray-600">
                  No slots are saved for this gym yet. Ask ZonoFit to add them.
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-gray-100">
                  {activeSlots.map((slot) => (
                    <li key={slot.slotId} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="font-semibold text-gray-900">
                          {slot.startTime}{slot.endTime ? ` – ${slot.endTime}` : ""}
                        </p>
                        <p className="text-xs text-gray-500">
                          {slot.capacity ? `Capacity ${slot.capacity}` : "Uses the gym visit cap"}
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={slot.isEnabled}
                        aria-label={`${slot.isEnabled ? "Close" : "Open"} ${slot.startTime}`}
                        disabled={busyId === slot.slotId}
                        onClick={() => toggleSlot(gym.id, slot, activeTab)}
                        className={`inline-flex items-center gap-3 self-start sm:self-center shrink-0 rounded-full border px-2 py-1.5 pr-3.5 transition-all shadow-xs disabled:opacity-60 cursor-pointer ${
                          slot.isEnabled
                            ? "border-emerald-200 bg-emerald-50/80 hover:bg-emerald-100/80"
                            : "border-red-200 bg-red-50/80 hover:bg-red-100/80"
                        }`}
                      >
                        <span
                          className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors duration-200 ${
                            slot.isEnabled ? "bg-emerald-600" : "bg-red-500"
                          }`}
                        >
                          <span
                            className={`h-6 w-6 rounded-full bg-white shadow-md transition-transform duration-200 ${
                              slot.isEnabled ? "translate-x-5" : "translate-x-0"
                            }`}
                          />
                        </span>
                        <span
                          className={`min-w-[48px] text-xs font-bold ${
                            busyId === slot.slotId
                              ? "text-gray-500"
                              : slot.isEnabled
                              ? "text-emerald-900"
                              : "text-red-700"
                          }`}
                        >
                          {busyId === slot.slotId ? "Saving…" : slot.isEnabled ? "Open" : "Closed"}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            );
          })
        )}

        {toggleError ? (
          <p className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">{toggleError}</p>
        ) : null}
        {note ? (
          <p className="rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{note}</p>
        ) : null}

        <SlotEnquiry />
      </div>
    </GymGuard>
  );
}
