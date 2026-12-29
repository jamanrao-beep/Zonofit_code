"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const fs_1 = __importDefault(require("fs"));
const multer_1 = __importDefault(require("multer"));
const adminAccess_1 = require("../lib/adminAccess");
const earlyAccess_1 = require("../lib/earlyAccess");
const gymCommercial_1 = require("../lib/gymCommercial");
const gymOwner_1 = require("../lib/gymOwner");
const marketplaceItem_1 = require("../lib/marketplaceItem");
const gymApprovals_1 = require("../lib/gymApprovals");
const prisma_1 = __importDefault(require("../lib/prisma"));
const uploads_1 = require("../lib/uploads");
const auth_1 = require("../middleware/auth");
const errorHandler_1 = require("../middleware/errorHandler");
const invoices_1 = require("../lib/invoices");
const bookingTime_1 = require("../lib/bookingTime");
const economyMetrics_1 = require("../lib/economyMetrics");
const creatorCodes_1 = require("../lib/creatorCodes");
const deleteAccount_1 = require("../lib/deleteAccount");
const adminStats_1 = require("../lib/adminStats");
const settings_1 = require("../services/settings");
const geofence_1 = require("../lib/geofence");
function optionalRupees(value) {
    if (value === null || value === undefined || value === "")
        return null;
    const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
    if (!Number.isFinite(n) || n <= 0)
        return null;
    return Math.round(n);
}
function asInt(value, fallback) {
    if (typeof value === "number" && Number.isFinite(value))
        return Math.round(value);
    if (typeof value === "string" && value.trim() !== "") {
        const n = parseInt(value, 10);
        if (Number.isFinite(n))
            return n;
    }
    return fallback;
}
function asFloat(value, fallback) {
    if (typeof value === "number" && Number.isFinite(value))
        return value;
    if (typeof value === "string" && value.trim() !== "") {
        const n = parseFloat(value);
        if (Number.isFinite(n))
            return n;
    }
    return fallback;
}
function capMode(value, fallback) {
    if (value === "PER_SLOT" || value === "DAILY_TOTAL")
        return value;
    return fallback === "PER_SLOT" ? "PER_SLOT" : "DAILY_TOTAL";
}
function payoutMode(value, fallback) {
    if (value === "FIXED_PER_VISIT" || value === "COMMISSION_PERCENTAGE")
        return value;
    return fallback === "FIXED_PER_VISIT" ? "FIXED_PER_VISIT" : "COMMISSION_PERCENTAGE";
}
const router = (0, express_1.Router)();
const productImageUpload = (0, multer_1.default)({
    storage: multer_1.default.diskStorage({
        destination: (_req, _file, cb) => {
            const dir = (0, uploads_1.getUploadsDir)();
            fs_1.default.mkdirSync(dir, { recursive: true });
            cb(null, dir);
        },
        filename: (_req, file, cb) => {
            const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
            const extByType = {
                "image/jpeg": ".jpg",
                "image/png": ".png",
                "image/webp": ".webp",
            };
            cb(null, `product-${uniqueSuffix}${extByType[file.mimetype] || ".jpg"}`);
        },
    }),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
        const allowed = new Set(["image/jpeg", "image/png", "image/webp"]);
        if (!allowed.has(file.mimetype)) {
            cb(new Error("Use a JPEG, PNG, or WebP image."));
            return;
        }
        cb(null, true);
    },
});
function acceptProductImage(req, res, next) {
    productImageUpload.single("image")(req, res, (err) => {
        if (!err) {
            next();
            return;
        }
        const tooLarge = typeof err === "object" && err !== null && err.code === "LIMIT_FILE_SIZE";
        const message = tooLarge
            ? "Use an image under 5 MB."
            : err instanceof Error
                ? err.message
                : "Could not upload that image.";
        res.status(400).json({ error: "ValidationError", message });
    });
}
const ADMIN_ROLES = ["FOUNDER", "OPS_MANAGER", "SALES_REP", "SUPPORT_AGENT", "FINANCE_ADMIN", "MARKETING_MANAGER"];
// An admin with no profile keeps full access. A stored role is enforced.
const requireAdmin = async (req, res, next) => {
    if (!req.dbUserId) {
        return next((0, errorHandler_1.createError)("Unauthorized", 401, "Unauthorized"));
    }
    const user = await prisma_1.default.user.findUnique({
        where: { id: req.dbUserId },
        include: { adminProfile: true },
    });
    if (user?.systemRole !== "ADMIN") {
        return next((0, errorHandler_1.createError)("Forbidden. Admin access required.", 403, "Forbidden"));
    }
    const role = user.adminProfile?.roleType ?? "FOUNDER";
    const path = `${req.baseUrl || ""}${req.path || ""}`;
    if (!(0, adminAccess_1.roleCanAccess)(role, path, req.method)) {
        return next((0, errorHandler_1.createError)("This admin role cannot use that action.", 403, "Forbidden"));
    }
    next();
};
// ─── GET /api/admin/dashboard ────────────────────────────────────────────────
router.get("/dashboard", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const { start: today } = (0, bookingTime_1.kolkataDayBounds)();
        const activeSince = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
        const members = (0, adminStats_1.memberWhere)();
        const paidMembers = { AND: [members, (0, adminStats_1.paidMemberWhere)()] };
        const signedUpMembers = { AND: [members, (0, adminStats_1.signedUpMemberWhere)()] };
        const [totalMembersResult, paidUsersResult, signedUpUsersResult, activeUsersResult, activeGymsResult, totalPartnerGymsResult, newSignupsTodayResult, membershipsSoldTodayResult, gymPaymentsSoldTodayResult, walletsResult, activeWalletsCountResult, settingsResult, pendingTicketsResult, pendingPayoutsResult, pendingApplicationsResult, pendingGymApprovalsResult, recentGymSignupsResult,] = await Promise.allSettled([
            prisma_1.default.user.count({ where: members }),
            prisma_1.default.user.count({ where: paidMembers }),
            prisma_1.default.user.count({ where: signedUpMembers }),
            prisma_1.default.user.count({
                where: {
                    ...members,
                    bookings: {
                        some: {
                            status: { in: ["CHECKED_IN", "COMPLETED"] },
                            OR: [{ visitDate: { gte: activeSince } }, { createdAt: { gte: activeSince } }],
                        },
                    },
                },
            }),
            prisma_1.default.gym.count({ where: { isActive: true, isVerified: true } }),
            prisma_1.default.gym.count({ where: { isActive: true } }),
            prisma_1.default.user.count({ where: { ...members, createdAt: { gte: today } } }),
            prisma_1.default.paymentOrder.count({
                where: {
                    purpose: "MEMBERSHIP",
                    status: { in: ["PAID", "FULFILLED"] },
                    OR: [{ updatedAt: { gte: today } }, { createdAt: { gte: today } }],
                },
            }),
            prisma_1.default.gymPayment.count({
                where: {
                    status: "COMPLETED",
                    membershipId: { not: null },
                    OR: [{ paymentDate: { gte: today } }, { createdAt: { gte: today } }],
                },
            }),
            prisma_1.default.creditWallet.aggregate({
                _sum: { balance: true },
                where: { balance: { gt: 0 }, user: { systemRole: "MEMBER", isSuspended: false } },
            }),
            prisma_1.default.creditWallet.count({
                where: { balance: { gt: 0 }, user: { systemRole: "MEMBER", isSuspended: false } },
            }),
            (0, settings_1.getSystemSettings)(),
            prisma_1.default.supportTicket.count({ where: { status: "OPEN" } }),
            prisma_1.default.gymPayout.count({ where: { status: "PENDING" } }),
            prisma_1.default.gymApplication.count({ where: { status: "PENDING" } }),
            prisma_1.default.membership.count({ where: { gymApprovalStatus: "PENDING" } }),
            prisma_1.default.gym.findMany({
                orderBy: { createdAt: "desc" },
                take: 5,
                select: { id: true, name: true, city: true, isVerified: true },
            }),
        ]);
        const counted = {
            totalUsers: totalMembersResult,
            paidUsers: paidUsersResult,
            signedUpUsers: signedUpUsersResult,
            activeUsers: activeUsersResult,
            activeGyms: activeGymsResult,
            totalPartnerGyms: totalPartnerGymsResult,
            newSignupsToday: newSignupsTodayResult,
            pendingTickets: pendingTicketsResult,
            pendingPayouts: pendingPayoutsResult,
            pendingApplications: pendingApplicationsResult,
            pendingGymApprovals: pendingGymApprovalsResult,
        };
        const unavailable = Object.entries(counted)
            .filter(([, result]) => result.status !== "fulfilled")
            .map(([key]) => key);
        for (const [key, result] of Object.entries(counted)) {
            if (result.status === "rejected") {
                console.error("[admin/dashboard]", key, result.reason);
            }
        }
        if (membershipsSoldTodayResult.status !== "fulfilled" && gymPaymentsSoldTodayResult.status !== "fulfilled") {
            unavailable.push("membershipsSoldToday");
        }
        if (walletsResult.status !== "fulfilled")
            unavailable.push("creditsCirculated");
        const totalUsers = (0, adminStats_1.settledCount)(totalMembersResult);
        const paidUsers = (0, adminStats_1.settledCount)(paidUsersResult);
        const signedUpUsers = (0, adminStats_1.settledCount)(signedUpUsersResult);
        const activeUsers = (0, adminStats_1.settledCount)(activeUsersResult);
        const activeGyms = (0, adminStats_1.settledCount)(activeGymsResult);
        const totalPartnerGyms = (0, adminStats_1.settledCount)(totalPartnerGymsResult);
        const newSignupsToday = (0, adminStats_1.settledCount)(newSignupsTodayResult);
        const membershipsSoldToday = (0, adminStats_1.settledCount)(membershipsSoldTodayResult) + (0, adminStats_1.settledCount)(gymPaymentsSoldTodayResult);
        const wallets = walletsResult.status === "fulfilled" ? walletsResult.value : { _sum: { balance: 0 } };
        const activeWalletsCount = (0, adminStats_1.settledCount)(activeWalletsCountResult);
        const settings = settingsResult.status === "fulfilled"
            ? settingsResult.value
            : {
                creditPurchasePrice: 10,
                creditConversionValue: 8,
                marketingAdSpendPaise: 0,
            };
        const acquiredCustomers = paidUsers;
        const economy = (0, economyMetrics_1.computeEconomyMetrics)({
            creditsCirculated: wallets._sum.balance || 0,
            creditPurchasePrice: settings.creditPurchasePrice,
            creditConversionValue: settings.creditConversionValue,
            marketingAdSpendPaise: settings.marketingAdSpendPaise,
            acquiredCustomers,
        });
        const recentGymSignups = recentGymSignupsResult.status === "fulfilled" ? recentGymSignupsResult.value : [];
        res.json({
            totalUsers,
            paidUsers,
            signedUpUsers,
            activeUsers,
            totalPartnerGyms,
            activeGyms,
            newSignupsToday,
            membershipsSoldToday,
            creditsCirculated: economy.creditsCirculated,
            creditsWalletsCount: activeWalletsCount,
            creditPurchasePrice: settings.creditPurchasePrice,
            creditConversionValue: settings.creditConversionValue,
            economy,
            recentGymSignups,
            pendingTickets: (0, adminStats_1.settledCount)(pendingTicketsResult),
            pendingPayouts: (0, adminStats_1.settledCount)(pendingPayoutsResult),
            pendingApplications: (0, adminStats_1.settledCount)(pendingApplicationsResult),
            pendingGymApprovals: (0, adminStats_1.settledCount)(pendingGymApprovalsResult),
            unavailable,
        });
    }
    catch (err) {
        console.error("[admin/dashboard]", err);
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── GET /api/admin/users ────────────────────────────────────────────────
router.get("/users", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const role = req.query.role;
        const membershipFilter = (req.query.membershipFilter || "ALL").toUpperCase();
        const page = Math.max(1, parseInt(req.query.page || "1", 10));
        const limit = Math.max(1, Math.min(100, parseInt(req.query.limit || "10", 10)));
        const search = (req.query.search || "").trim();
        const and = [];
        if (role && role !== "ALL") {
            and.push({ systemRole: role });
        }
        // Paid = activated plan or a confirmed membership payment. Signed up = account only.
        if (membershipFilter === "PAID") {
            and.push((0, adminStats_1.paidMemberWhere)());
        }
        else if (membershipFilter === "SIGNED_UP" || membershipFilter === "FREE") {
            and.push((0, adminStats_1.signedUpMemberWhere)());
        }
        if (search) {
            and.push({
                OR: [
                    { name: { contains: search } },
                    { email: { contains: search } },
                    { phone: { contains: search } },
                    { city: { contains: search } },
                    { gymsOwned: { some: { name: { contains: search } } } },
                ],
            });
        }
        const where = and.length > 0 ? { AND: and } : {};
        const memberBase = [{ systemRole: "MEMBER" }, ...(search ? [and[and.length - 1]] : [])];
        const memberWhereClause = { AND: memberBase };
        const [users, total, paidCount, signedUpCount, memberCount] = await Promise.all([
            prisma_1.default.user.findMany({
                where,
                include: {
                    membership: {
                        include: {
                            plan: { select: { id: true, name: true, monthlyCredits: true } },
                            gymPlan: { select: { id: true, name: true } },
                            primaryGym: { select: { id: true, name: true, city: true } }
                        }
                    },
                    wallet: true,
                    gymsOwned: {
                        select: { id: true, name: true, city: true, authMode: true, deskPin: true }
                    },
                    _count: {
                        select: {
                            bookings: {
                                where: { status: { in: ["CONFIRMED", "CHECKED_IN", "COMPLETED"] } }
                            },
                        }
                    }
                },
                orderBy: { createdAt: "desc" },
                skip: (page - 1) * limit,
                take: limit,
            }),
            prisma_1.default.user.count({ where }),
            prisma_1.default.user.count({ where: { AND: [...memberBase, (0, adminStats_1.paidMemberWhere)()] } }),
            prisma_1.default.user.count({ where: { AND: [...memberBase, (0, adminStats_1.signedUpMemberWhere)()] } }),
            prisma_1.default.user.count({ where: memberWhereClause }),
        ]);
        const totalPages = Math.ceil(total / limit) || 1;
        res.json({
            users,
            pagination: {
                page,
                limit,
                total,
                totalPages,
            },
            counts: {
                members: memberCount,
                paid: paidCount,
                signedUp: signedUpCount,
            },
        });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── POST /api/admin/users/:id/action ──────────────────────────────────────────
router.post("/users/:id/action", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const { action, credits } = req.body;
        const userId = req.params.id;
        if (action === "GRANT_CREDITS" && credits) {
            const wallet = await prisma_1.default.creditWallet.findUnique({ where: { userId } });
            if (wallet) {
                await prisma_1.default.creditWallet.update({
                    where: { id: wallet.id },
                    data: { balance: wallet.balance + parseInt(credits, 10) }
                });
                await prisma_1.default.creditTransaction.create({
                    data: {
                        userId,
                        walletId: wallet.id,
                        type: "BONUS",
                        amount: parseInt(credits, 10),
                        balanceAfter: wallet.balance + parseInt(credits, 10),
                        description: "Admin granted credits"
                    }
                });
                await prisma_1.default.adminAuditLog.create({
                    data: {
                        adminId: req.dbUserId,
                        actionType: "GRANT_CREDITS",
                        targetId: userId,
                        details: `Granted ${credits} credits`
                    }
                });
                return res.json({ message: "Credits granted" });
            }
        }
        else if (action === "SUSPEND") {
            const user = await prisma_1.default.user.findUnique({ where: { id: userId } });
            if (user) {
                const updated = await prisma_1.default.user.update({
                    where: { id: userId },
                    data: { isSuspended: !user.isSuspended }
                });
                await prisma_1.default.adminAuditLog.create({
                    data: {
                        adminId: req.dbUserId,
                        actionType: "SUSPEND_USER",
                        targetId: userId,
                        details: `Set isSuspended to ${!user.isSuspended}`
                    }
                });
                return res.json({ message: "User suspension status updated", isSuspended: updated.isSuspended });
            }
        }
        res.status(400).json({ error: "Invalid action" });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── DELETE /api/admin/users/:id ───────────────────────────────────────────────
router.delete("/users/:id", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const userId = req.params.id;
        const deleted = await (0, deleteAccount_1.deleteUserAccount)({
            targetUserId: userId,
            requesterId: req.dbUserId,
            requesterRole: "ADMIN",
        });
        return res.json({
            success: true,
            deletedUserId: deleted.id,
            message: `Account ${deleted.name} (${deleted.email}) permanently deleted.`,
        });
    }
    catch (err) {
        if (err instanceof deleteAccount_1.DeleteAccountError) {
            return res.status(err.status).json({ error: err.code, message: err.message });
        }
        return res.status(500).json({ error: "ServerError", message: err?.message || "Failed to delete user." });
    }
});
// ─── GET /api/admin/gyms ────────────────────────────────────────────────
router.get("/gyms", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const gyms = await prisma_1.default.gym.findMany({
            include: {
                _count: {
                    select: { bookings: true }
                },
                owner: { select: { id: true, name: true, portalUsername: true } },
            },
            orderBy: { createdAt: "desc" }
        });
        res.json({ gyms });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── PUT /api/admin/gyms/:id/status ──────────────────────────────────────────
router.put("/gyms/:id/status", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const { isVerified, isActive } = req.body;
        const gymId = req.params.id;
        const gym = await prisma_1.default.gym.update({
            where: { id: gymId },
            data: { isVerified, isActive }
        });
        await prisma_1.default.adminAuditLog.create({
            data: {
                adminId: req.dbUserId,
                actionType: "UPDATE_GYM_STATUS",
                targetId: gym.id,
                details: `isVerified: ${isVerified}, isActive: ${isActive}`
            }
        });
        res.json({ gym });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── POST /api/admin/gyms/:id/password ───────────────────────────────────────
// Admin sets a new partner-login password without the old one. The desk PIN stays.
router.post("/gyms/:id/password", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const gymId = req.params.id;
        const nextPassword = (0, gymOwner_1.cleanOwnerPassword)(req.body?.password);
        if (!nextPassword) {
            res.status(400).json({ error: "ValidationError", message: "Password must be 8 to 72 characters." });
            return;
        }
        const gym = await prisma_1.default.gym.findUnique({
            where: { id: gymId },
            select: {
                id: true,
                name: true,
                owner: { select: { id: true, systemRole: true, portalUsername: true } },
            },
        });
        if (!gym) {
            res.status(404).json({ error: "NotFound", message: "Gym not found." });
            return;
        }
        if (!gym.owner || gym.owner.systemRole !== "GYM_OWNER") {
            res.status(400).json({
                error: "OwnerLoginRequired",
                message: "This gym has no partner login yet. Edit the gym and set a username first.",
            });
            return;
        }
        await (0, gymOwner_1.updateGymOwnerLogin)(prisma_1.default, gym.owner.id, { password: nextPassword });
        await prisma_1.default.adminAuditLog.create({
            data: {
                adminId: req.dbUserId,
                actionType: "UPDATE_GYM_PASSWORD",
                targetId: gym.id,
                details: `Changed portal password for ${gym.name} (${gym.owner.portalUsername || "no username"})`,
            },
        });
        res.json({
            success: true,
            message: "Gym password updated. Tell the gym the new password. The old password no longer works.",
        });
    }
    catch (err) {
        const message = err instanceof Error ? err.message : "Could not update the password.";
        res.status(500).json({ error: "ServerError", message });
    }
});
// ─── PUT & PATCH /api/admin/gyms/:id/verification ─────────────────────────────
const handleVerificationToggle = async (req, res) => {
    try {
        const { requiresVerification } = req.body;
        const gymId = req.params.id;
        const flag = Boolean(requiresVerification);
        const gym = await prisma_1.default.gym.update({
            where: { id: gymId },
            data: { requiresVerification: flag },
            select: {
                id: true,
                name: true,
                city: true,
                isVerified: true,
                requiresVerification: true,
                isActive: true,
            },
        });
        await prisma_1.default.adminAuditLog.create({
            data: {
                adminId: req.dbUserId,
                actionType: "UPDATE_GYM_VERIFICATION",
                targetId: gym.id,
                details: `requiresVerification: ${flag}`,
            },
        });
        res.json({ gym, success: true, message: `Verification check set to ${flag ? "ON" : "OFF"}` });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
};
router.put("/gyms/:id/verification", auth_1.requireAuth, requireAdmin, handleVerificationToggle);
router.patch("/gyms/:id/verification", auth_1.requireAuth, requireAdmin, handleVerificationToggle);
// ─── PUT & PATCH /api/admin/gyms/:id/geofence ─────────────────────────────────
const handleGeofenceRadiusUpdate = async (req, res) => {
    try {
        const gymId = req.params.id;
        const nextRadius = (0, geofence_1.parseGeofenceRadiusOverride)(req.body?.geofenceRadiusMeters);
        const gym = await prisma_1.default.gym.update({
            where: { id: gymId },
            data: { geofenceRadiusMeters: nextRadius },
            select: {
                id: true,
                name: true,
                city: true,
                geofenceRadiusMeters: true,
            },
        });
        await prisma_1.default.adminAuditLog.create({
            data: {
                adminId: req.dbUserId,
                actionType: "UPDATE_GYM_GEOFENCE",
                targetId: gym.id,
                details: nextRadius === null ? `Reset geofence radius to global default` : `Set geofence radius to ${nextRadius}m`,
            },
        });
        res.json({
            gym,
            success: true,
            message: nextRadius === null ? "Reset to global default geofence radius." : `Geofence radius set to ${nextRadius}m.`,
        });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
};
router.put("/gyms/:id/geofence", auth_1.requireAuth, requireAdmin, handleGeofenceRadiusUpdate);
router.patch("/gyms/:id/geofence", auth_1.requireAuth, requireAdmin, handleGeofenceRadiusUpdate);
// ─── POST /api/admin/gyms ────────────────────────────────────────────────
router.post("/gyms", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const { 
        // * star internal
        customGymId, ownerName, bankDetails, cappingMode, maxDailyVisits, maxSlotVisits, payoutModel, payoutCommissionRate, payoutFixedPerVisit, paymentCycle, isGstRegistered, gstNumber, invoicePrefix, 
        // public / user facing
        name, description, address, city, state, landmark, googleMapsUrl, contactPhone, monthlyPrice, weekdayHours, weekendHours, facilities, slots, logoUrl, exteriorImageUrl, interiorImageUrls, lat, lng, isVerified, requiresVerification, isActive, ownerUsername, ownerPassword, ownerPasskey, ownerPin, authMode, existingOwnerId, geofenceRadiusMeters, } = req.body;
        if (!name || !address) {
            res.status(400).json({ error: "ValidationError", message: "Gym Name and Full Address are required." });
            return;
        }
        const linkOwnerId = typeof existingOwnerId === "string" && existingOwnerId.trim() ? existingOwnerId.trim() : null;
        let linkedOwnerRow = null;
        if (linkOwnerId) {
            linkedOwnerRow = await prisma_1.default.user.findUnique({
                where: { id: linkOwnerId },
                select: { id: true, portalUsername: true, name: true },
            });
            if (!linkedOwnerRow) {
                res.status(404).json({ error: "NotFound", message: "Selected partner login account was not found." });
                return;
            }
        }
        let loginUsername = null;
        let loginPassword = null;
        let loginPasskey = null;
        let gymAuthMode = "BOTH";
        if (!linkedOwnerRow) {
            const creds = (0, gymOwner_1.readOwnerCredentials)({ ownerUsername, ownerPassword, ownerPasskey, ownerPin, authMode });
            if (!creds.ok) {
                res.status(400).json({ error: "OwnerLoginRequired", message: creds.message });
                return;
            }
            loginUsername = creds.value.username;
            loginPassword = creds.value.password;
            loginPasskey = creds.value.passkey;
            gymAuthMode = creds.value.authMode;
            if (!loginUsername) {
                res.status(400).json({
                    error: "OwnerLoginRequired",
                    message: "Set a portal username or Gym ID for partner login.",
                });
                return;
            }
            if (gymAuthMode === "PASSWORD" && !loginPassword) {
                res.status(400).json({ error: "OwnerLoginRequired", message: "Password of 8 to 72 characters is required for password login mode." });
                return;
            }
            if (gymAuthMode === "PIN" && !loginPasskey) {
                res.status(400).json({ error: "OwnerLoginRequired", message: "A 4 to 6 digit desk PIN is required for PIN login mode." });
                return;
            }
            if (gymAuthMode === "BOTH" && !loginPassword && !loginPasskey) {
                res.status(400).json({ error: "OwnerLoginRequired", message: "Provide at least a password or a desk PIN (or both)." });
                return;
            }
        }
        const priceM = optionalRupees(monthlyPrice);
        // Derive credit cost using PRD v2.0 Formula: U = M / 25, 1 Credit = ₹10
        const derivedCreditCost = priceM ? Math.max(1, Math.round(priceM / 25 / 10)) : 0;
        // One cap is stored. The other side is cleared.
        const finalCappingMode = capMode(cappingMode, null);
        const finalMaxDaily = finalCappingMode === "DAILY_TOTAL" ? asInt(maxDailyVisits, 25) : null;
        const finalMaxSlot = finalCappingMode === "PER_SLOT" ? asInt(maxSlotVisits, 5) : null;
        // One payout model is stored. The other side is cleared.
        const finalPayoutModel = payoutMode(payoutModel, null);
        const finalCommRate = finalPayoutModel === "COMMISSION_PERCENTAGE" ? asFloat(payoutCommissionRate, 20) : null;
        const finalFixedPayout = finalPayoutModel === "FIXED_PER_VISIT"
            ? asFloat(payoutFixedPerVisit, priceM ? Math.round((priceM / 30) * 0.8) : 0)
            : null;
        const latVal = lat ? parseFloat(lat) : 24.5854;
        const lngVal = lng ? parseFloat(lng) : 73.7125;
        let finalCustomId = customGymId?.trim();
        if (!finalCustomId) {
            const count = await prisma_1.default.gym.count();
            finalCustomId = `ZONO-${String(count + 1).padStart(3, "0")}`;
        }
        const interiorList = Array.isArray(interiorImageUrls) ? interiorImageUrls : (interiorImageUrls ? [interiorImageUrls] : []);
        const ownerDisplayName = (typeof ownerName === "string" && ownerName.trim()) || name;
        const storedSlots = slots === undefined || slots === null || slots === ""
            ? { ok: true, slotsJson: null }
            : (0, gymCommercial_1.slotsPayloadToJson)(slots);
        if (!storedSlots.ok) {
            res.status(400).json({ error: "InvalidSlots", message: storedSlots.message });
            return;
        }
        let gym;
        let owner;
        try {
            const created = await prisma_1.default.$transaction(async (tx) => {
                const gymOwner = linkedOwnerRow
                    ? linkedOwnerRow
                    : await (0, gymOwner_1.createGymOwner)(tx, {
                        username: loginUsername,
                        password: loginPassword,
                        passkey: loginPasskey,
                        name: ownerDisplayName,
                    });
                const createdGym = await tx.gym.create({
                    data: {
                        customGymId: finalCustomId,
                        name,
                        description: typeof description === "string" && description.trim() ? description.trim() : null,
                        address,
                        city: (typeof city === "string" && city.trim()) || "Udaipur",
                        state: (typeof state === "string" && state.trim()) || (0, invoices_1.inferStateFromCity)(city || "Udaipur"),
                        landmark: landmark || null,
                        googleMapsUrl: googleMapsUrl || null,
                        contactPhone: contactPhone || null,
                        contactEmail: null,
                        monthlyPrice: priceM,
                        creditCost: derivedCreditCost,
                        weekdayHours: weekdayHours || "06:00 AM - 10:00 PM",
                        weekendHours: weekendHours || "07:00 AM - 08:00 PM",
                        facilities: Array.isArray(facilities) ? facilities : (facilities ? [facilities] : ["Strength", "Cardio"]),
                        totalSlots: finalCappingMode === "DAILY_TOTAL" ? (finalMaxDaily || 25) : (finalMaxSlot || 5),
                        cappingMode: finalCappingMode,
                        maxDailyVisits: finalMaxDaily,
                        maxSlotVisits: finalMaxSlot,
                        slotsJson: storedSlots.slotsJson,
                        ownerId: gymOwner.id,
                        ownerName: ownerDisplayName,
                        bankDetailsJson: bankDetails ? (typeof bankDetails === "string" ? bankDetails : JSON.stringify(bankDetails)) : null,
                        logoUrl: (0, uploads_1.normalizeMediaUrl)(logoUrl),
                        exteriorImageUrl: (0, uploads_1.normalizeMediaUrl)(exteriorImageUrl),
                        interiorImageUrls: (0, uploads_1.normalizeMediaList)(interiorList),
                        imageUrls: (0, uploads_1.normalizeMediaList)([exteriorImageUrl, logoUrl, ...interiorList]),
                        payoutModel: finalPayoutModel,
                        payoutCommissionRate: finalCommRate,
                        payoutFixedPerVisit: finalFixedPayout,
                        paymentCycle: paymentCycle || "WEEKLY",
                        isGstRegistered: !!isGstRegistered,
                        gstNumber: isGstRegistered ? (gstNumber || null) : null,
                        invoicePrefix: invoicePrefix || null,
                        lat: latVal,
                        lng: lngVal,
                        isVerified: isVerified !== undefined ? !!isVerified : true,
                        requiresVerification: requiresVerification !== undefined ? !!requiresVerification : false,
                        isActive: isActive !== undefined ? !!isActive : true,
                        authMode: gymAuthMode,
                        deskPin: loginPasskey || req.body.deskPin || null,
                        geofenceRadiusMeters: (0, geofence_1.parseGeofenceRadiusOverride)(geofenceRadiusMeters),
                        partnerSince: new Date(),
                    },
                });
                if (priceM) {
                    await tx.gymPlan.create({
                        data: {
                            gymId: createdGym.id,
                            name: `${createdGym.name} Monthly Membership`,
                            description: `Full access to ${createdGym.name} facilities with ZonoFit credits.`,
                            priceInPaise: priceM * 100,
                            billingCycle: "MONTHLY",
                            initialPeriodMonths: 4,
                            initialCutoffDays: 10,
                            subsequentCutoffDays: 15,
                            isActive: true,
                        },
                    });
                }
                return { gym: createdGym, owner: gymOwner };
            });
            gym = created.gym;
            owner = created.owner;
        }
        catch (err) {
            const conflict = (0, gymOwner_1.accountConflictMessage)(err);
            if (conflict) {
                res.status(409).json({ error: "AccountExists", message: conflict });
                return;
            }
            throw err;
        }
        await prisma_1.default.adminAuditLog.create({
            data: {
                adminId: req.dbUserId,
                actionType: "CREATE_GYM",
                targetId: gym.id,
                details: `Created gym ${gym.name} (${finalCustomId}) with owner login ${owner.portalUsername}`,
            },
        });
        res.status(201).json({
            gym,
            owner: { id: owner.id, name: owner.name, portalUsername: owner.portalUsername },
            message: linkedOwnerRow
                ? `Branch created and linked to partner login (${owner.portalUsername || owner.name}).`
                : "Gym created. Give the owner the username and secret you set. They sign in on the gym portal with it.",
        });
    }
    catch (err) {
        console.error("Admin create gym error:", err);
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── PUT /api/admin/gyms/:id/slots ────────────────────────────────────────────
router.put("/gyms/:id/slots", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const gymId = req.params.id;
        const rawSchedule = req.body?.schedule !== undefined ? req.body.schedule : req.body?.slots;
        const storedSlots = (0, gymCommercial_1.slotsPayloadToJson)(rawSchedule);
        if (!storedSlots.ok) {
            res.status(400).json({ error: "InvalidSlots", message: storedSlots.message });
            return;
        }
        const existing = await prisma_1.default.gym.findUnique({ where: { id: gymId }, select: { id: true, name: true } });
        if (!existing) {
            res.status(404).json({ error: "GymNotFound", message: "Gym not found." });
            return;
        }
        const gym = await prisma_1.default.gym.update({
            where: { id: gymId },
            data: { slotsJson: storedSlots.slotsJson },
            select: { id: true, name: true, slotsJson: true },
        });
        await prisma_1.default.adminAuditLog.create({
            data: {
                adminId: req.dbUserId,
                actionType: "UPDATE_GYM_SLOTS",
                targetId: gym.id,
                details: `Saved ${JSON.parse(storedSlots.slotsJson).length} booking slots for ${existing.name}`,
            },
        });
        res.json({ gym, message: "Slots saved." });
    }
    catch (err) {
        console.error("Admin update gym slots error:", err);
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── PUT /api/admin/gyms/:id ──────────────────────────────────────────────────
router.put("/gyms/:id", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const gymId = req.params.id;
        const { customGymId, ownerName, bankDetails, cappingMode, maxDailyVisits, maxSlotVisits, payoutModel, payoutCommissionRate, payoutFixedPerVisit, paymentCycle, isGstRegistered, gstNumber, invoicePrefix, name, description, address, city, state, landmark, googleMapsUrl, contactPhone, monthlyPrice, weekdayHours, weekendHours, facilities, slots, logoUrl, exteriorImageUrl, interiorImageUrls, lat, lng, isVerified, requiresVerification, isActive, ownerUsername, ownerPassword, ownerPasskey, ownerPin, authMode, deskPin, existingOwnerId, geofenceRadiusMeters, } = req.body;
        const existingGym = await prisma_1.default.gym.findUnique({ where: { id: gymId } });
        if (!existingGym) {
            res.status(404).json({ error: "NotFound", message: "Gym not found" });
            return;
        }
        const linkOwnerId = typeof existingOwnerId === "string" && existingOwnerId.trim() ? existingOwnerId.trim() : null;
        if (linkOwnerId) {
            const targetOwner = await prisma_1.default.user.findUnique({ where: { id: linkOwnerId }, select: { id: true } });
            if (!targetOwner) {
                res.status(404).json({ error: "NotFound", message: "Selected partner login account was not found." });
                return;
            }
        }
        const priceM = monthlyPrice !== undefined ? optionalRupees(monthlyPrice) : existingGym.monthlyPrice;
        const derivedCreditCost = typeof priceM === "number"
            ? (priceM > 0 ? Math.max(1, Math.round(priceM / 25 / 10)) : 0)
            : existingGym.creditCost;
        const finalCappingMode = capMode(cappingMode, existingGym.cappingMode);
        const finalMaxDaily = finalCappingMode === "DAILY_TOTAL" ? asInt(maxDailyVisits, existingGym.maxDailyVisits ?? 25) : null;
        const finalMaxSlot = finalCappingMode === "PER_SLOT" ? asInt(maxSlotVisits, existingGym.maxSlotVisits ?? 5) : null;
        const finalPayoutModel = payoutMode(payoutModel, existingGym.payoutModel);
        const finalCommRate = finalPayoutModel === "COMMISSION_PERCENTAGE" ? asFloat(payoutCommissionRate, existingGym.payoutCommissionRate ?? 20) : null;
        const pricedMonth = typeof priceM === "number" && priceM > 0 ? priceM : 0;
        const finalFixedPayout = finalPayoutModel === "FIXED_PER_VISIT"
            ? asFloat(payoutFixedPerVisit, existingGym.payoutFixedPerVisit ?? Math.round((pricedMonth / 30) * 0.8))
            : null;
        const latVal = lat !== undefined ? parseFloat(lat) : existingGym.lat;
        const lngVal = lng !== undefined ? parseFloat(lng) : existingGym.lng;
        let ownerId = linkOwnerId || existingGym.ownerId;
        let nextUsername = null;
        let nextPassword = null;
        let nextPasskey = null;
        let hasLogin = Boolean(linkOwnerId);
        let gymAuthMode = existingGym.authMode === "PASSWORD" || existingGym.authMode === "PIN" ? existingGym.authMode : "BOTH";
        if (!linkOwnerId) {
            const creds = (0, gymOwner_1.readOwnerCredentials)({ ownerUsername, ownerPassword, ownerPasskey, ownerPin, authMode: authMode || existingGym.authMode });
            if (!creds.ok) {
                res.status(400).json({ error: "OwnerLoginRequired", message: creds.message });
                return;
            }
            nextUsername = creds.value.username;
            nextPassword = creds.value.password;
            nextPasskey = creds.value.passkey;
            gymAuthMode = creds.value.authMode;
            const anyCredential = creds.value.usernameProvided || creds.value.passwordProvided || creds.value.passkeyProvided;
            const ownerRow = ownerId
                ? await prisma_1.default.user.findUnique({
                    where: { id: ownerId },
                    select: { id: true, portalUsername: true, passwordHash: true, passkeyHash: true },
                })
                : null;
            if (ownerId && !ownerRow) {
                res.status(404).json({ error: "NotFound", message: "This gym's owner account is missing." });
                return;
            }
            hasLogin = Boolean(ownerRow?.portalUsername && (ownerRow.passwordHash || ownerRow.passkeyHash));
            if (!hasLogin && anyCredential && !nextUsername) {
                res.status(400).json({
                    error: "OwnerLoginRequired",
                    message: "Set a portal username or Gym ID for partner login.",
                });
                return;
            }
            if (nextUsername && await (0, gymOwner_1.portalUsernameTaken)(prisma_1.default, nextUsername, ownerId ?? undefined)) {
                res.status(409).json({ error: "AccountExists", message: "That username is already used." });
                return;
            }
        }
        let nextSlotsJson = existingGym.slotsJson;
        if (slots !== undefined) {
            const storedSlots = slots === null || slots === ""
                ? { ok: true, slotsJson: null }
                : (0, gymCommercial_1.slotsPayloadToJson)(slots);
            if (!storedSlots.ok) {
                res.status(400).json({ error: "InvalidSlots", message: storedSlots.message });
                return;
            }
            nextSlotsJson = storedSlots.slotsJson;
        }
        let gym;
        try {
            gym = await prisma_1.default.$transaction(async (tx) => {
                const nextName = typeof ownerName === "string" && ownerName.trim() ? ownerName.trim() : undefined;
                if (linkOwnerId) {
                    ownerId = linkOwnerId;
                }
                else if (!ownerId && nextUsername && (nextPassword || nextPasskey)) {
                    const createdOwner = await (0, gymOwner_1.createGymOwner)(tx, {
                        username: nextUsername,
                        password: nextPassword,
                        passkey: nextPasskey,
                        name: nextName || existingGym.name,
                    });
                    ownerId = createdOwner.id;
                }
                else if (ownerId && (nextUsername || nextPassword || nextPasskey || nextName)) {
                    await (0, gymOwner_1.updateGymOwnerLogin)(tx, ownerId, {
                        username: nextUsername || undefined,
                        password: nextPassword || undefined,
                        passkey: nextPasskey || undefined,
                        name: nextName,
                    });
                }
                const updatedGym = await tx.gym.update({
                    where: { id: gymId },
                    data: {
                        customGymId: customGymId !== undefined ? customGymId : existingGym.customGymId,
                        name: name !== undefined ? name : existingGym.name,
                        description: description !== undefined
                            ? (typeof description === "string" && description.trim() ? description.trim() : null)
                            : existingGym.description,
                        address: address !== undefined ? address : existingGym.address,
                        city: city !== undefined ? city.trim() : existingGym.city,
                        state: state !== undefined && state.trim()
                            ? state.trim()
                            : ((city && city.toLowerCase().trim() === "udaipur") || existingGym.city?.toLowerCase().trim() === "udaipur"
                                ? "Rajasthan"
                                : existingGym.state),
                        landmark: landmark !== undefined ? landmark : existingGym.landmark,
                        googleMapsUrl: googleMapsUrl !== undefined ? googleMapsUrl : existingGym.googleMapsUrl,
                        contactPhone: contactPhone !== undefined ? contactPhone : existingGym.contactPhone,
                        monthlyPrice: priceM,
                        creditCost: derivedCreditCost,
                        weekdayHours: weekdayHours !== undefined ? weekdayHours : existingGym.weekdayHours,
                        weekendHours: weekendHours !== undefined ? weekendHours : existingGym.weekendHours,
                        facilities: facilities !== undefined ? (Array.isArray(facilities) ? facilities : [facilities]) : (existingGym.facilities ?? []),
                        totalSlots: finalCappingMode === "DAILY_TOTAL" ? (finalMaxDaily || 25) : (finalMaxSlot || 5),
                        cappingMode: finalCappingMode,
                        maxDailyVisits: finalMaxDaily,
                        maxSlotVisits: finalMaxSlot,
                        slotsJson: nextSlotsJson,
                        ownerId,
                        contactEmail: existingGym.contactEmail,
                        ownerName: ownerName !== undefined ? ownerName : existingGym.ownerName,
                        bankDetailsJson: bankDetails !== undefined ? (typeof bankDetails === "string" ? bankDetails : JSON.stringify(bankDetails)) : existingGym.bankDetailsJson,
                        logoUrl: logoUrl !== undefined ? (0, uploads_1.normalizeMediaUrl)(logoUrl) : (0, uploads_1.normalizeMediaUrl)(existingGym.logoUrl),
                        exteriorImageUrl: exteriorImageUrl !== undefined ? (0, uploads_1.normalizeMediaUrl)(exteriorImageUrl) : (0, uploads_1.normalizeMediaUrl)(existingGym.exteriorImageUrl),
                        interiorImageUrls: interiorImageUrls !== undefined ? (0, uploads_1.normalizeMediaList)(interiorImageUrls) : (0, uploads_1.normalizeMediaList)(existingGym.interiorImageUrls),
                        imageUrls: (0, uploads_1.normalizeMediaList)([
                            exteriorImageUrl !== undefined ? exteriorImageUrl : existingGym.exteriorImageUrl,
                            logoUrl !== undefined ? logoUrl : existingGym.logoUrl,
                            ...(Array.isArray(interiorImageUrls) ? interiorImageUrls : (Array.isArray(existingGym.interiorImageUrls) ? existingGym.interiorImageUrls : []))
                        ]),
                        payoutModel: finalPayoutModel,
                        payoutCommissionRate: finalCommRate,
                        payoutFixedPerVisit: finalFixedPayout,
                        paymentCycle: paymentCycle !== undefined ? paymentCycle : existingGym.paymentCycle,
                        isGstRegistered: isGstRegistered !== undefined ? !!isGstRegistered : existingGym.isGstRegistered,
                        gstNumber: isGstRegistered === false ? null : (gstNumber !== undefined ? gstNumber : existingGym.gstNumber),
                        invoicePrefix: invoicePrefix !== undefined ? invoicePrefix : existingGym.invoicePrefix,
                        authMode: authMode !== undefined ? authMode : existingGym.authMode,
                        deskPin: deskPin !== undefined ? deskPin : (nextPasskey || existingGym.deskPin),
                        geofenceRadiusMeters: geofenceRadiusMeters !== undefined
                            ? (0, geofence_1.parseGeofenceRadiusOverride)(geofenceRadiusMeters)
                            : existingGym.geofenceRadiusMeters,
                        lat: latVal,
                        lng: lngVal,
                        isVerified: isVerified !== undefined ? !!isVerified : existingGym.isVerified,
                        requiresVerification: requiresVerification !== undefined ? !!requiresVerification : (existingGym.requiresVerification ?? false),
                        isActive: isActive !== undefined ? !!isActive : existingGym.isActive,
                    },
                    include: {
                        owner: { select: { id: true, name: true, portalUsername: true } },
                    },
                });
                if (monthlyPrice !== undefined && priceM) {
                    const synced = await tx.gymPlan.updateMany({
                        where: { gymId, isActive: true, billingCycle: "MONTHLY" },
                        data: {
                            priceInPaise: priceM * 100,
                            ...(name !== undefined ? { name: `${updatedGym.name} Monthly Membership` } : {}),
                        },
                    });
                    if (synced.count === 0) {
                        await tx.gymPlan.create({
                            data: {
                                gymId,
                                name: `${updatedGym.name} Monthly Membership`,
                                description: `Full access to ${updatedGym.name} facilities with ZonoFit credits.`,
                                priceInPaise: priceM * 100,
                                billingCycle: "MONTHLY",
                                initialPeriodMonths: 4,
                                initialCutoffDays: 10,
                                subsequentCutoffDays: 15,
                                isActive: true,
                            },
                        });
                    }
                }
                else if (monthlyPrice !== undefined) {
                    await tx.gymPlan.updateMany({
                        where: { gymId, isActive: true, billingCycle: "MONTHLY" },
                        data: { isActive: false },
                    });
                }
                return updatedGym;
            });
        }
        catch (err) {
            const conflict = (0, gymOwner_1.accountConflictMessage)(err);
            if (conflict) {
                res.status(409).json({ error: "AccountExists", message: conflict });
                return;
            }
            throw err;
        }
        const loginNote = !hasLogin && nextUsername
            ? " Partner login saved. Give the owner that username, password, and passkey. No email code is sent."
            : "";
        res.json({ gym, message: `Gym updated successfully.${loginNote}` });
    }
    catch (err) {
        console.error("Admin update gym error:", err);
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── GET /api/admin/gyms/:id ─────────────────────────────────────────────────
router.get("/gyms/:id", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const gymId = req.params.id;
        const gym = await prisma_1.default.gym.findUnique({
            where: { id: gymId },
            include: {
                plans: {
                    orderBy: { createdAt: "asc" }
                },
                owner: { select: { id: true, name: true, portalUsername: true } },
            }
        });
        if (!gym)
            return res.status(404).json({ error: "Gym not found" });
        res.json({ gym });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── PUT /api/admin/gyms/:id/economy ─────────────────────────────────────────
router.put("/gyms/:id/economy", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const gymId = req.params.id;
        const { creditPurchasePrice, creditConversionValue, initialVisitCut, cashExpiryDays } = req.body;
        const gym = await prisma_1.default.gym.update({
            where: { id: gymId },
            data: {
                creditPurchasePrice: creditPurchasePrice !== "" ? parseInt(creditPurchasePrice, 10) : null,
                creditConversionValue: creditConversionValue !== "" ? parseInt(creditConversionValue, 10) : null,
                initialVisitCut: initialVisitCut !== "" ? parseInt(initialVisitCut, 10) : null,
                cashExpiryDays: cashExpiryDays !== "" ? parseInt(cashExpiryDays, 10) : null
            }
        });
        await prisma_1.default.adminAuditLog.create({
            data: {
                adminId: req.dbUserId,
                actionType: "UPDATE_GYM_ECONOMY",
                targetId: gym.id,
                details: "Updated per-gym economy overrides"
            }
        });
        res.json({ gym });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── POST /api/admin/gyms/:id/plans ──────────────────────────────────────────
router.post("/gyms/:id/plans", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const gymId = req.params.id;
        const { name, description, initialPeriodMonths, initialCutoffDays, subsequentCutoffDays, priceInPaise, billingCycle } = req.body;
        const plan = await prisma_1.default.gymPlan.create({
            data: {
                gymId,
                name,
                description,
                priceInPaise: parseInt(priceInPaise, 10),
                billingCycle: billingCycle || "MONTHLY",
                initialPeriodMonths: parseInt(initialPeriodMonths, 10),
                initialCutoffDays: parseInt(initialCutoffDays, 10),
                subsequentCutoffDays: parseInt(subsequentCutoffDays, 10)
            }
        });
        await prisma_1.default.adminAuditLog.create({
            data: {
                adminId: req.dbUserId,
                actionType: "CREATE_GYM_PLAN",
                targetId: plan.id,
                details: `Created plan ${name} for gym ${gymId}`
            }
        });
        res.json({ plan });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── DELETE /api/admin/gyms/:gymId/plans/:planId ─────────────────────────────
router.delete("/gyms/:gymId/plans/:planId", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const planId = req.params.planId;
        await prisma_1.default.gymPlan.delete({
            where: { id: planId }
        });
        await prisma_1.default.adminAuditLog.create({
            data: {
                adminId: req.dbUserId,
                actionType: "DELETE_GYM_PLAN",
                targetId: planId,
                details: `Deleted plan ${planId}`
            }
        });
        res.json({ success: true });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── GET /api/admin/finance ────────────────────────────────────────────────
router.get("/finance", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const totalPayments = await prisma_1.default.paymentOrder.aggregate({
            where: { status: { in: ["PAID", "FULFILLED"] } },
            _sum: { amountPaise: true }
        });
        const gmv = (totalPayments._sum.amountPaise || 0) / 100; // in INR
        const totalPayouts = await prisma_1.default.gymPayout.aggregate({
            where: { status: "PAID" },
            _sum: { amountPaise: true }
        });
        const totalPaid = (totalPayouts._sum.amountPaise || 0) / 100;
        const pendingPayouts = await prisma_1.default.gymPayout.aggregate({
            where: { status: "PENDING" },
            _sum: { amountPaise: true }
        });
        const totalPending = (pendingPayouts._sum.amountPaise || 0) / 100;
        const recentPayouts = await prisma_1.default.gymPayout.findMany({
            include: {
                gym: {
                    select: {
                        id: true,
                        name: true,
                        customGymId: true,
                        ownerName: true,
                        contactPhone: true,
                        city: true,
                        state: true,
                        bankDetailsJson: true,
                    }
                }
            },
            orderBy: [{ status: "asc" }, { createdAt: "desc" }],
            take: 50
        });
        // Partner Gym Upfront Advance & Utilization Tracking:
        // Tracks upfront visits paid (10 visits per active membership) vs member visits utilized
        const activeMemberships = await prisma_1.default.membership.findMany({
            where: {
                status: "ACTIVE",
                primaryGymId: { not: null },
            },
            include: {
                primaryGym: {
                    select: {
                        id: true,
                        name: true,
                        customGymId: true,
                        city: true,
                        state: true,
                        monthlyPrice: true,
                        creditCost: true,
                        payoutModel: true,
                        payoutCommissionRate: true,
                        payoutFixedPerVisit: true,
                        bankDetailsJson: true,
                    },
                },
            },
        });
        const gymMap = new Map();
        for (const mem of activeMemberships) {
            if (!mem.primaryGym)
                continue;
            const gid = mem.primaryGym.id;
            if (!gymMap.has(gid)) {
                gymMap.set(gid, {
                    gymId: mem.primaryGym.id,
                    gymName: mem.primaryGym.name,
                    customGymId: mem.primaryGym.customGymId,
                    city: mem.primaryGym.city,
                    state: mem.primaryGym.state,
                    bankDetailsJson: mem.primaryGym.bankDetailsJson,
                    monthlyPrice: mem.primaryGym.monthlyPrice,
                    creditCost: mem.primaryGym.creditCost,
                    payoutModel: mem.primaryGym.payoutModel,
                    payoutCommissionRate: mem.primaryGym.payoutCommissionRate,
                    payoutFixedPerVisit: mem.primaryGym.payoutFixedPerVisit,
                    activeMembers: 0,
                    upfrontVisitsPaid: 0,
                    visitsUtilized: 0,
                });
            }
            const entry = gymMap.get(gid);
            entry.activeMembers += 1;
            const memVisits = mem.mandatoryVisits || 10;
            entry.upfrontVisitsPaid += memVisits;
            entry.visitsUtilized += mem.completedVisits || 0;
        }
        const gymAdvanceTracking = Array.from(gymMap.values()).map((item) => {
            const perVisitRate = Math.round((0, gymCommercial_1.visitPayoutInr)(item) * 100) / 100;
            const advanceVisitsRemaining = Math.max(0, item.upfrontVisitsPaid - item.visitsUtilized);
            const advanceFundsBalanceINR = Math.round(advanceVisitsRemaining * perVisitRate * 100) / 100;
            return {
                ...item,
                advanceVisitsRemaining,
                perVisitRateINR: perVisitRate,
                advanceFundsBalanceINR,
            };
        });
        res.json({
            gmv,
            totalPaid,
            totalPending,
            netRevenue: gmv - totalPaid,
            recentPayouts,
            gymAdvanceTracking,
        });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── GET /api/admin/feature-feedback ───────────────────────────────────────
router.get("/feature-feedback", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const rows = await prisma_1.default.featureFeedback.findMany({
            orderBy: { createdAt: "desc" },
            include: {
                user: { select: { id: true, name: true, email: true, phone: true } },
            },
        });
        const reviews = rows.map((row) => {
            const vote = (0, earlyAccess_1.parseVote)(row.comment);
            return {
                id: row.id,
                featureName: row.featureName,
                featureLabel: (0, earlyAccess_1.featureLabel)(row.featureName),
                choices: vote.choices,
                idea: vote.idea,
                createdAt: row.createdAt,
                user: row.user
                    ? {
                        id: row.user.id,
                        name: row.user.name,
                        email: row.user.email,
                        phone: row.user.phone,
                    }
                    : null,
            };
        });
        res.json({ reviews });
    }
    catch {
        console.error("Failed to load early access reviews");
        res.status(500).json({ error: "ServerError", message: "Could not load early access reviews." });
    }
});
// ─── GET /api/admin/support ────────────────────────────────────────────────
router.get("/support", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const tickets = await prisma_1.default.supportTicket.findMany({
            include: {
                user: { select: { id: true, name: true, email: true } },
                gym: { select: { id: true, name: true } },
                assignedTo: { select: { id: true, name: true } }
            },
            orderBy: { createdAt: "desc" }
        });
        res.json({ tickets });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── GET /api/admin/marketing/coupons ───────────────────────────────────────
router.get("/marketing/coupons", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const coupons = await prisma_1.default.marketingCoupon.findMany({
            orderBy: { createdAt: "desc" }
        });
        res.json({ coupons });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── POST /api/admin/marketing/coupons ──────────────────────────────────────
router.post("/marketing/coupons", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const { code, discountType, discountValue, usageLimit } = req.body;
        const coupon = await prisma_1.default.marketingCoupon.create({
            data: {
                code: code.toUpperCase(),
                discountType: discountType || "PERCENTAGE",
                discountValue: parseInt(discountValue, 10),
                usageLimit: usageLimit ? parseInt(usageLimit, 10) : null
            }
        });
        await prisma_1.default.adminAuditLog.create({
            data: {
                adminId: req.dbUserId,
                actionType: "CREATE_COUPON",
                targetId: coupon.id,
                details: `Created coupon ${coupon.code}`
            }
        });
        res.json({ coupon });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── PUT /api/admin/marketing/coupons/:id ───────────────────────────────────
router.put("/marketing/coupons/:id", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const id = req.params.id;
        const { isActive, usageLimit } = req.body;
        const coupon = await prisma_1.default.marketingCoupon.update({
            where: { id },
            data: {
                ...(isActive !== undefined && { isActive }),
                ...(usageLimit !== undefined && { usageLimit: usageLimit ? parseInt(usageLimit, 10) : null })
            }
        });
        await prisma_1.default.adminAuditLog.create({
            data: {
                adminId: req.dbUserId,
                actionType: "UPDATE_COUPON",
                targetId: coupon.id,
                details: `Updated coupon ${coupon.code}`
            }
        });
        res.json({ coupon });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── DELETE /api/admin/marketing/coupons/:id ────────────────────────────────
router.delete("/marketing/coupons/:id", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const id = req.params.id;
        const coupon = await prisma_1.default.marketingCoupon.delete({
            where: { id }
        });
        await prisma_1.default.adminAuditLog.create({
            data: {
                adminId: req.dbUserId,
                actionType: "DELETE_COUPON",
                targetId: coupon.id,
                details: `Deleted coupon ${coupon.code}`
            }
        });
        res.json({ success: true, message: "Coupon deleted successfully" });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── GET /api/admin/creators ────────────────────────────────────────────────
router.get("/creators", auth_1.requireAuth, requireAdmin, async (_req, res) => {
    try {
        const creators = await (0, creatorCodes_1.listCreatorsForAdmin)();
        res.json({ creators });
    }
    catch (err) {
        console.error("[admin/creators]", err);
        if (res.headersSent)
            return;
        res.status(500).json({
            error: "ServerError",
            message: "Could not load creator codes.",
        });
    }
});
// ─── POST /api/admin/creators ───────────────────────────────────────────────
router.post("/creators", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const name = typeof req.body?.name === "string" ? req.body.name : "";
        const code = typeof req.body?.code === "string" ? req.body.code : "";
        const city = typeof req.body?.city === "string" ? req.body.city : "";
        const creator = await (0, creatorCodes_1.createCreatorCode)({
            name,
            code,
            city,
            discountPercent: req.body?.discountPercent,
            commissionPercent: req.body?.commissionPercent,
            validDays: req.body?.validDays,
            expiresAt: req.body?.expiresAt,
        });
        await prisma_1.default.adminAuditLog.create({
            data: {
                adminId: req.dbUserId,
                actionType: "CREATE_CREATOR_CODE",
                targetId: creator.id,
                details: `Created creator code ${creator.code} for ${creator.creatorName} (${creator.discountPercent}% discount, ${creator.commissionPercent}% commission${creator.expiresAt ? `, expires ${creator.expiresAt}` : ""})`,
            },
        });
        res.json({ creator });
    }
    catch (err) {
        if (!err.statusCode) {
            try {
                await (0, creatorCodes_1.ensureCreatorTables)();
                const name = typeof req.body?.name === "string" ? req.body.name : "";
                const code = typeof req.body?.code === "string" ? req.body.code : "";
                const city = typeof req.body?.city === "string" ? req.body.city : "";
                const creator = await (0, creatorCodes_1.createCreatorCode)({
                    name,
                    code,
                    city,
                    discountPercent: req.body?.discountPercent,
                    commissionPercent: req.body?.commissionPercent,
                    validDays: req.body?.validDays,
                    expiresAt: req.body?.expiresAt,
                });
                res.json({ creator });
                return;
            }
            catch (retryErr) {
                err = retryErr;
            }
        }
        const status = err.statusCode || 500;
        res.status(status).json({
            error: err.code || "ServerError",
            message: status === 500 ? "Could not create that creator code." : err.message,
        });
    }
});
// ─── PATCH /api/admin/creators/:id ──────────────────────────────────────────
router.patch("/creators/:id", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const id = req.params.id;
        const { name, code, city, discountPercent, commissionPercent, isActive, validDays, expiresAt } = req.body ?? {};
        const hasField = typeof isActive === "boolean" ||
            name !== undefined ||
            code !== undefined ||
            city !== undefined ||
            discountPercent !== undefined ||
            commissionPercent !== undefined ||
            validDays !== undefined ||
            expiresAt !== undefined;
        if (!hasField) {
            res.status(400).json({ error: "ValidationError", message: "Provide at least one creator field to update." });
            return;
        }
        const creator = await (0, creatorCodes_1.updateCreatorCode)(id, {
            name,
            code,
            city,
            discountPercent,
            commissionPercent,
            isActive,
            validDays,
            expiresAt,
        });
        await prisma_1.default.adminAuditLog.create({
            data: {
                adminId: req.dbUserId,
                actionType: "UPDATE_CREATOR_CODE",
                targetId: id,
                details: `Updated ${creator.code} (${creator.creatorName}: ${creator.discountPercent}% discount, ${creator.commissionPercent}% commission, ${creator.isActive ? "active" : "paused"})`,
            },
        });
        res.json({ success: true, isActive: creator.isActive, creator });
    }
    catch (err) {
        const status = err.statusCode || 500;
        res.status(status).json({
            error: err.code || "ServerError",
            message: status === 500 ? "Could not update that creator code." : err.message,
        });
    }
});
// ─── DELETE /api/admin/creators/:id ─────────────────────────────────────────
router.delete("/creators/:id", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const id = req.params.id;
        const deleted = await (0, creatorCodes_1.deleteCreatorCode)(id);
        await prisma_1.default.adminAuditLog.create({
            data: {
                adminId: req.dbUserId,
                actionType: "DELETE_CREATOR_CODE",
                targetId: id,
                details: `Deleted creator code ${deleted.code}`,
            },
        });
        res.json({ success: true, code: deleted.code });
    }
    catch (err) {
        const status = err.statusCode || 500;
        res.status(status).json({
            error: err.code || "ServerError",
            message: status === 500 ? "Could not delete that creator code." : err.message,
        });
    }
});
// ─── GET /api/admin/audit-logs ──────────────────────────────────────────────
router.get("/audit-logs", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const logs = await prisma_1.default.adminAuditLog.findMany({
            include: {
                admin: { select: { id: true, name: true, email: true } }
            },
            orderBy: { createdAt: "desc" },
            take: 100
        });
        res.json({ logs });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── GET /api/admin/settings ─────────────────────────────────────────────────
router.get("/settings", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const settings = await (0, settings_1.getSystemSettings)();
        res.json(settings);
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── PUT /api/admin/settings ─────────────────────────────────────────────────
router.put("/settings", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const existing = await (0, settings_1.getSystemSettings)();
        const { creditPurchasePrice, creditConversionValue, cashExpiryDays, initialVisitCut, geofenceRadiusMeters, geofenceMaxAccuracyMeters, geofenceDwellMinutes, marketingAdSpendPaise, marketingAdSpendInr, androidLatestVersionCode, androidMinVersionCode, androidLatestVersionName, androidUpdateNotes, referralsEnabled, payoutsEnabled, signupsEnabled, couponsEnabled, } = req.body;
        const existingAny = existing;
        const rawLatest = androidLatestVersionCode !== undefined
            ? Math.floor(Number(androidLatestVersionCode))
            : Number(existingAny.androidLatestVersionCode ?? 7);
        const nextLatestVersionCode = Number.isFinite(rawLatest) && rawLatest >= 1 ? rawLatest : 7;
        const rawMin = androidMinVersionCode !== undefined
            ? Math.floor(Number(androidMinVersionCode))
            : Number(existingAny.androidMinVersionCode ?? 1);
        const nextMinVersionCode = Number.isFinite(rawMin) && rawMin >= 1
            ? Math.min(rawMin, nextLatestVersionCode)
            : 1;
        const nextVersionName = typeof androidLatestVersionName === "string" && androidLatestVersionName.trim()
            ? androidLatestVersionName.trim().slice(0, 32)
            : String(existingAny.androidLatestVersionName || "1.0.0");
        const nextUpdateNotes = androidUpdateNotes === null
            ? null
            : typeof androidUpdateNotes === "string"
                ? (androidUpdateNotes.trim().slice(0, 500) || null)
                : (existingAny.androidUpdateNotes ?? null);
        const nextRadius = geofenceRadiusMeters !== undefined
            ? (0, geofence_1.clampDefaultGeofenceRadius)(geofenceRadiusMeters)
            : (0, geofence_1.clampDefaultGeofenceRadius)(existing.geofenceRadiusMeters);
        const nextMaxAccuracy = geofenceMaxAccuracyMeters !== undefined
            ? (0, geofence_1.clampMaxAccuracyMeters)(geofenceMaxAccuracyMeters)
            : (0, geofence_1.clampMaxAccuracyMeters)(existing.geofenceMaxAccuracyMeters);
        const nextDwell = geofenceDwellMinutes !== undefined
            ? (0, geofence_1.clampDwellMinutes)(geofenceDwellMinutes)
            : (0, geofence_1.clampDwellMinutes)(existing.geofenceDwellMinutes);
        const convertedInrPaise = (0, economyMetrics_1.adSpendInrToPaise)(marketingAdSpendInr);
        const nextAdSpendPaise = marketingAdSpendPaise !== undefined
            ? (0, economyMetrics_1.clampAdSpendPaise)(marketingAdSpendPaise, existing.marketingAdSpendPaise)
            : convertedInrPaise !== null
                ? convertedInrPaise
                : (0, economyMetrics_1.clampAdSpendPaise)(existing.marketingAdSpendPaise, 0);
        const settings = await prisma_1.default.systemSettings.upsert({
            where: { id: "default" },
            update: {
                ...(creditPurchasePrice !== undefined ? { creditPurchasePrice: Number(creditPurchasePrice) } : {}),
                ...(creditConversionValue !== undefined ? { creditConversionValue: Number(creditConversionValue) } : {}),
                ...(cashExpiryDays !== undefined ? { cashExpiryDays: Number(cashExpiryDays) } : {}),
                ...(initialVisitCut !== undefined ? { initialVisitCut: Number(initialVisitCut) } : {}),
                geofenceRadiusMeters: nextRadius,
                geofenceMaxAccuracyMeters: nextMaxAccuracy,
                geofenceDwellMinutes: nextDwell,
                marketingAdSpendPaise: nextAdSpendPaise,
                androidLatestVersionCode: nextLatestVersionCode,
                androidMinVersionCode: nextMinVersionCode,
                androidLatestVersionName: nextVersionName,
                androidUpdateNotes: nextUpdateNotes,
                ...(referralsEnabled !== undefined ? { referralsEnabled: Boolean(referralsEnabled) } : {}),
                ...(payoutsEnabled !== undefined ? { payoutsEnabled: Boolean(payoutsEnabled) } : {}),
                ...(signupsEnabled !== undefined ? { signupsEnabled: Boolean(signupsEnabled) } : {}),
                ...(couponsEnabled !== undefined ? { couponsEnabled: Boolean(couponsEnabled) } : {}),
            },
            create: {
                id: "default",
                creditPurchasePrice: creditPurchasePrice ?? existing.creditPurchasePrice ?? 10,
                creditConversionValue: creditConversionValue ?? existing.creditConversionValue ?? 8,
                cashExpiryDays: cashExpiryDays ?? existing.cashExpiryDays ?? 15,
                initialVisitCut: initialVisitCut ?? existing.initialVisitCut ?? 10,
                geofenceRadiusMeters: nextRadius,
                geofenceMaxAccuracyMeters: nextMaxAccuracy,
                geofenceDwellMinutes: nextDwell,
                marketingAdSpendPaise: nextAdSpendPaise,
                androidLatestVersionCode: nextLatestVersionCode,
                androidMinVersionCode: nextMinVersionCode,
                androidLatestVersionName: nextVersionName,
                androidUpdateNotes: nextUpdateNotes,
                referralsEnabled: referralsEnabled !== undefined ? Boolean(referralsEnabled) : true,
                payoutsEnabled: payoutsEnabled !== undefined ? Boolean(payoutsEnabled) : true,
                signupsEnabled: signupsEnabled !== undefined ? Boolean(signupsEnabled) : true,
                couponsEnabled: couponsEnabled !== undefined ? Boolean(couponsEnabled) : true,
            },
        });
        await prisma_1.default.adminAuditLog.create({
            data: {
                adminId: req.dbUserId,
                actionType: "UPDATE_SETTINGS",
                details: `Updated system settings (adSpend: ₹${Math.round(nextAdSpendPaise / 100)}, geofence: ${nextRadius}m, maxAcc: ${nextMaxAccuracy}m, dwell: ${nextDwell}m)`,
            },
        });
        res.json({ message: "Settings updated successfully", settings });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── GET /api/admin/users/:id/history ─────────────────────────────────────────
router.get("/users/:id/history", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const userId = req.params.id;
        const [user, bookings, transactions, locationAlerts] = await Promise.all([
            prisma_1.default.user.findUnique({
                where: { id: userId },
                include: {
                    membership: {
                        include: {
                            plan: true,
                            primaryGym: { select: { id: true, name: true, city: true, address: true } }
                        }
                    },
                    wallet: true,
                    gymsOwned: {
                        select: { id: true, name: true, city: true, authMode: true, deskPin: true }
                    },
                    _count: {
                        select: {
                            bookings: { where: { status: { in: ["CONFIRMED", "CHECKED_IN", "COMPLETED"] } } },
                            locationAlerts: true,
                        }
                    }
                }
            }),
            prisma_1.default.booking.findMany({
                where: { userId },
                include: { gym: { select: { name: true, city: true, address: true } } },
                orderBy: { createdAt: "desc" },
                take: 20
            }),
            prisma_1.default.creditTransaction.findMany({
                where: { userId },
                orderBy: { createdAt: "desc" },
                take: 15
            }),
            prisma_1.default.locationAlert.findMany({
                where: { userId },
                include: { gym: { select: { name: true, city: true } } },
                orderBy: { detectedAt: "desc" },
                take: 10
            }).catch(() => [])
        ]);
        if (!user) {
            res.status(404).json({ error: "NotFound", message: "User not found." });
            return;
        }
        res.json({ user, bookings, transactions, locationAlerts });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── GET /api/admin/location-alerts ───────────────────────────────────────────
router.get("/location-alerts", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const status = req.query.status;
        const page = Math.max(1, parseInt(req.query.page || "1", 10));
        const limit = Math.max(1, Math.min(100, parseInt(req.query.limit || "10", 10)));
        const search = (req.query.search || "").trim();
        const where = {};
        if (status && status !== "ALL") {
            where.status = status;
        }
        if (search) {
            where.OR = [
                { user: { name: { contains: search } } },
                { user: { phone: { contains: search } } },
                { user: { email: { contains: search } } },
                { gym: { name: { contains: search } } },
                { gym: { city: { contains: search } } },
            ];
        }
        const [alerts, total, countsByStatus] = await Promise.all([
            prisma_1.default.locationAlert.findMany({
                where,
                include: {
                    user: {
                        select: {
                            id: true,
                            name: true,
                            phone: true,
                            email: true,
                            avatarUrl: true,
                            dob: true,
                            membership: {
                                select: { status: true, plan: { select: { name: true } } }
                            }
                        }
                    },
                    gym: {
                        select: {
                            id: true,
                            name: true,
                            city: true,
                            address: true,
                            contactPhone: true,
                            geofenceRadiusMeters: true,
                        }
                    }
                },
                orderBy: { detectedAt: "desc" },
                skip: (page - 1) * limit,
                take: limit,
            }),
            prisma_1.default.locationAlert.count({ where }),
            prisma_1.default.locationAlert.groupBy({
                by: ["status"],
                _count: { _all: true },
            }),
        ]);
        const sysSettings = await (0, settings_1.getSystemSettings)();
        const totalPages = Math.ceil(total / limit) || 1;
        const counts = countsByStatus.reduce((acc, curr) => {
            acc[curr.status] = curr._count._all;
            return acc;
        }, {});
        res.json({
            alerts,
            geofenceConfig: {
                geofenceRadiusMeters: (0, geofence_1.clampDefaultGeofenceRadius)(sysSettings.geofenceRadiusMeters),
                geofenceMaxAccuracyMeters: (0, geofence_1.clampMaxAccuracyMeters)(sysSettings.geofenceMaxAccuracyMeters),
                geofenceDwellMinutes: (0, geofence_1.clampDwellMinutes)(sysSettings.geofenceDwellMinutes),
            },
            pagination: { page, limit, total, totalPages },
            counts: {
                ALL: Object.values(counts).reduce((a, b) => a + b, 0),
                FLAGGED: counts.FLAGGED || 0,
                CONTACTED: counts.CONTACTED || 0,
                RESOLVED: counts.RESOLVED || 0,
            }
        });
    }
    catch (err) {
        console.error("[Admin Location Alerts Error]", err);
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── PATCH /api/admin/location-alerts/:id ─────────────────────────────────────
router.patch("/location-alerts/:id", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const alertId = req.params.id;
        const { status, adminNotes } = req.body;
        const updated = await prisma_1.default.locationAlert.update({
            where: { id: alertId },
            data: {
                ...(status ? { status } : {}),
                ...(adminNotes !== undefined ? { adminNotes } : {}),
            },
            include: {
                user: { select: { id: true, name: true, phone: true } },
                gym: { select: { id: true, name: true } },
            }
        });
        res.json({ success: true, alert: updated });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── GET /api/admin/memberships ──────────────────────────────────────────────
router.get("/memberships", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const memberships = await prisma_1.default.membership.findMany({
            include: {
                user: { select: { id: true, name: true, email: true, phone: true } },
                plan: { select: { name: true, monthlyCredits: true } },
                gymPlan: { select: { name: true } },
                primaryGym: { select: { id: true, name: true, city: true } },
            },
            orderBy: { createdAt: "desc" }
        });
        res.json({ memberships });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── PUT /api/admin/memberships/:id/approval ─────────────────────────────────
router.put("/memberships/:id/approval", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const membershipId = req.params.id;
        const nextStatus = req.body?.gymApprovalStatus === "PENDING" ? "PENDING" : "APPROVED";
        const membership = await prisma_1.default.membership.update({
            where: { id: membershipId },
            data: {
                gymApprovalStatus: nextStatus,
                gymApprovedAt: nextStatus === "APPROVED" ? new Date() : null,
            },
            include: {
                user: { select: { id: true, name: true } },
                primaryGym: { select: { id: true, name: true } },
            },
        });
        if (nextStatus === "APPROVED") {
            await (0, gymApprovals_1.markGymApproved)(prisma_1.default, membership.userId, membership.primaryGymId);
        }
        else {
            await (0, gymApprovals_1.revokeGymApproval)(prisma_1.default, membership.userId, membership.primaryGymId);
        }
        await prisma_1.default.adminAuditLog.create({
            data: {
                adminId: req.dbUserId,
                actionType: "UPDATE_GYM_APPROVAL",
                targetId: membership.id,
                details: `Set gym approval to ${nextStatus} for ${membership.user?.name || membership.userId}`,
            },
        });
        res.json({ membership });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── GET /api/admin/gyms/:id/approvals ───────────────────────────────────────
router.get("/gyms/:id/approvals", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const gymId = req.params.id;
        const approvals = await (0, gymApprovals_1.listGymApprovalsForGym)(prisma_1.default, gymId);
        res.json({ approvals });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── DELETE /api/admin/gyms/:id/approvals/:userId ────────────────────────────
router.delete("/gyms/:id/approvals/:userId", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const gymId = req.params.id;
        const userId = req.params.userId;
        await (0, gymApprovals_1.revokeGymApproval)(prisma_1.default, userId, gymId);
        await prisma_1.default.adminAuditLog.create({
            data: {
                adminId: req.dbUserId,
                actionType: "REVOKE_GYM_APPROVAL",
                targetId: `${userId}:${gymId}`,
                details: `Removed saved gym approval for user ${userId} at gym ${gymId}`,
            },
        });
        res.json({ revoked: true });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── PUT /api/admin/memberships/:id/status ───────────────────────────────────
router.put("/memberships/:id/status", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const { status } = req.body;
        const membershipId = req.params.id;
        const membership = await prisma_1.default.membership.update({
            where: { id: membershipId },
            data: { status }
        });
        await prisma_1.default.adminAuditLog.create({
            data: {
                adminId: req.dbUserId,
                actionType: "UPDATE_MEMBERSHIP",
                targetId: membership.id,
                details: `Updated membership status to ${status}`
            }
        });
        res.json({ membership });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── GET /api/admin/content ──────────────────────────────────────────────────
router.get("/content", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const content = await prisma_1.default.systemContent.findMany();
        res.json({ content });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── POST /api/admin/content ─────────────────────────────────────────────────
router.post("/content", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const { key, value } = req.body;
        const content = await prisma_1.default.systemContent.upsert({
            where: { key },
            update: { value },
            create: { key, value }
        });
        await prisma_1.default.adminAuditLog.create({
            data: {
                adminId: req.dbUserId,
                actionType: "UPDATE_CONTENT",
                details: `Updated content for key: ${key}`
            }
        });
        res.json({ content });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── POST /api/admin/notifications/broadcast ─────────────────────────────────
router.post("/notifications/broadcast", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const { title, body, userId } = req.body;
        if (userId) {
            await prisma_1.default.notification.create({
                data: { userId, title, body }
            });
        }
        else {
            // In a real system, you'd queue this. For MVP, we insert for all active users (limited for safety).
            const users = await prisma_1.default.user.findMany({ take: 1000, select: { id: true } });
            const notifications = users.map(u => ({
                userId: u.id,
                title,
                body
            }));
            await prisma_1.default.notification.createMany({ data: notifications });
        }
        await prisma_1.default.adminAuditLog.create({
            data: {
                adminId: req.dbUserId,
                actionType: "SEND_BROADCAST",
                details: `Sent broadcast: ${title} to ${userId ? 'Specific User' : 'All Users'}`
            }
        });
        res.json({ message: "Content updated successfully" });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── GLOBAL MEMBERSHIP PLANS ─────────────────────────────────────────────────
router.get("/plans", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const plans = await prisma_1.default.membershipPlan.findMany({
            orderBy: { priceInPaise: "asc" }
        });
        res.json({ plans });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
router.post("/plans", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const { name, tier, priceInPaise, monthlyCredits, durationDays, features } = req.body;
        const plan = await prisma_1.default.membershipPlan.create({
            data: {
                name,
                tier,
                priceInPaise,
                monthlyCredits,
                durationDays,
                features
            }
        });
        res.json({ plan });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
router.delete("/plans/:id", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const id = req.params.id;
        await prisma_1.default.membershipPlan.delete({
            where: { id }
        });
        res.json({ message: "Plan deleted successfully" });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── POST /api/admin/marketplace/image ───────────────────────────────────────
router.post("/marketplace/image", auth_1.requireAuth, requireAdmin, acceptProductImage, async (req, res) => {
    if (!req.file) {
        res.status(400).json({ error: "ValidationError", message: "Choose an image file." });
        return;
    }
    res.json({ url: (0, uploads_1.publicUploadUrl)(`/uploads/${req.file.filename}`) });
});
// ─── GET /api/admin/marketplace ──────────────────────────────────────────────
router.get("/marketplace", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const items = await prisma_1.default.marketplaceItem.findMany({
            orderBy: { createdAt: "desc" }
        });
        res.json({ items: items.map((item) => (0, marketplaceItem_1.presentMarketplaceItem)(item)) });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
const MARKETPLACE_ORDER_STATUSES = new Set(["PLACED", "PROCESSING", "COMPLETED", "ENQUIRY", "CANCELLED"]);
router.get("/marketplace/orders", auth_1.requireAuth, requireAdmin, async (_req, res) => {
    try {
        const orders = await prisma_1.default.marketplaceOrder.findMany({
            orderBy: { createdAt: "desc" },
            take: 200,
            include: {
                item: { select: { id: true, title: true, imageUrl: true, imageUrls: true, pricePaise: true } },
                user: { select: { id: true, name: true, phone: true, email: true } },
            },
        });
        res.json({
            orders: orders.map((order) => ({
                ...order,
                item: (0, marketplaceItem_1.presentMarketplaceItem)(order.item),
            })),
        });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
router.patch("/marketplace/orders/status", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const status = typeof req.body?.status === "string" ? req.body.status.trim().toUpperCase() : "";
        const ids = Array.isArray(req.body?.ids)
            ? req.body.ids.filter((id) => typeof id === "string" && id.trim().length > 0).slice(0, 40)
            : [];
        if (!MARKETPLACE_ORDER_STATUSES.has(status) || ids.length === 0) {
            res.status(400).json({ error: "ValidationError", message: "Choose a status and at least one order line." });
            return;
        }
        const result = await prisma_1.default.marketplaceOrder.updateMany({
            where: { id: { in: ids } },
            data: { status },
        });
        await prisma_1.default.adminAuditLog.create({
            data: {
                adminId: req.dbUserId,
                actionType: "UPDATE_MARKETPLACE_ORDER",
                targetId: ids[0],
                details: `Set ${result.count} shop line(s) to ${status}`,
            },
        });
        res.json({ updated: result.count, status });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── POST /api/admin/marketplace ─────────────────────────────────────────────
router.post("/marketplace", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const parsed = (0, marketplaceItem_1.readMarketplaceWrite)(req.body ?? {});
        if ("error" in parsed) {
            res.status(400).json({ error: "ValidationError", message: parsed.error });
            return;
        }
        const item = await prisma_1.default.marketplaceItem.create({
            data: {
                title: parsed.title,
                description: parsed.description,
                pricePaise: parsed.pricePaise,
                imageUrl: parsed.imageUrl,
                imageUrls: parsed.imageUrls,
                inStock: parsed.inStock,
                storeCategory: parsed.storeCategory,
                sizes: parsed.sizes,
                colors: parsed.colors,
                brand: parsed.brand,
                info: parsed.info,
                pack: parsed.pack,
                optionLabel: parsed.optionLabel,
                mrpPaise: parsed.mrpPaise,
                variants: parsed.variants,
                specs: parsed.specs,
            }
        });
        await prisma_1.default.adminAuditLog.create({
            data: {
                adminId: req.dbUserId,
                actionType: "CREATE_MARKETPLACE_ITEM",
                targetId: item.id,
                details: `Created item: ${parsed.title}`
            }
        });
        res.json({ item });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── PUT /api/admin/marketplace/:id ──────────────────────────────────────────
router.put("/marketplace/:id", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const id = req.params.id;
        const parsed = (0, marketplaceItem_1.readMarketplaceWrite)(req.body ?? {});
        if ("error" in parsed) {
            res.status(400).json({ error: "ValidationError", message: parsed.error });
            return;
        }
        const item = await prisma_1.default.marketplaceItem.update({
            where: { id },
            data: {
                title: parsed.title,
                description: parsed.description,
                pricePaise: parsed.pricePaise,
                imageUrl: parsed.imageUrl,
                imageUrls: parsed.imageUrls,
                inStock: parsed.inStock,
                storeCategory: parsed.storeCategory,
                sizes: parsed.sizes,
                colors: parsed.colors,
                brand: parsed.brand,
                info: parsed.info,
                pack: parsed.pack,
                optionLabel: parsed.optionLabel,
                mrpPaise: parsed.mrpPaise,
                variants: parsed.variants,
                specs: parsed.specs,
            }
        });
        await prisma_1.default.adminAuditLog.create({
            data: {
                adminId: req.dbUserId,
                actionType: "UPDATE_MARKETPLACE_ITEM",
                targetId: item.id,
                details: `Updated item: ${item.title}`
            }
        });
        res.json({ item });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── DELETE /api/admin/marketplace/:id ───────────────────────────────────────
router.delete("/marketplace/:id", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const id = req.params.id;
        // Delete any dependent orders first to avoid foreign key errors
        await prisma_1.default.marketplaceOrder.deleteMany({
            where: { itemId: id }
        });
        await prisma_1.default.marketplaceItem.delete({
            where: { id }
        });
        await prisma_1.default.adminAuditLog.create({
            data: {
                adminId: req.dbUserId,
                actionType: "DELETE_MARKETPLACE_ITEM",
                targetId: id,
                details: `Deleted item: ${id}`
            }
        });
        res.json({ success: true });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── GET /api/admin/trial-gyms ───────────────────────────────────────────────
router.get("/trial-gyms", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const trialGyms = await prisma_1.default.trialGym.findMany({
            include: {
                _count: {
                    select: { votes: true }
                }
            },
            orderBy: { createdAt: "desc" }
        });
        res.json({ trialGyms });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── POST /api/admin/trial-gyms ──────────────────────────────────────────────
router.post("/trial-gyms", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const { name, city, area, description, imageUrl } = req.body;
        const trialGym = await prisma_1.default.trialGym.create({
            data: {
                name,
                city,
                area,
                description,
                imageUrl
            }
        });
        await prisma_1.default.adminAuditLog.create({
            data: {
                adminId: req.dbUserId,
                actionType: "CREATE_TRIAL_GYM",
                targetId: trialGym.id,
                details: `Created trial gym: ${name}`
            }
        });
        res.json({ trialGym });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── PUT /api/admin/trial-gyms/:id ───────────────────────────────────────────
router.put("/trial-gyms/:id", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const { name, city, area, description, imageUrl } = req.body;
        const trialGym = await prisma_1.default.trialGym.update({
            where: { id: req.params.id },
            data: {
                name,
                city,
                area,
                description,
                imageUrl
            }
        });
        await prisma_1.default.adminAuditLog.create({
            data: {
                adminId: req.dbUserId,
                actionType: "UPDATE_TRIAL_GYM",
                targetId: trialGym.id,
                details: `Updated trial gym: ${name}`
            }
        });
        res.json({ trialGym });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── DELETE /api/admin/trial-gyms/:id ────────────────────────────────────────
router.delete("/trial-gyms/:id", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const trialGymId = req.params.id;
        await prisma_1.default.trialGym.delete({
            where: { id: trialGymId }
        });
        await prisma_1.default.adminAuditLog.create({
            data: {
                adminId: req.dbUserId,
                actionType: "DELETE_TRIAL_GYM",
                targetId: trialGymId,
                details: `Deleted trial gym: ${trialGymId}`
            }
        });
        res.json({ success: true, message: "Trial gym deleted successfully" });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── PUT /api/admin/support/:id/status ─────────────────────────────────────
router.put("/support/:id/status", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const { status } = req.body;
        const ticket = await prisma_1.default.supportTicket.update({
            where: { id: req.params.id },
            data: { status }
        });
        await prisma_1.default.adminAuditLog.create({
            data: {
                adminId: req.dbUserId,
                actionType: "UPDATE_TICKET_STATUS",
                targetId: ticket.id,
                details: `Updated ticket ${ticket.id} status to ${status}`
            }
        });
        res.json({ ticket });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── POST /api/admin/payouts/process ───────────────────────────────────────
router.post("/payouts/process", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const { payoutId, referenceNote } = req.body || {};
        const whereClause = { status: "PENDING" };
        if (payoutId) {
            whereClause.id = payoutId;
        }
        const updateData = {
            status: "PAID",
            payoutDate: new Date()
        };
        if (referenceNote && typeof referenceNote === "string") {
            updateData.referenceNote = referenceNote.trim();
        }
        const result = await prisma_1.default.gymPayout.updateMany({
            where: whereClause,
            data: updateData
        });
        await prisma_1.default.adminAuditLog.create({
            data: {
                adminId: req.dbUserId,
                actionType: "PROCESS_PAYOUTS",
                targetId: payoutId || "BULK",
                details: payoutId ? `Processed single payout ${payoutId}` : `Processed ${result.count} pending payouts`
            }
        });
        res.json({ message: "Payout processed successfully", count: result.count });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── GET /api/admin/gym-applications ───────────────────────────────────────
router.get("/gym-applications", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const applications = await prisma_1.default.gymApplication.findMany({
            where: { status: "PENDING" },
            include: {
                gym: { include: { owner: { select: { name: true, email: true } } } }
            },
            orderBy: { createdAt: "desc" }
        });
        res.json({ applications });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── PUT /api/admin/gym-applications/:id ───────────────────────────────────
router.put("/gym-applications/:id", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const { status } = req.body;
        const application = await prisma_1.default.gymApplication.update({
            where: { id: req.params.id },
            data: { status }
        });
        if (status === "APPROVED") {
            await prisma_1.default.gym.update({
                where: { id: application.gymId },
                data: {
                    isVerified: true,
                    isActive: true
                }
            });
            const gym = await prisma_1.default.gym.findUnique({
                where: { id: application.gymId },
                include: { owner: { select: { id: true, portalUsername: true, passwordHash: true, passkeyHash: true } } },
            });
            if (gym?.ownerId) {
                await prisma_1.default.user.update({
                    where: { id: gym.ownerId },
                    data: { systemRole: "GYM_OWNER" }
                });
            }
            const ownerReady = Boolean(gym?.owner?.portalUsername && gym.owner.passwordHash && gym.owner.passkeyHash);
            if (!ownerReady) {
                await prisma_1.default.adminAuditLog.create({
                    data: {
                        adminId: req.dbUserId,
                        actionType: "EVALUATE_GYM_APPLICATION",
                        targetId: application.id,
                        details: `Updated gym application ${application.id} to ${status}`
                    }
                });
                res.json({
                    application,
                    message: "Application approved. Open this gym and set a username, password, and passkey before the owner can sign in.",
                });
                return;
            }
        }
        await prisma_1.default.adminAuditLog.create({
            data: {
                adminId: req.dbUserId,
                actionType: "EVALUATE_GYM_APPLICATION",
                targetId: application.id,
                details: `Updated gym application ${application.id} to ${status}`
            }
        });
        res.json({ application });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── DELETE /api/admin/gyms/:id ──────────────────────────────────────────────
router.delete("/gyms/:id", auth_1.requireAuth, requireAdmin, async (req, res) => {
    try {
        const gymId = req.params.id;
        // First delete any related applications
        await prisma_1.default.gymApplication.deleteMany({
            where: { gymId }
        });
        // Delete the gym
        await prisma_1.default.gym.delete({
            where: { id: gymId }
        });
        await prisma_1.default.adminAuditLog.create({
            data: {
                adminId: req.dbUserId,
                actionType: "DELETE_GYM",
                targetId: gymId,
                details: `Deleted gym ${gymId}`
            }
        });
        res.json({ success: true, message: "Gym deleted successfully" });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── GET /api/admin/admins ───────────────────────────────────────────────────
router.get("/admins", auth_1.requireAuth, requireAdmin, async (_req, res) => {
    const admins = await prisma_1.default.user.findMany({
        where: { systemRole: "ADMIN" },
        select: {
            id: true,
            name: true,
            email: true,
            adminProfile: { select: { roleType: true } },
        },
        orderBy: { name: "asc" },
    });
    res.json({
        admins: admins.map((admin) => ({
            id: admin.id,
            name: admin.name,
            email: admin.email,
            roleType: admin.adminProfile?.roleType ?? "FOUNDER",
        })),
    });
});
// ─── PUT /api/admin/admins/:userId ───────────────────────────────────────────
router.put("/admins/:userId", auth_1.requireAuth, requireAdmin, async (req, res) => {
    const roleType = String(req.body?.roleType ?? "");
    if (!ADMIN_ROLES.includes(roleType)) {
        res.status(400).json({ error: "ValidationError", message: "Choose a valid admin role." });
        return;
    }
    const userId = req.params.userId;
    const target = await prisma_1.default.user.findUnique({ where: { id: userId }, select: { id: true, systemRole: true } });
    if (!target || target.systemRole !== "ADMIN") {
        res.status(404).json({ error: "NotFound", message: "That user is not an admin." });
        return;
    }
    const profile = await prisma_1.default.adminProfile.upsert({
        where: { userId },
        update: { roleType: roleType },
        create: { userId, roleType: roleType },
    });
    await prisma_1.default.adminAuditLog.create({
        data: {
            adminId: req.dbUserId,
            actionType: "SET_ADMIN_ROLE",
            targetId: userId,
            details: `Set admin role to ${profile.roleType}`,
        },
    });
    res.json({ userId, roleType: profile.roleType });
});
// ─── GET /api/admin/invoices ─────────────────────────────────────────────────
router.get("/invoices", auth_1.requireAuth, requireAdmin, async (req, res) => {
    const limit = Math.min(200, Math.max(1, parseInt(String(req.query.limit || "50"), 10) || 50));
    const query = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const where = query
        ? {
            OR: [
                { invoiceNumber: { contains: query } },
                { originalInvoiceNumber: { contains: query } },
                { userId: { contains: query } },
                { gatewayOrderId: { contains: query } },
            ],
        }
        : undefined;
    const rows = await prisma_1.default.taxInvoice.findMany({
        where,
        orderBy: { issuedAt: "desc" },
        take: limit,
        select: {
            id: true,
            invoiceNumber: true,
            documentType: true,
            situation: true,
            fyCode: true,
            userId: true,
            orderId: true,
            gatewayOrderId: true,
            originalInvoiceId: true,
            originalInvoiceNumber: true,
            paidPaise: true,
            taxablePaise: true,
            cgstPaise: true,
            sgstPaise: true,
            totalTaxPaise: true,
            creditAdjustedPaise: true,
            emailedAt: true,
            issuedAt: true,
            retainUntil: true,
        },
    });
    res.json({ invoices: rows });
});
// ─── POST /api/admin/invoices/:id/credit-note ────────────────────────────────
router.post("/invoices/:id/credit-note", auth_1.requireAuth, requireAdmin, async (req, res) => {
    const targetId = String(req.params.id || "").trim();
    const amountPaise = Number(req.body?.amountPaise);
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "Cancellation / refund";
    if (!targetId || !Number.isInteger(amountPaise) || amountPaise <= 0) {
        res.status(400).json({ error: "ValidationError", message: "Valid original invoice ID and positive integer amountPaise required." });
        return;
    }
    try {
        const creditNote = await (0, invoices_1.issueCreditNote)({
            originalInvoiceIdOrNumber: targetId,
            creditGrossPaise: amountPaise,
            reason,
        });
        await prisma_1.default.adminAuditLog.create({
            data: {
                adminId: req.dbUserId,
                actionType: "ISSUE_CREDIT_NOTE",
                targetId: creditNote.id,
                details: `Issued credit note ${creditNote.invoiceNumber} for ₹${(amountPaise / 100).toFixed(2)} (${reason})`,
            },
        });
        res.status(201).json({
            creditNote: creditNote.document,
            invoiceNumber: creditNote.invoiceNumber,
            id: creditNote.id,
        });
    }
    catch (err) {
        const coded = err;
        res.status(coded.statusCode || 400).json({
            error: coded.code || "CreditNoteFailed",
            message: coded.message || "Could not issue credit note.",
        });
    }
});
exports.default = router;
//# sourceMappingURL=admin.js.map