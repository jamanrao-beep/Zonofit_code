const test = require("node:test");
const assert = require("node:assert/strict");

const {
  mandatoryVisitTotal,
  bookPrimaryVisit,
  restorePrimaryVisit,
  creditCancelRefund,
  isPrimaryVisitBooking,
  completedFromRemaining,
  resolveRequestedGymKey,
} = require("../dist/lib/visitMath.js");
const { inferStateFromCity } = require("../dist/lib/invoices.js");
const { visitPayoutInr } = require("../dist/lib/gymCommercial.js");
const { cycleMembershipAllocation } = require("../dist/services/membershipActivate.js");

test("plan size is the stored total, otherwise 10 then 15", () => {
  assert.equal(mandatoryVisitTotal(10, 1), 10);
  assert.equal(mandatoryVisitTotal(0, 4), 10);
  assert.equal(mandatoryVisitTotal(0, 5), 15);
  assert.equal(mandatoryVisitTotal(12, 9), 12);
});

test("booking a compulsory visit deducts one and raises completed", () => {
  const first = bookPrimaryVisit(10, 10, 1);
  assert.deepEqual(first, { total: 10, nextRemaining: 9, completed: 1 });
  const last = bookPrimaryVisit(1, 10, 1);
  assert.deepEqual(last, { total: 10, nextRemaining: 0, completed: 10 });
  const none = bookPrimaryVisit(0, 10, 1);
  assert.equal(none.nextRemaining, 0);
  assert.equal(none.completed, 10);
});

test("cancel restores one visit and never goes above the plan or below zero", () => {
  const restored = restorePrimaryVisit(9, 10, 1);
  assert.deepEqual(restored, { total: 10, nextRemaining: 10, completed: 0 });
  const capped = restorePrimaryVisit(10, 10, 1);
  assert.equal(capped.nextRemaining, 10);
  assert.equal(capped.completed, 0);
  const fromZero = restorePrimaryVisit(0, 15, 6);
  assert.equal(fromZero.nextRemaining, 1);
  assert.equal(fromZero.completed, 14);
});

test("credit cancel refund is the amount paid minus 2 and never negative", () => {
  assert.equal(creditCancelRefund(20), 18);
  assert.equal(creditCancelRefund(2), 0);
  assert.equal(creditCancelRefund(1), 0);
  assert.equal(creditCancelRefund(0), 0);
  assert.equal(creditCancelRefund(-5), 0);
});

test("only a plan-visit ledger row counts as a compulsory booking", () => {
  assert.equal(isPrimaryVisitBooking(0, "Primary Gym Visit booked at Iron"), true);
  assert.equal(isPrimaryVisitBooking(0, "Plan visit booked at Iron (Cost: 0 credits). Remaining: 9"), true);
  assert.equal(isPrimaryVisitBooking(0, "Visit booked at Iron on 5 Dec"), false);
  assert.equal(isPrimaryVisitBooking(8, "Primary Gym Visit booked at Iron"), false);
  assert.equal(isPrimaryVisitBooking(0, null), true);
});

test("completed stays inside the plan", () => {
  assert.equal(completedFromRemaining(12, 10, 1), 0);
  assert.equal(completedFromRemaining(-3, 10, 1), 10);
  assert.equal(completedFromRemaining(4, 10, 1), 6);
});

test("booking gym resolution never silently picks an unrelated gym", () => {
  assert.equal(resolveRequestedGymKey("gym-123", "primary-999"), "gym-123");
  assert.equal(resolveRequestedGymKey("primary_gym_default", "primary-999"), "primary-999");
  assert.equal(resolveRequestedGymKey("gym-being-fit", "primary-999"), "primary-999");
  assert.equal(resolveRequestedGymKey("primary_gym_default", null), null);
  assert.equal(resolveRequestedGymKey("", "primary-999"), null);
});

test("city state inference maps Udaipur to Rajasthan and Mumbai to Maharashtra", () => {
  assert.equal(inferStateFromCity("Udaipur"), "Rajasthan");
  assert.equal(inferStateFromCity("Mumbai"), "Maharashtra");
  assert.equal(inferStateFromCity(""), "Rajasthan");
});

test("visitPayoutInr uses the stored monthly price and does not invent one", () => {
  assert.equal(visitPayoutInr({ monthlyPrice: 0, creditCost: 0, payoutCommissionRate: 20 }), 0);
  assert.equal(Math.round(visitPayoutInr({ monthlyPrice: 500, payoutCommissionRate: 20 }) * 100) / 100, 13.33);
  assert.equal(visitPayoutInr({ monthlyPrice: null, creditCost: 0 }), 0);
  assert.equal(visitPayoutInr({}), 0);
});

test("cycleMembershipAllocation matches frontend breakdown rounding across cycles and edge prices", () => {
  assert.deepEqual(cycleMembershipAllocation(500, 1), {
    initialVisits: 10,
    perVisitCost: 20,
    mandatoryAllocation: 200,
    remainingCreditsToAdd: 30,
  });
  assert.deepEqual(cycleMembershipAllocation(990, 5), {
    initialVisits: 15,
    perVisitCost: 39.6,
    mandatoryAllocation: 594,
    remainingCreditsToAdd: 40,
  });
  assert.deepEqual(cycleMembershipAllocation(790, 5), {
    initialVisits: 15,
    perVisitCost: 31.6,
    mandatoryAllocation: 474,
    remainingCreditsToAdd: 32,
  });
  assert.deepEqual(cycleMembershipAllocation(0, 1), {
    initialVisits: 10,
    perVisitCost: 0,
    mandatoryAllocation: 0,
    remainingCreditsToAdd: 0,
  });
});
