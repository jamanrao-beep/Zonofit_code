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
  lines: { label: string; detail: string; amountLabel: string }[];
  totalLabel: string;
  note: string;
};

export function invoiceNumber(prefix: string, id: string): string {
  const compact = id.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8).toUpperCase();
  return `ZF-${prefix}-${compact || "00000000"}`;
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

export function issuedOn(value: Date): string {
  return value.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
}

function escapePdf(text: string): string {
  const ascii = text.replace(/₹/g, "Rs. ").replace(/[^\x20-\x7E]/g, "");
  return ascii.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

/** Builds a single-page Helvetica PDF. Offsets are counted in bytes so the file opens. */
export function buildPdf(pageLines: string[]): Buffer {
  const commands = ["BT"];
  let y = 800;
  for (const raw of pageLines) {
    if (y < 48) break;
    const heading = raw.startsWith("# ");
    const sub = raw.startsWith("## ");
    const size = heading ? 20 : sub ? 13 : 11;
    const text = raw.replace(/^#+ /, "");
    commands.push(`/F1 ${size} Tf`);
    commands.push(`1 0 0 1 48 ${y} Tm`);
    commands.push(`(${escapePdf(text)}) Tj`);
    y -= size + 7;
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

export function invoiceToPdf(doc: InvoiceDocument): Buffer {
  const lines = [
    "# ZonoFit",
    `## ${doc.title}  ${doc.number}`,
    `${doc.status}  ·  ${doc.issuedOn}`,
    "",
    "## From",
    doc.fromName,
    ...doc.fromLines,
    "",
    "## Billed to",
    doc.toName,
    ...doc.toLines,
    "",
    "## Details",
    ...doc.lines.flatMap((line) => [
      line.label,
      line.detail,
      line.amountLabel,
    ]),
    "",
    `## Total  ${doc.totalLabel.replace("₹", "Rs. ")}`,
    "",
    doc.note,
  ];
  return buildPdf(lines.filter((line) => line !== undefined));
}
