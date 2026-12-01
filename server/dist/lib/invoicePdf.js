"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.invoiceNumber = invoiceNumber;
exports.financialYearCode = financialYearCode;
exports.fyDocumentNumber = fyDocumentNumber;
exports.formatInrFromPaise = formatInrFromPaise;
exports.formatInr2DecimalsFromPaise = formatInr2DecimalsFromPaise;
exports.issuedOn = issuedOn;
exports.buildPdf = buildPdf;
exports.invoiceToPdf = invoiceToPdf;
function invoiceNumber(prefix, id) {
    const compact = id.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8).toUpperCase();
    return `ZF-${prefix}-${compact || "00000000"}`;
}
/** G4: Financial year string (1 Apr - 31 Mar) in IST, e.g. "2627". */
function financialYearCode(value) {
    const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "numeric",
    }).formatToParts(value);
    const year = Number(parts.find((p) => p.type === "year")?.value || value.getUTCFullYear());
    const month = Number(parts.find((p) => p.type === "month")?.value || value.getUTCMonth() + 1);
    const startYear = month >= 4 ? year : year - 1;
    const endYear = startYear + 1;
    return `${String(startYear).slice(-2)}${String(endYear).slice(-2)}`;
}
/** G3/G4: <= 16-char FY series number: ZF/{FY}/{6-char}, ZFCN/{FY}/{6-char}, ZFPO/{FY}/{6-char}. */
function fyDocumentNumber(series, date, seqOrSeed) {
    const fy = financialYearCode(date);
    let suffix;
    if (typeof seqOrSeed === "number" && Number.isInteger(seqOrSeed) && seqOrSeed >= 0) {
        suffix = String(seqOrSeed).padStart(6, "0").slice(-6);
    }
    else {
        const clean = String(seqOrSeed).replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
        // Deterministic 6-digit hash from record id when no SQL sequence counter row is attached yet
        let hash = 0;
        for (let i = 0; i < clean.length; i += 1) {
            hash = (hash * 31 + clean.charCodeAt(i)) % 1000000;
        }
        suffix = String(hash).padStart(6, "0");
    }
    return `${series}/${fy}/${suffix}`.slice(0, 16);
}
function formatInrFromPaise(paise) {
    const sign = paise < 0 ? "-" : "";
    const abs = Math.abs(Math.trunc(paise));
    const whole = abs % 100 === 0;
    const text = (abs / 100).toLocaleString("en-IN", {
        minimumFractionDigits: whole ? 0 : 2,
        maximumFractionDigits: 2,
    });
    return `${sign}₹${text}`;
}
function formatInr2DecimalsFromPaise(paise) {
    const sign = paise < 0 ? "-" : "";
    const abs = Math.abs(Math.trunc(paise));
    const text = (abs / 100).toLocaleString("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });
    return `${sign}₹${text}`;
}
function issuedOn(value) {
    return value.toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        dateStyle: "medium",
        timeStyle: "short",
    });
}
function escapePdf(text) {
    const ascii = text.replace(/₹/g, "Rs. ").replace(/[^\x20-\x7E]/g, "");
    return ascii.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}
