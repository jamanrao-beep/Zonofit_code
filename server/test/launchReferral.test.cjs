const test = require("node:test");
const assert = require("node:assert/strict");

test("challenge rewards map to the stored percent", () => {
  const { rewardPercentTenths, percentFromTenths } = require("../dist/lib/launchReferral.js");
  assert.equal(rewardPercentTenths("1% OFF"), 10);
  assert.equal(rewardPercentTenths("2% OFF"), 20);
  assert.equal(rewardPercentTenths("4% OFF"), 40);
  assert.equal(rewardPercentTenths("8% OFF"), 80);
  assert.equal(rewardPercentTenths("12.5% OFF"), 125);
  assert.equal(rewardPercentTenths("16% OFF"), 160);
  assert.equal(percentFromTenths(125), 12.5);
  assert.equal(percentFromTenths(40), 4);
  assert.equal(rewardPercentTenths("32% OFF"), null);
  assert.equal(rewardPercentTenths("1 month free"), null);
  assert.equal(rewardPercentTenths(""), null);
});

test("launch percents come off the original membership bill once", () => {
  const { percentTenthsOfPaise, launchDiscountForUse } = require("../dist/lib/launchReferral.js");
  const billPaise = 300000;
  assert.equal(percentTenthsOfPaise(billPaise, 125), 37500);
  assert.equal(percentTenthsOfPaise(billPaise, 160), 48000);
  assert.equal(percentTenthsOfPaise(billPaise, 10), 3000);
  assert.equal(percentTenthsOfPaise(billPaise, 320), 0);
  const launch = launchDiscountForUse({ percentTenths: 125, redeemed: false }, billPaise);
  const creator = Math.floor((billPaise * 10) / 100);
  assert.equal(launch, 37500);
  assert.equal(billPaise - launch - creator, 232500);
  assert.equal(launchDiscountForUse({ percentTenths: 125, redeemed: true }, billPaise), 0);
  assert.equal(launchDiscountForUse(null, billPaise), 0);
});

test("launch paise stay out of the creator commission check", () => {
  const { creatorLedgerAmounts } = require("../dist/lib/creatorCodes.js");
  const billPaise = 300000;
  const creatorDiscount = 30000;
  const launchDiscount = 37500;
  const chargedPaise = billPaise - creatorDiscount - launchDiscount;
  const recorded = creatorLedgerAmounts({
    billPaise,
    discountPaise: creatorDiscount,
    commissionPaise: 15000,
    discountPercent: 10,
    commissionPercent: 5,
    chargedPaise,
  });
  assert.ok(recorded);
  assert.equal(recorded.chargedPaise, 232500);
  assert.equal(recorded.commissionPaise, 15000);
  assert.equal(creatorLedgerAmounts({
    billPaise,
    discountPaise: creatorDiscount + launchDiscount,
    commissionPaise: 15000,
    discountPercent: 10,
    commissionPercent: 5,
    chargedPaise,
  }), null);
});
