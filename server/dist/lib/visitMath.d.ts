/** Plan-visit counters. Remaining never leaves 0..mandatory, and completed is the rest. */
export declare function mandatoryVisitTotal(mandatoryVisits: number, _cycleNumber?: number): number;
export declare function completedFromRemaining(remaining: number, mandatoryVisits: number, cycleNumber: number): number;
/** One compulsory visit used at booking. Remaining stays at 0 once the plan is used up. */
export declare function bookPrimaryVisit(remaining: number, mandatoryVisits: number, cycleNumber: number): {
    total: number;
    nextRemaining: number;
    completed: number;
};
/** Cancel puts one visit back, and never above the plan total. */
export declare function restorePrimaryVisit(remaining: number, mandatoryVisits: number, cycleNumber: number): {
    total: number;
    nextRemaining: number;
    completed: number;
};
/** Credit-visit cancel returns what was paid, minus the flat 2-credit fee. Never negative. */
export declare function creditCancelRefund(creditsDeducted: number): number;
/**
 * A 0-credit booking is a plan visit when its ledger says so, or when no ledger
 * exists (older plan bookings). A coupon that zeroed a credit visit is not a plan visit.
 */
export declare function isPrimaryVisitBooking(creditsDeducted: number, spendDescription?: string | null): boolean;
/**
 * Resolves the requested gym identifier for booking without ever falling back to
 * an unrelated gym in the database. Legacy client placeholder IDs only map to
 * the member's own designated `membershipPrimaryGymId`.
 */
export declare function resolveRequestedGymKey(requestedGymId: string | null | undefined, membershipPrimaryGymId?: string | null): string | null;
//# sourceMappingURL=visitMath.d.ts.map