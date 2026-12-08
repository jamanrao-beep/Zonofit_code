import fs from "fs";
import path from "path";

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
  lines: { label: string; detail: string; amountLabel: string }[];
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

export function invoiceNumber(prefix: string, id: string): string {
  const compact = id.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8).toUpperCase();
  return `ZF-${prefix}-${compact || "00000000"}`;
}

/**
 * Indian Financial Year (1 April - 31 March in IST) with hyphen per CA Bill Build Sheet:
 * e.g. 2026-04-01 IST -> "26-27", 2027-03-31 IST -> "26-27", 2027-04-01 IST -> "27-28".
 */
export function financialYearCode(value: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "numeric",
  }).formatToParts(value);
  const year = Number(parts.find((p) => p.type === "year")?.value || value.getUTCFullYear());
  const month = Number(parts.find((p) => p.type === "month")?.value || value.getUTCMonth() + 1);
  const startYear = month >= 4 ? year : year - 1;
  const endYear = startYear + 1;
  return `${String(startYear).slice(-2)}-${String(endYear).slice(-2)}`;
}

/**
 * Formats official CA document numbers:
 * - Invoices:     ZF/26-27/000001 (6 digits)
 * - Credit notes: ZF/CN/26-27/0001 (4 digits)
 * - Payouts:      ZF/PO/26-27/000001 (6 digits)
 */
export function fyDocumentNumber(
  series: "ZF" | "ZFCN" | "ZFPO",
  date: Date,
  seq: number
): string {
  const fy = financialYearCode(date);
  const safeSeq = Math.max(1, Math.trunc(seq));
  if (series === "ZFCN") {
    return `ZF/CN/${fy}/${String(safeSeq).padStart(4, "0")}`;
  }
  if (series === "ZFPO") {
    return `ZF/PO/${fy}/${String(safeSeq).padStart(6, "0")}`;
  }
  return `ZF/${fy}/${String(safeSeq).padStart(6, "0")}`;
}

