"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const express_validator_1 = require("express-validator");
const multer_1 = __importDefault(require("multer"));
const fs_1 = __importDefault(require("fs"));
const prisma_1 = __importDefault(require("../lib/prisma"));
const phone_1 = require("../lib/phone");
const auth_1 = require("../middleware/auth");
const launchReferral_1 = require("../lib/launchReferral");
const referral_1 = require("../lib/referral");
const referralRewards_1 = require("../lib/referralRewards");
const otpStore_1 = require("../lib/otpStore");
const membershipActivate_1 = require("../services/membershipActivate");
const pricingEngine_1 = require("../lib/pricingEngine");
const visitMath_1 = require("../lib/visitMath");
const deleteAccount_1 = require("../lib/deleteAccount");
function parseDob(value) {
    if (!value || typeof value !== "string")
        return null;
    const trimmed = value.trim();
    let day, month, year;
    const slashMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
    const dashMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(trimmed);
    if (slashMatch) {
        day = Number(slashMatch[1]);
        month = Number(slashMatch[2]);
        year = Number(slashMatch[3]);
    }
    else if (dashMatch) {
        year = Number(dashMatch[1]);
        month = Number(dashMatch[2]);
        day = Number(dashMatch[3]);
    }
    else {
        const d = new Date(trimmed);
        if (isNaN(d.getTime()))
            return null;
        year = d.getUTCFullYear();
        month = d.getUTCMonth() + 1;
        day = d.getUTCDate();
    }
    const date = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day)
        return null;
    if (year < 1900 || date.getTime() > Date.now())
        return null;
    return date;
}
function isAtLeast18(date) {
    const cutoff = new Date(Date.UTC(date.getUTCFullYear() + 18, date.getUTCMonth(), date.getUTCDate(), 12, 0, 0));
    return cutoff.getTime() <= Date.now();
}
function formatDob(value) {
    if (!value)
        return null;
    const day = String(value.getUTCDate()).padStart(2, "0");
    const month = String(value.getUTCMonth() + 1).padStart(2, "0");
    return `${day}/${month}/${value.getUTCFullYear()}`;
}
const uploads_1 = require("../lib/uploads");
const router = (0, express_1.Router)();
// Avatars are stored on this server's disk (server/uploads) and served from /uploads by index.ts.
const upload = (0, multer_1.default)({
    storage: multer_1.default.diskStorage({
        destination: (_req, _file, cb) => {
            const dir = (0, uploads_1.getUploadsDir)();
            fs_1.default.mkdirSync(dir, { recursive: true });
            cb(null, dir);
        },
        filename: (_req, file, cb) => {
            const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
            const extByType = {
                "image/jpeg": ".jpg",
                "image/png": ".png",
                "image/webp": ".webp",
            };
            cb(null, `avatar-${uniqueSuffix}${extByType[file.mimetype] || ".jpg"}`);
        },
    }),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
        const allowed = new Set(["image/jpeg", "image/png", "image/webp"]);
        if (!allowed.has(file.mimetype)) {
            cb(new Error("Only JPEG, PNG, and WebP images are allowed."));
            return;
        }
        cb(null, true);
    },
});
// ─── GET /api/users/me ────────────────────────────────────────────────────────
/**
 * Returns the authenticated user's full profile with membership, wallet, and referral stats.
 * This is the "load everything" endpoint called on app boot / profile screen.
 */
