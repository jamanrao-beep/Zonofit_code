type PayoutGym = {
  payoutModel?: string | null;
  payoutCommissionRate?: number | null;
  payoutFixedPerVisit?: number | null;
  monthlyPrice?: number | null;
  creditCost?: number | null;
};

/** Rupees the partner gym earns for one verified visit. Commission % and fixed ₹ never apply together. */
export function visitPayoutInr(gym: PayoutGym): number {
  if (gym.payoutModel === "FIXED_PER_VISIT") {
    const fixed = Number(gym.payoutFixedPerVisit);
    return Number.isFinite(fixed) && fixed > 0 ? fixed : 0;
  }
  const rawRate = Number(gym.payoutCommissionRate);
  const commission = Number.isFinite(rawRate) ? Math.min(100, Math.max(0, rawRate)) : 20;
  const hasMonthly =
    gym.monthlyPrice !== null &&
    gym.monthlyPrice !== undefined &&
    Number.isFinite(Number(gym.monthlyPrice)) &&
    Number(gym.monthlyPrice) >= 0;
  let monthValue: number | null = null;
  if (hasMonthly) {
    monthValue = Number(gym.monthlyPrice);
  } else {
    const creditCost = Number(gym.creditCost);
    if (Number.isFinite(creditCost) && creditCost > 0) monthValue = (creditCost * 10 * 30) / 8;
  }
  if (monthValue === null) return 0;
  return (monthValue / 30) * ((100 - commission) / 100);
}

export type StoredSlot = {
  slotId: string;
  startTime: string;
  endTime: string;
  capacity: number | null;
  isEnabled: boolean;
};

export const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
export type DayKey = (typeof DAY_KEYS)[number];

export type DayScheduleOverride = {
  closed?: boolean;
  slots?: StoredSlot[] | null;
};

export type StoredSlotSchedule = {
  default: StoredSlot[];
  days: Partial<Record<DayKey, DayScheduleOverride>>;
};

export function isDayKey(value: unknown): value is DayKey {
  return typeof value === "string" && (DAY_KEYS as readonly string[]).includes(value.toLowerCase());
}

export function dayKeyFromInput(input: Date | string): DayKey {
  if (typeof input === "string") {
    const lower = input.trim().toLowerCase();
    if (isDayKey(lower)) return lower;
  }
  const date = typeof input === "string" ? new Date(input) : input;
  const safe = isNaN(date.getTime()) ? new Date() : date;
  const wd = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", weekday: "short" })
    .format(safe)
    .toLowerCase()
    .slice(0, 3);
  return isDayKey(wd) ? wd : "mon";
}

/** Compare "06:00 AM", "6:00AM", and "6:00 AM - 7:00 AM" as the same start. */
export function slotKey(value: string): string {
  const compact = value.trim().toLowerCase().replace(/\s+/g, "");
  return compact.replace(/^0(\d:\d{2})/, "$1");
}

/** The window members should see, using the saved end time when the gym set one. */
export function slotWindowLabel(slot: { startTime: string; endTime: string }): string {
  const start = slot.startTime.trim();
  const end = slot.endTime.trim();
  if (!start) return "";
  if (!end || slotKey(end) === slotKey(start)) return start;
  return `${start} - ${end}`;
}

/** Prefer the gym's current slot over a stored start-only or one-hour guess. */
export function currentSlotWindow(timeSlot: string | null | undefined, slotsJson: string | null | undefined): string {
  const raw = (timeSlot ?? "").trim();
  if (!raw) return raw;
  const schedule = readStoredSchedule(slotsJson);
  const allSlots: StoredSlot[] = [...schedule.default];
  for (const key of DAY_KEYS) {
    const override = schedule.days[key];
    if (Array.isArray(override?.slots)) allSlots.push(...override.slots);
  }
  const match = allSlots.find((slot) => bookingMatchesSlot(raw, slot));
  if (!match) return raw;
  return slotWindowLabel(match);
}

export function bookingMatchesSlot(
  timeSlot: string,
  slot: { startTime: string; endTime: string },
): boolean {
  const booked = slotKey(timeSlot);
  const start = slotKey(slot.startTime);
  if (!booked || !start) return false;
  if (booked === start || booked.startsWith(`${start}-`) || booked.startsWith(`${start}to`) || booked.startsWith(`${start}–`)) {
    return true;
  }
  const end = slot.endTime ? slotKey(slot.endTime) : "";
  if (!end) return false;
  return booked === `${start}-${end}` || booked === `${start}to${end}` || booked === `${start}–${end}`;
}

function parseSlotRows(raw: unknown): StoredSlot[] {
  if (!Array.isArray(raw)) return [];
  const slots: StoredSlot[] = [];
  raw.forEach((row, index) => {
    if (!row || typeof row !== "object") return;
    const slot = row as { slotId?: unknown; startTime?: unknown; endTime?: unknown; capacity?: unknown; isEnabled?: unknown };
    if (typeof slot.startTime !== "string" || !slot.startTime.trim()) return;
    const capacity = typeof slot.capacity === "number" && Number.isFinite(slot.capacity) && slot.capacity > 0
      ? Math.round(slot.capacity)
      : null;
    const slotId = typeof slot.slotId === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(slot.slotId)
      ? slot.slotId
      : `slot-${index + 1}`;
    slots.push({
      slotId,
      startTime: slot.startTime.trim(),
      endTime: typeof slot.endTime === "string" ? slot.endTime.trim() : "",
      capacity,
      isEnabled: slot.isEnabled !== false,
    });
  });
  return slots;
}

