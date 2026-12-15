"use strict";
/** Plan-visit counters. Remaining never leaves 0..mandatory, and completed is the rest. */
Object.defineProperty(exports, "__esModule", { value: true });
exports.mandatoryVisitTotal = mandatoryVisitTotal;
exports.completedFromRemaining = completedFromRemaining;
exports.bookPrimaryVisit = bookPrimaryVisit;
exports.restorePrimaryVisit = restorePrimaryVisit;
exports.creditCancelRefund = creditCancelRefund;
exports.isPrimaryVisitBooking = isPrimaryVisitBooking;
exports.resolveRequestedGymKey = resolveRequestedGymKey;
function mandatoryVisitTotal(mandatoryVisits, cycleNumber) {
    const stored = Number.isFinite(mandatoryVisits) ? Math.trunc(mandatoryVisits) : 0;
    if (stored > 0)
        return stored;
    const cycle = Number.isFinite(cycleNumber) ? Math.trunc(cycleNumber) : 1;
    return cycle <= 4 ? 10 : 15;
}
function completedFromRemaining(remaining, mandatoryVisits, cycleNumber) {
    const total = mandatoryVisitTotal(mandatoryVisits, cycleNumber);
    const safeRemaining = Math.min(total, Math.max(0, Math.trunc(remaining)));
    return total - safeRemaining;
}
/** One compulsory visit used at booking. Remaining stays at 0 once the plan is used up. */
function bookPrimaryVisit(remaining, mandatoryVisits, cycleNumber) {
    const total = mandatoryVisitTotal(mandatoryVisits, cycleNumber);
    const nextRemaining = Math.max(0, Math.trunc(remaining) - 1);
    return {
        total,
        nextRemaining,
        completed: completedFromRemaining(nextRemaining, mandatoryVisits, cycleNumber),
    };
}
/** Cancel puts one visit back, and never above the plan total. */
function restorePrimaryVisit(remaining, mandatoryVisits, cycleNumber) {
    const total = mandatoryVisitTotal(mandatoryVisits, cycleNumber);
    const nextRemaining = Math.min(total, Math.max(0, Math.trunc(remaining) + 1));
    return {
        total,
        nextRemaining,
        completed: completedFromRemaining(nextRemaining, mandatoryVisits, cycleNumber),
    };
}
/** Credit-visit cancel returns what was paid, minus the flat 2-credit fee. Never negative. */
function creditCancelRefund(creditsDeducted) {
    const paid = Math.max(0, Math.trunc(creditsDeducted) || 0);
    return Math.max(0, paid - 2);
}
/**
 * A 0-credit booking is a plan visit when its ledger says so, or when no ledger
 * exists (older plan bookings). A coupon that zeroed a credit visit is not a plan visit.
 */
function isPrimaryVisitBooking(creditsDeducted, spendDescription) {
    if ((Math.trunc(creditsDeducted) || 0) > 0)
        return false;
    if (!spendDescription)
        return true;
    return spendDescription.startsWith("Primary Gym Visit") || spendDescription.startsWith("Plan visit");
}
const LEGACY_PRIMARY_GYM_PLACEHOLDERS = new Set(["primary_gym_default", "gym-being-fit"]);
/**
 * Resolves the requested gym identifier for booking without ever falling back to
 * an unrelated gym in the database. Legacy client placeholder IDs only map to
 * the member's own designated `membershipPrimaryGymId`.
 */
function resolveRequestedGymKey(requestedGymId, membershipPrimaryGymId) {
    const trimmed = typeof requestedGymId === "string" ? requestedGymId.trim() : "";
    if (!trimmed)
        return null;
    if (LEGACY_PRIMARY_GYM_PLACEHOLDERS.has(trimmed)) {
        const primary = typeof membershipPrimaryGymId === "string" ? membershipPrimaryGymId.trim() : "";
        return primary || null;
    }
    return trimmed;
}
//# sourceMappingURL=visitMath.js.map