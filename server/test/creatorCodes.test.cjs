const test = require("node:test");
const assert = require("node:assert/strict");

const {
  normalizeCreatorCode,
  creatorCodeAliases,
  defaultCreatorCode,
  parseCreatorPercent,
  percentOfPaise,
  creatorLedgerAmounts,
  parseExpiresAt,
  isRowExpired,
  presentCreatorAdminRow,
  normalizeAllowedPlanTypes,
  isCreatorCodeAllowedForPlan,
} = require("../dist/lib/creatorCodes.js");

test("AMAN10 and AMAN10% are the same creator code", () => {
  assert.equal(normalizeCreatorCode(" aman10 "), "AMAN10%");
  assert.equal(normalizeCreatorCode("AMAN10%"), "AMAN10%");
  assert.deepEqual(creatorCodeAliases("aman10"), ["AMAN10%", "AMAN10"]);
});

test("a creator name becomes a custom-discount code and validates whole percentages", () => {
  assert.equal(defaultCreatorCode("Saransh"), "SARANSH10%");
  assert.equal(defaultCreatorCode("Saransh", 15), "SARANSH15%");
  assert.equal(defaultCreatorCode("Aman Rao"), "AMAN10%");
  assert.equal(parseCreatorPercent(undefined, 10, "Discount"), 10);
  assert.equal(parseCreatorPercent("15", 10, "Discount", 95), 15);
  assert.equal(parseCreatorPercent(0, 5, "Commission"), 0);
  assert.throws(() => parseCreatorPercent(96, 10, "Discount", 95));
  assert.throws(() => parseCreatorPercent(12.5, 5, "Commission"));
  assert.throws(() => parseCreatorPercent(-1, 5, "Commission"));
});

test("discount and commission use the original bill", () => {
  assert.equal(percentOfPaise(300000, 10), 30000);
  assert.equal(percentOfPaise(300000, 5), 15000);
  assert.equal(percentOfPaise(1001, 10), 100);
});

test("commission is stored only when the paid amount matches the discounted bill", () => {
  const earned = creatorLedgerAmounts({
    billPaise: 300000,
    discountPaise: 30000,
    commissionPaise: 15000,
    discountPercent: 10,
    commissionPercent: 5,
    chargedPaise: 270000,
  });
  assert.equal(earned.commissionPaise, 15000);

  const partialWaiver = creatorLedgerAmounts({
    billPaise: 300000,
    discountPaise: 30000,
    commissionPaise: 15000,
    discountPercent: 10,
    commissionPercent: 5,
    chargedPaise: 100000,
  });
  assert.equal(partialWaiver.chargedPaise, 100000);

  assert.equal(
    creatorLedgerAmounts({
      billPaise: 300000,
      discountPaise: 30000,
      commissionPaise: 99999,
      discountPercent: 10,
      commissionPercent: 5,
      chargedPaise: 270000,
    }),
    null
  );
  assert.equal(
    creatorLedgerAmounts({
      billPaise: 300000,
      discountPaise: 30000,
      commissionPaise: 15000,
      discountPercent: 10,
      commissionPercent: 5,
      chargedPaise: 0,
    }),
    null
  );
  assert.equal(
    creatorLedgerAmounts({
      billPaise: 300000,
      discountPaise: 30000,
      commissionPaise: 15000,
      discountPercent: 10,
      commissionPercent: 5,
      chargedPaise: 300000,
    }),
    null
  );
});

test("creator code expiry validates validDays and detects past expiry dates", () => {
  assert.equal(isRowExpired(null), false);
  assert.equal(isRowExpired(new Date(Date.now() + 60_000)), false);
  assert.equal(isRowExpired(new Date(Date.now() - 60_000)), true);

  assert.equal(parseExpiresAt({}), undefined);
  assert.equal(parseExpiresAt({ validDays: 0 }), null);
  assert.equal(parseExpiresAt({ expiresAt: null }), null);

  const sevenDays = parseExpiresAt({ validDays: 7 });
  assert.ok(sevenDays instanceof Date);
  assert.ok(sevenDays.getTime() > Date.now() + 6 * 24 * 60 * 60 * 1000);

  assert.throws(() => parseExpiresAt({ validDays: -1 }));
  assert.throws(() => parseExpiresAt({ validDays: 1.5 }));
  assert.throws(() => parseExpiresAt({ expiresAt: "not-a-date" }));
});

test("admin creator rows stay JSON-safe when percents come back as strings and uses are missing", () => {
  const row = presentCreatorAdminRow(
    {
      id: "c1",
      code: "AMAN10%",
      creatorName: "Aman",
      city: "Udaipur",
      discountPercent: "10",
      commissionPercent: "5",
      isActive: 1,
      expiresAt: null,
    },
    [
      {
        id: "u1",
        codeId: "c1",
        billPaise: 150000,
        discountPaise: 15000,
        chargedPaise: 135000,
        commissionPaise: 7500,
        status: "EARNED",
        createdAt: new Date("2026-12-01T10:00:00.000Z"),
        memberName: "Riya",
        memberPhone: "9876543210",
      },
    ],
    0
  );
  assert.equal(row.discountPercent, 10);
  assert.equal(row.commissionPercent, 5);
  assert.equal(row.paidUses, 1);
  assert.equal(row.commissionPaise, 7500);
  assert.equal(row.uses.length, 1);
  assert.equal(row.uses[0].memberName, "Riya");
  JSON.stringify(row);
});

test("creator code plan scoping defaults to Monthly and blocks other plans", () => {
  assert.equal(normalizeAllowedPlanTypes(undefined), "MONTHLY");
  assert.equal(normalizeAllowedPlanTypes("monthly, three_month"), "MONTHLY,THREE_MONTH");
  assert.equal(isCreatorCodeAllowedForPlan("ALL", "SIX_MONTH"), true);
  assert.equal(isCreatorCodeAllowedForPlan("MONTHLY", "MONTHLY"), true);
  assert.equal(isCreatorCodeAllowedForPlan("MONTHLY", "DAY"), false);
  assert.equal(isCreatorCodeAllowedForPlan("MONTHLY", "WEEKLY"), false);
  assert.equal(isCreatorCodeAllowedForPlan("MONTHLY", "THREE_MONTH"), false);
  assert.equal(isCreatorCodeAllowedForPlan("MONTHLY", "SIX_MONTH"), false);
});
