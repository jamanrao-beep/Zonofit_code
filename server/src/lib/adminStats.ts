/** Shared admin directory filters so dashboard cards and the users page count the same people. */

export const PAID_MEMBERSHIP_STATUSES = [
  "ACTIVE",
  "FROZEN",
  "PAST_DUE",
  "EXPIRED",
  "CANCELLED",
  "NO_SHOW",
] as const;

export const PAID_PAYMENT_STATUSES = ["PAID", "FULFILLED"] as const;

export function memberWhere() {
  return { systemRole: "MEMBER" as const };
}

/** A paying member: an activated plan, a membership checkout, or a gym membership receipt. */
export function paidMemberWhere() {
  return {
    OR: [
      { membership: { is: { status: { in: [...PAID_MEMBERSHIP_STATUSES] } } } },
      {
        paymentOrders: {
          some: {
            purpose: "MEMBERSHIP",
            status: { in: [...PAID_PAYMENT_STATUSES] },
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

export function signedUpMemberWhere() {
  return { NOT: paidMemberWhere() };
}

export function isPaidMembershipStatus(status: unknown): boolean {
  return typeof status === "string" && (PAID_MEMBERSHIP_STATUSES as readonly string[]).includes(status);
}

export function userIsPaidMember(input: {
  membershipStatus?: string | null;
  hasMembershipPayment?: boolean;
  hasGymMembershipPayment?: boolean;
}): boolean {
  if (isPaidMembershipStatus(input.membershipStatus)) return true;
  return Boolean(input.hasMembershipPayment || input.hasGymMembershipPayment);
}

export function settledCount(result: PromiseSettledResult<number>): number {
  if (result.status !== "fulfilled") return 0;
  const value = result.value;
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
}