export function readStoredSchedule(slotsJson: string | null | undefined): StoredSlotSchedule {
  if (!slotsJson) return { default: [], days: {} };
  try {
    const parsed = JSON.parse(slotsJson) as unknown;
    if (Array.isArray(parsed)) {
      return { default: parseSlotRows(parsed), days: {} };
    }
    if (!parsed || typeof parsed !== "object") {
      return { default: [], days: {} };
    }
    const obj = parsed as { default?: unknown; days?: unknown };
    const defaultSlots = parseSlotRows(obj.default);
    const days: Partial<Record<DayKey, DayScheduleOverride>> = {};
    if (obj.days && typeof obj.days === "object" && !Array.isArray(obj.days)) {
      const rawDays = obj.days as Record<string, unknown>;
      for (const key of DAY_KEYS) {
        const entry = rawDays[key];
        if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
        const row = entry as { closed?: unknown; slots?: unknown };
        const closed = row.closed === true;
        const slots = Array.isArray(row.slots) ? parseSlotRows(row.slots) : null;
        if (closed || slots !== null) {
          days[key] = { ...(closed ? { closed: true } : {}), ...(slots !== null ? { slots } : {}) };
        }
      }
    }
    return { default: defaultSlots, days };
  } catch {
    return { default: [], days: {} };
  }
}

export function readStoredSlots(slotsJson: string | null | undefined): StoredSlot[] {
  return readStoredSchedule(slotsJson).default;
}

export function slotsForDay(
  slotsJson: string | null | undefined,
  dateOrDayKey: Date | string,
  weekendHours?: string | null,
): { dayKey: DayKey; closed: boolean; slots: StoredSlot[] } {
  const dayKey = dayKeyFromInput(dateOrDayKey);
  const schedule = readStoredSchedule(slotsJson);
  const override = schedule.days[dayKey];
  if (override) {
    if (override.closed === true) {
      return { dayKey, closed: true, slots: [] };
    }
    if (Array.isArray(override.slots)) {
      return { dayKey, closed: false, slots: override.slots };
    }
  }
  if (dayKey === "sun" && typeof weekendHours === "string" && /closed/i.test(weekendHours) && !/\d/.test(weekendHours)) {
    return { dayKey, closed: true, slots: [] };
  }
  return { dayKey, closed: false, slots: schedule.default };
}

function serializeSchedule(schedule: StoredSlotSchedule): string {
  const hasDays = DAY_KEYS.some((key) => {
    const entry = schedule.days[key];
    return Boolean(entry && (entry.closed || Array.isArray(entry.slots)));
  });
  if (!hasDays) return JSON.stringify(schedule.default);
  return JSON.stringify({ default: schedule.default, days: schedule.days });
}

/** Flip one saved slot open or closed (globally on default, or on a specific day override). */
export function setStoredSlotEnabled(
  slotsJson: string | null | undefined,
  slotId: string,
  isEnabled: boolean,
  dayKey?: DayKey | "default",
): { ok: true; slotsJson: string; slot: StoredSlot } | { ok: false; message: string } {
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(slotId)) {
    return { ok: false, message: "That slot is not on this gym." };
  }
  const schedule = readStoredSchedule(slotsJson);
  if (dayKey && dayKey !== "default") {
    const currentDay = schedule.days[dayKey];
    const baseSlots = Array.isArray(currentDay?.slots) ? [...currentDay.slots] : [...schedule.default];
    const index = baseSlots.findIndex((slot) => slot.slotId === slotId);
    if (index < 0) return { ok: false, message: "That slot is not on this gym." };
    const slot = { ...baseSlots[index], isEnabled };
    baseSlots[index] = slot;
    schedule.days[dayKey] = {
      ...(currentDay ?? {}),
      closed: false,
      slots: baseSlots,
    };
    return { ok: true, slotsJson: serializeSchedule(schedule), slot };
  }

  const index = schedule.default.findIndex((slot) => slot.slotId === slotId);
  if (index < 0) return { ok: false, message: "That slot is not on this gym." };
  const slot = { ...schedule.default[index], isEnabled };
  schedule.default[index] = slot;
  return { ok: true, slotsJson: serializeSchedule(schedule), slot };
}

/** Mark a day as closed/open (e.g. Sunday Off) while keeping default and custom slots intact. */
export function setStoredDayClosed(
  slotsJson: string | null | undefined,
  dayKey: DayKey,
  closed: boolean,
): { ok: true; slotsJson: string; closed: boolean } {
  const schedule = readStoredSchedule(slotsJson);
  const prev = schedule.days[dayKey];
  if (closed) {
    schedule.days[dayKey] = {
      ...(prev ?? {}),
      closed: true,
    };
  } else if (prev?.slots) {
    schedule.days[dayKey] = { slots: prev.slots };
  } else {
    // Clearing `closed` when using default slots -> explicit open if Sunday-Closed text would otherwise close it
    schedule.days[dayKey] = { closed: false, slots: [...schedule.default] };
  }
  return { ok: true, slotsJson: serializeSchedule(schedule), closed };
}

