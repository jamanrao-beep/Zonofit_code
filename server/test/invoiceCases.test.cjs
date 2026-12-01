const test = require("node:test");
const assert = require("node:assert/strict");

const {
  buildMembershipInvoice,
  cancellationPreviewDocument,
  creditNoteDocument,
  haircutPreviewDocument,
  paymentDocument,
  payoutStatementDocument,
  previewTaxCase,
} = require("../dist/lib/invoices.js");
const { fyDocumentNumber, invoiceToPdf } = require("../dist/lib/invoicePdf.js");

const SAMPLE_DATE = new Date("2026-12-01T05:30:00.000Z");

const BASE_USER = {
  name: "Aman",
  phone: "6305829190",
  email: "jamanrao@gmail.com",
  address: null,
  city: "Udaipur",
  state: "Rajasthan",
};

const REGISTERED_GYM = {
  id: "gym-reg-1",
  name: "ZonoFit Test Arena",
  address: "Plot 42",
  city: "Udaipur",
  state: "Rajasthan",
  gstNumber: "08ABCDE1234F1Z2",
  isGstRegistered: true,
};

const UNREGISTERED_GYM = {
  id: "gym-unreg-1",
  name: "Iron Basics Gym",
  address: "12 MG Road",
  city: "Udaipur",
  state: "Rajasthan",
  gstNumber: null,
  isGstRegistered: false,
};

