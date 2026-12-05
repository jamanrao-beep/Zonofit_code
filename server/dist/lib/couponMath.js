"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.bookingDiscountCredits = bookingDiscountCredits;
exports.marketplaceDiscountPaise = marketplaceDiscountPaise;
exports.isCancellationTooLate = isCancellationTooLate;
/** Gym-visit coupon value, in credits. Null means this coupon type cannot be used here. */
function bookingDiscountCredits(discountType, discountValue, creditCost) {
    const safeCost = Math.max(0, creditCost);
    if (discountValue <= 0)
        return 0;
    if (discountType === "PERCENTAGE")
        return Math.max(0, Math.floor(safeCost * (discountValue / 100)));
    if (discountType === "CREDITS")
        return Math.max(0, Math.floor(discountValue));
    if (discountType === "FIXED_AMOUNT" || discountType === "RUPEES")
        return Math.max(0, Math.floor(discountValue / 10));
    return null;
}
/**
 * Marketplace coupon value, in paise.
 * "credits-only" and "unsupported" are rejected by the route with different messages.
 */
function marketplaceDiscountPaise(discountType, discountValue, totalPaise) {
    if (discountType === "CREDITS")
        return "credits-only";
    const safeTotal = Math.max(0, totalPaise);
    if (discountValue <= 0)
        return 0;
    if (discountType === "PERCENTAGE")
        return Math.max(0, Math.floor(safeTotal * (discountValue / 100)));
    if (discountType === "FIXED_AMOUNT" || discountType === "RUPEES")
        return Math.max(0, Math.round(discountValue * 100));
    return "unsupported";
}
/** True when the visit is under 2 hours away. Exactly 2 hours is still cancellable. */
function isCancellationTooLate(workoutTime, now) {
    const timeUntilWorkoutHours = (workoutTime.getTime() - now.getTime()) / (1000 * 60 * 60);
    return timeUntilWorkoutHours < 2;
}
//# sourceMappingURL=couponMath.js.map