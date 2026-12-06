"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DeleteAccountError = void 0;
exports.canDeleteUserAccount = canDeleteUserAccount;
exports.deleteUserAccount = deleteUserAccount;
const prisma_1 = __importDefault(require("./prisma"));
function canDeleteUserAccount(input) {
    if (!input.targetUserId) {
        return {
            ok: false,
            status: 404,
            error: "UserNotFound",
            message: "User account was not found.",
        };
    }
    if (input.targetRole === "ADMIN") {
        return {
            ok: false,
            status: 403,
            error: "Forbidden",
            message: "Admin accounts cannot be deleted through this action.",
        };
    }
    if (input.requesterRole === "ADMIN" && input.requesterId === input.targetUserId) {
        return {
            ok: false,
            status: 400,
            error: "ValidationError",
            message: "You cannot delete the currently signed-in admin account.",
        };
    }
    if (input.requesterRole !== "ADMIN" && input.requesterId !== input.targetUserId) {
        return {
            ok: false,
            status: 403,
            error: "Forbidden",
            message: "You can only delete your own account.",
        };
    }
    if (input.ownedGymsCount > 0) {
        return {
            ok: false,
            status: 400,
            error: "ValidationError",
            message: "Reassign or remove gyms owned by this account before deleting it.",
        };
    }
    return { ok: true };
}
class DeleteAccountError extends Error {
    status;
    code;
    constructor(status, code, message) {
        super(message);
        this.status = status;
        this.code = code;
    }
}
exports.DeleteAccountError = DeleteAccountError;
async function rawTableExists(tx, tableName) {
    try {
        const rows = await tx.$queryRawUnsafe("SELECT COUNT(*) AS cnt FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?", tableName);
        return Number(rows?.[0]?.cnt ?? 0) > 0;
    }
    catch {
        return false;
    }
}
async function deleteUserAccount(params) {
    return prisma_1.default.$transaction(async (tx) => {
        const target = await tx.user.findUnique({
            where: { id: params.targetUserId },
            select: {
                id: true,
                name: true,
                email: true,
                phone: true,
                systemRole: true,
                _count: { select: { gymsOwned: true } },
            },
        });
        if (!target) {
            throw new DeleteAccountError(404, "UserNotFound", "User account was not found.");
        }
        const decision = canDeleteUserAccount({
            targetUserId: target.id,
            targetRole: target.systemRole,
            requesterId: params.requesterId,
            requesterRole: params.requesterRole,
            ownedGymsCount: target._count.gymsOwned,
        });
        if (!decision.ok) {
            throw new DeleteAccountError(decision.status, decision.error, decision.message);
        }
        // 1. Detach friend referrals and gym payment rows referencing user or membership
        await tx.user.updateMany({
            where: { referredByUserId: target.id },
            data: { referredByUserId: null },
        });
        await tx.gymPayment.updateMany({
            where: {
                OR: [{ userId: target.id }, { membership: { userId: target.id } }],
            },
            data: { userId: null, membershipId: null },
        });
        // 2. Delete non-cascading dependent records before deleting the User row
        await tx.creditTransaction.deleteMany({
            where: {
                OR: [
                    { userId: target.id },
                    { wallet: { userId: target.id } },
                    { booking: { userId: target.id } },
                ],
            },
        });
        await tx.booking.deleteMany({ where: { userId: target.id } });
        await tx.marketplaceOrder.deleteMany({ where: { userId: target.id } });
        await tx.chatMessage.deleteMany({ where: { userId: target.id } });
        await tx.paymentOrder.deleteMany({ where: { userId: target.id } });
        await tx.geofenceDwell.deleteMany({ where: { userId: target.id } });
        // 3. Clean raw-SQL tables created by ensureSchema without FK constraints
        if (await rawTableExists(tx, "launch_referral_uses")) {
            await tx.$executeRawUnsafe("DELETE FROM `launch_referral_uses` WHERE `userId` = ?", target.id);
        }
        if (await rawTableExists(tx, "referral_progress")) {
            await tx.$executeRawUnsafe("DELETE FROM `referral_progress` WHERE `friendId` = ? OR `referrerId` = ?", target.id, target.id);
        }
        if (await rawTableExists(tx, "referral_free_months")) {
            await tx.$executeRawUnsafe("DELETE FROM `referral_free_months` WHERE `userId` = ?", target.id);
        }
        if (await rawTableExists(tx, "creator_code_uses")) {
            await tx.$executeRawUnsafe("UPDATE `creator_code_uses` SET `userId` = 'deleted-user' WHERE `userId` = ?", target.id);
        }
        // 4. Delete the user record (cascades wallet, membership, badges, challenges, feedback, alerts, notifications, etc.)
        await tx.user.delete({ where: { id: target.id } });
        // 5. Log admin deletions on the acting admin's audit log
        if (params.requesterRole === "ADMIN") {
            await tx.adminAuditLog.create({
                data: {
                    adminId: params.requesterId,
                    actionType: "DELETE_USER",
                    targetId: target.id,
                    details: `Deleted ${target.systemRole} account ${target.name} (${target.email}${target.phone ? `, ${target.phone}` : ""})`,
                },
            });
        }
        return {
            id: target.id,
            name: target.name,
            email: target.email,
            phone: target.phone,
            systemRole: target.systemRole,
        };
    });
}
//# sourceMappingURL=deleteAccount.js.map