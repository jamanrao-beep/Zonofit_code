/** A structured one-page GST Tax Invoice / Credit Note / Payout Statement document. */
export type InvoiceTaxBreakdown = {
    sac?: string;
    taxableLabel: string;
    cgstLabel?: string;
    sgstLabel?: string;
    igstLabel?: string;
    totalTaxLabel: string;
    rateLabel?: string;
    note?: string;
};
export type InvoiceAllocation = {
    label: string;
    amountLabel: string;
};
export type InvoiceReconciliationRow = {
    label: string;
    grossLabel: string;
    taxableLabel: string;
    cgstLabel?: string;
    sgstLabel?: string;
    igstLabel?: string;
    taxLabel: string;
};
export type InvoiceTableItem = {
    index: number;
    title: string;
    subtitle?: string;
    sac: string;
    qty: number;
    priceInclLabel: string;
    creditAdjLabel: string;
    payableLabel: string;
    discountLineLabel?: string;
    discountAmountLabel?: string;
    creditLineLabel?: string;
    creditAmountLabel?: string;
};
export type RenewalCreditBox = {
    heading: string;
    previousInvoiceLabel: string;
    leftoverLabel: string;
    deductionLabel: string;
    carriedForwardLabel: string;
    note: string;
};
export type InvoiceDocument = {
    id: string;
    number: string;
    title: string;
    subtitle?: string;
    documentType?: "TAX_INVOICE" | "CREDIT_NOTE" | "PAYOUT_STATEMENT" | "COMMERCIAL_RECEIPT";
    situation?: "NEW_MEMBERSHIP" | "RENEWAL_MEMBERSHIP" | "CANCELLATION_FEE" | "CREDIT_TOPUP" | "CASH_TOPUP" | "CREDIT_NOTE" | "PAYOUT";
    issuable?: boolean;
    isSample?: boolean;
    status: string;
    issuedOn: string;
    placeOfSupply?: string;
    reverseCharge?: string;
    paymentRef?: string;
    linkedDocLabel?: string;
    offerCode?: string;
    isB2B?: boolean;
    recipientGstin?: string;
    irn?: string;
    fromLabel?: string;
    fromName: string;
    fromLines: string[];
    serviceLocationName?: string;
    serviceLocationLines?: string[];
    generatedByName?: string;
    generatedByLines?: string[];
    toLabel?: string;
    toName: string;
    toLines: string[];
    items?: InvoiceTableItem[];
    lines: {
        label: string;
        detail: string;
        amountLabel: string;
    }[];
    taxSectionHeading?: string;
    taxSummary?: InvoiceTaxBreakdown;
    amountInWords?: string;
    bottomBanner?: string;
    renewalCreditBox?: RenewalCreditBox;
    footerLeft?: string[];
    footerRight?: string[];
    allocations?: InvoiceAllocation[];
    reconciliation?: InvoiceReconciliationRow[];
    totalLabel: string;
    note: string;
};
export declare function invoiceNumber(prefix: string, id: string): string;
/**
 * Indian Financial Year (1 April - 31 March in IST) with hyphen per CA Bill Build Sheet:
 * e.g. 2026-04-01 IST -> "26-27", 2027-03-31 IST -> "26-27", 2027-04-01 IST -> "27-28".
 */
export declare function financialYearCode(value: Date): string;
/**
 * Formats official CA document numbers:
 * - Invoices:     ZF/26-27/000001 (6 digits)
 * - Credit notes: ZF/CN/26-27/0001 (4 digits)
 * - Payouts:      ZF/PO/26-27/000001 (6 digits)
 */
export declare function fyDocumentNumber(series: "ZF" | "ZFCN" | "ZFPO", date: Date, seq: number): string;
export declare function formatInrFromPaise(paise: number): string;
export declare function formatInr2DecimalsFromPaise(paise: number): string;
/** CA Build Sheet IST date format: "DD-MM-YYYY" */
export declare function formatIstDate(value: Date): string;
export declare function issuedOn(value: Date): string;
/** Builds a simple single-column Helvetica PDF when legacy line-based rendering is requested. */
export declare function buildPdf(pageLines: string[]): Buffer;
/**
 * Renders the single-page A4 Tax Invoice / Credit Note PDF matching the CA Bill Build Sheet (Page 2).
 */
export declare function invoiceToPdf(doc: InvoiceDocument): Buffer;
//# sourceMappingURL=invoicePdf.d.ts.map