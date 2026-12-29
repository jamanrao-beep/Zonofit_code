"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sanitizeEligibility = sanitizeEligibility;
exports.getUserGymApproval = getUserGymApproval;
exports.recordGymEligibility = recordGymEligibility;
exports.markGymApproved = markGymApproved;
exports.revokeGymApproval = revokeGymApproval;
exports.listGymApprovalsForGym = listGymApprovalsForGym;
const pricingEngine_1 = require("./pricingEngine");
const VALID_ELIGIBILITY = new Set(["new", "other_gym", "other_platform", "returning"]);
function sanitizeEligibility(raw) {
    const val = typeof raw === "string" ? raw.trim().toLowerCase() : "";
    return VALID_ELIGIBILITY.has(val) ? val : null;
}
function cleanText(raw, max = 160) {
    if (typeof raw !== "string")
        return null;
    const trimmed = raw.trim();
    return trimmed ? trimmed.slice(0, max) : null;
}
function mapRow(row) {
    const rawStatus = String(row.approvalStatus || "PENDING").toUpperCase();
    const approvalStatus = rawStatus === "APPROVED" ? "APPROVED" : rawStatus === "REVOKED" ? "REVOKED" : "PENDING";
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
async function getUserGymApproval(db, userId, gymId) {
    if (!userId || !gymId)
        return null;
    const rows = await db.$queryRaw `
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
    if (membership &&
        membership.primaryGymId === gymId &&
        membership.gymApprovalStatus === "APPROVED" &&
        !(0, pricingEngine_1.isTrialPlanTier)((0, pricingEngine_1.inferPlanTierFromMembership)(membership))) {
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
async function recordGymEligibility(db, input) {
    const eligibility = sanitizeEligibility(input.eligibility);
    if (!eligibility || !input.userId || !input.gymId)
        return;
    const previousGym = cleanText(input.previousGym);
    const previousPlatform = cleanText(input.previousPlatform);
    await db.$executeRaw `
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
async function markGymApproved(db, userId, gymId, approvedAt = new Date()) {
    if (!userId || !gymId)
        return;
    await db.$executeRaw `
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
async function revokeGymApproval(db, userId, gymId) {
    if (!userId || !gymId)
        return;
    const now = new Date();
    await db.$executeRaw `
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
async function listGymApprovalsForGym(db, gymId) {
    const rows = await db.$queryRaw `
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
//# sourceMappingURL=gymApprovals.js.map