router.get("/me", auth_1.requireAuth, async (req, res) => {
    await (0, membershipActivate_1.rolloverPendingRenewalIfDue)(req.dbUserId).catch(() => { });
    const user = await prisma_1.default.user.findUnique({
        where: { id: req.dbUserId },
        include: {
            wallet: true,
            membership: {
                include: { plan: true, primaryGym: true },
            },
        },
    });
    if (!user) {
        res.status(404).json({ error: "UserNotFound" });
        return;
    }
    // Ensure user has an actual unique random referral code saved in PostgreSQL
    let userReferralCode = user.referralCode;
    if (!userReferralCode) {
        userReferralCode = await (0, referral_1.generateUniqueReferralCode)();
        await prisma_1.default.user.update({
            where: { id: user.id },
            data: { referralCode: userReferralCode },
        }).catch(() => { });
    }
    // Real counts from actual database (only count verified check-ins)
    const [totalWorkouts, thisMonthWorkouts, friendsJoined, referralProgress] = await Promise.all([
        prisma_1.default.booking.count({
            where: {
                userId: user.id,
                OR: [
                    { status: "CHECKED_IN" },
                    { status: "COMPLETED", checkIn: { verifiedAt: { not: null } } },
                ],
            },
        }),
        prisma_1.default.booking.count({
            where: {
                userId: user.id,
                OR: [
                    { status: "CHECKED_IN" },
                    { status: "COMPLETED", checkIn: { verifiedAt: { not: null } } },
                ],
                visitDate: {
                    gte: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
                },
            },
        }),
        prisma_1.default.user.count({
            where: { referredByUserId: user.id },
        }),
        (0, referralRewards_1.referralSnapshot)(user.id).catch(() => {
            console.warn("[referral] progress was not loaded");
            return null;
        }),
    ]);
    const launchReferral = await (0, launchReferral_1.launchReferralForUser)(user.id);
    // Keep user model stats in sync with real verified visits
    if (user.totalWorkouts !== totalWorkouts) {
        await prisma_1.default.user.update({
            where: { id: user.id },
            data: {
                totalWorkouts,
                trainingHours: totalWorkouts,
            },
        }).catch(() => { });
    }
    res.json({
        id: user.id,
        email: user.email,
        name: user.name,
        phone: user.phone,
        dob: formatDob(user.dob),
        address: user.address ?? null,
        city: user.city ?? null,
        state: user.state ?? null,
        pincode: user.pincode ?? null,
        referralApplied: !!user.referredByUserId || !!launchReferral,
        referralPercent: launchReferral?.percent ?? null,
        referralCodeUsed: launchReferral?.code ?? null,
        avatarUrl: user.avatarUrl,
        referralCode: userReferralCode,
        createdAt: user.createdAt,
        wallet: user.wallet
            ? {
                balance: user.wallet.balance,
                convertibleCashBalanceINR: user.wallet.convertibleCashBalanceInPaise / 100,
                nonConvertibleCashBalanceINR: user.wallet.nonConvertibleCashBalanceInPaise / 100,
            }
            : null,
        progress: {
            streak: user.streak,
            totalWorkouts,
            trainingHours: Math.max(0, totalWorkouts),
            identityStage: user.identityStage,
        },
        membership: user.membership
            ? (() => {
                const inferredTier = (0, pricingEngine_1.inferPlanTierFromMembership)(user.membership);
                const spec = pricingEngine_1.PLAN_SPEC[inferredTier];
                const isTrialPass = (0, pricingEngine_1.isTrialPlanTier)(inferredTier);
                const isExpired = user.membership.endDate < new Date() || user.membership.status === "EXPIRED";
                const cycleNum = isTrialPass ? 0 : (typeof user.membership.cycleNumber === "number" ? user.membership.cycleNumber : 0);
                const cap = (0, visitMath_1.mandatoryVisitTotal)(user.membership.mandatoryVisits || spec.mandatoryVisits, cycleNum);
                const rawLeft = typeof user.membership.primaryGymVisits === "number" ? user.membership.primaryGymVisits : cap;
                const clampedLeft = Math.min(cap, Math.max(0, rawLeft));
                const monthlyPrice = user.membership.primaryGym?.monthlyPrice ??
                    (user.membership.plan ? user.membership.plan.priceInPaise / 100 : 0);
                return {
                    status: isExpired ? "EXPIRED" : user.membership.status,
                    isExpired,
                    planType: inferredTier,
                    isTrialPass,
                    durationMonths: spec.durationMonths,
                    validityDays: spec.validityDays,
                    tier: user.membership.plan?.tier || "STANDARD",
                    planName: isTrialPass ? spec.planName : (user.membership.plan?.name || spec.planName),
                    startDate: user.membership.startDate,
                    endDate: user.membership.endDate,
                    monthlyCredits: user.membership.plan?.monthlyCredits || 0,
                    primaryGymId: user.membership.primaryGymId,
                    gymName: user.membership.primaryGym?.name || null,
                    monthlyPrice: user.membership.primaryGym?.monthlyPrice ?? null,
                    gymCity: user.membership.primaryGym?.city ?? null,
                    gymAddress: user.membership.primaryGym?.address ?? null,
                    gymLandmark: user.membership.primaryGym?.landmark ?? null,
                    creditCost: typeof user.membership.primaryGym?.creditCost === "number"
                        ? user.membership.primaryGym.creditCost
                        : null,
                    primaryGymVisits: isExpired ? 0 : clampedLeft,
                    cycleNumber: cycleNum,
                    maxCycles: user.membership.maxCycles || 12,
                    mandatoryVisits: cap,
                    completedVisits: Math.max(0, cap - clampedLeft),
                    pendingRenewal: (0, membershipActivate_1.parsePendingRenewal)(user.membership.pendingRenewalJson),
                    gymApprovalStatus: user.membership.gymApprovalStatus || "APPROVED",
                    gymApprovedAt: user.membership.gymApprovedAt || null,
                    perVisitRupees: monthlyPrice > 0 ? (0, membershipActivate_1.cycleMembershipAllocation)(monthlyPrice, cycleNum, inferredTier).perVisitCost : 0,
                };
            })()
            : null,
        stats: {
            totalWorkouts,
            thisMonthWorkouts,
        },
        referral: {
            code: userReferralCode,
            friendsJoined,
            totalReferrals: referralProgress?.totalReferrals ?? 0,
            joined: referralProgress?.joined ?? 0,
            creditsEarned: referralProgress?.creditsEarned ?? 0,
            earningsINR: referralProgress?.earningsINR ?? 0,
            toUnlock: 0,
            worthRupees: referralProgress?.worthRupees ?? 0,
            monthReady: false,
            freeMonthEnabled: false,
            rewardAmount: referralRewards_1.REFERRAL_VISIT_CREDITS,
        },
    });
});
// ─── GET /api/users/referral ────────────────────────────────────────────────
/**
 * Dedicated endpoint for the Refer & Earn screen.
 * Fetches real random referral code and actual friends joined / credits earned from DB.
 */