export function formatInrFromPaise(paise: number): string {
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(Math.trunc(paise));
  const whole = abs % 100 === 0;
  const text = (abs / 100).toLocaleString("en-IN", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${sign}₹${text}`;
}

export function formatInr2DecimalsFromPaise(paise: number): string {
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(Math.trunc(paise));
  const text = (abs / 100).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${sign}₹${text}`;
}

/** CA Build Sheet IST date format: "DD-MM-YYYY" */
export function formatIstDate(value: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(value);
  const d = parts.find((p) => p.type === "day")?.value || "01";
  const m = parts.find((p) => p.type === "month")?.value || "01";
  const y = parts.find((p) => p.type === "year")?.value || "2026";
  return `${d}-${m}-${y}`;
}

export function issuedOn(value: Date): string {
  return `${formatIstDate(value)} (IST)`;
}

function pdfSafeAscii(text: string): string {
  return text
    .replace(/₹/g, "Rs. ")
    .replace(/[—–]/g, "-")
    .replace(/·/g, "|")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escapePdf(text: string): string {
  return pdfSafeAscii(text)
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function wrapText(text: string, maxChars: number): string[] {
  const clean = pdfSafeAscii(text);
  if (!clean) return [];
  const words = clean.split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

class PdfCanvas {
  private ops: string[] = [];
  private images: Array<{ name: string; width: number; height: number; data: Buffer }> = [];

  imageJpeg(data: Buffer, width: number, height: number, x: number, y: number, drawW: number, drawH: number) {
    const name = `Im${this.images.length + 1}`;
    this.images.push({ name, width, height, data });
    this.ops.push("q");
    this.ops.push(`${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm`);
    this.ops.push(`/${name} Do`);
    this.ops.push("Q");
  }

  rectFill(x: number, y: number, w: number, h: number, r: number, g: number, b: number) {
    this.ops.push(`${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg`);
    this.ops.push(`${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
  }

  rectStroke(
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    g: number,
    b: number,
    lineWidth = 0.75
  ) {
    this.ops.push(`${lineWidth.toFixed(2)} w ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} RG`);
    this.ops.push(`${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S`);
  }

  line(x1: number, y1: number, x2: number, y2: number, r = 0.85, g = 0.87, b = 0.85, width = 0.6) {
    this.ops.push(`${width.toFixed(2)} w ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} RG`);
    this.ops.push(`${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
  }

  text(
    str: string,
    x: number,
    y: number,
    size: number,
    opts?: { bold?: boolean; color?: [number, number, number]; align?: "left" | "right" }
  ) {
    const clean = escapePdf(str);
    const font = opts?.bold ? "/F2" : "/F1";
    const [r, g, b] = opts?.color ?? [0.09, 0.12, 0.1];
    let drawX = x;
    if (opts?.align === "right") {
      // Average Helvetica char width ~0.51 * size for numbers/upper, good right-align estimate
      const estWidth = pdfSafeAscii(str).length * size * 0.5;
      drawX = Math.max(36, x - estWidth);
    }
    this.ops.push("BT");
    this.ops.push(`${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg`);
    this.ops.push(`${font} ${size} Tf`);
    this.ops.push(`1 0 0 1 ${drawX.toFixed(2)} ${y.toFixed(2)} Tm`);
    this.ops.push(`(${clean}) Tj`);
    this.ops.push("ET");
  }

  toBuffer(): Buffer {
    const stream = this.ops.join("\n");
    const xObjectEntries = this.images.map((im, idx) => `/${im.name} ${7 + idx} 0 R`).join(" ");
    const xObjectDict = this.images.length > 0 ? ` /XObject << ${xObjectEntries} >>` : "";
    const objects: Buffer[] = [
      Buffer.from("<< /Type /Catalog /Pages 2 0 R >>", "latin1"),
      Buffer.from("<< /Type /Pages /Count 1 /Kids [3 0 R] >>", "latin1"),
      Buffer.from(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >>${xObjectDict} >> >>`,
        "latin1"
      ),
      Buffer.from(`<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`, "latin1"),
      Buffer.from("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>", "latin1"),
      Buffer.from("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>", "latin1"),
    ];
    for (const im of this.images) {
      const head = Buffer.from(
        `<< /Type /XObject /Subtype /Image /Width ${im.width} /Height ${im.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.data.length} >>\nstream\n`,
        "latin1"
      );
      const tail = Buffer.from("\nendstream", "latin1");
      objects.push(Buffer.concat([head, im.data, tail]));
    }
    const chunks: Buffer[] = [Buffer.from("%PDF-1.4\n", "latin1")];
    let byteLen = chunks[0].length;
    const offsets = [0];
    objects.forEach((obj, index) => {
      offsets.push(byteLen);
      const prefix = Buffer.from(`${index + 1} 0 obj\n`, "latin1");
      const suffix = Buffer.from("\nendobj\n", "latin1");
      chunks.push(prefix, obj, suffix);
      byteLen += prefix.length + obj.length + suffix.length;
    });
    const xrefStart = byteLen;
    let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (let index = 1; index < offsets.length; index += 1) {
      xref += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
    }
    xref += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;
    chunks.push(Buffer.from(xref, "latin1"));
    return Buffer.concat(chunks);
  }
}

/** Builds a simple single-column Helvetica PDF when legacy line-based rendering is requested. */
export function buildPdf(pageLines: string[]): Buffer {
  const canvas = new PdfCanvas();
  let y = 805;
  for (const raw of pageLines) {
    if (y < 42) break;
    const heading = raw.startsWith("# ");
    const sub = raw.startsWith("## ");
    const size = heading ? 18 : sub ? 12 : 10;
    const text = raw.replace(/^#+ /, "");
    canvas.text(text, 48, y, size, { bold: heading || sub });
    y -= size + 5;
  }
  return canvas.toBuffer();
}

/**
 * Renders the single-page A4 Tax Invoice / Credit Note PDF matching the CA Bill Build Sheet (Page 2).
 */
export function invoiceToPdf(doc: InvoiceDocument): Buffer {
  // Legacy / non-CA structured documents (e.g. shop or payout statements without structured tables)
  if (!doc.items || doc.items.length === 0) {
    const lines: string[] = [
      "# ZonoFit",
      ...(doc.isSample ? ["SAMPLE - Pending CA approval"] : []),
      `## ${doc.title}  ${doc.number}`,
      ...(doc.subtitle ? [doc.subtitle] : []),
      `${doc.status}  |  ${doc.issuedOn}`,
      "",
      `## ${doc.fromLabel || "From"}`,
      doc.fromName,
      ...doc.fromLines,
      "",
      `## ${doc.toLabel || "Billed to"}`,
      doc.toName,
      ...doc.toLines,
      "",
      "## Details",
      ...doc.lines.flatMap((line) => [line.label, ...(line.detail ? [line.detail] : []), line.amountLabel]),
    ];
    if (doc.taxSummary) {
      lines.push("", "## Tax Summary");
      lines.push(`Taxable value: ${doc.taxSummary.taxableLabel}`);
      if (doc.taxSummary.cgstLabel) lines.push(`CGST: ${doc.taxSummary.cgstLabel}`);
      if (doc.taxSummary.sgstLabel) lines.push(`SGST: ${doc.taxSummary.sgstLabel}`);
      if (doc.taxSummary.igstLabel) lines.push(`IGST: ${doc.taxSummary.igstLabel}`);
      lines.push(`Total tax: ${doc.taxSummary.totalTaxLabel}`);
    }
    lines.push("", `## Total  ${doc.totalLabel}`, "", doc.note);
    return buildPdf(lines);
  }

  const canvas = new PdfCanvas();
  const L = 36;
  const R = 559;
  const W = R - L;
  const GREEN: [number, number, number] = [0.09, 0.42, 0.21];
  const DARK: [number, number, number] = [0.08, 0.11, 0.09];
  const MUTED: [number, number, number] = [0.36, 0.42, 0.38];

  // Top Header Bar
  canvas.rectFill(L, 760, W, 52, 0.09, 0.42, 0.21);
  canvas.text("ZonoFit", L + 14, 790, 16, { bold: true, color: [1, 1, 1] });
  canvas.text("FLEX LIFESTYLE VENTURES", L + 14, 773, 8.5, { bold: true, color: [0.86, 0.96, 0.89] });
  canvas.text(doc.title.toUpperCase(), R - 24, 783, 14, { bold: true, color: [1, 1, 1], align: "right" });

  // Two-column boxes: Supplier (left) & Invoice details (right)
  const boxTop = 748;
  const colGap = 10;
  const leftW = 266;
  const rightW = W - leftW - colGap;
  const supplierWrappedLines = doc.fromLines.flatMap((line) => wrapText(line, 44));
  const metaRows: Array<[string, string]> = [
    [doc.documentType === "CREDIT_NOTE" ? "Credit note no.:" : "Invoice no.:", doc.number],
    ["Date:", doc.issuedOn],
    ["Customer:", doc.toName],
    ["Place of supply:", doc.placeOfSupply || "Rajasthan (08)"],
    ["Reverse charge:", doc.reverseCharge || "No"],
    [
      doc.documentType === "CREDIT_NOTE" ? "Original invoice:" : "Payment ref:",
      doc.paymentRef || doc.linkedDocLabel || "-",
    ],
  ];
  const leftNeededH = 34 + supplierWrappedLines.length * 11.5 + 8;
  const rightNeededH = 24 + metaRows.length * 14 + 8;
  const boxH = Math.max(102, Math.ceil(Math.max(leftNeededH, rightNeededH)));
  const boxBottom = boxTop - boxH;

  canvas.rectFill(L, boxBottom, leftW, boxH, 0.98, 0.99, 0.98);
  canvas.rectStroke(L, boxBottom, leftW, boxH, 0.85, 0.88, 0.85);
  canvas.rectFill(L + leftW + colGap, boxBottom, rightW, boxH, 0.98, 0.99, 0.98);
  canvas.rectStroke(L + leftW + colGap, boxBottom, rightW, boxH, 0.85, 0.88, 0.85);

  // Supplier left box
  let yL = boxTop - 16;
  canvas.text(doc.fromName, L + 10, yL, 9.5, { bold: true, color: DARK });
  yL -= 14;
  for (const wLine of supplierWrappedLines) {
    canvas.text(wLine, L + 10, yL, 8.1, { color: MUTED });
    yL -= 11.5;
  }

  // Invoice details right box
  const rx = L + leftW + colGap + 10;
  let yR = boxTop - 16;
  for (const [k, v] of metaRows) {
    canvas.text(k, rx, yR, 8.2, { color: MUTED });
    canvas.text(v, rx + 76, yR, 8.2, { bold: k.startsWith("Invoice") || k.startsWith("Credit"), color: DARK });
    yR -= 14;
  }

  // Items Table
  let curY = boxBottom - 18;
  canvas.rectFill(L, curY - 18, W, 20, 0.93, 0.96, 0.94);
  canvas.rectStroke(L, curY - 18, W, 20, 0.82, 0.86, 0.82);

  // Columns inside 523pt width (x from 36 to 559)
  const cIdx = L + 8;
  const cDesc = L + 26;
  const cSac = L + 340;
  const cQty = L + 392;
  const cPay = R - 8;

  canvas.text("#", cIdx, curY - 11, 8, { bold: true, color: DARK });
  canvas.text("Description", cDesc, curY - 11, 8, { bold: true, color: DARK });
  canvas.text("SAC", cSac, curY - 11, 8, { bold: true, color: DARK });
  canvas.text("Qty", cQty, curY - 11, 8, { bold: true, color: DARK });
  canvas.text("Amount", cPay, curY - 11, 8, { bold: true, color: DARK, align: "right" });
  curY -= 18;

  for (const item of doc.items) {
    const titleLines = wrapText(item.title, 56);
    const subLines = item.subtitle ? wrapText(item.subtitle, 62) : [];
    const rowH = Math.max(38, 16 + titleLines.length * 11 + subLines.length * 10 + 6);
    canvas.rectStroke(L, curY - rowH, W, rowH, 0.86, 0.89, 0.86);

    canvas.text(String(item.index), cIdx, curY - 15, 8.5, { color: DARK });
    let ty = curY - 15;
    for (const tLine of titleLines) {
      canvas.text(tLine, cDesc, ty, 8.8, { bold: true, color: DARK });
      ty -= 11;
    }
    for (const sLine of subLines) {
      canvas.text(sLine, cDesc, ty, 7.6, { color: MUTED });
      ty -= 10;
    }
    canvas.text(item.sac, cSac, curY - 15, 8.5, { color: DARK });
    canvas.text(String(item.qty), cQty, curY - 15, 8.5, { color: DARK });
    canvas.text(item.priceInclLabel, cPay, curY - 15, 8.8, { bold: true, color: DARK, align: "right" });
    curY -= rowH;

    const hasDiscount = Boolean(item.discountAmountLabel);
    const hasCredit = Boolean(item.creditAmountLabel);
    if (hasDiscount) {
      const adjH = 22;
      canvas.rectStroke(L, curY - adjH, W, adjH, 0.86, 0.89, 0.86);
      canvas.text(item.discountLineLabel || "Less: Discount", cDesc, curY - 14, 8.3, { color: MUTED });
      canvas.text("-", cSac + 6, curY - 14, 8.3, { color: MUTED });
      canvas.text("-", cQty + 4, curY - 14, 8.3, { color: MUTED });
      canvas.text(item.discountAmountLabel!, cPay, curY - 14, 8.5, { color: DARK, align: "right" });
      curY -= adjH;
    }
    if (hasCredit) {
      const adjH = 22;
      canvas.rectStroke(L, curY - adjH, W, adjH, 0.86, 0.89, 0.86);
      canvas.text(item.creditLineLabel || "Less: Previous Credits Adjusted", cDesc, curY - 14, 8.3, { color: MUTED });
      canvas.text("-", cSac + 6, curY - 14, 8.3, { color: MUTED });
      canvas.text("-", cQty + 4, curY - 14, 8.3, { color: MUTED });
      canvas.text(item.creditAmountLabel!, cPay, curY - 14, 8.5, { color: DARK, align: "right" });
      curY -= adjH;
    }
    if (hasDiscount || hasCredit) {
      const totH = 24;
      canvas.rectFill(L, curY - totH, W, totH, 0.96, 0.98, 0.96);
      canvas.rectStroke(L, curY - totH, W, totH, 0.82, 0.86, 0.82);
      canvas.text("Total Payable (incl. 5% GST)", cDesc, curY - 15, 8.6, { bold: true, color: DARK });
      canvas.text(item.payableLabel, cPay, curY - 15, 9, { bold: true, color: GREEN, align: "right" });
      curY -= totH;
    }
  }

  // Tax Details Section
  curY -= 18;
  canvas.text(doc.taxSectionHeading || "TAX DETAILS", L, curY, 8.5, { bold: true, color: GREEN });
  curY -= 8;

  if (doc.taxSummary) {
    canvas.rectFill(L, curY - 18, W, 18, 0.93, 0.96, 0.94);
    canvas.rectStroke(L, curY - 18, W, 18, 0.82, 0.86, 0.82);

    const tCol1 = L + 10;
    const tCol2 = L + 128;
    const tCol3 = L + 236;
    const tCol4 = L + 344;
    const tCol5 = R - 10;

    canvas.text("Taxable value", tCol1, curY - 12, 8, { bold: true, color: DARK });
    canvas.text("CGST 2.5%", tCol2, curY - 12, 8, { bold: true, color: DARK });
    canvas.text("SGST 2.5%", tCol3, curY - 12, 8, { bold: true, color: DARK });
    canvas.text("Total tax (5%)", tCol4, curY - 12, 8, { bold: true, color: DARK });
    canvas.text(doc.documentType === "CREDIT_NOTE" ? "Credit note total" : "Invoice total", tCol5, curY - 12, 8, {
      bold: true,
      color: DARK,
      align: "right",
    });

    curY -= 18;
    canvas.rectStroke(L, curY - 22, W, 22, 0.86, 0.89, 0.86);
    canvas.text(doc.taxSummary.taxableLabel, tCol1, curY - 14, 9, { color: DARK });
    canvas.text(doc.taxSummary.cgstLabel || "Rs. 0.00", tCol2, curY - 14, 9, { color: DARK });
    canvas.text(doc.taxSummary.sgstLabel || "Rs. 0.00", tCol3, curY - 14, 9, { color: DARK });
    canvas.text(doc.taxSummary.totalTaxLabel, tCol4, curY - 14, 9, { color: DARK });
    canvas.text(doc.totalLabel, tCol5, curY - 14, 9.5, { bold: true, color: GREEN, align: "right" });
    curY -= 22;
  }

  // Amount in words
  if (doc.amountInWords) {
    curY -= 18;
    canvas.text(`Amount in words: ${doc.amountInWords}`, L, curY, 8.6, { bold: true, color: DARK });
  }

  // Bottom banner (New credits issued / Renewal membership value)
  if (doc.bottomBanner) {
    const bannerLines = wrapText(doc.bottomBanner, 92);
    const bh = 12 + bannerLines.length * 11;
    curY -= 14;
    canvas.rectFill(L, curY - bh, W, bh, 0.93, 0.97, 0.94);
    canvas.rectStroke(L, curY - bh, W, bh, 0.72, 0.85, 0.76);
    let by = curY - 14;
    for (const bLine of bannerLines) {
      canvas.text(bLine, L + 10, by, 8.2, { bold: true, color: DARK });
      by -= 11;
    }
    curY -= bh;
  }

  // Situation 2 Renewal Previous Membership Credit Info Box
  if (doc.renewalCreditBox) {
    const box = doc.renewalCreditBox;
    const rcH = 82;
    curY -= 12;
    canvas.rectFill(L, curY - rcH, W, rcH, 1, 0.98, 0.93);
    canvas.rectStroke(L, curY - rcH, W, rcH, 0.9, 0.78, 0.52);

    let ry = curY - 15;
    canvas.text(box.heading, L + 10, ry, 7.8, { bold: true, color: [0.55, 0.32, 0.05] });
    ry -= 15;
    canvas.text(box.previousInvoiceLabel, L + 10, ry, 8, { color: DARK });
    canvas.text(box.leftoverLabel, R - 10, ry, 8, { color: DARK, align: "right" });
    ry -= 13;
    canvas.text("Less: 20% expiry deduction", L + 10, ry, 8, { color: DARK });
    canvas.text(box.deductionLabel, R - 10, ry, 8, { color: DARK, align: "right" });
    ry -= 13;
    canvas.text("Credit carried forward / adjusted on this invoice", L + 10, ry, 8.2, { bold: true, color: DARK });
    canvas.text(box.carriedForwardLabel, R - 10, ry, 8.2, { bold: true, color: DARK, align: "right" });
    ry -= 14;
    canvas.text(box.note, L + 10, ry, 7.4, { color: MUTED });
    curY -= rcH;
  }

  // Footer
  const footerTop = 104;
  canvas.line(L, footerTop, R, footerTop, 0.82, 0.86, 0.82, 0.7);
  const fLeft = doc.footerLeft ?? [
    "Computer-generated invoice. Membership is non-refundable as per ZonoFit Terms.",
    "Queries: [support email / phone].",
  ];
  const fRight = doc.footerRight ?? [
    "For FLEX LIFESTYLE VENTURES",
    "Authorised signatory: Saransh Pandya",
  ];
  let fyL = footerTop - 16;
  for (const lLine of fLeft) {
    canvas.text(lLine, L, fyL, 7.6, { color: MUTED });
    fyL -= 12;
  }
  const signPath = path.resolve(__dirname, "../../src/assets/saransh-sign.jpg");
  const signFallbackPath = path.resolve(__dirname, "../assets/saransh-sign.jpg");
  const resolvedSign = fs.existsSync(signPath) ? signPath : fs.existsSync(signFallbackPath) ? signFallbackPath : null;
  if (resolvedSign) {
    canvas.text(fRight[0] || "For FLEX LIFESTYLE VENTURES", R, footerTop - 15, 7.6, { bold: true, color: DARK, align: "right" });
    canvas.imageJpeg(fs.readFileSync(resolvedSign), 240, 90, R - 102, footerTop - 56, 84, 31);
    if (fRight[1]) {
      canvas.text(fRight[1], R, footerTop - 68, 7.6, { color: DARK, align: "right" });
    }
  } else {
    let fyR = footerTop - 16;
    for (const rLine of fRight) {
      canvas.text(rLine, R, fyR, 7.6, { color: DARK, align: "right" });
      fyR -= 12;
    }
  }

  return canvas.toBuffer();
}
