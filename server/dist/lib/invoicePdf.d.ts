/** A one-page payment invoice. This is a payment record, not a GST tax invoice. */
export type InvoiceDocument = {
    id: string;
    number: string;
    title: "Invoice";
    status: string;
    issuedOn: string;
    fromName: string;
    fromLines: string[];
    toName: string;
    toLines: string[];
    lines: {
        label: string;
        detail: string;
        amountLabel: string;
    }[];
    totalLabel: string;
    note: string;
};
export declare function invoiceNumber(prefix: string, id: string): string;
export declare function formatInrFromPaise(paise: number): string;
export declare function issuedOn(value: Date): string;
/** Builds a single-page Helvetica PDF. Offsets are counted in bytes so the file opens. */
export declare function buildPdf(pageLines: string[]): Buffer;
export declare function invoiceToPdf(doc: InvoiceDocument): Buffer;
//# sourceMappingURL=invoicePdf.d.ts.map