export function publicBookingSlots(slotsJson: string | null | undefined): { startTime: string; endTime: string }[] {
  return readStoredSlots(slotsJson)
    .filter((slot) => slot.isEnabled)
    .map((slot) => ({ startTime: slot.startTime, endTime: slot.endTime }));
}

export function publicBookingSchedule(
  slotsJson: string | null | undefined,
  weekendHours?: string | null,
): Record<DayKey, { closed: boolean; slots: { startTime: string; endTime: string }[] }> {
  const out = {} as Record<DayKey, { closed: boolean; slots: { startTime: string; endTime: string }[] }>;
  for (const key of DAY_KEYS) {
    const resolved = slotsForDay(slotsJson, key, weekendHours);
    out[key] = {
      closed: resolved.closed,
      slots: resolved.closed
        ? []
        : resolved.slots
            .filter((slot) => slot.isEnabled)
            .map((slot) => ({ startTime: slot.startTime, endTime: slot.endTime })),
    };
  }
  return out;
}

export function normalizeSlotList(input: unknown): { ok: true; slots: StoredSlot[] } | { ok: false; message: string } {
  if (!Array.isArray(input)) return { ok: false, message: "Slots must be a list." };
  if (input.length > 48) return { ok: false, message: "A gym can have at most 48 slots." };
  const slots: StoredSlot[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < input.length; index += 1) {
    const row = input[index];
    if (!row || typeof row !== "object") return { ok: false, message: "Each slot needs a start time." };
    const slot = row as { slotId?: unknown; startTime?: unknown; endTime?: unknown; capacity?: unknown; isEnabled?: unknown };
    const startTime = typeof slot.startTime === "string" ? slot.startTime.trim() : "";
    const endTime = typeof slot.endTime === "string" ? slot.endTime.trim() : "";
    if (!startTime || startTime.length > 32 || endTime.length > 32) {
      return { ok: false, message: "Each slot needs a start time, such as 6:00 AM." };
    }
    const key = slotKey(startTime);
    if (seen.has(key)) return { ok: false, message: `Two slots start at ${startTime}. Use one row per time.` };
    seen.add(key);
    let capacity: number | null = null;
    if (slot.capacity !== undefined && slot.capacity !== null && slot.capacity !== "") {
      const parsed = typeof slot.capacity === "number" ? slot.capacity : parseInt(String(slot.capacity), 10);
      if (!Number.isFinite(parsed) || parsed < 1 || parsed > 500) {
        return { ok: false, message: "Slot capacity must be between 1 and 500." };
      }
      capacity = Math.round(parsed);
    }
    const slotId = typeof slot.slotId === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(slot.slotId)
      ? slot.slotId
      : `slot-${index + 1}`;
    slots.push({
      slotId,
      startTime,
      endTime,
      capacity,
      isEnabled: slot.isEnabled !== false,
    });
  }
  return { ok: true, slots };
}

/** Turn a create/update payload (array OR `{ default, days }`) into stored JSON. */
export function slotsPayloadToJson(slots: unknown): { ok: true; slotsJson: string } | { ok: false; message: string } {
  let raw = slots;
  if (typeof slots === "string") {
    try {
      raw = JSON.parse(slots);
    } catch {
      return { ok: false, message: "Slots must be a list." };
    }
  }
  if (Array.isArray(raw)) {
    const parsed = normalizeSlotList(raw);
    if (!parsed.ok) return parsed;
    return { ok: true, slotsJson: JSON.stringify(parsed.slots) };
  }
  if (raw && typeof raw === "object") {
    const obj = raw as { default?: unknown; days?: unknown };
    const defaultParsed = normalizeSlotList(obj.default ?? []);
    if (!defaultParsed.ok) return defaultParsed;
    const days: Partial<Record<DayKey, DayScheduleOverride>> = {};
    if (obj.days && typeof obj.days === "object" && !Array.isArray(obj.days)) {
      const rawDays = obj.days as Record<string, unknown>;
      for (const key of DAY_KEYS) {
        const entry = rawDays[key];
        if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
        const row = entry as { closed?: unknown; slots?: unknown };
        const closed = row.closed === true;
        let parsedDaySlots: StoredSlot[] | null = null;
        if (Array.isArray(row.slots)) {
          const check = normalizeSlotList(row.slots);
          if (!check.ok) return check;
          parsedDaySlots = check.slots;
        }
        if (closed || parsedDaySlots !== null || row.closed === false) {
          days[key] = {
            ...(closed ? { closed: true } : row.closed === false ? { closed: false } : {}),
            ...(parsedDaySlots !== null ? { slots: parsedDaySlots } : {}),
          };
        }
      }
    }
    return { ok: true, slotsJson: serializeSchedule({ default: defaultParsed.slots, days }) };
  }
  return { ok: false, message: "Slots must be a list." };
}
