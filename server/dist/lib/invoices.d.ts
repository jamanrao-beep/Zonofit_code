import { Prisma } from "@prisma/client";
import { type InvoiceDocument } from "./invoicePdf";
export type Tx = Prisma.TransactionClient;
export interface SupplierProfile {
    legalName: string;
    tradeName: string;
    gstin: string;
    address: string;
    state: string;
    placeOfSupply: string;
    authorisedSignatory: string;
    supportContact: string;
    hasConfiguredGstin: boolean;
}
/**
 * Legal entity & yellow-box placeholders from the CA Bill Build Sheet (7 Dec 2026).
 * Unset env values remain explicit placeholders and never invent a GSTIN.
 */
export declare function readSupplierProfile(): SupplierProfile;
export declare function inferStateFromCity(city?: string | null): string;
export type PaymentRow = {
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
export type GymMeta = {
    id: string;
    name: string;
    address: string;
    area?: string | null;
    city: string;
    state: string;
    isGstRegistered: boolean | null;
    gstNumber: string | null;
};
export type MembershipPaymentMeta = {
    primaryGymId?: string;
    gymName?: string;
    gymBranch?: string;
    planType?: string;
    planName?: string;
    durationMonths?: number;
    validityDays?: number;
    totalVisits?: number;
    mandatoryVisits?: number;
    flexiblePaise?: number;
    perVisitPaise?: number;
    billPaise?: number;
    discountPaise?: number;
    waiverPaise?: number;
    redeemCredits?: number;
    creditDiscountPaise?: number;
    leftoverAtExpiryPaise?: number;
    expiryDeductionPaise?: number;
    previousInvoiceNumber?: string;
    isRenewal?: boolean;
    cycleNumber?: number;
    creditsToGrant?: number;
    startDate?: string;
    endDate?: string;
    bookingId?: string;
    offerCode?: string;
    creatorCode?: string;
    creatorName?: string;
    launchCode?: string;
    launchDiscountPaise?: number;
    paymentReferenceId?: string;
    recipientGstin?: string;
    recipientLegalName?: string;
    recipientAddress?: string;
};
/**
 * Builds the single CA-approved GST Tax Invoice document for any confirmed paid cash order:
 * - Situation 1: New membership (GST on full cash paid)
 * - Situation 2: Renewal membership (20% expiry deduction shown info-only; GST strictly on new cash paid)
 * - Cash cancellation fee (e.g. ₹20 cash -> 19.05 + 0.48 + 0.47)
 * - Direct credit / cash top-up (> ₹0)
 *
 * Returns null whenever cash paid is ₹0 (never issue ₹0 bills).
 */
export declare function buildMembershipInvoice(order: PaymentRow, gym: GymMeta | null, meta: MembershipPaymentMeta, overrides?: {
    docNumber?: string;
    paymentReferenceId?: string;
    previousInvoiceNumber?: string | null;
    startDate?: Date;
    endDate?: Date;
    creditsGranted?: number;
}): InvoiceDocument | null;
/**
 * Builds the single Tax Invoice document for a paid cash Cancellation Fee (e.g. ₹20 -> 19.05 + 0.48 + 0.47)
 * or paid cash Wallet/Credit top-up (> ₹0).
 * Returns null when paid amount is ₹0.
 */
export declare function buildGeneralCashTaxInvoice(order: PaymentRow, meta: MembershipPaymentMeta, overrides?: {
    docNumber?: string;
    paymentReferenceId?: string;
    gymName?: string | null;
}): InvoiceDocument | null;
export declare function paymentDocument(order: PaymentRow, gym?: GymMeta | null, overrides?: {
    docNumber?: string;
    paymentReferenceId?: string;
    previousInvoiceNumber?: string | null;
    startDate?: Date;
    endDate?: Date;
    creditsGranted?: number;
}): InvoiceDocument | null;
/**
 * Allocates the next sequential invoice or credit-note number inside a DB transaction.
 * Locks the counter row (`FOR UPDATE`), guarantees zero gaps or duplicates under concurrency,
 * and automatically resets to 1 on 1 April (IST).
 */
export declare function allocateNextDocumentNumber(tx: Tx, series: "ZF" | "ZFCN", issuedAt: Date): Promise<{
    number: string;
    fyCode: string;
    seqNumber: number;
}>;
export interface PersistedInvoiceRecord {
    id: string;
    invoiceNumber: string;
    document: InvoiceDocument;
    recipientEmail: string | null;
    recipientName: string | null;
    alreadyExisted: boolean;
}
/**
 * Issues and stores an immutable GST Tax Invoice inside the fulfillment transaction.
 * - Only runs when `order.amountPaise > 0`. Returns null for ₹0 orders.
 * - Idempotent on `order.id`: never mutates or renumbers an already issued invoice.
 */
export declare function issueTaxInvoiceForOrderInTx(tx: Tx, params: {
    order: PaymentRow;
    paymentReferenceId?: string;
    startDate?: Date;
    endDate?: Date;
    creditsGranted?: number;
}): Promise<PersistedInvoiceRecord | null>;
/**
 * Fires after transaction commit: generates PDF and emails it to the user (non-blocking).
 */
export declare function emailPersistedInvoice(record: PersistedInvoiceRecord | null): Promise<void>;
/** Builds a GST Credit Note document linked to an issued original invoice. */
export declare function creditNoteDocument(input: {
    id: string;
    createdAt: Date;
    number?: string;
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
    gymName?: string;
    gymCity?: string;
    userName?: string | null;
    userPhone?: string | null;
    userEmail?: string | null;
}): InvoiceDocument;
/** Issues an immutable sequential Credit Note (`ZF/CN/YY-YY/0001`) linked to an issued invoice. */
export declare function issueCreditNote(params: {
    originalInvoiceIdOrNumber: string;
    creditGrossPaise: number;
    reason: string;
}): Promise<PersistedInvoiceRecord>;
/** Partner-facing payout statement (never shown on customer invoices). */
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
 * Generates explicit admin-only preview documents from parameterized inputs (never pre-fed into live billing).
 */
export declare function previewTaxCase(situation: string, params?: {
    pricePaise?: number;
    leftoverPaise?: number;
}): InvoiceDocument | null;
export declare function loadInvoice(kind: string, id: string, userId: string, systemRole?: string | null): Promise<InvoiceDocument | null>;
//# sourceMappingURL=invoices.d.ts.map