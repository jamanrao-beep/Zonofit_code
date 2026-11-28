const test = require("node:test");
const assert = require("node:assert/strict");

const {
  normalizeCreatorCode,
  creatorCodeAliases,
  defaultCreatorCode,
  percentOfPaise,
  creatorLedgerAmounts,
} = require("../dist/lib/creatorCodes.js");

test("AMAN10 and AMAN10% are the same creator code", () => {
  assert.equal(normalizeCreatorCode(" aman10 "), "AMAN10%");
  assert.equal(normalizeCreatorCode("AMAN10%"), "AMAN10%");
  assert.deepEqual(creatorCodeAliases("aman10"), ["AMAN10%", "AMAN10"]);
});

test("a creator name becomes a 10% code", () => {
  assert.equal(defaultCreatorCode("Saransh"), "SARANSH10%");
  assert.equal(defaultCreatorCode("Aman Rao"), "AMAN10%");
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
