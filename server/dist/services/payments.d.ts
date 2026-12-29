export interface PaymentMeta {
    planId?: string | null;
    gymPlanId?: string | null;
    planType?: string | null;
    planName?: string | null;
    durationMonths?: number;
    validityDays?: number;
    totalVisits?: number;
    mandatoryVisits?: number;
    flexiblePaise?: number;
    perVisitPaise?: number;
    startDate?: string;
    endDate?: string;
    primaryGymId?: string;
    gymName?: string | null;
    bookingId?: string;
    freeMonthId?: string | null;
    waiverPaise?: number;
    creatorCodeId?: string;
    creatorCode?: string;
    creatorName?: string;
    billPaise?: number;
    discountPaise?: number;
    redeemCredits?: number;
    creditDiscountPaise?: number;
    eligibility?: string | null;
    previousGym?: string | null;
    previousPlatform?: string | null;
    discountPercent?: number;
    commissionPaise?: number;
    commissionPercent?: number;
    launchCode?: string;
    launchPercent?: number;
    launchDiscountPaise?: number;
    offerCode?: string;
}
/**
 * Applies a confirmed Pine Labs order once.
 * `paidPaise` must match the order when the gateway reports an amount.
 * Issues a sequential Tax Invoice (when cash paid > ₹0) and emails the PDF asynchronously.
 */
export declare function fulfillPaymentOrder(input: {
    gatewayOrderId: string;
    referenceId: string;
    paidPaise?: number;
    userId?: string;
}): Promise<any>;
//# sourceMappingURL=payments.d.ts.map