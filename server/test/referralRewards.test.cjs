const test = require("node:test");
const assert = require("node:assert/strict");

test("referral progress tracks uncapped referrals and 5-credit earnings without free months", () => {
  const {
    friendQualifies,
    waiverPaise,
    referralProgressView,
    REFERRAL_FREE_MONTH_ENABLED,
    REFERRAL_VISIT_CREDITS,
  } = require("../dist/lib/referralRewards.js");

  assert.equal(REFERRAL_FREE_MONTH_ENABLED, false);
  assert.equal(REFERRAL_VISIT_CREDITS, 5);

  assert.equal(friendQualifies(3000, 3000), true);
  assert.equal(friendQualifies(3001, 3000), true);
  assert.equal(friendQualifies(2999, 3000), false);
  assert.equal(friendQualifies(0, 3000), false);
  assert.equal(friendQualifies(3000, 0), false);

  assert.equal(waiverPaise(2500, 250000), 250000);
  assert.equal(waiverPaise(2500, 400000), 250000);
  assert.equal(waiverPaise(0, 250000), 0);
  assert.equal(waiverPaise(2500, 0), 0);
  assert.equal(waiverPaise(1.5, 250000), 0);

  const empty = referralProgressView({
    totalReferrals: 0,
    creditsGranted: 0,
  });
  assert.equal(empty.totalReferrals, 0);
  assert.equal(empty.joined, 0);
  assert.equal(empty.toUnlock, 0);
  assert.equal(empty.creditsEarned, 0);
  assert.equal(empty.earningsINR, 0);
  assert.equal(empty.monthReady, false);
  assert.equal(empty.freeMonthEnabled, false);

  const seven = referralProgressView({
    totalReferrals: 7,
    openMonths: 1,
    redeemedMonths: 0,
    creditsGranted: 35,
    openWorthRupees: 2500,
    gymMonthlyRupees: 3000,
  });
  assert.equal(seven.totalReferrals, 7);
  assert.equal(seven.joined, 7);
  assert.equal(seven.toUnlock, 0);
  assert.equal(seven.creditsEarned, 35);
  assert.equal(seven.earningsINR, 350);
  assert.equal(seven.worthRupees, 350);
  assert.equal(seven.monthReady, false);
  assert.equal(seven.nextCycleStarted, false);
  assert.equal(seven.freeMonthEnabled, false);

  const fallbackQualified = referralProgressView({
    qualified: 12,
    creditsGranted: 60,
  });
  assert.equal(fallbackQualified.totalReferrals, 12);
  assert.equal(fallbackQualified.creditsEarned, 60);
  assert.equal(fallbackQualified.earningsINR, 600);
});
