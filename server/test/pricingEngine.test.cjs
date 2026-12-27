const test = require("node:test");
const assert = require("node:assert/strict");

const {
  computePlans,
  computeReceiptBreakdown,
  computeInclusiveEndDate,
  inferPlanTierFromMembership,
  isTrialPlanTier,
  normalizePlanTier,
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

test("computeReceiptBreakdown matches ZonoFit receipt HTML exactly for M = 3000", () => {
  const plans = Object.fromEntries(computePlans(3000).plans.map((p) => [p.tier, p]));

  const day = computeReceiptBreakdown("DAY", plans.DAY.userPricePaise);
  assert.equal(day.amountPaise, 12700);
  assert.equal(day.totalVisits, 1);
  assert.equal(day.mandatoryVisits, 1);
  assert.equal(day.flexibleVisits, 0);
  assert.equal(day.creditsToGrant, 0);
  assert.equal(day.durationMonths, 0);
  assert.equal(day.validityDays, 1);
  assert.equal(day.isTrialPass, true);
  assert.equal(day.upfrontPayoutVisits, 1);
  assert.equal(day.mandatoryAllocationPaise + day.flexiblePaise, day.amountPaise);

  const week = computeReceiptBreakdown("WEEKLY", plans.WEEKLY.userPricePaise);
  assert.equal(week.amountPaise, 28700);
  assert.equal(week.totalVisits, 3);
  assert.equal(week.mandatoryVisits, 3);
  assert.equal(week.flexibleVisits, 0);
  assert.equal(week.creditsToGrant, 0);
  assert.equal(week.durationMonths, 0);
  assert.equal(week.validityDays, 7);
  assert.equal(week.isTrialPass, true);
  assert.equal(week.upfrontPayoutVisits, 3);
  assert.equal(week.mandatoryAllocationPaise + week.flexiblePaise, week.amountPaise);

  const m1 = computeReceiptBreakdown("MONTHLY", plans.MONTHLY.userPricePaise);
  assert.equal(m1.amountPaise, 300000);
  assert.equal(m1.totalVisits, 25);
  assert.equal(m1.mandatoryVisits, 10);
  assert.equal(m1.flexibleVisits, 15);
  assert.equal(m1.perVisitPaise, 12000);
  assert.equal(m1.flexiblePaise, 180000);
  assert.equal(m1.mandatoryAllocationPaise, 120000);
  assert.equal(m1.creditsToGrant, 180);
  assert.equal(m1.durationMonths, 1);
  assert.equal(m1.upfrontPayoutVisits, 10);
  assert.equal(m1.mandatoryAllocationPaise + m1.flexiblePaise, m1.amountPaise);

  const m3 = computeReceiptBreakdown("THREE_MONTH", plans.THREE_MONTH.userPricePaise);
  assert.equal(m3.amountPaise, 495700);
  assert.equal(m3.totalVisits, 54);
  assert.equal(m3.mandatoryVisits, 30);
  assert.equal(m3.flexibleVisits, 24);
  assert.equal(m3.perVisitPaise, Math.round(495700 / 54)); // 9180 paise
  assert.equal(m3.flexiblePaise, m3.perVisitPaise * 24); // 220320 paise = ₹2,203.20
  assert.equal(m3.mandatoryAllocationPaise, 495700 - m3.flexiblePaise);
  assert.equal(m3.creditsToGrant, 220); // floor(220320 / 1000), never over-issues
  assert.equal(m3.durationMonths, 3);
  assert.equal(m3.upfrontPayoutVisits, 10); // Month 1 only, never 30 upfront

  const m6 = computeReceiptBreakdown("SIX_MONTH", plans.SIX_MONTH.userPricePaise);
  assert.equal(m6.amountPaise, 798700);
  assert.equal(m6.totalVisits, 90);
  assert.equal(m6.mandatoryVisits, 60);
  assert.equal(m6.flexibleVisits, 30);
  assert.equal(m6.perVisitPaise, Math.round(798700 / 90)); // 8874 paise
  assert.equal(m6.flexiblePaise, m6.perVisitPaise * 30); // 266220 paise = ₹2,662.20
  assert.equal(m6.mandatoryAllocationPaise, 798700 - m6.flexiblePaise);
  assert.equal(m6.creditsToGrant, 266); // floor(266220 / 1000), never over-issues
  assert.equal(m6.durationMonths, 6);
  assert.equal(m6.upfrontPayoutVisits, 10); // Month 1 only, never 60 upfront
});

test("computeReceiptBreakdown matches Dolphin Health Club M = 1800 across all 5 tiers", () => {
  const plans = Object.fromEntries(computePlans(1800).plans.map((p) => [p.tier, p]));
  assert.equal(plans.DAY.userPrice, 75);
  assert.equal(plans.WEEKLY.userPrice, 171);
  assert.equal(plans.MONTHLY.userPrice, 1800);
  assert.equal(plans.THREE_MONTH.userPrice, 2971);
  assert.equal(plans.SIX_MONTH.userPrice, 4807);

  for (const tier of ["DAY", "WEEKLY", "MONTHLY", "THREE_MONTH", "SIX_MONTH"]) {
    const b = computeReceiptBreakdown(tier, plans[tier].userPricePaise);
    assert.equal(b.mandatoryAllocationPaise + b.flexiblePaise, b.amountPaise);
    assert.ok(b.creditsToGrant * 1000 <= b.flexiblePaise, `${tier} must never over-issue credits`);
  }
});

test("computeInclusiveEndDate matches receipt HTML calendar logic in IST", () => {
  const start = new Date("2026-01-31T10:00:00+05:30");
  // Day pass: same day end
  assert.equal(computeInclusiveEndDate(start, 0, 1).toISOString(), new Date("2026-01-31T23:59:59.999+05:30").toISOString());
  // Weekly pass: 7 inclusive days -> Feb 6
  assert.equal(computeInclusiveEndDate(start, 0, 7).toISOString(), new Date("2026-02-06T23:59:59.999+05:30").toISOString());
  // 1-Month from Jan 31: Feb has 28 days in 2026 -> clamp to Feb 28
  assert.equal(computeInclusiveEndDate(start, 1, 30).toISOString(), new Date("2026-02-28T23:59:59.999+05:30").toISOString());
  // 3-Month from Jan 15 -> Apr 14
  const jan15 = new Date("2026-01-15T10:00:00+05:30");
  assert.equal(computeInclusiveEndDate(jan15, 3, 90).toISOString(), new Date("2026-04-14T23:59:59.999+05:30").toISOString());
  // 6-Month from Jan 15 -> Jul 14
  assert.equal(computeInclusiveEndDate(jan15, 6, 180).toISOString(), new Date("2026-07-14T23:59:59.999+05:30").toISOString());
  // 1-Month from Feb 1 -> Feb 28
  const feb1 = new Date("2026-02-01T10:00:00+05:30");
  assert.equal(computeInclusiveEndDate(feb1, 1, 30).toISOString(), new Date("2026-02-28T23:59:59.999+05:30").toISOString());
});

test("normalizePlanTier, isTrialPlanTier, and inferPlanTierFromMembership cover all tiers", () => {
  assert.equal(normalizePlanTier("DAY_PASS"), "DAY");
  assert.equal(normalizePlanTier("day"), "DAY");
  assert.equal(normalizePlanTier("WEEKLY_PASS"), "WEEKLY");
  assert.equal(normalizePlanTier("3m"), "THREE_MONTH");
  assert.equal(normalizePlanTier("SIX_MONTH"), "SIX_MONTH");
  assert.equal(normalizePlanTier(undefined), "MONTHLY");
  assert.equal(isTrialPlanTier("DAY"), true);
  assert.equal(isTrialPlanTier("WEEKLY"), true);
  assert.equal(isTrialPlanTier("MONTHLY"), false);
  assert.equal(inferPlanTierFromMembership({ mandatoryVisits: 1 }), "DAY");
  assert.equal(inferPlanTierFromMembership({ mandatoryVisits: 3 }), "WEEKLY");
  assert.equal(inferPlanTierFromMembership({ mandatoryVisits: 10 }), "MONTHLY");
  assert.equal(inferPlanTierFromMembership({ mandatoryVisits: 30 }), "THREE_MONTH");
  assert.equal(inferPlanTierFromMembership({ mandatoryVisits: 60 }), "SIX_MONTH");
});
