type PayoutGym = {
    payoutModel?: string | null;
    payoutCommissionRate?: number | null;
    payoutFixedPerVisit?: number | null;
    monthlyPrice?: number | null;
    creditCost?: number | null;
};
/** Rupees the partner gym earns for one verified visit. Commission % and fixed ₹ never apply together. */
export declare function visitPayoutInr(gym: PayoutGym): number;
export type StoredSlot = {
    slotId: string;
    startTime: string;
    endTime: string;
    capacity: number | null;
    isEnabled: boolean;
};
export declare const DAY_KEYS: readonly ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
export type DayKey = (typeof DAY_KEYS)[number];
export type DayScheduleOverride = {
    closed?: boolean;
    slots?: StoredSlot[] | null;
};
export type StoredSlotSchedule = {
    default: StoredSlot[];
    days: Partial<Record<DayKey, DayScheduleOverride>>;
};
export declare function isDayKey(value: unknown): value is DayKey;
export declare function dayKeyFromInput(input: Date | string): DayKey;
/** Compare "06:00 AM", "6:00AM", and "6:00 AM - 7:00 AM" as the same start. */
export declare function slotKey(value: string): string;
/** The window members should see, using the saved end time when the gym set one. */
export declare function slotWindowLabel(slot: {
    startTime: string;
    endTime: string;
}): string;
/** Prefer the gym's current slot over a stored start-only or one-hour guess. */
export declare function currentSlotWindow(timeSlot: string | null | undefined, slotsJson: string | null | undefined): string;
export declare function bookingMatchesSlot(timeSlot: string, slot: {
    startTime: string;
    endTime: string;
}): boolean;
export declare function readStoredSchedule(slotsJson: string | null | undefined): StoredSlotSchedule;
export declare function readStoredSlots(slotsJson: string | null | undefined): StoredSlot[];
export declare function slotsForDay(slotsJson: string | null | undefined, dateOrDayKey: Date | string, weekendHours?: string | null): {
    dayKey: DayKey;
    closed: boolean;
    slots: StoredSlot[];
};
/** Flip one saved slot open or closed (globally on default, or on a specific day override). */
export declare function setStoredSlotEnabled(slotsJson: string | null | undefined, slotId: string, isEnabled: boolean, dayKey?: DayKey | "default"): {
    ok: true;
    slotsJson: string;
    slot: StoredSlot;
} | {
    ok: false;
    message: string;
};
/** Mark a day as closed/open (e.g. Sunday Off) while keeping default and custom slots intact. */
export declare function setStoredDayClosed(slotsJson: string | null | undefined, dayKey: DayKey, closed: boolean): {
    ok: true;
    slotsJson: string;
    closed: boolean;
};
export declare function publicBookingSlots(slotsJson: string | null | undefined): {
    startTime: string;
    endTime: string;
}[];
export declare function publicBookingSchedule(slotsJson: string | null | undefined, weekendHours?: string | null): Record<DayKey, {
    closed: boolean;
    slots: {
        startTime: string;
        endTime: string;
    }[];
}>;
export declare function normalizeSlotList(input: unknown): {
    ok: true;
    slots: StoredSlot[];
} | {
    ok: false;
    message: string;
};
/** Turn a create/update payload (array OR `{ default, days }`) into stored JSON. */
export declare function slotsPayloadToJson(slots: unknown): {
    ok: true;
    slotsJson: string;
} | {
    ok: false;
    message: string;
};
export {};
//# sourceMappingURL=gymCommercial.d.ts.map