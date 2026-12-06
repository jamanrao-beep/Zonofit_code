"use strict";
/** Pure economy calculation helpers for admin dashboard liabilities & CAC. */
Object.defineProperty(exports, "__esModule", { value: true });
exports.clampAdSpendPaise = clampAdSpendPaise;
exports.adSpendInrToPaise = adSpendInrToPaise;
exports.computeEconomyMetrics = computeEconomyMetrics;
function clampAdSpendPaise(value, fallback = 0) {
    const num = typeof value === "number" ? value : Number(value);
    if (!Number.isFinite(num) || num < 0)
        return Math.max(0, Math.round(fallback));
    // Cap at ₹100 crore in paise to prevent integer overflow on bad inputs
    return Math.min(100_000_000_000, Math.round(num));
}
function adSpendInrToPaise(value) {
    if (value === undefined || value === null || value === "")
        return null;
    const num = typeof value === "number" ? value : Number(value);
    if (!Number.isFinite(num) || num < 0)
        return null;
    return clampAdSpendPaise(num * 100);
}
function computeEconomyMetrics(input) {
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
//# sourceMappingURL=economyMetrics.js.map