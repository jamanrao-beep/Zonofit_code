/** Shared admin directory filters so dashboard cards and the users page count the same people. */
export declare const PAID_MEMBERSHIP_STATUSES: readonly ["ACTIVE", "FROZEN", "PAST_DUE", "EXPIRED", "CANCELLED", "NO_SHOW"];
export declare const PAID_PAYMENT_STATUSES: readonly ["PAID", "FULFILLED"];
export declare function memberWhere(): {
    systemRole: "MEMBER";
};
/** A paying member: an activated plan, a membership checkout, or a gym membership receipt. */
export declare function paidMemberWhere(): {
    OR: ({
        membership: {
            is: {
                status: {
                    in: ("CANCELLED" | "NO_SHOW" | "ACTIVE" | "PAST_DUE" | "FROZEN" | "EXPIRED")[];
                };
            };
        };
        paymentOrders?: undefined;
        gymPayments?: undefined;
    } | {
        paymentOrders: {
            some: {
                purpose: string;
                status: {
                    in: ("PAID" | "FULFILLED")[];
                };
            };
        };
        membership?: undefined;
        gymPayments?: undefined;
    } | {
        gymPayments: {
            some: {
                membershipId: {
                    not: null;
                };
                status: string;
            };
        };
        membership?: undefined;
        paymentOrders?: undefined;
    })[];
};
export declare function signedUpMemberWhere(): {
    NOT: {
        OR: ({
            membership: {
                is: {
                    status: {
                        in: ("CANCELLED" | "NO_SHOW" | "ACTIVE" | "PAST_DUE" | "FROZEN" | "EXPIRED")[];
                    };
                };
            };
            paymentOrders?: undefined;
            gymPayments?: undefined;
        } | {
            paymentOrders: {
                some: {
                    purpose: string;
                    status: {
                        in: ("PAID" | "FULFILLED")[];
                    };
                };
            };
            membership?: undefined;
            gymPayments?: undefined;
        } | {
            gymPayments: {
                some: {
                    membershipId: {
                        not: null;
                    };
                    status: string;
                };
            };
            membership?: undefined;
            paymentOrders?: undefined;
        })[];
    };
};
export declare function isPaidMembershipStatus(status: unknown): boolean;
export declare function userIsPaidMember(input: {
    membershipStatus?: string | null;
    hasMembershipPayment?: boolean;
    hasGymMembershipPayment?: boolean;
}): boolean;
export declare function settledCount(result: PromiseSettledResult<number>): number;
//# sourceMappingURL=adminStats.d.ts.map