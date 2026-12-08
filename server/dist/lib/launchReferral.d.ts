import prisma from "./prisma";
export declare function rewardPercentTenths(reward: string): number | null;
export declare function percentFromTenths(tenths: number): number;
/** 12.5% is 125 tenths. Other percents are ignored so a bad row cannot change a bill. */
export declare function percentTenthsOfPaise(paise: number, tenths: number): number;
/** A redeemed challenge code comes off no later bill. */
export declare function launchDiscountForUse(use: {
    percentTenths: number;
    redeemed?: boolean;
} | null, billPaise: number): number;
export declare function normalizeReferralCode(value: string): string;
/** Notes the code the challenge showed, and the percent that goes with it. */
export declare function noteLaunchReferralCode(input: {
    code: string;
    phone: string;
    percentTenths: number;
    reward: string;
}): Promise<void>;
/** One percent for this code. Mixed percents are ignored. */
export declare function findLaunchPercentTenths(code: string): Promise<number | null>;
export declare function launchReferralTaken(code: string): Promise<boolean>;
export type ResolvedReferral = {
    kind: "friend";
    userId: string;
} | {
    kind: "launch";
    code: string;
    percentTenths: number;
    percent: number;
} | {
    kind: "none";
};
/** A member code wins when both exist. A challenge code is the percent noted for that code. */
export declare function resolveReferral(raw: string): Promise<ResolvedReferral>;
export type LaunchReferralUse = {
    code: string;
    percentTenths: number;
    percent: number;
    redeemed: boolean;
};
/** The offer still waiting to come off a membership bill. */
export declare function launchReferralForUser(userId: string): Promise<{
    code: string;
    percentTenths: number;
    percent: number;
} | null>;
/** Any saved challenge code, including one that already came off a bill. */
export declare function launchReferralClaim(userId: string): Promise<LaunchReferralUse | null>;
/** Marks the saved challenge code used. A second payment does not take it again. */
export declare function redeemLaunchReferral(db: {
    $executeRaw: typeof prisma.$executeRaw;
}, userId: string): Promise<boolean>;
/** One challenge code per member. A second insert does not replace the first. */
export declare function noteLaunchReferralUse(userId: string, code: string, percentTenths: number): Promise<"ok" | "already">;
//# sourceMappingURL=launchReferral.d.ts.map