router.get("/referral", auth_1.requireAuth, async (req, res) => {
    try {
        const user = await prisma_1.default.user.findUnique({
            where: { id: req.dbUserId },
            select: { id: true, referralCode: true }
        });
        if (!user) {
            res.status(404).json({ error: "UserNotFound" });
            return;
        }
        let referralCode = user.referralCode;
        if (!referralCode) {
            referralCode = await (0, referral_1.generateUniqueReferralCode)();
            await prisma_1.default.user.update({
                where: { id: user.id },
                data: { referralCode }
            }).catch(() => { });
        }
        const [friendsJoined, progress] = await Promise.all([
            prisma_1.default.user.count({
                where: { referredByUserId: user.id },
            }),
            (0, referralRewards_1.referralSnapshot)(user.id),
        ]);
        res.json({
            referralCode,
            friendsJoined,
            totalReferrals: progress.totalReferrals,
            joined: progress.joined,
            creditsEarned: progress.creditsEarned,
            earningsINR: progress.earningsINR,
            toUnlock: 0,
            worthRupees: progress.worthRupees,
            monthReady: false,
            nextCycleStarted: false,
            freeMonthEnabled: false,
            rewardAmount: referralRewards_1.REFERRAL_VISIT_CREDITS,
            goal: null,
        });
    }
    catch (err) {
        console.error("Failed to fetch referral info:", err);
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── POST /api/users/referral/apply ───────────────────────────────────────────
// Stores a friend referral, or a challenge code and its percent. It does not add credits.
router.post("/referral/apply", auth_1.requireAuth, async (req, res) => {
    const code = typeof req.body?.code === "string" ? req.body.code : "";
    if (!code.trim()) {
        res.status(400).json({ error: "InvalidCode", message: "Enter a referral code." });
        return;
    }
    const me = await prisma_1.default.user.findUnique({
        where: { id: req.dbUserId },
        select: { referredByUserId: true },
    });
    if (!me) {
        res.status(404).json({ error: "UserNotFound", message: "Account not found." });
        return;
    }
    const resolved = await (0, launchReferral_1.resolveReferral)(code);
    if (resolved.kind === "none") {
        res.status(404).json({ error: "InvalidCode", message: "That referral code isn't valid." });
        return;
    }
    if (resolved.kind === "friend") {
        if (resolved.userId === req.dbUserId) {
            res.status(400).json({ error: "InvalidCode", message: "You can't use your own referral code." });
            return;
        }
        if (me.referredByUserId && me.referredByUserId !== resolved.userId) {
            res.status(400).json({ error: "InvalidCode", message: "A referral is already saved on this account." });
            return;
        }
        if (!me.referredByUserId) {
            await prisma_1.default.user.update({
                where: { id: req.dbUserId },
                data: { referredByUserId: resolved.userId },
            });
        }
        const launch = await (0, launchReferral_1.launchReferralForUser)(req.dbUserId);
        res.json({
            applied: true,
            kind: "friend",
            already: Boolean(me.referredByUserId),
            percent: launch?.percent ?? null,
        });
        return;
    }
    const existing = await (0, launchReferral_1.launchReferralClaim)(req.dbUserId);
    if (existing?.redeemed) {
        res.status(400).json({ error: "OfferCodeUsed", message: "That offer code was already used on a membership." });
        return;
    }
    if (existing && existing.code !== resolved.code) {
        res.status(400).json({ error: "OfferCodeUsed", message: "A different offer code is already saved on this account." });
        return;
    }
    let alreadySaved = Boolean(existing);
    if (!existing) {
        const noted = await (0, launchReferral_1.noteLaunchReferralUse)(req.dbUserId, resolved.code, resolved.percentTenths);
        if (noted !== "ok") {
            const saved = await (0, launchReferral_1.launchReferralClaim)(req.dbUserId);
            if (!saved || saved.redeemed || saved.code !== resolved.code) {
                res.status(400).json({ error: "OfferCodeUsed", message: "A different offer code is already saved on this account." });
                return;
            }
            alreadySaved = true;
        }
    }
    res.json({
        applied: true,
        kind: "launch",
        already: alreadySaved,
        percent: resolved.percent,
    });
});
// ─── PATCH /api/users/me ──────────────────────────────────────────────────────
/**
 * Update the authenticated user's profile (name, phone, email, date of birth).
 */
router.patch("/me", auth_1.requireAuth, [
    (0, express_validator_1.body)("name").optional().isString().trim().isLength({ min: 2, max: 100 }),
    (0, express_validator_1.body)("phone").optional().isString(),
    (0, express_validator_1.body)("email").optional().isEmail(),
    (0, express_validator_1.body)("dob").optional().isString().trim(),
    (0, express_validator_1.body)("avatarUrl").optional().isURL(),
    (0, express_validator_1.body)("expoPushToken").optional().isString(),
], async (req, res) => {
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        res.status(400).json({ error: "ValidationError", details: errors.array() });
        return;
    }
    const { name, phone, email, dob, avatarUrl, expoPushToken, gender, emergencyContact, city, state, address, pincode } = req.body;
    const current = await prisma_1.default.user.findUnique({
        where: { id: req.dbUserId },
        select: { email: true },
    });
    if (!current) {
        res.status(404).json({ error: "UserNotFound", message: "Account not found." });
        return;
    }
    let nextDob;
    if (dob !== undefined) {
        const parsed = parseDob(dob);
        if (!parsed) {
            res.status(400).json({ error: "InvalidDob", message: "That date doesn't look right." });
            return;
        }
        if (!isAtLeast18(parsed)) {
            res.status(400).json({ error: "TooYoung", message: "You need to be 18 or older to join." });
            return;
        }
        nextDob = parsed;
    }
    const nextEmail = email?.trim().toLowerCase();
    if (nextEmail && nextEmail !== current.email.trim().toLowerCase()) {
        const proved = await (0, otpStore_1.verifyOTP)(`verified-email:${req.dbUserId}`, nextEmail);
        if (!proved) {
            res.status(400).json({
                error: "EmailNotVerified",
                message: "Verify that email before saving it.",
            });
            return;
        }
    }
    let nextPhone;
    if (phone === undefined) {
        nextPhone = undefined;
    }
    else if (phone.trim() === "") {
        nextPhone = null;
    }
    else {
        const normalized = (0, phone_1.normalizePhone)(phone);
        if (!normalized) {
            res.status(400).json({ error: "InvalidPhone", message: "Enter a valid 10-digit mobile number." });
            return;
        }
        nextPhone = normalized;
    }
    if (nextPhone) {
        const taken = await prisma_1.default.user.findFirst({
            where: { phone: nextPhone, NOT: { id: req.dbUserId } },
            select: { id: true },
        });
        if (taken) {
            res.status(409).json({ error: "PhoneInUse", message: "That phone number is already on another account." });
            return;
        }
    }
    if (nextEmail) {
        const taken = await prisma_1.default.user.findFirst({
            where: { email: nextEmail, NOT: { id: req.dbUserId } },
            select: { id: true },
        });
        if (taken) {
            res.status(409).json({ error: "EmailInUse", message: "That email is already on another account." });
            return;
        }
    }
    try {
        const updated = await prisma_1.default.user.update({
            where: { id: req.dbUserId },
            data: {
                ...(name !== undefined && { name }),
                ...(nextPhone !== undefined && { phone: nextPhone }),
                ...(nextEmail !== undefined && { email: nextEmail }),
                ...(nextDob !== undefined && { dob: nextDob }),
                ...(avatarUrl !== undefined && { avatarUrl }),
                ...(expoPushToken !== undefined && { expoPushToken }),
                ...(gender !== undefined && { gender }),
                ...(emergencyContact !== undefined && { emergencyContact }),
                ...(city !== undefined && { city }),
                ...(state !== undefined && { state }),
                ...(address !== undefined && { address }),
                ...(pincode !== undefined && { pincode }),
            },
            select: {
                id: true,
                name: true,
                phone: true,
                avatarUrl: true,
                email: true,
                dob: true,
                expoPushToken: true,
                gender: true,
                emergencyContact: true,
                city: true,
                state: true,
                address: true,
                pincode: true,
            },
        });
        res.json({ user: { ...updated, dob: formatDob(updated.dob) } });
    }
    catch (err) {
        if (err.code === "P2002") {
            res.status(409).json({ error: "PhoneInUse", message: "That phone number is already on another account." });
            return;
        }
        throw err;
    }
});
// ─── POST /api/users/avatar ───────────────────────────────────────────────────
/**
 * Upload a profile picture.
 */
router.post("/avatar", auth_1.requireAuth, upload.single("avatar"), async (req, res) => {
    if (!req.file) {
        res.status(400).json({ error: "No image file provided" });
        return;
    }
    // Public URL of the uploaded file (PUBLIC_API_URL e.g. https://api.zonofit.com)
    const baseUrl = (process.env.PUBLIC_API_URL ?? `${req.protocol}://${req.get("host")}`).replace(/\/$/, "");
    const avatarUrl = `${baseUrl}/uploads/${req.file.filename}`;
    const updated = await prisma_1.default.user.update({
        where: { id: req.dbUserId },
        data: { avatarUrl },
        select: { id: true, name: true, phone: true, avatarUrl: true, email: true },
    });
    res.json({ user: updated, avatarUrl });
});
// ─── GET /api/users/notifications ─────────────────────────────────────────────
router.get("/notifications", auth_1.requireAuth, async (req, res) => {
    try {
        const userId = req.dbUserId;
        const existingNotifications = await prisma_1.default.notification.findMany({
            where: { userId },
            orderBy: { createdAt: "desc" }
        });
        // Backfill notifications from Credit Transactions & Membership if missing
        try {
            const newNotifs = [];
            const txs = await prisma_1.default.creditTransaction.findMany({
                where: { userId },
                orderBy: { createdAt: "desc" },
                take: 20
            });
            const existingTitles = new Set(existingNotifications.map(n => n.title));
            const existingBodies = new Set(existingNotifications.map(n => n.body));
            for (const tx of txs) {
                if (tx.type === "PURCHASE") {
                    const title = "Credits added";
                    const body = `Successfully added ${tx.amount} Credits (₹${tx.amount * 10} fitness value) to your wallet.`;
                    if (!existingTitles.has(title) && !existingBodies.has(body)) {
                        newNotifs.push({ userId, title, body, type: "SUCCESS", createdAt: tx.createdAt });
                    }
                }
                else if (tx.type === "MEMBERSHIP_GRANT") {
                    const title = "Membership credits added";
                    const body = `10 primary visits and ${tx.amount} credits are credited to your wallet for Month 1.`;
                    if (!existingTitles.has(title) && !existingBodies.has(body)) {
                        newNotifs.push({ userId, title, body, type: "SUCCESS", createdAt: tx.createdAt });
                    }
                }
            }
            // Check active membership
            const membership = await prisma_1.default.membership.findUnique({
                where: { userId },
                include: { primaryGym: { select: { name: true } } }
            });
            if (membership && membership.status === "ACTIVE") {
                const title = "Membership activated";
                if (!existingTitles.has(title)) {
                    newNotifs.push({
                        userId,
                        title,
                        body: `Your membership at ${membership.primaryGym?.name || "your primary gym"} is active with ${membership.mandatoryVisits || 10} primary visits and full network credit access.`,
                        type: "SUCCESS",
                        createdAt: membership.startDate || new Date(),
                    });
                }
            }
            if (newNotifs.length > 0) {
                await prisma_1.default.notification.createMany({ data: newNotifs });
            }
        }
        catch (backfillErr) {
            console.warn("[Notifications] Backfill check error:", backfillErr);
        }
        const notifications = await prisma_1.default.notification.findMany({
            where: {
                userId: req.dbUserId
            },
            orderBy: { createdAt: "desc" }
        });
        res.json({ success: true, notifications });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── POST /api/users/notifications/read ───────────────────────────────────────
router.post("/notifications/read", auth_1.requireAuth, async (req, res) => {
    try {
        await prisma_1.default.notification.updateMany({
            where: { userId: req.dbUserId, isRead: false },
            data: { isRead: true }
        });
        res.json({ success: true });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── DELETE /api/users/me ───────────────────────────────────────────────────
/**
 * Permanently deletes the currently authenticated user's account and personal data.
 */
router.delete("/me", auth_1.requireAuth, async (req, res) => {
    try {
        const requester = await prisma_1.default.user.findUnique({
            where: { id: req.dbUserId },
            select: { id: true, systemRole: true },
        });
        if (!requester) {
            res.status(404).json({ error: "UserNotFound", message: "Account not found." });
            return;
        }
        const deleted = await (0, deleteAccount_1.deleteUserAccount)({
            targetUserId: requester.id,
            requesterId: requester.id,
            requesterRole: requester.systemRole,
        });
        res.json({
            success: true,
            deletedUserId: deleted.id,
            message: "Your ZonoFit account has been permanently deleted.",
        });
    }
    catch (err) {
        if (err instanceof deleteAccount_1.DeleteAccountError) {
            res.status(err.status).json({ error: err.code, message: err.message });
            return;
        }
        console.error("Failed to delete user account:", err);
        res.status(500).json({ error: "ServerError", message: err?.message || "Failed to delete account." });
    }
});
exports.default = router;
//# sourceMappingURL=users.js.map