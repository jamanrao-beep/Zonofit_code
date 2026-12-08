const test = require("node:test");
const assert = require("node:assert/strict");

const {
  buildGeneralCashTaxInvoice,
  buildMembershipInvoice,
  creditNoteDocument,
  paymentDocument,
  previewTaxCase,
} = require("../dist/lib/invoices.js");
const { caGst5Breakdown, paiseToInrWords } = require("../dist/lib/gst.js");
const { fyDocumentNumber, invoiceToPdf } = require("../dist/lib/invoicePdf.js");

const SAMPLE_DATE = new Date("2026-12-07T06:00:00.000Z");

const BASE_USER = {
  name: "Aman",
  phone: "6305829190",
  email: "aman@example.com",
  address: null,
  city: "Udaipur",
  state: "Rajasthan",
};

const SAMPLE_GYM = {
  id: "gym-1",
  name: "FitZone Gym",
  area: "Udaipur",
  address: "Udaipur, Rajasthan",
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

test("CA Bill Build Sheet formula: exact integer paise CGST + SGST split (always CGST+SGST, no IGST)", () => {
  const s3000 = caGst5Breakdown(300000);
  assert.deepEqual(
    { t: s3000.taxablePaise, c: s3000.cgstPaise, s: s3000.sgstPaise, g: s3000.taxPaise, i: s3000.igstPaise },
    { t: 285714, c: 7143, s: 7143, g: 14286, i: 0 }
  );

  const s2200 = caGst5Breakdown(220000);
  assert.deepEqual(
    { t: s2200.taxablePaise, c: s2200.cgstPaise, s: s2200.sgstPaise, g: s2200.taxPaise, i: s2200.igstPaise },
    { t: 209524, c: 5238, s: 5238, g: 10476, i: 0 }
  );

  const s20 = caGst5Breakdown(2000);
  assert.deepEqual(
    { t: s20.taxablePaise, c: s20.cgstPaise, s: s20.sgstPaise, g: s20.taxPaise, i: s20.igstPaise },
    { t: 1905, c: 48, s: 47, g: 95, i: 0 }
  );

  const s1500 = caGst5Breakdown(150000);
  assert.deepEqual(
    { t: s1500.taxablePaise, c: s1500.cgstPaise, s: s1500.sgstPaise, g: s1500.taxPaise, i: s1500.igstPaise },
    { t: 142857, c: 3572, s: 3571, g: 7143, i: 0 }
  );
});

test("Amount in words formats Indian Rupees accurately", () => {
  assert.equal(paiseToInrWords(300000), "Rupees Three Thousand Only");
  assert.equal(paiseToInrWords(220000), "Rupees Two Thousand Two Hundred Only");
  assert.equal(paiseToInrWords(2000), "Rupees Twenty Only");
  assert.equal(paiseToInrWords(150000), "Rupees One Thousand Five Hundred Only");
  assert.equal(paiseToInrWords(1905), "Rupees Nineteen and Five Paise Only");
});

test("Situation 1 (New membership): uses Saransh Pandya / FLEX LIFESTYLE VENTURES & placeholder env vars when unset", () => {
  const order = {
    id: "pay-new-1",
    userId: "user-1",
    purpose: "MEMBERSHIP",
    amountPaise: 50000, // ₹500 gym plan (not pre-fed 3000)
    creditsToAdd: 30,
    cashToAddPaise: 0,
    gatewayOrderId: "ORD_NEW_500",
    metaJson: JSON.stringify({ billPaise: 50000, creditsToGrant: 30 }),
    status: "FULFILLED",
    createdAt: SAMPLE_DATE,
    user: BASE_USER,
  };

  withEnv(
    {
      ZONOFIT_GSTIN: undefined,
      ZONOFIT_BUSINESS_ADDRESS: undefined,
      ZONOFIT_AUTHORISED_SIGNATORY: undefined,
      ZONOFIT_SUPPORT_CONTACT: undefined,
    },
    () => {
      const doc = paymentDocument(order, SAMPLE_GYM, { docNumber: "ZF/26-27/000001" });
      assert.ok(doc);
      assert.equal(doc.number, "ZF/26-27/000001");
      assert.equal(doc.title, "Tax Invoice");
      assert.equal(doc.situation, "NEW_MEMBERSHIP");
      assert.equal(doc.fromName, "Saransh Pandya (Proprietor)");
      assert.ok(doc.fromLines.includes("Trade name: FLEX LIFESTYLE VENTURES (ZonoFit)"));
      assert.ok(doc.fromLines.includes("GSTIN: 08ITKPP7299M1ZB"));
      assert.ok(
        doc.fromLines.includes(
          "Address: 1, Garhi Pratapur Banswara Road, Near Sugauri Lehnga and Beauty Hub, Shatri Colony, Partapur, Banswara, Rajasthan - 327022"
        )
      );
      assert.ok(doc.fromLines.includes("State: Rajasthan (code 08)"));
      assert.equal(doc.placeOfSupply, "Rajasthan (08)");
      assert.equal(doc.items[0].sac, "999723");
      assert.equal(doc.items[0].priceInclLabel, "₹500.00");
      assert.equal(doc.items[0].creditAdjLabel, "₹0.00");
      assert.equal(doc.items[0].payableLabel, "₹500.00");
      assert.equal(doc.taxSummary.taxableLabel, "₹476.19");
      assert.equal(doc.taxSummary.cgstLabel, "₹11.91");
      assert.equal(doc.taxSummary.sgstLabel, "₹11.90");
      assert.equal(doc.taxSummary.totalTaxLabel, "₹23.81");
      assert.equal(doc.totalLabel, "₹500.00");
      assert.equal(doc.renewalCreditBox, undefined);
      assert.ok(doc.bottomBanner.includes("Credits issued: ₹300.00 (30 credits)"));
      assert.ok(!JSON.stringify(doc).toLowerCase().includes("payout"));
      assert.equal(doc.footerRight[1], "Authorised signatory: Saransh Pandya");
    }
  );
});

test("Situation 2 (Renewal): 20% expiry deduction shown info-only, GST charged strictly on new cash paid", () => {
  const order = {
    id: "pay-renew-1",
    userId: "user-1",
    purpose: "MEMBERSHIP",
    amountPaise: 220000,
    creditsToAdd: 180,
    cashToAddPaise: 0,
    gatewayOrderId: "ORD_REN_2200",
    metaJson: JSON.stringify({
      billPaise: 300000,
      redeemCredits: 100,
      creditDiscountPaise: 80000,
      leftoverAtExpiryPaise: 100000,
      expiryDeductionPaise: 20000,
      isRenewal: true,
      cycleNumber: 2,
      creditsToGrant: 180,
    }),
    status: "FULFILLED",
    createdAt: SAMPLE_DATE,
    user: BASE_USER,
  };

  const doc = buildMembershipInvoice(order, SAMPLE_GYM, JSON.parse(order.metaJson), {
    docNumber: "ZF/26-27/000002",
    previousInvoiceNumber: "ZF/26-27/000001",
  });
  assert.ok(doc);
  assert.equal(doc.situation, "RENEWAL_MEMBERSHIP");
  assert.equal(doc.items[0].priceInclLabel, "₹3,000.00");
  assert.equal(doc.items[0].creditAdjLabel, "-₹800.00");
  assert.equal(doc.items[0].payableLabel, "₹2,200.00");
  assert.equal(doc.taxSectionHeading, "TAX DETAILS (GST CHARGED ONLY ON ₹2,200.00 PAID NOW)");
  assert.equal(doc.taxSummary.taxableLabel, "₹2,095.24");
  assert.equal(doc.taxSummary.cgstLabel, "₹52.38");
  assert.equal(doc.taxSummary.sgstLabel, "₹52.38");
  assert.equal(doc.taxSummary.totalTaxLabel, "₹104.76");
  assert.equal(doc.totalLabel, "₹2,200.00");
  assert.equal(doc.amountInWords, "Rupees Two Thousand Two Hundred Only");
  assert.ok(doc.bottomBanner.includes("Membership value: ₹3,000.00 (₹800.00 previous credit + ₹2,200.00 paid now)"));
  assert.equal(doc.renewalCreditBox.previousInvoiceLabel, "Previous invoice ZF/26-27/000001 · leftover at expiry");
  assert.equal(doc.renewalCreditBox.leftoverLabel, "₹1,000.00");
  assert.equal(doc.renewalCreditBox.deductionLabel, "-₹200.00");
  assert.equal(doc.renewalCreditBox.carriedForwardLabel, "₹800.00");
});

test("₹0 bill when credit/waiver covers full price NEVER issues a bill", () => {
  const zeroOrder = {
    id: "pay-zero-1",
    userId: "user-1",
    purpose: "MEMBERSHIP",
    amountPaise: 0,
    creditsToAdd: 30,
    cashToAddPaise: 0,
    gatewayOrderId: "ORD_ZERO",
    metaJson: JSON.stringify({ billPaise: 50000, creditDiscountPaise: 50000 }),
    status: "FULFILLED",
    createdAt: SAMPLE_DATE,
    user: BASE_USER,
  };
  assert.equal(paymentDocument(zeroOrder, SAMPLE_GYM), null);
});

test("₹20 cancellation paid in cash creates a Tax Invoice (19.05 + 0.48 + 0.47 = 20.00)", () => {
  const cancelOrder = {
    id: "pay-can-20",
    userId: "user-1",
    purpose: "CANCELLATION_FEE",
    amountPaise: 2000,
    creditsToAdd: 0,
    cashToAddPaise: 0,
    gatewayOrderId: "ORD_CAN_20",
    metaJson: JSON.stringify({ gymName: "FitZone Gym", bookingId: "bk-1" }),
    status: "FULFILLED",
    createdAt: SAMPLE_DATE,
    user: BASE_USER,
  };
  const doc = buildGeneralCashTaxInvoice(cancelOrder, JSON.parse(cancelOrder.metaJson), {
    docNumber: "ZF/26-27/000003",
  });
  assert.ok(doc);
  assert.equal(doc.situation, "CANCELLATION_FEE");
  assert.equal(doc.taxSummary.taxableLabel, "₹19.05");
  assert.equal(doc.taxSummary.cgstLabel, "₹0.48");
  assert.equal(doc.taxSummary.sgstLabel, "₹0.47");
  assert.equal(doc.taxSummary.totalTaxLabel, "₹0.95");
  assert.equal(doc.totalLabel, "₹20.00");
});

test("Credit note uses ZF/CN/YY-YY/0001 and reverses taxable + CGST + SGST evenly", () => {
  const cn = creditNoteDocument({
    id: "cn-1",
    createdAt: SAMPLE_DATE,
    number: fyDocumentNumber("ZFCN", SAMPLE_DATE, 1),
    originalInvoiceNumber: "ZF/26-27/000002",
    originalInvoiceDate: "07-12-2026 (IST)",
    reason: "Membership cancelled",
    originalGrossPaise: 220000,
    originalTaxablePaise: 209524,
    originalCgstPaise: 5238,
    originalSgstPaise: 5238,
    originalIgstPaise: 0,
    remainingCreditablePaise: 220000,
    creditGrossPaise: 220000,
    gymName: "FitZone Gym",
    gymCity: "Udaipur",
    userName: "Aman",
  });
  assert.equal(cn.number, "ZF/CN/26-27/0001");
  assert.equal(cn.documentType, "CREDIT_NOTE");
  assert.equal(cn.taxSummary.taxableLabel, "₹2,095.24");
  assert.equal(cn.taxSummary.cgstLabel, "₹52.38");
  assert.equal(cn.taxSummary.sgstLabel, "₹52.38");
  const pdf = invoiceToPdf(cn);
  assert.equal(pdf.subarray(0, 8).toString("latin1"), "%PDF-1.4");
});

test("previewTaxCase does not hardcode or pre-feed 3000 without explicit pricePaise", () => {
  assert.equal(previewTaxCase("1"), null);
  assert.equal(previewTaxCase("2"), null);
  const custom = previewTaxCase("1", { pricePaise: 120000 });
  assert.ok(custom);
  assert.equal(custom.totalLabel, "₹1,200.00");
});
