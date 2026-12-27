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

/** Normalizes any client/alias plan string into one of the 5 canonical tiers. */
export function normalizePlanTier(raw?: string | null): PlanTierKey {
  const value = (raw || "").trim().toUpperCase();
  if (value === "DAY" || value === "DAY_PASS" || value === "1D") return "DAY";
  if (value === "WEEKLY" || value === "WEEKLY_PASS" || value === "7D" || value === "WEEK") return "WEEKLY";
  if (value === "THREE_MONTH" || value === "3_MONTH" || value === "3M" || value === "M3") return "THREE_MONTH";
  if (value === "SIX_MONTH" || value === "6_MONTH" || value === "6M" || value === "M6") return "SIX_MONTH";
  return "MONTHLY";
}

export function isTrialPlanTier(tier: PlanTierKey): boolean {
  return tier === "DAY" || tier === "WEEKLY";
}

export interface PlanSpecMeta {
  tier: PlanTierKey;
  planName: string;
  totalVisits: number;
  mandatoryVisits: number;
  flexibleVisits: number;
  durationMonths: number;
  validityDays: number;
  upfrontPayoutVisits: number;
  isTrialPass: boolean;
}

/** Exact visit & duration table matching the ZonoFit calculator receipt HTML. */
export const PLAN_SPEC: Record<PlanTierKey, PlanSpecMeta> = {
  DAY: {
    tier: "DAY",
    planName: "Day Pass",
    totalVisits: 1,
    mandatoryVisits: 1,
    flexibleVisits: 0,
    durationMonths: 0,
    validityDays: 1,
    upfrontPayoutVisits: 1,
    isTrialPass: true,
  },
  WEEKLY: {
    tier: "WEEKLY",
    planName: "Weekly Pass",
    totalVisits: 3,
    mandatoryVisits: 3,
    flexibleVisits: 0,
    durationMonths: 0,
    validityDays: 7,
    upfrontPayoutVisits: 3,
    isTrialPass: true,
  },
  MONTHLY: {
    tier: "MONTHLY",
    planName: "Monthly Membership",
    totalVisits: 25,
    mandatoryVisits: 10,
    flexibleVisits: 15,
    durationMonths: 1,
    validityDays: 30,
    upfrontPayoutVisits: 10,
    isTrialPass: false,
  },
  THREE_MONTH: {
    tier: "THREE_MONTH",
    planName: "3-Month Membership",
    totalVisits: 54,
    mandatoryVisits: 30,
    flexibleVisits: 24,
    durationMonths: 3,
    validityDays: 90,
    upfrontPayoutVisits: 10,
    isTrialPass: false,
  },
  SIX_MONTH: {
    tier: "SIX_MONTH",
    planName: "6-Month Membership",
    totalVisits: 90,
    mandatoryVisits: 60,
    flexibleVisits: 30,
    durationMonths: 6,
    validityDays: 180,
    upfrontPayoutVisits: 10,
    isTrialPass: false,
  },
};

export interface ReceiptBreakdown extends PlanSpecMeta {
  amountPaise: number;
  perVisitPaise: number;
  perVisitCost: number;
  mandatoryAllocationPaise: number;
  mandatoryAllocation: number;
  flexiblePaise: number;
  flexibleRupees: number;
  creditsToGrant: number;
}

/**
 * Exact calculator receipt split in integer paise:
 *   perVisitPaise = Math.round(amountPaise / totalVisits)
 *   flexiblePaise = perVisitPaise * (totalVisits - mandatoryVisits)
 *   mandatoryAllocationPaise = amountPaise - flexiblePaise
 *   creditsToGrant = Math.floor(flexiblePaise / 1000)  (₹10/credit, never over-issues)
 */
export function computeReceiptBreakdown(
  rawTier: string | null | undefined,
  amountPaise: number
): ReceiptBreakdown {
  const tier = normalizePlanTier(rawTier);
  const spec = PLAN_SPEC[tier];
  const safePaise = Number.isFinite(amountPaise) && amountPaise > 0 ? Math.round(amountPaise) : 0;
  const perVisitPaise = spec.totalVisits > 0 ? Math.round(safePaise / spec.totalVisits) : 0;
  const flexiblePaise =
    spec.flexibleVisits > 0 ? perVisitPaise * spec.flexibleVisits : 0;
  const mandatoryAllocationPaise = Math.max(0, safePaise - flexiblePaise);
  const creditsToGrant =
    spec.isTrialPass || spec.flexibleVisits <= 0
      ? 0
      : Math.max(0, Math.floor(flexiblePaise / 1000));

  return {
    ...spec,
    amountPaise: safePaise,
    perVisitPaise,
    perVisitCost: r2(perVisitPaise / 100),
    mandatoryAllocationPaise,
    mandatoryAllocation: r2(mandatoryAllocationPaise / 100),
    flexiblePaise,
    flexibleRupees: r2(flexiblePaise / 100),
    creditsToGrant,
  };
}

/** IST calendar-date inclusive validity end, matching the ZonoFit receipt HTML exactly. */
export function computeInclusiveEndDate(
  start: Date,
  durationMonths: number,
  validityDays: number
): Date {
  const istParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(start);
  const y = Number(istParts.find((p) => p.type === "year")?.value || start.getUTCFullYear());
  const m = Number(istParts.find((p) => p.type === "month")?.value || start.getUTCMonth() + 1) - 1;
  const d = Number(istParts.find((p) => p.type === "day")?.value || start.getUTCDate());

  let endY: number;
  let endM: number;
  let endD: number;

  if (durationMonths > 0) {
    const target = new Date(Date.UTC(y, m + durationMonths, 1));
    endY = target.getUTCFullYear();
    endM = target.getUTCMonth();
    const lastDay = new Date(Date.UTC(endY, endM + 1, 0)).getUTCDate();
    endD = d > lastDay ? lastDay : d - 1;
    if (endD < 1) {
      const prev = new Date(Date.UTC(endY, endM, 0));
      endY = prev.getUTCFullYear();
      endM = prev.getUTCMonth();
      endD = prev.getUTCDate();
    }
  } else {
    const days = Math.max(1, validityDays);
    const target = new Date(Date.UTC(y, m, d + days - 1));
    endY = target.getUTCFullYear();
    endM = target.getUTCMonth();
    endD = target.getUTCDate();
  }

  const mm = String(endM + 1).padStart(2, "0");
  const dd = String(endD).padStart(2, "0");
  return new Date(`${endY}-${mm}-${dd}T23:59:59.999+05:30`);
}

/** Derives canonical PlanTierKey from stored membership rows without requiring new DB columns. */
export function inferPlanTierFromMembership(membership: {
  mandatoryVisits?: number | null;
  startDate?: Date | string | null;
  endDate?: Date | string | null;
  cycleNumber?: number | null;
}): PlanTierKey {
  const mand = Number(membership.mandatoryVisits || 0);
  if (mand === 1) return "DAY";
  if (mand === 3) return "WEEKLY";
  if (mand === 30) return "THREE_MONTH";
  if (mand === 60) return "SIX_MONTH";
  if (membership.startDate && membership.endDate) {
    const s = new Date(membership.startDate).getTime();
    const e = new Date(membership.endDate).getTime();
    if (!isNaN(s) && !isNaN(e) && e >= s) {
      const days = Math.round((e - s) / (24 * 60 * 60 * 1000)) + 1;
      if (days <= 2 && mand <= 1) return "DAY";
      if (days <= 9 && mand <= 3) return "WEEKLY";
      if (days >= 150) return "SIX_MONTH";
      if (days >= 75) return "THREE_MONTH";
    }
  }
  return "MONTHLY";
}
