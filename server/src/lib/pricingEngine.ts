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

export const DEFAULT_PRICING_CONFIG: PricingConfig = {
  GYM_PAYOUT_DIVISOR: 30,
  GYM_PAYOUT_PCT: 0.8,
  ANCHOR_MODE: "nearest_7_or_9",
  DAY_MARGIN: 0.33,
  DAY_ROUND_STEP: 10,
  WEEKLY_MARGIN: 0.15,
  WEEKLY_VISITS: 3,
  WEEKLY_ROUND_STEP: 10,
  WEEKLY_VALIDITY_DAYS: 7,
  MONTHLY_USER_DIVISOR: 25,
  MONTHLY_TOTAL_VISITS: 25,
  MONTHLY_MANDATORY: 10,
  MARGIN_3MO: 0.125,
  VISITS_3MO_PER_MONTH: 18,
  MARGIN_6MO: 0.1,
  VISITS_6MO_PER_MONTH: 15,
  PLAN_ROUND_STEP: 10,
  MANDATORY_VISITS_PER_MONTH: 10,
  TRANSFER_CUT_PCT: 0.2,
  MIN_MARGIN_PER_VISIT: 5,
  MIN_UNDERCUT_PCT: 0.05,
  TRIAL_DAY_CAP_LIFETIME: 2,
  TRIAL_WEEKLY_CAP_LIFETIME: 1,
  TRIAL_REFUND_RESTORES_CAP: false,
};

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

const r2 = (x: number): number => Math.round(x * 100) / 100;

export function roundTo(x: number, step: number): number {
  return step * Math.floor(x / step + 0.5);
}

/** Smallest whole number >= x ending in 7 or 9 (or 9 only). Safe for non-negative inputs. */
export function roundUpTo7Or9(x: number, mode: AnchorMode = "nearest_7_or_9"): number {
  let n = Math.ceil(r2(x));
  if (n < 0) n = 0;
  const ok = (d: number) => (mode === "always_9" ? d === 9 : d === 7 || d === 9);
  while (!ok(((n % 10) + 10) % 10)) n += 1;
  return n;
}

export function computePlans(M: number, config: PricingConfig = DEFAULT_PRICING_CONFIG) {
  const c = config;
  if (!Number.isFinite(M) || M <= 0) {
    throw new Error("INVALID_M");
  }

  const P = (M / c.GYM_PAYOUT_DIVISOR) * c.GYM_PAYOUT_PCT;
  const floorPV = P + c.MIN_MARGIN_PER_VISIT;

  const make = (
    tier: PlanTierKey,
    name: string,
    durationMonths: number,
    validityDays: number,
    primaryGymOnly: boolean,
    visits: number,
    mandatory: number,
    flexible: number,
    baseUserPrice: number,
    gymPayout: number,
    applyAnchor = true
  ): ComputedPlan => {
    const zonofitRaw = Math.max(0, baseUserPrice - gymPayout);
    let zonofitRs = applyAnchor ? roundUpTo7Or9(zonofitRaw, c.ANCHOR_MODE) : zonofitRaw;
    let userPrice = gymPayout + zonofitRs;
    let floorAdjusted = false;

    // Decision 5: enforce MIN_MARGIN_PER_VISIT = 5 by raising userPrice to meet floor instead of blocking
    const minTotal = visits * floorPV;
    if (userPrice < minTotal) {
      floorAdjusted = true;
      if (applyAnchor) {
        zonofitRs = roundUpTo7Or9(minTotal - gymPayout, c.ANCHOR_MODE);
        userPrice = gymPayout + zonofitRs;
      } else {
        userPrice = Math.ceil(minTotal);
        zonofitRs = userPrice - gymPayout;
      }
    }

    const finalUser = r2(userPrice);
    const perVisit = r2(finalUser / visits);
    const warnings: string[] = [];

    return {
      tier,
      name,
      durationMonths,
      validityDays,
      primaryGymOnly,
      visits,
      mandatory,
      flexible,
      baseUserPrice: r2(baseUserPrice),
      userPrice: finalUser,
      userPricePaise: Math.round(finalUser * 100),
      gymPayout: r2(gymPayout),
      zonofitRaw: r2(zonofitRaw),
      zonofitRs: r2(zonofitRs),
      zonofitPct: r2((zonofitRs / userPrice) * 100),
      perVisit,
      floorAdjusted,
      warnings,
    };
  };

  const mand = c.MANDATORY_VISITS_PER_MONTH;
  const m3 = roundTo((c.VISITS_3MO_PER_MONTH * P) / (1 - c.MARGIN_3MO), c.PLAN_ROUND_STEP);
  const m6 = roundTo((c.VISITS_6MO_PER_MONTH * P) / (1 - c.MARGIN_6MO), c.PLAN_ROUND_STEP);

  const plans: ComputedPlan[] = [
    make(
      "DAY",
      "Day Pass",
      0,
      1,
      true,
      1,
      0,
      0,
      roundTo(P / (1 - c.DAY_MARGIN), c.DAY_ROUND_STEP),
      P
    ),
    make(
      "WEEKLY",
      "Weekly Pass",
      0,
      c.WEEKLY_VALIDITY_DAYS,
      true,
      c.WEEKLY_VISITS,
      0,
      0,
      roundTo((c.WEEKLY_VISITS * P) / (1 - c.WEEKLY_MARGIN), c.WEEKLY_ROUND_STEP),
      c.WEEKLY_VISITS * P
    ),
    make(
      "MONTHLY",
      "Monthly",
      1,
      30,
      false,
      c.MONTHLY_TOTAL_VISITS,
      c.MONTHLY_MANDATORY,
      c.MONTHLY_TOTAL_VISITS - c.MONTHLY_MANDATORY,
      M,
      c.MONTHLY_TOTAL_VISITS * P,
      false
    ),
    make(
      "THREE_MONTH",
      "3-Month",
      3,
      90,
      false,
      3 * c.VISITS_3MO_PER_MONTH,
      3 * mand,
      3 * (c.VISITS_3MO_PER_MONTH - mand),
      m3 * 3,
      3 * c.VISITS_3MO_PER_MONTH * P
    ),
    make(
      "SIX_MONTH",
      "6-Month",
      6,
      180,
      false,
      6 * c.VISITS_6MO_PER_MONTH,
      6 * mand,
      6 * (c.VISITS_6MO_PER_MONTH - mand),
      m6 * 6,
      6 * c.VISITS_6MO_PER_MONTH * P
    ),
  ];

  const byTier = Object.fromEntries(plans.map((p) => [p.tier, p])) as Record<PlanTierKey, ComputedPlan>;
  if (!(byTier.DAY.perVisit >= byTier.WEEKLY.perVisit)) {
    byTier.DAY.warnings.push("LADDER_DAY_NOT_ABOVE_WEEKLY");
  }
  if (!(byTier.MONTHLY.perVisit > byTier.THREE_MONTH.perVisit && byTier.THREE_MONTH.perVisit > byTier.SIX_MONTH.perVisit)) {
    byTier.SIX_MONTH.warnings.push("LADDER_LONG_PLANS");
  }

  return { M, payoutPerVisit: r2(P), floorPerVisit: r2(floorPV), plans };
}
