import prisma from "./prisma";
export type CreatorSnapshot = {
    codeId: string;
    code: string;
    creatorName: string;
    discountPercent: number;
    commissionPercent: number;
    billPaise: number;
    discountPaise: number;
    payablePaise: number;
    commissionPaise: number;
};
type CreatorRow = {
    id: string;
    code: string;
    creatorName: string;
    city: string;
    discountPercent: unknown;
    commissionPercent: unknown;
    isActive: unknown;
    expiresAt?: Date | string | null;
    allowedPlanTypes?: string | null;
};
export declare function normalizeAllowedPlanTypes(value: unknown): string;
export declare function isCreatorCodeAllowedForPlan(allowedPlanTypes: string | null | undefined, planType: string | null | undefined): boolean;
/** Whole numbers from MySQL integers, bigints, and decimal strings. Anything else is NaN. */
export declare function asCount(value: unknown): number;
/** AMAN10 and AMAN10% are the same code. */
export declare function normalizeCreatorCode(raw: string): string;
export declare function creatorCodeAliases(raw: string): string[];
export declare function defaultCreatorCode(name: string, discountPercent?: number): string;
export declare function parseCreatorPercent(value: unknown, fallback: number, label: string, max?: number): number;
export declare function percentOfPaise(paise: number, percent: number): number;
/**
 * Commission is recorded only when the stored percents match the stored paise
 * and the member actually paid something at or under the discounted bill.
 */
export declare function creatorLedgerAmounts(input: {
    billPaise: unknown;
    discountPaise: unknown;
    commissionPaise: unknown;
    discountPercent: unknown;
    commissionPercent: unknown;
    chargedPaise: unknown;
}): {
    billPaise: number;
    discountPaise: number;
    commissionPaise: number;
    chargedPaise: number;
} | null;
export declare function parseExpiresAt(input: {
    validDays?: unknown;
    expiresAt?: unknown;
}): Date | null | undefined;
export declare function isRowExpired(expiresAt: unknown): boolean;
export type LaunchBillDiscount = {
    code: string;
    percent: number;
    discountPaise: number;
};
/**
 * Quotes a membership bill.
 * A saved Lucky Challenge or launch code and a creator code each come off the
 * original bill. A free referral month then comes off what is left.
 */
export declare function priceMembershipWithCreator(input: {
    userId: string;
    billPaise: number;
    creatorCode?: string | null;
    planType?: string | null;
}): Promise<{
    billPaise: number;
    creator: CreatorSnapshot | null;
    launch: LaunchBillDiscount | null;
    friendNote: string | null;
    payablePaise: number;
    waiverPaise: number;
    chargePaise: number;
    freeMonthId: string | null;
}>;
type SqlClient = {
    $executeRaw: typeof prisma.$executeRaw;
};
/** One earned row per Pine Labs order. A repeat fulfillment does not add a second commission. */
export declare function recordCreatorEarning(db: SqlClient, input: {
    codeId: string;
    userId: string;
    gatewayOrderId: string;
    billPaise: number;
    discountPaise: number;
    chargedPaise: number;
    commissionPaise: number;
}): Promise<void>;
export declare function createCreatorCode(input: {
    name: string;
    code?: string | null;
    city?: string | null;
    discountPercent?: unknown;
    commissionPercent?: unknown;
    validDays?: unknown;
    expiresAt?: unknown;
    allowedPlanTypes?: unknown;
}): Promise<{
    id: `${string}-${string}-${string}-${string}-${string}`;
    code: string;
    creatorName: string;
    city: string;
    discountPercent: number;
    commissionPercent: number;
    isActive: boolean;
    expiresAt: string | null;
    allowedPlanTypes: string;
}>;
export declare function setCreatorActive(id: string, isActive: boolean): Promise<void>;
export declare function updateCreatorCode(id: string, input: {
    name?: string | null;
    code?: string | null;
    city?: string | null;
    discountPercent?: unknown;
    commissionPercent?: unknown;
    isActive?: unknown;
    validDays?: unknown;
    expiresAt?: unknown;
}): Promise<{
    id: string;
    code: string;
    creatorName: string;
    city: string;
    discountPercent: number;
    commissionPercent: number;
    isActive: boolean;
    expiresAt: string | null;
}>;
export declare function deleteCreatorCode(id: string): Promise<{
    code: string;
}>;
type UseRow = {
    id: string;
    codeId: string;
    billPaise: unknown;
    discountPaise: unknown;
    chargedPaise: unknown;
    commissionPaise: unknown;
    status: string;
    createdAt: Date;
    memberName: string | null;
    memberPhone: string | null;
};
/** Creates only the creator tables. The full schema migration is too slow to run inside this page request. */
export declare function ensureCreatorTables(): Promise<void>;
export declare function presentCreatorAdminRow(code: CreatorRow, uses: UseRow[], legacyUses: number): {
    id: string;
    code: string;
    creatorName: string;
    city: string;
    discountPercent: number;
    commissionPercent: number;
    isActive: boolean;
    expiresAt: string | null;
    allowedPlanTypes: string;
    isExpired: boolean;
    paidUses: number;
    billPaise: number;
    discountPaise: number;
    chargedPaise: number;
    commissionPaise: number;
    legacyUses: number;
    legacyNote: string | null;
    uses: {
        id: string;
        memberName: string;
        memberPhone: string;
        createdAt: string;
        billPaise: number;
        discountPaise: number;
        chargedPaise: number;
        commissionPaise: number;
        status: string;
    }[];
};
/** Admin ledger. Older marketing-coupon counters are listed beside a creator and are not added into commission. */
export declare function listCreatorsForAdmin(): Promise<{
    id: string;
    code: string;
    creatorName: string;
    city: string;
    discountPercent: number;
    commissionPercent: number;
    isActive: boolean;
    expiresAt: string | null;
    allowedPlanTypes: string;
    isExpired: boolean;
    paidUses: number;
    billPaise: number;
    discountPaise: number;
    chargedPaise: number;
    commissionPaise: number;
    legacyUses: number;
    legacyNote: string | null;
    uses: {
        id: string;
        memberName: string;
        memberPhone: string;
        createdAt: string;
        billPaise: number;
        discountPaise: number;
        chargedPaise: number;
        commissionPaise: number;
        status: string;
    }[];
}[]>;
export {};
//# sourceMappingURL=creatorCodes.d.ts.map