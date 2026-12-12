"use strict";
/** Shared admin directory filters so dashboard cards and the users page count the same people. */
Object.defineProperty(exports, "__esModule", { value: true });
exports.PAID_PAYMENT_STATUSES = exports.PAID_MEMBERSHIP_STATUSES = void 0;
exports.memberWhere = memberWhere;
exports.paidMemberWhere = paidMemberWhere;
exports.signedUpMemberWhere = signedUpMemberWhere;
exports.isPaidMembershipStatus = isPaidMembershipStatus;
exports.userIsPaidMember = userIsPaidMember;
exports.settledCount = settledCount;
exports.PAID_MEMBERSHIP_STATUSES = [
    "ACTIVE",
    "FROZEN",
    "PAST_DUE",
    "EXPIRED",
    "CANCELLED",
    "NO_SHOW",
];
exports.PAID_PAYMENT_STATUSES = ["PAID", "FULFILLED"];
function memberWhere() {
    return { systemRole: "MEMBER" };
}
/** A paying member: an activated plan, a membership checkout, or a gym membership receipt. */
function paidMemberWhere() {
    return {
        OR: [
            { membership: { is: { status: { in: [...exports.PAID_MEMBERSHIP_STATUSES] } } } },
            {
                paymentOrders: {
                    some: {
                        purpose: "MEMBERSHIP",
                        status: { in: [...exports.PAID_PAYMENT_STATUSES] },
                    },
                },
            },
            {
                gymPayments: {
                    some: {
                        membershipId: { not: null },
                        status: "COMPLETED",
                    },
                },
            },
        ],
    };
}
function signedUpMemberWhere() {
    return { NOT: paidMemberWhere() };
}
function isPaidMembershipStatus(status) {
    return typeof status === "string" && exports.PAID_MEMBERSHIP_STATUSES.includes(status);
}
function userIsPaidMember(input) {
    if (isPaidMembershipStatus(input.membershipStatus))
        return true;
    return Boolean(input.hasMembershipPayment || input.hasGymMembershipPayment);
}
function settledCount(result) {
    if (result.status !== "fulfilled")
        return 0;
    const value = result.value;
    return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
}
//# sourceMappingURL=adminStats.js.map