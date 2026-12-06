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
export declare function clampAdSpendPaise(value: unknown, fallback?: number): number;
export declare function adSpendInrToPaise(value: unknown): number | null;
export declare function computeEconomyMetrics(input: EconomyMetricsInput): EconomyMetricsResult;
//# sourceMappingURL=economyMetrics.d.ts.map