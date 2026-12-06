import { type InvoiceDocument } from "./invoicePdf";
export declare function inferStateFromCity(city?: string | null): string;
type PaymentRow = {
    id: string;
    userId: string;
    gatewayOrderId: string;
    amountPaise: number;
    creditsToAdd: number;
    cashToAddPaise: number;
    purpose: string;
    metaJson: string | null;
    status: string;
    createdAt: Date;
    user?: {
        name: string | null;
        phone: string | null;
        email: string | null;
        address?: string | null;
        city?: string | null;
        state?: string | null;
    } | null;
};
type GymMeta = {
    id: string;
    name: string;
    address: string;
    city: string;
    state: string;
    isGstRegistered: boolean | null;
    gstNumber: string | null;
};
type MembershipPaymentMeta = {
    primaryGymId?: string;
    gymName?: string;
    billPaise?: number;
    discountPaise?: number;
    waiverPaise?: number;
    redeemCredits?: number;
    creditDiscountPaise?: number;
    advancePaise?: number;
    advanceOrderId?: string;
    offerCode?: string;
    creatorCode?: string;
    creatorName?: string;
    recipientGstin?: string;
    recipientLegalName?: string;
    recipientAddress?: string;
    irn?: string;
};
export declare function buildMembershipInvoice(order: PaymentRow, gym: GymMeta | null, meta: MembershipPaymentMeta): InvoiceDocument;
export declare function paymentDocument(order: PaymentRow, gym?: GymMeta | null): InvoiceDocument;
/** Case 6: Cancellation — flat 2-credit charge (PENDING = record credits only; 5% / 18% when CA-approved). */
export declare function cancellationPreviewDocument(input: {
    id: string;
    createdAt: Date;
    creditsRetained: number;
    description: string;
    userName?: string | null;
    userPhone?: string | null;
    userEmail?: string | null;
    illustrativePaisePerCredit?: number;
}): InvoiceDocument;
/** Case 7: Membership-end 20% haircut credit adjustment record (no stacking). */
export declare function haircutPreviewDocument(input: {
    id: string;
    createdAt: Date;
    unusedPaise: number;
    haircutPercent?: number;
    haircutAppliedBefore?: boolean;
    userName?: string | null;
    userPhone?: string | null;
    userEmail?: string | null;
}): InvoiceDocument;
/** Case 8: GST Credit Note (ZFCN/{FY}/XXXXXX) — reverses taxable value and tax in the same ratio. */
export declare function creditNoteDocument(input: {
    id: string;
    createdAt: Date;
    originalInvoiceNumber: string;
    originalInvoiceDate: string;
    reason: string;
    originalGrossPaise: number;
    originalTaxablePaise: number;
    originalCgstPaise: number;
    originalSgstPaise: number;
    originalIgstPaise: number;
    remainingCreditablePaise: number;
    creditGrossPaise: number;
    ratePercent?: number;
    intraState?: boolean;
    gymName?: string;
    gymCity?: string;
    userName?: string | null;
    userPhone?: string | null;
    userEmail?: string | null;
}): InvoiceDocument;
/** Case 9: Inclusive gym payout statement (ZFPO/{FY}/XXXXXX — not a customer invoice). */
export declare function payoutStatementDocument(payout: {
    id: string;
    amountPaise: number;
    visitCount: number;
    payoutType: string;
    description: string | null;
    status: string;
    periodStart: Date;
    periodEnd: Date;
    payoutDate: Date | null;
    createdAt: Date;
    gym: {
        name: string;
        address: string;
        city: string;
        state: string;
        gstNumber: string | null;
        isGstRegistered: boolean | null;
    };
}): InvoiceDocument;
/**
 * Generates Mode B sample documents for Cases 1–10 matching the final Mode B build spec.
 * Marked explicitly as SAMPLE — Pending CA approval (not for live billing).
 */
export declare function previewTaxCase(caseCode: string): InvoiceDocument | null;
export declare function loadInvoice(kind: string, id: string, userId: string, systemRole?: string | null): Promise<InvoiceDocument | null>;
export {};
//# sourceMappingURL=invoices.d.ts.map