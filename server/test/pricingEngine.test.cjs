const test = require("node:test");
const assert = require("node:assert/strict");

const {
  computePlans,
  roundUpTo7Or9,
} = require("../dist/lib/pricingEngine.js");

test("computePlans matches Spec v3 worked example for M = 3000", () => {
  const res = computePlans(3000);
  assert.equal(res.payoutPerVisit, 80);
  const byTier = Object.fromEntries(res.plans.map((p) => [p.tier, p]));
  assert.equal(byTier.DAY.userPrice, 127);
  assert.equal(byTier.WEEKLY.userPrice, 287);
  assert.equal(byTier.MONTHLY.userPrice, 3000);
  assert.equal(byTier.THREE_MONTH.userPrice, 4957);
  assert.equal(byTier.SIX_MONTH.userPrice, 7987);
  assert.equal(byTier.DAY.primaryGymOnly, true);
  assert.equal(byTier.WEEKLY.primaryGymOnly, true);
  assert.equal(byTier.MONTHLY.primaryGymOnly, false);
  assert.equal(byTier.THREE_MONTH.mandatory, 30);
  assert.equal(byTier.THREE_MONTH.flexible, 24);
  assert.equal(byTier.SIX_MONTH.mandatory, 60);
  assert.equal(byTier.SIX_MONTH.flexible, 30);
});

test("computePlans matches Spec v3 worked example for M = 2200", () => {
  const res = computePlans(2200);
  assert.equal(res.payoutPerVisit, 58.67);
  const byTier = Object.fromEntries(res.plans.map((p) => [p.tier, p]));
  assert.equal(byTier.DAY.userPrice, 95.67);
  assert.equal(byTier.WEEKLY.userPrice, 213);
  assert.equal(byTier.MONTHLY.userPrice, 2200);
  assert.equal(byTier.THREE_MONTH.userPrice, 3635);
  assert.equal(byTier.SIX_MONTH.userPrice, 5887);
});

test("computePlans adjusts low-M plans to satisfy MIN_MARGIN_PER_VISIT = 5 instead of blocking", () => {
  const res = computePlans(1000);
  for (const plan of res.plans) {
    assert.ok(
      plan.perVisit >= res.floorPerVisit - 0.01,
      `${plan.tier} perVisit ${plan.perVisit} should be >= ${res.floorPerVisit}`
    );
  }
  const six = res.plans.find((p) => p.tier === "SIX_MONTH");
  assert.equal(six.floorAdjusted, true);
});

test("roundUpTo7Or9 handles both anchor modes and non-negative bounds", () => {
  assert.equal(roundUpTo7Or9(162, "nearest_7_or_9"), 167);
  assert.equal(roundUpTo7Or9(162, "always_9"), 169);
  assert.equal(roundUpTo7Or9(-5, "nearest_7_or_9"), 7);
});

test("computePlans throws INVALID_M for zero or negative M", () => {
  assert.throws(() => computePlans(0), /INVALID_M/);
  assert.throws(() => computePlans(-100), /INVALID_M/);
});
