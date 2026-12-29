import { Prisma } from "@prisma/client";
import prisma from "./prisma";
type Db = Prisma.TransactionClient | typeof prisma;
export type GymEligibilityId = "new" | "other_gym" | "other_platform" | "returning";
export type GymApprovalState = "PENDING" | "APPROVED" | "REVOKED";
export interface UserGymApprovalRecord {
    userId: string;
    gymId: string;
    eligibility: string | null;
    previousGym: string | null;
    previousPlatform: string | null;
    approvalStatus: GymApprovalState;
    approvedAt: Date | null;
    revokedAt: Date | null;
}
export declare function sanitizeEligibility(raw?: string | null): GymEligibilityId | null;
/**
 * Looks up a user's persistent eligibility & approval record for a specific gym.
 * Falls back once to an already-approved legacy non-trial membership so existing
 * approved members are never asked again after deploy.
 */
export declare function getUserGymApproval(db: Db, userId: string, gymId: string): Promise<UserGymApprovalRecord | null>;
/**
 * Saves a user's eligibility answer for a gym without downgrading an existing
 * APPROVED record. A REVOKED record transitions to PENDING on fresh submission.
 */
export declare function recordGymEligibility(db: Db, input: {
    userId: string;
    gymId: string;
    eligibility: string | null | undefined;
    previousGym?: string | null;
    previousPlatform?: string | null;
}): Promise<void>;
/** Marks a user permanently approved at a gym until an admin revokes it. */
export declare function markGymApproved(db: Db, userId: string, gymId: string | null | undefined, approvedAt?: Date): Promise<void>;
/**
 * Revokes a user's approval for a gym so they must re-confirm eligibility and
 * wait for gym approval again on their next full membership at that gym.
 * If this gym is currently their active primary gym, sets membership back to PENDING.
 */
export declare function revokeGymApproval(db: Db, userId: string, gymId: string | null | undefined): Promise<void>;
export declare function listGymApprovalsForGym(db: Db, gymId: string): Promise<{
    updatedAt: string | null;
    approvedAt: string | null;
    revokedAt: string | null;
    userName: string;
    userPhone: string | null;
    userEmail: string | null;
    userId: string;
    gymId: string;
    eligibility: string | null;
    previousGym: string | null;
    previousPlatform: string | null;
    approvalStatus: GymApprovalState;
}[]>;
export {};
//# sourceMappingURL=gymApprovals.d.ts.map