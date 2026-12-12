const test = require("node:test");
const assert = require("node:assert/strict");

const {
  PAID_MEMBERSHIP_STATUSES,
  paidMemberWhere,
  signedUpMemberWhere,
  memberWhere,
  isPaidMembershipStatus,
  userIsPaidMember,
  settledCount,
} = require("../dist/lib/adminStats.js");

test("pending memberships are sign-ups, activated plans are paid", () => {
  assert.equal(isPaidMembershipStatus("PENDING"), false);
  assert.equal(isPaidMembershipStatus("ACTIVE"), true);
  assert.equal(isPaidMembershipStatus("EXPIRED"), true);
  assert.equal(userIsPaidMember({ membershipStatus: "PENDING" }), false);
  assert.equal(userIsPaidMember({ membershipStatus: "ACTIVE" }), true);
  assert.equal(
    userIsPaidMember({ membershipStatus: "PENDING", hasMembershipPayment: true }),
    true
  );
  assert.equal(
    userIsPaidMember({ membershipStatus: null, hasGymMembershipPayment: true }),
    true
  );
  assert.ok(PAID_MEMBERSHIP_STATUSES.includes("ACTIVE"));
});

test("dashboard member filters exclude gym owners and require a real plan or payment", () => {
  assert.deepEqual(memberWhere(), { systemRole: "MEMBER" });
  const paid = paidMemberWhere();
  assert.equal(paid.OR.length, 3);
  assert.deepEqual(paid.OR[0].membership.is.status.in, [
    "ACTIVE",
    "FROZEN",
    "PAST_DUE",
    "EXPIRED",
    "CANCELLED",
    "NO_SHOW",
  ]);
  assert.equal(paid.OR[1].paymentOrders.some.purpose, "MEMBERSHIP");
  assert.deepEqual(signedUpMemberWhere(), { NOT: paid });
});

test("a failed dashboard count becomes zero instead of taking down the page", () => {
  assert.equal(settledCount({ status: "fulfilled", value: 42 }), 42);
  assert.equal(settledCount({ status: "fulfilled", value: -3 }), 0);
  assert.equal(settledCount({ status: "rejected", reason: new Error("db") }), 0);
});
