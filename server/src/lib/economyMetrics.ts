/** Pure economy calculation helpers for admin dashboard liabilities & CAC. */

export interface EconomyMetricsInput {
  creditsCirculated: number;
  creditPurchasePrice?: number | null;
  creditConversionValue?: number | null;
  marketingAdSpendPaise?: number | null;
  acquiredCustomers: number;
}

export interface EconomyMetricsResult {
  creditsCirculated: number;
  creditsFitnessValueInr: number;
  creditsCashValueInr: number;
  marketingAdSpendPaise: number;
  marketingAdSpendInr: number;
  acquiredCustomers: number;
  cacInr: number | null;
}

export function clampAdSpendPaise(value: unknown, fallback = 0): number {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num) || num < 0) return Math.max(0, Math.round(fallback));
  // Cap at ₹100 crore in paise to prevent integer overflow on bad inputs
  return Math.min(100_000_000_000, Math.round(num));
}

export function adSpendInrToPaise(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num) || num < 0) return null;
  return clampAdSpendPaise(num * 100);
}

export function computeEconomyMetrics(input: EconomyMetricsInput): EconomyMetricsResult {
  const credits = Math.max(0, Math.trunc(Number(input.creditsCirculated) || 0));
  const purchaseInr = Math.max(1, Math.trunc(Number(input.creditPurchasePrice) || 10));
  const conversionInr = Math.max(1, Math.trunc(Number(input.creditConversionValue) || 8));
  const adSpendPaise = clampAdSpendPaise(input.marketingAdSpendPaise, 0);
  const adSpendInr = Math.round(adSpendPaise / 100);
  const acquired = Math.max(0, Math.trunc(Number(input.acquiredCustomers) || 0));
  const cacInr = adSpendPaise > 0 && acquired > 0 ? Math.round(adSpendInr / acquired) : null;

  return {
    creditsCirculated: credits,
    creditsFitnessValueInr: credits * purchaseInr,
    creditsCashValueInr: credits * conversionInr,
    marketingAdSpendPaise: adSpendPaise,
    marketingAdSpendInr: adSpendInr,
    acquiredCustomers: acquired,
    cacInr,
  };
}