function withEnv(vars, fn) {
  const previous = {};
  for (const [key, value] of Object.entries(vars)) {
    previous[key] = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    return fn();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("Case 1 (Mode B): Flex Lifestyle Ventures is supplier and charges 5% GST even when upstream gym is non-GST", () => {
  const order = {
    id: "pay-case-1",
    userId: "user-1",
    purpose: "MEMBERSHIP",
    amountPaise: 300000,
    creditsToAdd: 180,
    cashToAddPaise: 0,
    gatewayOrderId: "ORD_CASE_1",
    metaJson: JSON.stringify({ billPaise: 300000 }),
    status: "FULFILLED",
    createdAt: SAMPLE_DATE,
    user: BASE_USER,
  };

  withEnv({ LIVE_TAX_INVOICES_ENABLED: undefined, ZONOFIT_GSTIN: undefined }, () => {
    const doc = paymentDocument(order, UNREGISTERED_GYM);
    assert.equal(doc.caseCode, "1");
    assert.equal(doc.isSample, true);
    assert.equal(doc.issuable, false);
    assert.equal(doc.fromName, "FLEX LIFESTYLE VENTURES (ZonoFit operator)");
    assert.equal(doc.serviceLocationName, "Iron Basics Gym");
    assert.equal(doc.taxSummary.sac, "999723");
    assert.equal(doc.taxSummary.taxableLabel, "₹2,857.14");
    assert.equal(doc.taxSummary.cgstLabel, "₹71.43");
    assert.equal(doc.taxSummary.sgstLabel, "₹71.43");
    assert.equal(doc.taxSummary.totalTaxLabel, "₹142.86");
    assert.equal(doc.totalLabel, "₹3,000.00");
  });

  withEnv({ LIVE_TAX_INVOICES_ENABLED: "true", ZONOFIT_GSTIN: "08ABCDE1234F1Z2" }, () => {
    const liveDoc = paymentDocument(order, UNREGISTERED_GYM);
    assert.equal(liveDoc.title, "Tax Invoice");
    assert.equal(liveDoc.issuable, true);
    assert.equal(liveDoc.isSample, false);
    assert.ok(liveDoc.number.startsWith("ZF/2627/"));
    assert.ok(liveDoc.number.length <= 16);
  });
});

test("Case 2: discounted membership prints discount inline and extracts 5% from net inclusive price", () => {
  const scratchOrder = {
    id: "pay-case-2",
    userId: "user-1",
    purpose: "MEMBERSHIP",
    amountPaise: 262500,
    creditsToAdd: 158,
    cashToAddPaise: 0,
    gatewayOrderId: "ORD_CASE_2",
    metaJson: JSON.stringify({ billPaise: 300000, discountPaise: 37500, offerCode: "SCRATCH-12.5" }),
    status: "FULFILLED",
    createdAt: SAMPLE_DATE,
    user: BASE_USER,
  };
  const doc = paymentDocument(scratchOrder, REGISTERED_GYM);
  assert.equal(doc.caseCode, "2");
  assert.equal(doc.lines.length, 1);
  assert.ok(doc.lines[0].detail.includes("Discount ₹375.00"));
  assert.equal(doc.taxSummary.taxableLabel, "₹2,500.00");
  assert.equal(doc.taxSummary.cgstLabel, "₹62.50");
  assert.equal(doc.taxSummary.sgstLabel, "₹62.50");
  assert.equal(doc.taxSummary.totalTaxLabel, "₹125.00");
  assert.equal(doc.totalLabel, "₹2,625.00");
});

test("Case 3: renewal paid with credits + cash computes 5% GST on full supply, not cash only", () => {
  const order = {
    id: "pay-case-3",
    userId: "user-1",
    purpose: "MEMBERSHIP",
    amountPaise: 200000,
    creditsToAdd: 180,
    cashToAddPaise: 0,
    gatewayOrderId: "ORD_CASE_3",
    metaJson: JSON.stringify({ billPaise: 300000, redeemCredits: 100, creditDiscountPaise: 100000 }),
    status: "FULFILLED",
    createdAt: SAMPLE_DATE,
    user: BASE_USER,
  };
  const doc = buildMembershipInvoice(order, REGISTERED_GYM, JSON.parse(order.metaJson));
  assert.equal(doc.caseCode, "3");
  assert.equal(doc.totalLabel, "₹3,000.00");
  assert.equal(doc.taxSummary.taxableLabel, "₹2,857.14");
  assert.equal(doc.taxSummary.totalTaxLabel, "₹142.86");
  assert.ok(doc.allocations.some((a) => a.label.includes("100 credits × ₹10") && a.amountLabel === "₹1,000.00"));
  assert.ok(doc.allocations.some((a) => a.label === "Cash / UPI top-up" && a.amountLabel === "₹2,000.00"));
});

test("Case 4: advance adjustment reconciles advance already taxed vs incremental tax when flag enabled", () => {
  const order = {
    id: "pay-case-4",
    userId: "user-1",
    purpose: "MEMBERSHIP",
    amountPaise: 200000,
    creditsToAdd: 180,
    cashToAddPaise: 0,
    gatewayOrderId: "ORD_CASE_4",
    metaJson: JSON.stringify({ billPaise: 300000, advancePaise: 100000, advanceOrderId: "ZF-ADV-000045" }),
    status: "FULFILLED",
    createdAt: SAMPLE_DATE,
    user: BASE_USER,
  };

  withEnv({ ZONOFIT_CREDIT_TAX_MODE: "ADVANCE_ADJUSTMENT" }, () => {
    const doc = buildMembershipInvoice(order, REGISTERED_GYM, JSON.parse(order.metaJson));
    assert.equal(doc.caseCode, "4");
    assert.equal(doc.linkedDocLabel, "Advance ZF-ADV-000045");
    assert.equal(doc.reconciliation.length, 3);
    assert.equal(doc.reconciliation[0].taxLabel, "₹47.62");
    assert.equal(doc.reconciliation[1].taxLabel, "₹95.24");
    assert.equal(doc.reconciliation[2].taxLabel, "₹142.86");
  });
});

test("Cases 6, 7, 8, 9, 10 and previewTaxCase('1'..'10') follow Mode B spec and valid <= 16-char series", () => {
  assert.equal(fyDocumentNumber("ZF", SAMPLE_DATE, 123), "ZF/2627/000123");
  assert.equal(fyDocumentNumber("ZFCN", SAMPLE_DATE, 7), "ZFCN/2627/000007");
  assert.equal(fyDocumentNumber("ZFPO", SAMPLE_DATE, 31), "ZFPO/2627/000031");

  withEnv({ ZONOFIT_CANCEL_FEE_TAX_MODE: "FOLLOW_PRINCIPAL_5" }, () => {
    const c5 = cancellationPreviewDocument({
      id: "can-5",
      createdAt: SAMPLE_DATE,
      creditsRetained: 2,
      description: "Cancelled >2h",
    });
    assert.equal(c5.caseCode, "6");
    assert.equal(c5.taxSummary.taxableLabel, "₹19.05");
    assert.equal(c5.taxSummary.totalTaxLabel, "₹0.95");
  });

  withEnv({ ZONOFIT_CANCEL_FEE_TAX_MODE: "INDEPENDENT_18" }, () => {
    const c18 = cancellationPreviewDocument({
      id: "can-18",
      createdAt: SAMPLE_DATE,
      creditsRetained: 2,
      description: "Cancelled >2h",
    });
    assert.equal(c18.taxSummary.taxableLabel, "₹16.95");
    assert.equal(c18.taxSummary.totalTaxLabel, "₹3.05");
  });

  const haircutDoc = haircutPreviewDocument({
    id: "adj-7",
    createdAt: SAMPLE_DATE,
    unusedPaise: 100000,
    haircutAppliedBefore: false,
  });
  assert.equal(haircutDoc.caseCode, "7");
  assert.equal(haircutDoc.totalLabel, "₹800.00");

  const cnDoc = creditNoteDocument({
    id: "cn-8",
    createdAt: SAMPLE_DATE,
    originalInvoiceNumber: "ZF/2627/000123",
    originalInvoiceDate: "01 Dec 2026",
    reason: "Service not delivered",
    originalGrossPaise: 300000,
    originalTaxablePaise: 285714,
    originalCgstPaise: 7143,
    originalSgstPaise: 7143,
    originalIgstPaise: 0,
    remainingCreditablePaise: 300000,
    creditGrossPaise: 300000,
  });
  assert.equal(cnDoc.caseCode, "8");
  assert.equal(cnDoc.title, "Credit Note");
  assert.equal(cnDoc.taxSummary.taxableLabel, "₹2,857.14");
  assert.equal(cnDoc.taxSummary.cgstLabel, "₹71.43");
  assert.equal(cnDoc.taxSummary.sgstLabel, "₹71.43");

  const regPayout = payoutStatementDocument({
    id: "po-9",
    amountPaise: 200000,
    visitCount: 25,
    payoutType: "ATTENDED_VISITS",
    description: null,
    status: "UNPAID",
    periodStart: SAMPLE_DATE,
    periodEnd: SAMPLE_DATE,
    payoutDate: null,
    createdAt: SAMPLE_DATE,
    gym: REGISTERED_GYM,
  });
  assert.equal(regPayout.caseCode, "9");
  assert.ok(regPayout.number.startsWith("ZFPO/2627/"));
  assert.equal(regPayout.taxSummary.taxableLabel, "₹1,904.76");
  assert.equal(regPayout.taxSummary.totalTaxLabel, "₹95.24");
  assert.ok(regPayout.allocations.some((a) => a.label.includes("Input tax credit") && a.amountLabel === "₹0.00"));

  const case10a = previewTaxCase("10A");
  assert.equal(case10a.placeOfSupply, "Maharashtra (27)");
  assert.equal(case10a.taxSummary.igstLabel, "₹142.86");
  assert.equal(case10a.taxSummary.cgstLabel, undefined);

  const case10b = previewTaxCase("10B");
  assert.equal(case10b.isB2B, true);
  assert.equal(case10b.recipientGstin, "08ABCDE1234F1Z0");

  for (const code of ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "10A", "10B"]) {
    const doc = previewTaxCase(code);
    assert.ok(doc, `Expected Mode B preview case ${code}`);
    const pdf = invoiceToPdf(doc);
    assert.equal(pdf.subarray(0, 8).toString("latin1"), "%PDF-1.4");
  }
});
