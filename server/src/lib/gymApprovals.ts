import { Prisma } from "@prisma/client";
import prisma from "./prisma";
import { inferPlanTierFromMembership, isTrialPlanTier } from "./pricingEngine";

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

const VALID_ELIGIBILITY = new Set<string>(["new", "other_gym", "other_platform", "returning"]);

export function sanitizeEligibility(raw?: string | null): GymEligibilityId | null {
  const val = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  return VALID_ELIGIBILITY.has(val) ? (val as GymEligibilityId) : null;
}

function cleanText(raw?: string | null, max = 160): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function mapRow(row: any): UserGymApprovalRecord {
  const rawStatus = String(row.approvalStatus || "PENDING").toUpperCase();
  const approvalStatus: GymApprovalState =
    rawStatus === "APPROVED" ? "APPROVED" : rawStatus === "REVOKED" ? "REVOKED" : "PENDING";
  return {
    userId: String(row.userId),
    gymId: String(row.gymId),
    eligibility: row.eligibility ? String(row.eligibility) : null,
    previousGym: row.previousGym ? String(row.previousGym) : null,
    previousPlatform: row.previousPlatform ? String(row.previousPlatform) : null,
    approvalStatus,
    approvedAt: row.approvedAt ? new Date(row.approvedAt) : null,
    revokedAt: row.revokedAt ? new Date(row.revokedAt) : null,
  };
}

/**
 * Looks up a user's persistent eligibility & approval record for a specific gym.
 * Falls back once to an already-approved legacy non-trial membership so existing
 * approved members are never asked again after deploy.
 */
export async function getUserGymApproval(
  db: Db,
  userId: string,
  gymId: string
): Promise<UserGymApprovalRecord | null> {
  if (!userId || !gymId) return null;
  const rows = await db.$queryRaw<any[]>`
    SELECT userId, gymId, eligibility, previousGym, previousPlatform, approvalStatus, approvedAt, revokedAt
    FROM user_gym_approvals
    WHERE userId = ${userId} AND gymId = ${gymId}
    LIMIT 1
  `;
  if (rows[0]) {
    return mapRow(rows[0]);
  }

  const membership = await db.membership.findUnique({
    where: { userId },
    select: {
      primaryGymId: true,
      gymApprovalStatus: true,
      gymApprovedAt: true,
      mandatoryVisits: true,
      startDate: true,
      endDate: true,
      cycleNumber: true,
    },
  });
  if (
    membership &&
    membership.primaryGymId === gymId &&
    membership.gymApprovalStatus === "APPROVED" &&
    !isTrialPlanTier(inferPlanTierFromMembership(membership))
  ) {
    return {
      userId,
      gymId,
      eligibility: null,
      previousGym: null,
      previousPlatform: null,
      approvalStatus: "APPROVED",
      approvedAt: membership.gymApprovedAt ?? null,
      revokedAt: null,
    };
  }
  return null;
}

/**
 * Saves a user's eligibility answer for a gym without downgrading an existing
 * APPROVED record. A REVOKED record transitions to PENDING on fresh submission.
 */
export async function recordGymEligibility(
  db: Db,
  input: {
    userId: string;
    gymId: string;
    eligibility: string | null | undefined;
    previousGym?: string | null;
    previousPlatform?: string | null;
  }
): Promise<void> {
  const eligibility = sanitizeEligibility(input.eligibility);
  if (!eligibility || !input.userId || !input.gymId) return;
  const previousGym = cleanText(input.previousGym);
  const previousPlatform = cleanText(input.previousPlatform);
  await db.$executeRaw`
    INSERT INTO user_gym_approvals
      (userId, gymId, eligibility, previousGym, previousPlatform, approvalStatus, approvedAt, revokedAt)
    VALUES
      (${input.userId}, ${input.gymId}, ${eligibility}, ${previousGym}, ${previousPlatform}, 'PENDING', NULL, NULL)
    ON DUPLICATE KEY UPDATE
      eligibility = VALUES(eligibility),
      previousGym = VALUES(previousGym),
      previousPlatform = VALUES(previousPlatform),
      approvalStatus = IF(approvalStatus = 'APPROVED', 'APPROVED', 'PENDING'),
      revokedAt = IF(approvalStatus = 'APPROVED', revokedAt, NULL)
  `;
}

/** Marks a user permanently approved at a gym until an admin revokes it. */
export async function markGymApproved(
  db: Db,
  userId: string,
  gymId: string | null | undefined,
  approvedAt: Date = new Date()
): Promise<void> {
  if (!userId || !gymId) return;
  await db.$executeRaw`
    INSERT INTO user_gym_approvals
      (userId, gymId, approvalStatus, approvedAt, revokedAt)
    VALUES
      (${userId}, ${gymId}, 'APPROVED', ${approvedAt}, NULL)
    ON DUPLICATE KEY UPDATE
      approvalStatus = 'APPROVED',
      approvedAt = VALUES(approvedAt),
      revokedAt = NULL
  `;
}

/**
 * Revokes a user's approval for a gym so they must re-confirm eligibility and
 * wait for gym approval again on their next full membership at that gym.
 * If this gym is currently their active primary gym, sets membership back to PENDING.
 */
export async function revokeGymApproval(
  db: Db,
  userId: string,
  gymId: string | null | undefined
): Promise<void> {
  if (!userId || !gymId) return;
  const now = new Date();
  await db.$executeRaw`
    INSERT INTO user_gym_approvals
      (userId, gymId, approvalStatus, approvedAt, revokedAt)
    VALUES
      (${userId}, ${gymId}, 'REVOKED', NULL, ${now})
    ON DUPLICATE KEY UPDATE
      approvalStatus = 'REVOKED',
      approvedAt = NULL,
      revokedAt = VALUES(revokedAt)
  `;

  await db.membership.updateMany({
    where: { userId, primaryGymId: gymId },
    data: {
      gymApprovalStatus: "PENDING",
      gymApprovedAt: null,
    },
  });
}

export async function listGymApprovalsForGym(db: Db, gymId: string) {
  const rows = await db.$queryRaw<any[]>`
    SELECT
      a.userId,
      a.gymId,
      a.eligibility,
      a.previousGym,
      a.previousPlatform,
      a.approvalStatus,
      a.approvedAt,
      a.revokedAt,
      a.updatedAt,
      u.name AS userName,
      u.phone AS userPhone,
      u.email AS userEmail
    FROM user_gym_approvals a
    LEFT JOIN users u ON u.id = a.userId
    WHERE a.gymId = ${gymId}
    ORDER BY
      FIELD(a.approvalStatus, 'PENDING', 'APPROVED', 'REVOKED'),
      a.updatedAt DESC
  `;
  return rows.map((row) => ({
    ...mapRow(row),
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : null,
    approvedAt: row.approvedAt ? new Date(row.approvedAt).toISOString() : null,
    revokedAt: row.revokedAt ? new Date(row.revokedAt).toISOString() : null,
    userName: row.userName ? String(row.userName) : "Member",
    userPhone: row.userPhone ? String(row.userPhone) : null,
    userEmail: row.userEmail ? String(row.userEmail) : null,
  }));
}
