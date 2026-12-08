/**
 * config/plan.ts — the numbers behind the ZonoFit plan and the savings calculator.
 *
 * CHANGE HERE if the business rules change (price example, visits per month...).
 * The landing page text, the 30-day strip, the compare cards and the calculator all read these values,
 * so you never have to edit them in two places.
 */
export const PLAN = {
  /** Example monthly gym fee used in the compare cards and the calculator (₹). */
  examplePrice: 3000,
  /** Days in the example month. ₹3000 / 30 days = ₹100 per day. */
  daysInMonth: 30,
  /** Days missed in the compare-card example. */
  missedExample: 15,
  /** Fixed visits per month, by how long the person has been on the plan. */
  stages: [
    { label: 'Months 1–4', visits: 10 },
    { label: 'Months 5–12', visits: 15 },
  ],
} as const;

/** ₹ per day, worked out from the example price (₹100 with the numbers above). */
export const PER_DAY = PLAN.examplePrice / PLAN.daysInMonth;

/** Format a number as Indian rupees, e.g. 1500 → "₹1,500". */
export const formatINR = (n: number): string => '₹' + new Intl.NumberFormat('en-IN').format(Math.round(n));

/** Money lost at a normal gym when you attend `daysWent` days. */
export const wastedAt = (daysWent: number): number => (PLAN.daysInMonth - daysWent) * PER_DAY;

/** Credits you keep with ZonoFit: skipped days beyond the fixed visits for your stage. */
export const creditsAt = (daysWent: number, fixedVisits: number): number =>
  (PLAN.daysInMonth - Math.max(daysWent, fixedVisits)) * PER_DAY;
