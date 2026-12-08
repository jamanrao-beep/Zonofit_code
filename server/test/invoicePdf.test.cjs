const test = require("node:test");
const assert = require("node:assert/strict");

const { formatInrFromPaise, financialYearCode, fyDocumentNumber, invoiceNumber, invoiceToPdf, issuedOn } = require("../dist/lib/invoicePdf.js");

test("invoice numbers stay short record ids and CA FY series use hyphen + 6/4 digits", () => {
  assert.equal(invoiceNumber("PAY", "abc-def-12345678extra"), "ZF-PAY-ABCDEF12");
  assert.equal(invoiceNumber("GYM", ""), "ZF-GYM-00000000");
  const d = new Date("2026-12-07T06:00:00.000Z");
  assert.equal(fyDocumentNumber("ZF", d, 1), "ZF/26-27/000001");
  assert.equal(fyDocumentNumber("ZFCN", d, 1), "ZF/CN/26-27/0001");
});

test("rupee labels come from stored paise", () => {
  assert.equal(formatInrFromPaise(300000), "₹3,000");
  assert.equal(formatInrFromPaise(14286), "₹142.86");
  assert.equal(formatInrFromPaise(-10000), "-₹100");
});

test("CA structured Tax Invoice PDF renders cleanly on one page", () => {
  const pdf = invoiceToPdf({
    id: "inv-1",
    number: "ZF/26-27/000001",
    title: "Tax Invoice",
    documentType: "TAX_INVOICE",
    status: "PAID",
    issuedOn: "07-12-2026 (IST)",
    placeOfSupply: "Rajasthan (08)",
    reverseCharge: "No",
    paymentRef: "PAY-12345",
    fromName: "Saransh Pandya (Proprietor)",
    fromLines: [
      "Trade name: FLEX LIFESTYLE VENTURES (ZonoFit)",
      "GSTIN: [GSTIN]",
      "Address: [Business address, Udaipur, Rajasthan]",
      "State: Rajasthan (code 08)",
    ],
    toName: "Aman, Udaipur",
    toLines: ["9876543210"],
    items: [
      {
        index: 1,
        title: "ZonoFit Monthly Membership — FitZone Gym, Udaipur",
        subtitle: "Membership sold by ZonoFit · 30 days from 07-12-2026",
        sac: "999723",
        qty: 1,
        priceInclLabel: "₹3,000.00",
        creditAdjLabel: "₹0.00",
        payableLabel: "₹3,000.00",
      },
    ],
    lines: [{ label: "ZonoFit Monthly Membership", detail: "SAC 999723", amountLabel: "₹3,000.00" }],
    taxSectionHeading: "TAX DETAILS",
    taxSummary: {
      sac: "999723",
      taxableLabel: "₹2,857.14",
      cgstLabel: "₹71.43",
      sgstLabel: "₹71.43",
      totalTaxLabel: "₹142.86",
    },
    amountInWords: "Rupees Three Thousand Only",
    bottomBanner: "Credits issued: ₹1,800.00 (180 credits) · usable only at FitZone Gym, Udaipur · 07-12-2026 to 05-01-2027",
    footerLeft: [
      "Computer-generated invoice. Membership is non-refundable as per ZonoFit Terms.",
      "Queries: [support email / phone].",
    ],
    footerRight: [
      "Digitally signed for FLEX LIFESTYLE VENTURES",
      "Authorised signatory: [Name]",
    ],
    totalLabel: "₹3,000.00",
    note: "Computer-generated invoice.",
  });
  const text = pdf.toString("latin1");
  assert.equal(text.startsWith("%PDF-1.4"), true);
  assert.equal(text.includes("%%EOF"), true);
  assert.equal(text.includes("ZF/26-27/000001"), true);
  assert.equal(text.includes("Saransh Pandya \\(Proprietor\\)"), true);
  assert.equal(text.includes("FLEX LIFESTYLE VENTURES"), true);
  assert.equal(text.includes("Rs. 2,857.14"), true);
  assert.equal(text.includes("Rs. 71.43"), true);
  assert.equal(text.includes("Rupees Three Thousand Only"), true);
});

test("invoice dates use India time, including across the 1 April financial-year reset", () => {
  // 31 Mar 2026 18:29 UTC is 31 Mar 2026 23:59 IST -> still FY 25-26
  const beforeReset = new Date("2026-03-31T18:29:00.000Z");
  assert.equal(financialYearCode(beforeReset), "25-26");

  // 31 Mar 2026 18:45 UTC is 1 Apr 2026 00:15 IST -> resets to FY 26-27
  const boundary = new Date("2026-03-31T18:45:00.000Z");
  assert.equal(financialYearCode(boundary), "26-27");
  assert.equal(issuedOn(boundary), "01-04-2026 (IST)");
});