/** Builds a single-page Helvetica PDF. Offsets are counted in bytes so the file opens. */
function buildPdf(pageLines) {
    const commands = ["BT"];
    let y = 805;
    for (const raw of pageLines) {
        if (y < 42)
            break;
        const heading = raw.startsWith("# ");
        const sub = raw.startsWith("## ");
        const size = heading ? 18 : sub ? 12 : 10;
        const text = raw.replace(/^#+ /, "");
        commands.push(`/F1 ${size} Tf`);
        commands.push(`1 0 0 1 48 ${y} Tm`);
        commands.push(`(${escapePdf(text)}) Tj`);
        y -= size + 5;
    }
    commands.push("ET");
    const stream = commands.join("\n");
    const objects = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
        `<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`,
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ];
    let body = "%PDF-1.4\n";
    const offsets = [0];
    objects.forEach((obj, index) => {
        offsets.push(Buffer.byteLength(body, "latin1"));
        body += `${index + 1} 0 obj\n${obj}\nendobj\n`;
    });
    const xrefStart = Buffer.byteLength(body, "latin1");
    body += `xref\n0 ${objects.length + 1}\n`;
    body += "0000000000 65535 f \n";
    for (let index = 1; index < offsets.length; index += 1) {
        body += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
    }
    body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;
    return Buffer.from(body, "latin1");
}
function invoiceToPdf(doc) {
    const metaParts = [];
    if (doc.placeOfSupply)
        metaParts.push(`Place of supply: ${doc.placeOfSupply}`);
    if (doc.reverseCharge)
        metaParts.push(`Reverse charge: ${doc.reverseCharge}`);
    if (doc.linkedDocLabel)
        metaParts.push(`Linked: ${doc.linkedDocLabel}`);
    if (doc.offerCode)
        metaParts.push(`Offer: ${doc.offerCode}`);
    if (doc.isB2B)
        metaParts.push("Supply type: B2B");
    if (doc.irn)
        metaParts.push(`IRN: ${doc.irn}`);
    const lines = [
        "# ZonoFit",
        ...(doc.isSample ? ["SAMPLE — Pending CA approval (not for live billing)"] : []),
        `## ${doc.title}  ${doc.number}`,
        ...(doc.subtitle ? [doc.subtitle] : []),
        `${doc.status}  ·  ${doc.issuedOn}`,
        ...(metaParts.length > 0 ? [metaParts.join("  ·  ")] : []),
        "",
        `## ${doc.fromLabel || "From"}`,
        doc.fromName,
        ...doc.fromLines,
        ...(doc.serviceLocationName
            ? ["", "## Service Location", doc.serviceLocationName, ...(doc.serviceLocationLines || [])]
            : []),
        ...(doc.generatedByName
            ? ["", "## Facilitator", doc.generatedByName, ...(doc.generatedByLines || [])]
            : []),
        "",
        `## ${doc.toLabel || "Billed to"}`,
        doc.toName,
        ...(doc.recipientGstin ? [`GSTIN: ${doc.recipientGstin}`] : []),
        ...doc.toLines,
        "",
        "## Details",
        ...doc.lines.flatMap((line) => [
            line.label,
            ...(line.detail ? [line.detail] : []),
            line.amountLabel,
        ]),
    ];
    if (doc.taxSummary) {
        lines.push("", "## Tax Summary");
        if (doc.taxSummary.sac)
            lines.push(`SAC: ${doc.taxSummary.sac} (${doc.taxSummary.rateLabel || "5% inclusive"})`);
        lines.push(`Taxable value: ${doc.taxSummary.taxableLabel}`);
        if (doc.taxSummary.cgstLabel)
            lines.push(`CGST: ${doc.taxSummary.cgstLabel}`);
        if (doc.taxSummary.sgstLabel)
            lines.push(`SGST: ${doc.taxSummary.sgstLabel}`);
        if (doc.taxSummary.igstLabel)
            lines.push(`IGST: ${doc.taxSummary.igstLabel}`);
        lines.push(`Total tax: ${doc.taxSummary.totalTaxLabel}`);
        if (doc.taxSummary.note)
            lines.push(doc.taxSummary.note);
    }
    if (doc.allocations && doc.allocations.length > 0) {
        lines.push("", "## Payment Allocations");
        for (const item of doc.allocations) {
            lines.push(`${item.label}: ${item.amountLabel}`);
        }
    }
    if (doc.reconciliation && doc.reconciliation.length > 0) {
        lines.push("", "## Tax Reconciliation");
        for (const row of doc.reconciliation) {
            const split = row.igstLabel
                ? `IGST ${row.igstLabel}`
                : `CGST ${row.cgstLabel || "Rs. 0.00"} / SGST ${row.sgstLabel || "Rs. 0.00"}`;
            lines.push(`${row.label}: Gross ${row.grossLabel} | Taxable ${row.taxableLabel} | ${split} | Tax ${row.taxLabel}`);
        }
    }
    lines.push("", `## Total  ${doc.totalLabel.replace("₹", "Rs. ")}`, "", doc.note);
    return buildPdf(lines.filter((line) => line !== undefined));
}
//# sourceMappingURL=invoicePdf.js.map