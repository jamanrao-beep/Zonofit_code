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
  perVisit: number;
}

const MIN_MARGIN_PER_VISIT = 5;
const r2 = (x: number): number => Math.round(x * 100) / 100;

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
  const safeM = Number.isFinite(M) && M > 0 ? M : 3000;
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
      perVisit: r2(finalUser / visits),
    };
  };

  const m3 = roundTo((18 * P) / (1 - 0.125), 10);
  const m6 = roundTo((15 * P) / (1 - 0.1), 10);

  return [
    make("DAY", "Day Pass", 0, 1, true, 1, 0, 0, roundTo(P / (1 - 0.33), 10), P),
    make("WEEKLY", "Weekly Pass", 0, 7, true, 3, 0, 0, roundTo((3 * P) / (1 - 0.15), 10), 3 * P),
    make("MONTHLY", "Monthly", 1, 30, false, 25, 10, 15, safeM, 25 * P, false),
    make("THREE_MONTH", "3-Month", 3, 90, false, 54, 30, 24, m3 * 3, 54 * P),
    make("SIX_MONTH", "6-Month", 6, 180, false, 90, 60, 30, m6 * 6, 90 * P),
  ];
}
