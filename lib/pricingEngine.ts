/**
 * Display-only pricing helper for mobile UI.
 * Matches server/src/lib/pricingEngine.ts (server remains authoritative at checkout).
 */

export type PlanTierKey = "DAY" | "WEEKLY" | "MONTHLY" | "THREE_MONTH" | "SIX_MONTH";

export interface DisplayPlan {
  tier: PlanTierKey;
  name: string;
  durationMonths: number;
  validityDays: number;
  primaryGymOnly: boolean;
  visits: number;
  mandatory: number;
  flexible: number;
  userPrice: number;
  userPricePaise: number;
  perVisit: number;
  flexiblePaise: number;
  mandatoryAllocationPaise: number;
  creditsToGrant: number;
}

const MIN_MARGIN_PER_VISIT = 5;
const r2 = (x: number): number => Math.round(x * 100) / 100;

export function normalizePlanTier(raw?: string | null): PlanTierKey {
  const value = (raw || "").trim().toUpperCase();
  if (value === "DAY" || value === "DAY_PASS" || value === "1D") return "DAY";
  if (value === "WEEKLY" || value === "WEEKLY_PASS" || value === "7D" || value === "WEEK") return "WEEKLY";
  if (value === "THREE_MONTH" || value === "3_MONTH" || value === "3M" || value === "M3") return "THREE_MONTH";
  if (value === "SIX_MONTH" || value === "6_MONTH" || value === "6M" || value === "M6") return "SIX_MONTH";
  return "MONTHLY";
}

export function isTrialPlanTier(raw?: string | null): boolean {
  const tier = normalizePlanTier(raw);
  return tier === "DAY" || tier === "WEEKLY";
}

export function planDisplayTitle(raw?: string | null): string {
  const tier = normalizePlanTier(raw);
  if (tier === "DAY") return "Day Pass";
  if (tier === "WEEKLY") return "Weekly Pass";
  if (tier === "THREE_MONTH") return "3-Month Membership";
  if (tier === "SIX_MONTH") return "6-Month Membership";
  return "Monthly Membership";
}

export function planDurationBadge(raw?: string | null): string {
  const tier = normalizePlanTier(raw);
  if (tier === "DAY") return "1 Day";
  if (tier === "WEEKLY") return "7 Days";
  if (tier === "THREE_MONTH") return "3 Months";
  if (tier === "SIX_MONTH") return "6 Months";
  return "1 Month";
}

function roundTo(x: number, step: number): number {
  return step * Math.floor(x / step + 0.5);
}

function roundUpTo7Or9(x: number): number {
  let n = Math.ceil(r2(x));
  if (n < 0) n = 0;
  while (true) {
    const d = ((n % 10) + 10) % 10;
    if (d === 7 || d === 9) return n;
    n += 1;
  }
}

export function computeDisplayPlans(M: number): DisplayPlan[] {
  if (!Number.isFinite(M) || M <= 0) return [];
  const safeM = M;
  const P = (safeM / 30) * 0.8;
  const floorPV = P + MIN_MARGIN_PER_VISIT;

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
  ): DisplayPlan => {
    const rawMargin = Math.max(0, baseUserPrice - gymPayout);
    let userPrice = applyAnchor ? gymPayout + roundUpTo7Or9(rawMargin) : baseUserPrice;
    const minTotal = visits * floorPV;
    if (userPrice < minTotal) {
      userPrice = applyAnchor ? gymPayout + roundUpTo7Or9(minTotal - gymPayout) : Math.ceil(minTotal);
    }
    const finalUser = r2(userPrice);
    const userPricePaise = Math.round(finalUser * 100);
    const perVisitPaise = Math.round(userPricePaise / visits);
    const flexiblePaise = flexible > 0 ? perVisitPaise * flexible : 0;
    const mandatoryAllocationPaise = Math.max(0, userPricePaise - flexiblePaise);
    const creditsToGrant = flexible > 0 ? Math.max(0, Math.floor(flexiblePaise / 1000)) : 0;
    return {
      tier,
      name,
      durationMonths,
      validityDays,
      primaryGymOnly,
      visits,
      mandatory,
      flexible,
      userPrice: finalUser,
      userPricePaise,
      perVisit: r2(perVisitPaise / 100),
      flexiblePaise,
      mandatoryAllocationPaise,
      creditsToGrant,
    };
  };

  const m3 = roundTo((18 * P) / (1 - 0.125), 10);
  const m6 = roundTo((15 * P) / (1 - 0.1), 10);

  return [
    make("DAY", "Day Pass", 0, 1, true, 1, 1, 0, roundTo(P / (1 - 0.33), 10), P),
    make("WEEKLY", "Weekly Pass", 0, 7, true, 3, 3, 0, roundTo((3 * P) / (1 - 0.15), 10), 3 * P),
    make("MONTHLY", "Monthly", 1, 30, false, 25, 10, 15, safeM, 25 * P, false),
    make("THREE_MONTH", "3-Month", 3, 90, false, 54, 30, 24, m3 * 3, 54 * P),
    make("SIX_MONTH", "6-Month", 6, 180, false, 90, 60, 30, m6 * 6, 90 * P),
  ];
}
