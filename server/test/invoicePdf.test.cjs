const test = require("node:test");
const assert = require("node:assert/strict");

const { formatInrFromPaise, financialYearCode, invoiceNumber, invoiceToPdf, issuedOn } = require("../dist/lib/invoicePdf.js");

test("invoice numbers stay short record ids", () => {
  assert.equal(invoiceNumber("PAY", "abc-def-12345678extra"), "ZF-PAY-ABCDEF12");
  assert.equal(invoiceNumber("GYM", ""), "ZF-GYM-00000000");
});

test("rupee labels come from stored paise", () => {
  assert.equal(formatInrFromPaise(300000), "₹3,000");
  assert.equal(formatInrFromPaise(14286), "₹142.86");
  assert.equal(formatInrFromPaise(-10000), "-₹100");
});

test("payment invoice pdf is a record and not a tax invoice", () => {
  const pdf = invoiceToPdf({
    id: "order-1",
    number: "ZF-PAY-ABCDEF12",
    title: "Invoice",
    status: "Paid",
    issuedOn: "29 Nov 2026, 10:30 am",
    fromName: "ZonoFit",
    fromLines: ["Udaipur, Rajasthan"],
    toName: "Aman (Udaipur)",
    toLines: ["9876543210"],
    lines: [{ label: "Membership", detail: "Primary gym", amountLabel: "₹3,000" }],
    totalLabel: "₹2,700",
    note: "Payment record for this transaction.",
  });
  const text = pdf.toString("latin1");
  assert.equal(text.startsWith("%PDF-1.4"), true);
  assert.equal(text.includes("%%EOF"), true);
  assert.equal(text.includes("ZF-PAY-ABCDEF12"), true);
  assert.equal(text.includes("Rs. 2,700"), true);
  assert.equal(text.includes("Aman \\(Udaipur\\)"), true);
  assert.equal(text.includes("Tax Invoice"), false);
  assert.equal(text.includes("GSTIN"), false);
});

test("invoice dates use India time, including across the financial-year boundary", () => {
  // 31 Mar 2026 18:45 UTC is 1 Apr 2026 00:15 IST. The financial year has started in India.
  const boundary = new Date("2026-03-31T18:45:00.000Z");
  assert.equal(financialYearCode(boundary), "2627");
  const label = issuedOn(boundary);
  assert.equal(label.includes("1 Apr 2026"), true);
  assert.equal(label.toLowerCase().includes("12:15"), true);
});
