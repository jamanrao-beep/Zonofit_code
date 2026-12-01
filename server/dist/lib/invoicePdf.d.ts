/** A one-page structured document (payment record, commercial receipt, preview, or payout statement). */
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
export type InvoiceDocument = {
    id: string;
    number: string;
    title: string;
    subtitle?: string;
    caseCode?: "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "10" | "A" | "B" | "C" | "D" | "E" | "F" | "G" | "H";
    issuable?: boolean;
    isSample?: boolean;
    status: string;
    issuedOn: string;
    placeOfSupply?: string;
    reverseCharge?: string;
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
    lines: {
        label: string;
        detail: string;
        amountLabel: string;
    }[];
    taxSummary?: InvoiceTaxBreakdown;
    allocations?: InvoiceAllocation[];
    reconciliation?: InvoiceReconciliationRow[];
    totalLabel: string;
    note: string;
};
export declare function invoiceNumber(prefix: string, id: string): string;
/** G4: Financial year string (1 Apr - 31 Mar) in IST, e.g. "2627". */
export declare function financialYearCode(value: Date): string;
/** G3/G4: <= 16-char FY series number: ZF/{FY}/{6-char}, ZFCN/{FY}/{6-char}, ZFPO/{FY}/{6-char}. */
export declare function fyDocumentNumber(series: "ZF" | "ZFCN" | "ZFPO", date: Date, seqOrSeed: number | string): string;
export declare function formatInrFromPaise(paise: number): string;
export declare function formatInr2DecimalsFromPaise(paise: number): string;
export declare function issuedOn(value: Date): string;
/** Builds a single-page Helvetica PDF. Offsets are counted in bytes so the file opens. */
export declare function buildPdf(pageLines: string[]): Buffer;
export declare function invoiceToPdf(doc: InvoiceDocument): Buffer;
//# sourceMappingURL=invoicePdf.d.ts.map