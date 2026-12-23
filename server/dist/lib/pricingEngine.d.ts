/**
 * ZonoFit Pricing Engine (Spec v3)
 * Single source of truth for plan pricing derived from a gym's monthly fee M.
 */
export type PlanTierKey = "DAY" | "WEEKLY" | "MONTHLY" | "THREE_MONTH" | "SIX_MONTH";
export type AnchorMode = "nearest_7_or_9" | "always_9";
export interface PricingConfig {
    GYM_PAYOUT_DIVISOR: number;
    GYM_PAYOUT_PCT: number;
    ANCHOR_MODE: AnchorMode;
    DAY_MARGIN: number;
    DAY_ROUND_STEP: number;
    WEEKLY_MARGIN: number;
    WEEKLY_VISITS: number;
    WEEKLY_ROUND_STEP: number;
    WEEKLY_VALIDITY_DAYS: number;
    MONTHLY_USER_DIVISOR: number;
    MONTHLY_TOTAL_VISITS: number;
    MONTHLY_MANDATORY: number;
    MARGIN_3MO: number;
    VISITS_3MO_PER_MONTH: number;
    MARGIN_6MO: number;
    VISITS_6MO_PER_MONTH: number;
    PLAN_ROUND_STEP: number;
    MANDATORY_VISITS_PER_MONTH: number;
    TRANSFER_CUT_PCT: number;
    MIN_MARGIN_PER_VISIT: number;
    MIN_UNDERCUT_PCT: number;
    TRIAL_DAY_CAP_LIFETIME: number;
    TRIAL_WEEKLY_CAP_LIFETIME: number;
    TRIAL_REFUND_RESTORES_CAP: boolean;
}
export declare const DEFAULT_PRICING_CONFIG: PricingConfig;
export interface ComputedPlan {
    tier: PlanTierKey;
    name: string;
    durationMonths: number;
    validityDays: number;
    primaryGymOnly: boolean;
    visits: number;
    mandatory: number;
    flexible: number;
    baseUserPrice: number;
    userPrice: number;
    userPricePaise: number;
    gymPayout: number;
    zonofitRaw: number;
    zonofitRs: number;
    zonofitPct: number;
    perVisit: number;
    floorAdjusted: boolean;
    warnings: string[];
}
export declare function roundTo(x: number, step: number): number;
/** Smallest whole number >= x ending in 7 or 9 (or 9 only). Safe for non-negative inputs. */
export declare function roundUpTo7Or9(x: number, mode?: AnchorMode): number;
export declare function computePlans(M: number, config?: PricingConfig): {
    M: number;
    payoutPerVisit: number;
    floorPerVisit: number;
    plans: ComputedPlan[];
};
//# sourceMappingURL=pricingEngine.d.ts.map