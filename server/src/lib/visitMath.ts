/** Plan-visit counters. Remaining never leaves 0..mandatory, and completed is the rest. */

export function mandatoryVisitTotal(mandatoryVisits: number, cycleNumber: number): number {
  const stored = Number.isFinite(mandatoryVisits) ? Math.trunc(mandatoryVisits) : 0;
  if (stored > 0) return stored;
  const cycle = Number.isFinite(cycleNumber) ? Math.trunc(cycleNumber) : 1;
  return cycle <= 4 ? 10 : 15;
}

export function completedFromRemaining(
  remaining: number,
  mandatoryVisits: number,
  cycleNumber: number,
): number {
  const total = mandatoryVisitTotal(mandatoryVisits, cycleNumber);
  const safeRemaining = Math.min(total, Math.max(0, Math.trunc(remaining)));
  return total - safeRemaining;
}

/** One compulsory visit used at booking. Remaining stays at 0 once the plan is used up. */
export function bookPrimaryVisit(remaining: number, mandatoryVisits: number, cycleNumber: number) {
  const total = mandatoryVisitTotal(mandatoryVisits, cycleNumber);
  const nextRemaining = Math.max(0, Math.trunc(remaining) - 1);
  return {
    total,
    nextRemaining,
    completed: completedFromRemaining(nextRemaining, mandatoryVisits, cycleNumber),
  };
}

/** Cancel puts one visit back, and never above the plan total. */
export function restorePrimaryVisit(remaining: number, mandatoryVisits: number, cycleNumber: number) {
  const total = mandatoryVisitTotal(mandatoryVisits, cycleNumber);
  const nextRemaining = Math.min(total, Math.max(0, Math.trunc(remaining) + 1));
  return {
    total,
    nextRemaining,
    completed: completedFromRemaining(nextRemaining, mandatoryVisits, cycleNumber),
  };
}

/** Credit-visit cancel returns what was paid, minus the flat 2-credit fee. Never negative. */
export function creditCancelRefund(creditsDeducted: number): number {
  const paid = Math.max(0, Math.trunc(creditsDeducted) || 0);
  return Math.max(0, paid - 2);
}

/**
 * A 0-credit booking is a plan visit when its ledger says so, or when no ledger
 * exists (older plan bookings). A coupon that zeroed a credit visit is not a plan visit.
 */
export function isPrimaryVisitBooking(creditsDeducted: number, spendDescription?: string | null): boolean {
  if ((Math.trunc(creditsDeducted) || 0) > 0) return false;
  if (!spendDescription) return true;
  return spendDescription.startsWith("Primary Gym Visit") || spendDescription.startsWith("Plan visit");
}

const LEGACY_PRIMARY_GYM_PLACEHOLDERS = new Set(["primary_gym_default", "gym-being-fit"]);

/**
 * Resolves the requested gym identifier for booking without ever falling back to
 * an unrelated gym in the database. Legacy client placeholder IDs only map to
 * the member's own designated `membershipPrimaryGymId`.
 */
export function resolveRequestedGymKey(
  requestedGymId: string | null | undefined,
  membershipPrimaryGymId?: string | null,
): string | null {
  const trimmed = typeof requestedGymId === "string" ? requestedGymId.trim() : "";
  if (!trimmed) return null;
  if (LEGACY_PRIMARY_GYM_PLACEHOLDERS.has(trimmed)) {
    const primary = typeof membershipPrimaryGymId === "string" ? membershipPrimaryGymId.trim() : "";
    return primary || null;
  }
  return trimmed;
}
