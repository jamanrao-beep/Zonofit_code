import { NextFunction, Request, Response, Router } from "express";
import fs from "fs";
import multer from "multer";
import { roleCanAccess } from "../lib/adminAccess";
import { featureLabel, parseVote } from "../lib/earlyAccess";
import { slotsPayloadToJson, visitPayoutInr } from "../lib/gymCommercial";
import {
  accountConflictMessage,
  createGymOwner,
  cleanOwnerPassword,
  portalUsernameTaken,
  readOwnerCredentials,
  updateGymOwnerLogin,
} from "../lib/gymOwner";
import { presentMarketplaceItem, readMarketplaceWrite } from "../lib/marketplaceItem";
import { listGymApprovalsForGym, markGymApproved, revokeGymApproval } from "../lib/gymApprovals";
import prisma from "../lib/prisma";
import { getUploadsDir, normalizeMediaList, normalizeMediaUrl, publicUploadUrl } from "../lib/uploads";
import { requireAuth } from "../middleware/auth";
import { createError } from "../middleware/errorHandler";
import { inferStateFromCity, issueCreditNote } from "../lib/invoices";
import { kolkataDayBounds } from "../lib/bookingTime";
import { adSpendInrToPaise, clampAdSpendPaise, computeEconomyMetrics } from "../lib/economyMetrics";
import { createCreatorCode, deleteCreatorCode, ensureCreatorTables, listCreatorsForAdmin, updateCreatorCode } from "../lib/creatorCodes";
import { DeleteAccountError, deleteUserAccount } from "../lib/deleteAccount";
import { memberWhere, paidMemberWhere, settledCount, signedUpMemberWhere } from "../lib/adminStats";
import { getSystemSettings } from "../services/settings";
import {
  clampDefaultGeofenceRadius,
  clampDwellMinutes,
  clampMaxAccuracyMeters,
  parseGeofenceRadiusOverride,
} from "../lib/geofence";

function optionalRupees(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n);
}

function asInt(value: unknown, fallback: number): number {
  if (typeof value === "number" && Number.isFinite(value)) return Math.round(value);
  if (typeof value === "string" && value.trim() !== "") {
    const n = parseInt(value, 10);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function asFloat(value: unknown, fallback: number): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = parseFloat(value);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function capMode(value: unknown, fallback: string | null | undefined): "DAILY_TOTAL" | "PER_SLOT" {
  if (value === "PER_SLOT" || value === "DAILY_TOTAL") return value;
  return fallback === "PER_SLOT" ? "PER_SLOT" : "DAILY_TOTAL";
}

function payoutMode(value: unknown, fallback: string | null | undefined): "COMMISSION_PERCENTAGE" | "FIXED_PER_VISIT" {
  if (value === "FIXED_PER_VISIT" || value === "COMMISSION_PERCENTAGE") return value;
  return fallback === "FIXED_PER_VISIT" ? "FIXED_PER_VISIT" : "COMMISSION_PERCENTAGE";
}

const router = Router();

const productImageUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      const dir = getUploadsDir();
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (_req, file, cb) => {
      const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
      const extByType: Record<string, string> = {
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

function acceptProductImage(req: Request, res: Response, next: NextFunction) {
  productImageUpload.single("image")(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }
    const tooLarge = typeof err === "object" && err !== null && (err as { code?: string }).code === "LIMIT_FILE_SIZE";
    const message = tooLarge
      ? "Use an image under 5 MB."
      : err instanceof Error
        ? err.message
        : "Could not upload that image.";
    res.status(400).json({ error: "ValidationError", message });
  });
}

const ADMIN_ROLES = ["FOUNDER", "OPS_MANAGER", "SALES_REP", "SUPPORT_AGENT", "FINANCE_ADMIN", "MARKETING_MANAGER"] as const;

// An admin with no profile keeps full access. A stored role is enforced.
const requireAdmin = async (req: Request, res: Response, next: Function) => {
  if (!req.dbUserId) {
    return next(createError("Unauthorized", 401, "Unauthorized"));
  }
  const user = await prisma.user.findUnique({
    where: { id: req.dbUserId },
    include: { adminProfile: true },
  });
  if (user?.systemRole !== "ADMIN") {
    return next(createError("Forbidden. Admin access required.", 403, "Forbidden"));
  }
  const role = user.adminProfile?.roleType ?? "FOUNDER";
  const path = `${req.baseUrl || ""}${req.path || ""}`;
  if (!roleCanAccess(role, path, req.method)) {
    return next(createError("This admin role cannot use that action.", 403, "Forbidden"));
  }
  next();
};

// ─── GET /api/admin/dashboard ────────────────────────────────────────────────
router.get("/dashboard", requireAuth, requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const { start: today } = kolkataDayBounds();
    const activeSince = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const members = memberWhere();
    const paidMembers = { AND: [members, paidMemberWhere()] };
    const signedUpMembers = { AND: [members, signedUpMemberWhere()] };

    const [
      totalMembersResult,
      paidUsersResult,
      signedUpUsersResult,
      activeUsersResult,
      activeGymsResult,
      totalPartnerGymsResult,
      newSignupsTodayResult,
      membershipsSoldTodayResult,
      gymPaymentsSoldTodayResult,
      walletsResult,
      activeWalletsCountResult,
      settingsResult,
      pendingTicketsResult,
      pendingPayoutsResult,
      pendingApplicationsResult,
      pendingGymApprovalsResult,
      recentGymSignupsResult,
    ] = await Promise.allSettled([
      prisma.user.count({ where: members }),
      prisma.user.count({ where: paidMembers }),
      prisma.user.count({ where: signedUpMembers }),
      prisma.user.count({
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
      prisma.gym.count({ where: { isActive: true, isVerified: true } }),
      prisma.gym.count({ where: { isActive: true } }),
      prisma.user.count({ where: { ...members, createdAt: { gte: today } } }),
      prisma.paymentOrder.count({
        where: {
          purpose: "MEMBERSHIP",
          status: { in: ["PAID", "FULFILLED"] },
          OR: [{ updatedAt: { gte: today } }, { createdAt: { gte: today } }],
        },
      }),
      prisma.gymPayment.count({
        where: {
          status: "COMPLETED",
          membershipId: { not: null },
          OR: [{ paymentDate: { gte: today } }, { createdAt: { gte: today } }],
        },
      }),
      prisma.creditWallet.aggregate({
        _sum: { balance: true },
        where: { balance: { gt: 0 }, user: { systemRole: "MEMBER", isSuspended: false } },
      }),
      prisma.creditWallet.count({
        where: { balance: { gt: 0 }, user: { systemRole: "MEMBER", isSuspended: false } },
      }),
      getSystemSettings(),
      prisma.supportTicket.count({ where: { status: "OPEN" } }),
      prisma.gymPayout.count({ where: { status: "PENDING" } }),
      prisma.gymApplication.count({ where: { status: "PENDING" } }),
      prisma.membership.count({ where: { gymApprovalStatus: "PENDING" } }),
      prisma.gym.findMany({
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
    if (walletsResult.status !== "fulfilled") unavailable.push("creditsCirculated");
    const totalUsers = settledCount(totalMembersResult);
    const paidUsers = settledCount(paidUsersResult);
    const signedUpUsers = settledCount(signedUpUsersResult);
    const activeUsers = settledCount(activeUsersResult);
    const activeGyms = settledCount(activeGymsResult);
    const totalPartnerGyms = settledCount(totalPartnerGymsResult);
    const newSignupsToday = settledCount(newSignupsTodayResult);
    const membershipsSoldToday =
      settledCount(membershipsSoldTodayResult) + settledCount(gymPaymentsSoldTodayResult);
    const wallets = walletsResult.status === "fulfilled" ? walletsResult.value : { _sum: { balance: 0 } };
    const activeWalletsCount = settledCount(activeWalletsCountResult);
    const settings =
      settingsResult.status === "fulfilled"
        ? settingsResult.value
        : {
            creditPurchasePrice: 10,
            creditConversionValue: 8,
            marketingAdSpendPaise: 0,
          };
    const acquiredCustomers = paidUsers;

    const economy = computeEconomyMetrics({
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
      pendingTickets: settledCount(pendingTicketsResult),
      pendingPayouts: settledCount(pendingPayoutsResult),
      pendingApplications: settledCount(pendingApplicationsResult),
      pendingGymApprovals: settledCount(pendingGymApprovalsResult),
      unavailable,
    });
  } catch (err: any) {
    console.error("[admin/dashboard]", err);
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── GET /api/admin/users ────────────────────────────────────────────────
router.get("/users", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const role = req.query.role as string | undefined;
    const membershipFilter = ((req.query.membershipFilter as string) || "ALL").toUpperCase();
    const page = Math.max(1, parseInt((req.query.page as string) || "1", 10));
    const limit = Math.max(1, Math.min(100, parseInt((req.query.limit as string) || "10", 10)));
    const search = ((req.query.search as string) || "").trim();

    const and: any[] = [];
    if (role && role !== "ALL") {
      and.push({ systemRole: role });
    }
    // Paid = activated plan or a confirmed membership payment. Signed up = account only.
    if (membershipFilter === "PAID") {
      and.push(paidMemberWhere());
    } else if (membershipFilter === "SIGNED_UP" || membershipFilter === "FREE") {
      and.push(signedUpMemberWhere());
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
    const where: any = and.length > 0 ? { AND: and } : {};
    const memberBase: any[] = [{ systemRole: "MEMBER" }, ...(search ? [and[and.length - 1]] : [])];
    const memberWhereClause = { AND: memberBase };

    const [users, total, paidCount, signedUpCount, memberCount] = await Promise.all([
      prisma.user.findMany({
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
      prisma.user.count({ where }),
      prisma.user.count({ where: { AND: [...memberBase, paidMemberWhere()] } }),
      prisma.user.count({ where: { AND: [...memberBase, signedUpMemberWhere()] } }),
      prisma.user.count({ where: memberWhereClause }),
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
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── POST /api/admin/users/:id/action ──────────────────────────────────────────
router.post("/users/:id/action", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const { action, credits } = req.body;
    const userId = req.params.id as string;
    if (action === "GRANT_CREDITS" && credits) {
      const wallet = await prisma.creditWallet.findUnique({ where: { userId } });
      if (wallet) {
        await prisma.creditWallet.update({
          where: { id: wallet.id },
          data: { balance: wallet.balance + parseInt(credits, 10) }
        });
        await prisma.creditTransaction.create({
          data: {
            userId,
            walletId: wallet.id,
            type: "BONUS",
            amount: parseInt(credits, 10),
            balanceAfter: wallet.balance + parseInt(credits, 10),
            description: "Admin granted credits"
          }
        });
        await prisma.adminAuditLog.create({
          data: {
            adminId: req.dbUserId!,
            actionType: "GRANT_CREDITS",
            targetId: userId,
            details: `Granted ${credits} credits`
          }
        });
        return res.json({ message: "Credits granted" });
      }
    } else if (action === "SUSPEND") {
      const user = await prisma.user.findUnique({ where: { id: userId } });
      if (user) {
        const updated = await prisma.user.update({
          where: { id: userId },
          data: { isSuspended: !user.isSuspended }
        });
        await prisma.adminAuditLog.create({
          data: {
            adminId: req.dbUserId!,
            actionType: "SUSPEND_USER",
            targetId: userId,
            details: `Set isSuspended to ${!user.isSuspended}`
          }
        });
        return res.json({ message: "User suspension status updated", isSuspended: updated.isSuspended });
      }
    }
    res.status(400).json({ error: "Invalid action" });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── DELETE /api/admin/users/:id ───────────────────────────────────────────────
router.delete("/users/:id", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const userId = req.params.id as string;
    const deleted = await deleteUserAccount({
      targetUserId: userId,
      requesterId: req.dbUserId!,
      requesterRole: "ADMIN",
    });
    return res.json({
      success: true,
      deletedUserId: deleted.id,
      message: `Account ${deleted.name} (${deleted.email}) permanently deleted.`,
    });
  } catch (err: any) {
    if (err instanceof DeleteAccountError) {
      return res.status(err.status).json({ error: err.code, message: err.message });
    }
    return res.status(500).json({ error: "ServerError", message: err?.message || "Failed to delete user." });
  }
});

// ─── GET /api/admin/gyms ────────────────────────────────────────────────
router.get("/gyms", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const gyms = await prisma.gym.findMany({
      include: {
        _count: {
          select: { bookings: true }
        },
        owner: { select: { id: true, name: true, portalUsername: true } },
      },
      orderBy: { createdAt: "desc" }
    });
    res.json({ gyms });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── PUT /api/admin/gyms/:id/status ──────────────────────────────────────────
router.put("/gyms/:id/status", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const { isVerified, isActive } = req.body;
    const gymId = req.params.id as string;
    const gym = await prisma.gym.update({
      where: { id: gymId },
      data: { isVerified, isActive }
    });

    await prisma.adminAuditLog.create({
      data: {
        adminId: req.dbUserId!,
        actionType: "UPDATE_GYM_STATUS",
        targetId: gym.id,
        details: `isVerified: ${isVerified}, isActive: ${isActive}`
      }
    });

    res.json({ gym });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── POST /api/admin/gyms/:id/password ───────────────────────────────────────
// Admin sets a new partner-login password without the old one. The desk PIN stays.
router.post("/gyms/:id/password", requireAuth, requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const gymId = req.params.id as string;
    const nextPassword = cleanOwnerPassword(req.body?.password);
    if (!nextPassword) {
      res.status(400).json({ error: "ValidationError", message: "Password must be 8 to 72 characters." });
      return;
    }

    const gym = await prisma.gym.findUnique({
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

    await updateGymOwnerLogin(prisma, gym.owner.id, { password: nextPassword });
    await prisma.adminAuditLog.create({
      data: {
        adminId: req.dbUserId!,
        actionType: "UPDATE_GYM_PASSWORD",
        targetId: gym.id,
        details: `Changed portal password for ${gym.name} (${gym.owner.portalUsername || "no username"})`,
      },
    });

    res.json({
      success: true,
      message: "Gym password updated. Tell the gym the new password. The old password no longer works.",
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Could not update the password.";
    res.status(500).json({ error: "ServerError", message });
  }
});

// ─── PUT & PATCH /api/admin/gyms/:id/verification ─────────────────────────────
const handleVerificationToggle = async (req: Request, res: Response) => {
  try {
    const { requiresVerification } = req.body;
    const gymId = req.params.id as string;
    const flag = Boolean(requiresVerification);

    const gym = await prisma.gym.update({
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

    await prisma.adminAuditLog.create({
      data: {
        adminId: req.dbUserId!,
        actionType: "UPDATE_GYM_VERIFICATION",
        targetId: gym.id,
        details: `requiresVerification: ${flag}`,
      },
    });

    res.json({ gym, success: true, message: `Verification check set to ${flag ? "ON" : "OFF"}` });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
};

router.put("/gyms/:id/verification", requireAuth, requireAdmin, handleVerificationToggle);
router.patch("/gyms/:id/verification", requireAuth, requireAdmin, handleVerificationToggle);

// ─── PUT & PATCH /api/admin/gyms/:id/geofence ─────────────────────────────────
const handleGeofenceRadiusUpdate = async (req: Request, res: Response) => {
  try {
    const gymId = req.params.id as string;
    const nextRadius = parseGeofenceRadiusOverride(req.body?.geofenceRadiusMeters);

    const gym = await prisma.gym.update({
      where: { id: gymId },
      data: { geofenceRadiusMeters: nextRadius },
      select: {
        id: true,
        name: true,
        city: true,
        geofenceRadiusMeters: true,
      },
    });

    await prisma.adminAuditLog.create({
      data: {
        adminId: req.dbUserId!,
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
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
};

router.put("/gyms/:id/geofence", requireAuth, requireAdmin, handleGeofenceRadiusUpdate);
router.patch("/gyms/:id/geofence", requireAuth, requireAdmin, handleGeofenceRadiusUpdate);

// ─── POST /api/admin/gyms ────────────────────────────────────────────────
router.post("/gyms", requireAuth, requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const {
      // * star internal
      customGymId,
      ownerName,
      bankDetails,
      cappingMode,
      maxDailyVisits,
      maxSlotVisits,
      payoutModel,
      payoutCommissionRate,
      payoutFixedPerVisit,
      paymentCycle,
      isGstRegistered,
      gstNumber,
      invoicePrefix,

      // public / user facing
      name,
      description,
      address,
      city,
      state,
      landmark,
      googleMapsUrl,
      contactPhone,
      monthlyPrice,
      weekdayHours,
      weekendHours,
      facilities,
      slots,
      logoUrl,
      exteriorImageUrl,
      interiorImageUrls,
      lat,
      lng,
      isVerified,
      requiresVerification,
      isActive,
      ownerUsername,
      ownerPassword,
      ownerPasskey,
      ownerPin,
      authMode,
      existingOwnerId,
      geofenceRadiusMeters,
    } = req.body;

    if (!name || !address) {
      res.status(400).json({ error: "ValidationError", message: "Gym Name and Full Address are required." });
      return;
    }

    const linkOwnerId = typeof existingOwnerId === "string" && existingOwnerId.trim() ? existingOwnerId.trim() : null;
    let linkedOwnerRow: { id: string; portalUsername: string | null; name: string } | null = null;
    if (linkOwnerId) {
      linkedOwnerRow = await prisma.user.findUnique({
        where: { id: linkOwnerId },
        select: { id: true, portalUsername: true, name: true },
      });
      if (!linkedOwnerRow) {
        res.status(404).json({ error: "NotFound", message: "Selected partner login account was not found." });
        return;
      }
    }

    let loginUsername: string | null = null;
    let loginPassword: string | null = null;
    let loginPasskey: string | null = null;
    let gymAuthMode: "BOTH" | "PASSWORD" | "PIN" = "BOTH";

    if (!linkedOwnerRow) {
      const creds = readOwnerCredentials({ ownerUsername, ownerPassword, ownerPasskey, ownerPin, authMode });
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
      const count = await prisma.gym.count();
      finalCustomId = `ZONO-${String(count + 1).padStart(3, "0")}`;
    }

    const interiorList = Array.isArray(interiorImageUrls) ? interiorImageUrls : (interiorImageUrls ? [interiorImageUrls] : []);
    const ownerDisplayName = (typeof ownerName === "string" && ownerName.trim()) || name;
    const storedSlots = slots === undefined || slots === null || slots === ""
      ? { ok: true as const, slotsJson: null }
      : slotsPayloadToJson(slots);
    if (!storedSlots.ok) {
      res.status(400).json({ error: "InvalidSlots", message: storedSlots.message });
      return;
    }

    let gym;
    let owner;
    try {
      const created = await prisma.$transaction(async (tx) => {
        const gymOwner = linkedOwnerRow
          ? linkedOwnerRow
          : await createGymOwner(tx, {
              username: loginUsername!,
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
            state: (typeof state === "string" && state.trim()) || inferStateFromCity(city || "Udaipur"),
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
            logoUrl: normalizeMediaUrl(logoUrl),
            exteriorImageUrl: normalizeMediaUrl(exteriorImageUrl),
            interiorImageUrls: normalizeMediaList(interiorList),
            imageUrls: normalizeMediaList([exteriorImageUrl, logoUrl, ...interiorList]),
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
            geofenceRadiusMeters: parseGeofenceRadiusOverride(geofenceRadiusMeters),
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
    } catch (err: unknown) {
      const conflict = accountConflictMessage(err);
      if (conflict) {
        res.status(409).json({ error: "AccountExists", message: conflict });
        return;
      }
      throw err;
    }

    await prisma.adminAuditLog.create({
      data: {
        adminId: req.dbUserId!,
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
  } catch (err: any) {
    console.error("Admin create gym error:", err);
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── PUT /api/admin/gyms/:id/slots ────────────────────────────────────────────
router.put("/gyms/:id/slots", requireAuth, requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const gymId = req.params.id as string;
    const rawSchedule = req.body?.schedule !== undefined ? req.body.schedule : req.body?.slots;
    const storedSlots = slotsPayloadToJson(rawSchedule);
    if (!storedSlots.ok) {
      res.status(400).json({ error: "InvalidSlots", message: storedSlots.message });
      return;
    }
    const existing = await prisma.gym.findUnique({ where: { id: gymId }, select: { id: true, name: true } });
    if (!existing) {
      res.status(404).json({ error: "GymNotFound", message: "Gym not found." });
      return;
    }
    const gym = await prisma.gym.update({
      where: { id: gymId },
      data: { slotsJson: storedSlots.slotsJson },
      select: { id: true, name: true, slotsJson: true },
    });
    await prisma.adminAuditLog.create({
      data: {
        adminId: req.dbUserId!,
        actionType: "UPDATE_GYM_SLOTS",
        targetId: gym.id,
        details: `Saved ${JSON.parse(storedSlots.slotsJson).length} booking slots for ${existing.name}`,
      },
    });
    res.json({ gym, message: "Slots saved." });
  } catch (err: any) {
    console.error("Admin update gym slots error:", err);
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── PUT /api/admin/gyms/:id ──────────────────────────────────────────────────
router.put("/gyms/:id", requireAuth, requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const gymId = req.params.id as string;
    const {
      customGymId,
      ownerName,
      bankDetails,
      cappingMode,
      maxDailyVisits,
      maxSlotVisits,
      payoutModel,
      payoutCommissionRate,
      payoutFixedPerVisit,
      paymentCycle,
      isGstRegistered,
      gstNumber,
      invoicePrefix,

      name,
      description,
      address,
      city,
      state,
      landmark,
      googleMapsUrl,
      contactPhone,
      monthlyPrice,
      weekdayHours,
      weekendHours,
      facilities,
      slots,
      logoUrl,
      exteriorImageUrl,
      interiorImageUrls,
      lat,
      lng,
      isVerified,
      requiresVerification,
      isActive,
      ownerUsername,
      ownerPassword,
      ownerPasskey,
      ownerPin,
      authMode,
      deskPin,
      existingOwnerId,
      geofenceRadiusMeters,
    } = req.body;

    const existingGym = await prisma.gym.findUnique({ where: { id: gymId } });
    if (!existingGym) {
      res.status(404).json({ error: "NotFound", message: "Gym not found" });
      return;
    }

    const linkOwnerId = typeof existingOwnerId === "string" && existingOwnerId.trim() ? existingOwnerId.trim() : null;
    if (linkOwnerId) {
      const targetOwner = await prisma.user.findUnique({ where: { id: linkOwnerId }, select: { id: true } });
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
    let nextUsername: string | null = null;
    let nextPassword: string | null = null;
    let nextPasskey: string | null = null;
    let hasLogin = Boolean(linkOwnerId);
    let gymAuthMode: "BOTH" | "PASSWORD" | "PIN" =
      existingGym.authMode === "PASSWORD" || existingGym.authMode === "PIN" ? existingGym.authMode : "BOTH";

    if (!linkOwnerId) {
      const creds = readOwnerCredentials({ ownerUsername, ownerPassword, ownerPasskey, ownerPin, authMode: authMode || existingGym.authMode });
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
        ? await prisma.user.findUnique({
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
      if (nextUsername && await portalUsernameTaken(prisma, nextUsername, ownerId ?? undefined)) {
        res.status(409).json({ error: "AccountExists", message: "That username is already used." });
        return;
      }
    }

    let nextSlotsJson = existingGym.slotsJson;
    if (slots !== undefined) {
      const storedSlots = slots === null || slots === ""
        ? { ok: true as const, slotsJson: null }
        : slotsPayloadToJson(slots);
      if (!storedSlots.ok) {
        res.status(400).json({ error: "InvalidSlots", message: storedSlots.message });
        return;
      }
      nextSlotsJson = storedSlots.slotsJson;
    }

    let gym;
    try {
      gym = await prisma.$transaction(async (tx) => {
        const nextName = typeof ownerName === "string" && ownerName.trim() ? ownerName.trim() : undefined;
        if (linkOwnerId) {
          ownerId = linkOwnerId;
        } else if (!ownerId && nextUsername && (nextPassword || nextPasskey)) {
          const createdOwner = await createGymOwner(tx, {
            username: nextUsername,
            password: nextPassword,
            passkey: nextPasskey,
            name: nextName || existingGym.name,
          });
          ownerId = createdOwner.id;
        } else if (ownerId && (nextUsername || nextPassword || nextPasskey || nextName)) {
          await updateGymOwnerLogin(tx, ownerId, {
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
            facilities: facilities !== undefined ? (Array.isArray(facilities) ? facilities : [facilities]) : (existingGym.facilities as any ?? []),
            totalSlots: finalCappingMode === "DAILY_TOTAL" ? (finalMaxDaily || 25) : (finalMaxSlot || 5),
            cappingMode: finalCappingMode,
            maxDailyVisits: finalMaxDaily,
            maxSlotVisits: finalMaxSlot,

            slotsJson: nextSlotsJson,

            ownerId,
            contactEmail: existingGym.contactEmail,
            ownerName: ownerName !== undefined ? ownerName : existingGym.ownerName,
            bankDetailsJson: bankDetails !== undefined ? (typeof bankDetails === "string" ? bankDetails : JSON.stringify(bankDetails)) : existingGym.bankDetailsJson,

            logoUrl: logoUrl !== undefined ? normalizeMediaUrl(logoUrl) : normalizeMediaUrl(existingGym.logoUrl),
            exteriorImageUrl: exteriorImageUrl !== undefined ? normalizeMediaUrl(exteriorImageUrl) : normalizeMediaUrl(existingGym.exteriorImageUrl),
            interiorImageUrls: interiorImageUrls !== undefined ? normalizeMediaList(interiorImageUrls) : normalizeMediaList(existingGym.interiorImageUrls),
            imageUrls: normalizeMediaList([
              exteriorImageUrl !== undefined ? exteriorImageUrl : existingGym.exteriorImageUrl,
              logoUrl !== undefined ? logoUrl : existingGym.logoUrl,
              ...(Array.isArray(interiorImageUrls) ? interiorImageUrls : (Array.isArray(existingGym.interiorImageUrls) ? (existingGym.interiorImageUrls as any[]) : []))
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
            geofenceRadiusMeters:
              geofenceRadiusMeters !== undefined
                ? parseGeofenceRadiusOverride(geofenceRadiusMeters)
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
        } else if (monthlyPrice !== undefined) {
          await tx.gymPlan.updateMany({
            where: { gymId, isActive: true, billingCycle: "MONTHLY" },
            data: { isActive: false },
          });
        }

        return updatedGym;
      });
    } catch (err: unknown) {
      const conflict = accountConflictMessage(err);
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
  } catch (err: any) {
    console.error("Admin update gym error:", err);
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── GET /api/admin/gyms/:id ─────────────────────────────────────────────────
router.get("/gyms/:id", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const gymId = req.params.id as string;
    const gym = await prisma.gym.findUnique({
      where: { id: gymId },
      include: {
        plans: {
          orderBy: { createdAt: "asc" }
        },
        owner: { select: { id: true, name: true, portalUsername: true } },
      }
    });
    if (!gym) return res.status(404).json({ error: "Gym not found" });
    res.json({ gym });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── PUT /api/admin/gyms/:id/economy ─────────────────────────────────────────
router.put("/gyms/:id/economy", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const gymId = req.params.id as string;
    const { creditPurchasePrice, creditConversionValue, initialVisitCut, cashExpiryDays } = req.body;

    const gym = await prisma.gym.update({
      where: { id: gymId },
      data: {
        creditPurchasePrice: creditPurchasePrice !== "" ? parseInt(creditPurchasePrice, 10) : null,
        creditConversionValue: creditConversionValue !== "" ? parseInt(creditConversionValue, 10) : null,
        initialVisitCut: initialVisitCut !== "" ? parseInt(initialVisitCut, 10) : null,
        cashExpiryDays: cashExpiryDays !== "" ? parseInt(cashExpiryDays, 10) : null
      }
    });

    await prisma.adminAuditLog.create({
      data: {
        adminId: req.dbUserId!,
        actionType: "UPDATE_GYM_ECONOMY",
        targetId: gym.id,
        details: "Updated per-gym economy overrides"
      }
    });

    res.json({ gym });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── POST /api/admin/gyms/:id/plans ──────────────────────────────────────────
router.post("/gyms/:id/plans", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const gymId = req.params.id as string;
    const { name, description, initialPeriodMonths, initialCutoffDays, subsequentCutoffDays, priceInPaise, billingCycle } = req.body;

    const plan = await prisma.gymPlan.create({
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

    await prisma.adminAuditLog.create({
      data: {
        adminId: req.dbUserId!,
        actionType: "CREATE_GYM_PLAN",
        targetId: plan.id,
        details: `Created plan ${name} for gym ${gymId}`
      }
    });

    res.json({ plan });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── DELETE /api/admin/gyms/:gymId/plans/:planId ─────────────────────────────
router.delete("/gyms/:gymId/plans/:planId", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const planId = req.params.planId as string;
    await prisma.gymPlan.delete({
      where: { id: planId }
    });

    await prisma.adminAuditLog.create({
      data: {
        adminId: req.dbUserId!,
        actionType: "DELETE_GYM_PLAN",
        targetId: planId,
        details: `Deleted plan ${planId}`
      }
    });

    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── GET /api/admin/finance ────────────────────────────────────────────────
router.get("/finance", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const totalPayments = await prisma.paymentOrder.aggregate({
      where: { status: { in: ["PAID", "FULFILLED"] } },
      _sum: { amountPaise: true }
    });
    const gmv = (totalPayments._sum.amountPaise || 0) / 100; // in INR

    const totalPayouts = await prisma.gymPayout.aggregate({
      where: { status: "PAID" },
      _sum: { amountPaise: true }
    });
    const totalPaid = (totalPayouts._sum.amountPaise || 0) / 100;

    const pendingPayouts = await prisma.gymPayout.aggregate({
      where: { status: "PENDING" },
      _sum: { amountPaise: true }
    });
    const totalPending = (pendingPayouts._sum.amountPaise || 0) / 100;

    const recentPayouts = await (prisma as any).gymPayout.findMany({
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
    const activeMemberships = await prisma.membership.findMany({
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

    const gymMap = new Map<string, any>();
    for (const mem of activeMemberships) {
      if (!mem.primaryGym) continue;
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
      const perVisitRate = Math.round(visitPayoutInr(item) * 100) / 100;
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
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── GET /api/admin/feature-feedback ───────────────────────────────────────
router.get("/feature-feedback", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const rows = await (prisma as any).featureFeedback.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        user: { select: { id: true, name: true, email: true, phone: true } },
      },
    });
    const reviews = (rows as any[]).map((row) => {
      const vote = parseVote(row.comment);
      return {
        id: row.id,
        featureName: row.featureName,
        featureLabel: featureLabel(row.featureName),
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
  } catch {
    console.error("Failed to load early access reviews");
    res.status(500).json({ error: "ServerError", message: "Could not load early access reviews." });
  }
});

// ─── GET /api/admin/support ────────────────────────────────────────────────
router.get("/support", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const tickets = await prisma.supportTicket.findMany({
      include: {
        user: { select: { id: true, name: true, email: true } },
        gym: { select: { id: true, name: true } },
        assignedTo: { select: { id: true, name: true } }
      },
      orderBy: { createdAt: "desc" }
    });
    res.json({ tickets });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── GET /api/admin/marketing/coupons ───────────────────────────────────────
router.get("/marketing/coupons", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const coupons = await prisma.marketingCoupon.findMany({
      orderBy: { createdAt: "desc" }
    });
    res.json({ coupons });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── POST /api/admin/marketing/coupons ──────────────────────────────────────
router.post("/marketing/coupons", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const { code, discountType, discountValue, usageLimit } = req.body;
    const coupon = await prisma.marketingCoupon.create({
      data: {
        code: code.toUpperCase(),
        discountType: discountType || "PERCENTAGE",
        discountValue: parseInt(discountValue, 10),
        usageLimit: usageLimit ? parseInt(usageLimit, 10) : null
      }
    });

    await prisma.adminAuditLog.create({
      data: {
        adminId: req.dbUserId!,
        actionType: "CREATE_COUPON",
        targetId: coupon.id,
        details: `Created coupon ${coupon.code}`
      }
    });

    res.json({ coupon });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── PUT /api/admin/marketing/coupons/:id ───────────────────────────────────
router.put("/marketing/coupons/:id", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const { isActive, usageLimit } = req.body;

    const coupon = await prisma.marketingCoupon.update({
      where: { id },
      data: {
        ...(isActive !== undefined && { isActive }),
        ...(usageLimit !== undefined && { usageLimit: usageLimit ? parseInt(usageLimit, 10) : null })
      }
    });

    await prisma.adminAuditLog.create({
      data: {
        adminId: req.dbUserId!,
        actionType: "UPDATE_COUPON",
        targetId: coupon.id,
        details: `Updated coupon ${coupon.code}`
      }
    });

    res.json({ coupon });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── DELETE /api/admin/marketing/coupons/:id ────────────────────────────────
router.delete("/marketing/coupons/:id", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;

    const coupon = await prisma.marketingCoupon.delete({
      where: { id }
    });

    await prisma.adminAuditLog.create({
      data: {
        adminId: req.dbUserId!,
        actionType: "DELETE_COUPON",
        targetId: coupon.id,
        details: `Deleted coupon ${coupon.code}`
      }
    });

    res.json({ success: true, message: "Coupon deleted successfully" });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── GET /api/admin/creators ────────────────────────────────────────────────
router.get("/creators", requireAuth, requireAdmin, async (_req: Request, res: Response) => {
  try {
    const creators = await listCreatorsForAdmin();
    res.json({ creators });
  } catch (err: unknown) {
    console.error("[admin/creators]", err);
    if (res.headersSent) return;
    res.status(500).json({
      error: "ServerError",
      message: "Could not load creator codes.",
    });
  }
});

// ─── POST /api/admin/creators ───────────────────────────────────────────────
router.post("/creators", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const name = typeof req.body?.name === "string" ? req.body.name : "";
    const code = typeof req.body?.code === "string" ? req.body.code : "";
    const city = typeof req.body?.city === "string" ? req.body.city : "";
    const creator = await createCreatorCode({
      name,
      code,
      city,
      discountPercent: req.body?.discountPercent,
      commissionPercent: req.body?.commissionPercent,
      validDays: req.body?.validDays,
      expiresAt: req.body?.expiresAt,
    });
    await prisma.adminAuditLog.create({
      data: {
        adminId: req.dbUserId!,
        actionType: "CREATE_CREATOR_CODE",
        targetId: creator.id,
        details: `Created creator code ${creator.code} for ${creator.creatorName} (${creator.discountPercent}% discount, ${creator.commissionPercent}% commission${creator.expiresAt ? `, expires ${creator.expiresAt}` : ""})`,
      },
    });
    res.json({ creator });
  } catch (err: any) {
    if (!err.statusCode) {
      try {
        await ensureCreatorTables();
        const name = typeof req.body?.name === "string" ? req.body.name : "";
        const code = typeof req.body?.code === "string" ? req.body.code : "";
        const city = typeof req.body?.city === "string" ? req.body.city : "";
        const creator = await createCreatorCode({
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
      } catch (retryErr: any) {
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
router.patch("/creators/:id", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const { name, code, city, discountPercent, commissionPercent, isActive, validDays, expiresAt } = req.body ?? {};
    const hasField =
      typeof isActive === "boolean" ||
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
    const creator = await updateCreatorCode(id, {
      name,
      code,
      city,
      discountPercent,
      commissionPercent,
      isActive,
      validDays,
      expiresAt,
    });
    await prisma.adminAuditLog.create({
      data: {
        adminId: req.dbUserId!,
        actionType: "UPDATE_CREATOR_CODE",
        targetId: id,
        details: `Updated ${creator.code} (${creator.creatorName}: ${creator.discountPercent}% discount, ${creator.commissionPercent}% commission, ${creator.isActive ? "active" : "paused"})`,
      },
    });
    res.json({ success: true, isActive: creator.isActive, creator });
  } catch (err: any) {
    const status = err.statusCode || 500;
    res.status(status).json({
      error: err.code || "ServerError",
      message: status === 500 ? "Could not update that creator code." : err.message,
    });
  }
});

// ─── DELETE /api/admin/creators/:id ─────────────────────────────────────────
router.delete("/creators/:id", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const deleted = await deleteCreatorCode(id);
    await prisma.adminAuditLog.create({
      data: {
        adminId: req.dbUserId!,
        actionType: "DELETE_CREATOR_CODE",
        targetId: id,
        details: `Deleted creator code ${deleted.code}`,
      },
    });
    res.json({ success: true, code: deleted.code });
  } catch (err: any) {
    const status = err.statusCode || 500;
    res.status(status).json({
      error: err.code || "ServerError",
      message: status === 500 ? "Could not delete that creator code." : err.message,
    });
  }
});

// ─── GET /api/admin/audit-logs ──────────────────────────────────────────────
router.get("/audit-logs", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const logs = await prisma.adminAuditLog.findMany({
      include: {
        admin: { select: { id: true, name: true, email: true } }
      },
      orderBy: { createdAt: "desc" },
      take: 100
    });
    res.json({ logs });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── GET /api/admin/settings ─────────────────────────────────────────────────
router.get("/settings", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const settings = await getSystemSettings();
    res.json(settings);
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── PUT /api/admin/settings ─────────────────────────────────────────────────
router.put("/settings", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const existing = await getSystemSettings();
    const {
      creditPurchasePrice,
      creditConversionValue,
      cashExpiryDays,
      initialVisitCut,
      geofenceRadiusMeters,
      geofenceMaxAccuracyMeters,
      geofenceDwellMinutes,
      marketingAdSpendPaise,
      marketingAdSpendInr,
      androidLatestVersionCode,
      androidMinVersionCode,
      androidLatestVersionName,
      androidUpdateNotes,
      referralsEnabled,
      payoutsEnabled,
      signupsEnabled,
      couponsEnabled,
    } = req.body;

    const existingAny = existing as any;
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

    const nextRadius =
      geofenceRadiusMeters !== undefined
        ? clampDefaultGeofenceRadius(geofenceRadiusMeters)
        : clampDefaultGeofenceRadius(existing.geofenceRadiusMeters);
    const nextMaxAccuracy =
      geofenceMaxAccuracyMeters !== undefined
        ? clampMaxAccuracyMeters(geofenceMaxAccuracyMeters)
        : clampMaxAccuracyMeters(existing.geofenceMaxAccuracyMeters);
    const nextDwell =
      geofenceDwellMinutes !== undefined
        ? clampDwellMinutes(geofenceDwellMinutes)
        : clampDwellMinutes(existing.geofenceDwellMinutes);
    const convertedInrPaise = adSpendInrToPaise(marketingAdSpendInr);
    const nextAdSpendPaise =
      marketingAdSpendPaise !== undefined
        ? clampAdSpendPaise(marketingAdSpendPaise, existing.marketingAdSpendPaise)
        : convertedInrPaise !== null
          ? convertedInrPaise
          : clampAdSpendPaise(existing.marketingAdSpendPaise, 0);

    const settings = await prisma.systemSettings.upsert({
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
      } as any,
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
      } as any,
    });

    await prisma.adminAuditLog.create({
      data: {
        adminId: req.dbUserId!,
        actionType: "UPDATE_SETTINGS",
        details: `Updated system settings (adSpend: ₹${Math.round(nextAdSpendPaise / 100)}, geofence: ${nextRadius}m, maxAcc: ${nextMaxAccuracy}m, dwell: ${nextDwell}m)`,
      },
    });

    res.json({ message: "Settings updated successfully", settings });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── GET /api/admin/users/:id/history ─────────────────────────────────────────
router.get("/users/:id/history", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const userId = req.params.id as string;
    const [user, bookings, transactions, locationAlerts] = await Promise.all([
      prisma.user.findUnique({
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
      prisma.booking.findMany({
        where: { userId },
        include: { gym: { select: { name: true, city: true, address: true } } },
        orderBy: { createdAt: "desc" },
        take: 20
      }),
      prisma.creditTransaction.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        take: 15
      }),
      prisma.locationAlert.findMany({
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
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── GET /api/admin/location-alerts ───────────────────────────────────────────
router.get("/location-alerts", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const status = req.query.status as string | undefined;
    const page = Math.max(1, parseInt((req.query.page as string) || "1", 10));
    const limit = Math.max(1, Math.min(100, parseInt((req.query.limit as string) || "10", 10)));
    const search = ((req.query.search as string) || "").trim();

    const where: any = {};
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
      prisma.locationAlert.findMany({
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
      prisma.locationAlert.count({ where }),
      prisma.locationAlert.groupBy({
        by: ["status"],
        _count: { _all: true },
      }),
    ]);

    const sysSettings = await getSystemSettings();
    const totalPages = Math.ceil(total / limit) || 1;
    const counts = countsByStatus.reduce((acc, curr) => {
      acc[curr.status] = curr._count._all;
      return acc;
    }, {} as Record<string, number>);

    res.json({
      alerts,
      geofenceConfig: {
        geofenceRadiusMeters: clampDefaultGeofenceRadius(sysSettings.geofenceRadiusMeters),
        geofenceMaxAccuracyMeters: clampMaxAccuracyMeters(sysSettings.geofenceMaxAccuracyMeters),
        geofenceDwellMinutes: clampDwellMinutes(sysSettings.geofenceDwellMinutes),
      },
      pagination: { page, limit, total, totalPages },
      counts: {
        ALL: Object.values(counts).reduce((a, b) => a + b, 0),
        FLAGGED: counts.FLAGGED || 0,
        CONTACTED: counts.CONTACTED || 0,
        RESOLVED: counts.RESOLVED || 0,
      }
    });
  } catch (err: any) {
    console.error("[Admin Location Alerts Error]", err);
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── PATCH /api/admin/location-alerts/:id ─────────────────────────────────────
router.patch("/location-alerts/:id", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const alertId = req.params.id as string;
    const { status, adminNotes } = req.body;

    const updated = await prisma.locationAlert.update({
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
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── GET /api/admin/memberships ──────────────────────────────────────────────
router.get("/memberships", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const memberships = await prisma.membership.findMany({
      include: {
        user: { select: { id: true, name: true, email: true, phone: true } },
        plan: { select: { name: true, monthlyCredits: true } },
        gymPlan: { select: { name: true } },
        primaryGym: { select: { id: true, name: true, city: true } },
      },
      orderBy: { createdAt: "desc" }
    });
    res.json({ memberships });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── PUT /api/admin/memberships/:id/approval ─────────────────────────────────
router.put("/memberships/:id/approval", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const membershipId = req.params.id as string;
    const nextStatus = req.body?.gymApprovalStatus === "PENDING" ? "PENDING" : "APPROVED";
    const membership = await prisma.membership.update({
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
      await markGymApproved(prisma, membership.userId, membership.primaryGymId);
    } else {
      await revokeGymApproval(prisma, membership.userId, membership.primaryGymId);
    }

    await prisma.adminAuditLog.create({
      data: {
        adminId: req.dbUserId!,
        actionType: "UPDATE_GYM_APPROVAL",
        targetId: membership.id,
        details: `Set gym approval to ${nextStatus} for ${membership.user?.name || membership.userId}`,
      },
    });

    res.json({ membership });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── GET /api/admin/gyms/:id/approvals ───────────────────────────────────────
router.get("/gyms/:id/approvals", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const gymId = req.params.id as string;
    const approvals = await listGymApprovalsForGym(prisma, gymId);
    res.json({ approvals });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── DELETE /api/admin/gyms/:id/approvals/:userId ────────────────────────────
router.delete("/gyms/:id/approvals/:userId", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const gymId = req.params.id as string;
    const userId = req.params.userId as string;
    await revokeGymApproval(prisma, userId, gymId);
    await prisma.adminAuditLog.create({
      data: {
        adminId: req.dbUserId!,
        actionType: "REVOKE_GYM_APPROVAL",
        targetId: `${userId}:${gymId}`,
        details: `Removed saved gym approval for user ${userId} at gym ${gymId}`,
      },
    });
    res.json({ revoked: true });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── PUT /api/admin/memberships/:id/status ───────────────────────────────────
router.put("/memberships/:id/status", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const { status } = req.body;
    const membershipId = req.params.id as string;
    const membership = await prisma.membership.update({
      where: { id: membershipId },
      data: { status }
    });

    await prisma.adminAuditLog.create({
      data: {
        adminId: req.dbUserId!,
        actionType: "UPDATE_MEMBERSHIP",
        targetId: membership.id,
        details: `Updated membership status to ${status}`
      }
    });

    res.json({ membership });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── GET /api/admin/content ──────────────────────────────────────────────────
router.get("/content", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const content = await prisma.systemContent.findMany();
    res.json({ content });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── POST /api/admin/content ─────────────────────────────────────────────────
router.post("/content", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const { key, value } = req.body;
    const content = await prisma.systemContent.upsert({
      where: { key },
      update: { value },
      create: { key, value }
    });

    await prisma.adminAuditLog.create({
      data: {
        adminId: req.dbUserId!,
        actionType: "UPDATE_CONTENT",
        details: `Updated content for key: ${key}`
      }
    });

    res.json({ content });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── POST /api/admin/notifications/broadcast ─────────────────────────────────
router.post("/notifications/broadcast", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const { title, body, userId } = req.body;

    if (userId) {
      await prisma.notification.create({
        data: { userId, title, body }
      });
    } else {
      // In a real system, you'd queue this. For MVP, we insert for all active users (limited for safety).
      const users = await prisma.user.findMany({ take: 1000, select: { id: true } });
      const notifications = users.map(u => ({
        userId: u.id,
        title,
        body
      }));
      await prisma.notification.createMany({ data: notifications as any });
    }

    await prisma.adminAuditLog.create({
      data: {
        adminId: req.dbUserId!,
        actionType: "SEND_BROADCAST",
        details: `Sent broadcast: ${title} to ${userId ? 'Specific User' : 'All Users'}`
      }
    });
    res.json({ message: "Content updated successfully" });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── GLOBAL MEMBERSHIP PLANS ─────────────────────────────────────────────────

router.get("/plans", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const plans = await prisma.membershipPlan.findMany({
      orderBy: { priceInPaise: "asc" }
    });
    res.json({ plans });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

router.post("/plans", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const { name, tier, priceInPaise, monthlyCredits, durationDays, features } = req.body;
    const plan = await prisma.membershipPlan.create({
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
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

router.delete("/plans/:id", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    await prisma.membershipPlan.delete({
      where: { id }
    });
    res.json({ message: "Plan deleted successfully" });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── POST /api/admin/marketplace/image ───────────────────────────────────────
router.post("/marketplace/image", requireAuth, requireAdmin, acceptProductImage, async (req: Request, res: Response) => {
  if (!req.file) {
    res.status(400).json({ error: "ValidationError", message: "Choose an image file." });
    return;
  }
  res.json({ url: publicUploadUrl(`/uploads/${req.file.filename}`) });
});

// ─── GET /api/admin/marketplace ──────────────────────────────────────────────
router.get("/marketplace", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const items = await prisma.marketplaceItem.findMany({
      orderBy: { createdAt: "desc" }
    });
    res.json({ items: items.map((item) => presentMarketplaceItem(item)) });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

const MARKETPLACE_ORDER_STATUSES = new Set(["PLACED", "PROCESSING", "COMPLETED", "ENQUIRY", "CANCELLED"]);

router.get("/marketplace/orders", requireAuth, requireAdmin, async (_req: Request, res: Response) => {
  try {
    const orders = await prisma.marketplaceOrder.findMany({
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
        item: presentMarketplaceItem(order.item),
      })),
    });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

router.patch("/marketplace/orders/status", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const status = typeof req.body?.status === "string" ? req.body.status.trim().toUpperCase() : "";
    const ids = Array.isArray(req.body?.ids)
      ? req.body.ids.filter((id: unknown): id is string => typeof id === "string" && id.trim().length > 0).slice(0, 40)
      : [];
    if (!MARKETPLACE_ORDER_STATUSES.has(status) || ids.length === 0) {
      res.status(400).json({ error: "ValidationError", message: "Choose a status and at least one order line." });
      return;
    }
    const result = await prisma.marketplaceOrder.updateMany({
      where: { id: { in: ids } },
      data: { status },
    });
    await prisma.adminAuditLog.create({
      data: {
        adminId: req.dbUserId!,
        actionType: "UPDATE_MARKETPLACE_ORDER",
        targetId: ids[0],
        details: `Set ${result.count} shop line(s) to ${status}`,
      },
    });
    res.json({ updated: result.count, status });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── POST /api/admin/marketplace ─────────────────────────────────────────────
router.post("/marketplace", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const parsed = readMarketplaceWrite(req.body ?? {});
    if ("error" in parsed) {
      res.status(400).json({ error: "ValidationError", message: parsed.error });
      return;
    }

    const item = await prisma.marketplaceItem.create({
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
    await prisma.adminAuditLog.create({
      data: {
        adminId: req.dbUserId!,
        actionType: "CREATE_MARKETPLACE_ITEM",
        targetId: item.id,
        details: `Created item: ${parsed.title}`
      }
    });
    res.json({ item });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── PUT /api/admin/marketplace/:id ──────────────────────────────────────────
router.put("/marketplace/:id", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const parsed = readMarketplaceWrite(req.body ?? {});
    if ("error" in parsed) {
      res.status(400).json({ error: "ValidationError", message: parsed.error });
      return;
    }

    const item = await prisma.marketplaceItem.update({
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
    await prisma.adminAuditLog.create({
      data: {
        adminId: req.dbUserId!,
        actionType: "UPDATE_MARKETPLACE_ITEM",
        targetId: item.id,
        details: `Updated item: ${item.title}`
      }
    });
    res.json({ item });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── DELETE /api/admin/marketplace/:id ───────────────────────────────────────
router.delete("/marketplace/:id", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    // Delete any dependent orders first to avoid foreign key errors
    await prisma.marketplaceOrder.deleteMany({
      where: { itemId: id }
    });
    await prisma.marketplaceItem.delete({
      where: { id }
    });
    await prisma.adminAuditLog.create({
      data: {
        adminId: req.dbUserId!,
        actionType: "DELETE_MARKETPLACE_ITEM",
        targetId: id,
        details: `Deleted item: ${id}`
      }
    });
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── GET /api/admin/trial-gyms ───────────────────────────────────────────────
router.get("/trial-gyms", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const trialGyms = await prisma.trialGym.findMany({
      include: {
        _count: {
          select: { votes: true }
        }
      },
      orderBy: { createdAt: "desc" }
    });
    res.json({ trialGyms });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── POST /api/admin/trial-gyms ──────────────────────────────────────────────
router.post("/trial-gyms", requireAuth, requireAdmin, async (req: Request, res: Response) => {
  try {
    const { name, city, area, description, imageUrl } = req.body;
    const trialGym = await prisma.trialGym.create({
      data: {
        name,
        city,
        area,
        description,
        imageUrl
      }
    });
    await prisma.adminAuditLog.create({
      data: {
        adminId: req.dbUserId!,
        actionType: "CREATE_TRIAL_GYM",
        targetId: trialGym.id,
        details: `Created trial gym: ${name}`
      }
    });
    res.json({ trialGym });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});
// ─── PUT /api/admin/trial-gyms/:id ───────────────────────────────────────────
router.put("/trial-gyms/:id", requireAuth, requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const { name, city, area, description, imageUrl } = req.body;
    const trialGym = await prisma.trialGym.update({
      where: { id: req.params.id as string },
      data: {
        name,
        city,
        area,
        description,
        imageUrl
      }
    });

    await prisma.adminAuditLog.create({
      data: {
        adminId: req.dbUserId!,
        actionType: "UPDATE_TRIAL_GYM",
        targetId: trialGym.id,
        details: `Updated trial gym: ${name}`
      }
    });

    res.json({ trialGym });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── DELETE /api/admin/trial-gyms/:id ────────────────────────────────────────
router.delete("/trial-gyms/:id", requireAuth, requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const trialGymId = req.params.id as string;

    await prisma.trialGym.delete({
      where: { id: trialGymId }
    });

    await prisma.adminAuditLog.create({
      data: {
        adminId: req.dbUserId!,
        actionType: "DELETE_TRIAL_GYM",
        targetId: trialGymId,
        details: `Deleted trial gym: ${trialGymId}`
      }
    });

    res.json({ success: true, message: "Trial gym deleted successfully" });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── PUT /api/admin/support/:id/status ─────────────────────────────────────
router.put("/support/:id/status", requireAuth, requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const { status } = req.body;
    const ticket = await prisma.supportTicket.update({
      where: { id: req.params.id as string },
      data: { status }
    });

    await prisma.adminAuditLog.create({
      data: {
        adminId: req.dbUserId!,
        actionType: "UPDATE_TICKET_STATUS",
        targetId: ticket.id,
        details: `Updated ticket ${ticket.id} status to ${status}`
      }
    });

    res.json({ ticket });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── POST /api/admin/payouts/process ───────────────────────────────────────
router.post("/payouts/process", requireAuth, requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const { payoutId, referenceNote } = req.body || {};

    const whereClause: any = { status: "PENDING" };
    if (payoutId) {
      whereClause.id = payoutId;
    }

    const updateData: any = {
      status: "PAID",
      payoutDate: new Date()
    };
    if (referenceNote && typeof referenceNote === "string") {
      updateData.referenceNote = referenceNote.trim();
    }

    const result = await (prisma as any).gymPayout.updateMany({
      where: whereClause,
      data: updateData
    });

    await prisma.adminAuditLog.create({
      data: {
        adminId: req.dbUserId!,
        actionType: "PROCESS_PAYOUTS",
        targetId: payoutId || "BULK",
        details: payoutId ? `Processed single payout ${payoutId}` : `Processed ${result.count} pending payouts`
      }
    });

    res.json({ message: "Payout processed successfully", count: result.count });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── GET /api/admin/gym-applications ───────────────────────────────────────
router.get("/gym-applications", requireAuth, requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const applications = await prisma.gymApplication.findMany({
      where: { status: "PENDING" },
      include: {
        gym: { include: { owner: { select: { name: true, email: true } } } }
      },
      orderBy: { createdAt: "desc" }
    });
    res.json({ applications });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── PUT /api/admin/gym-applications/:id ───────────────────────────────────
router.put("/gym-applications/:id", requireAuth, requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const { status } = req.body;
    const application = await prisma.gymApplication.update({
      where: { id: req.params.id as string },
      data: { status }
    });

    if (status === "APPROVED") {
      await prisma.gym.update({
        where: { id: application.gymId },
        data: {
          isVerified: true,
          isActive: true
        }
      });
      const gym = await prisma.gym.findUnique({
        where: { id: application.gymId },
        include: { owner: { select: { id: true, portalUsername: true, passwordHash: true, passkeyHash: true } } },
      });
      if (gym?.ownerId) {
        await prisma.user.update({
          where: { id: gym.ownerId },
          data: { systemRole: "GYM_OWNER" }
        });
      }
      const ownerReady = Boolean(gym?.owner?.portalUsername && gym.owner.passwordHash && gym.owner.passkeyHash);
      if (!ownerReady) {
        await prisma.adminAuditLog.create({
          data: {
            adminId: req.dbUserId!,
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

    await prisma.adminAuditLog.create({
      data: {
        adminId: req.dbUserId!,
        actionType: "EVALUATE_GYM_APPLICATION",
        targetId: application.id,
        details: `Updated gym application ${application.id} to ${status}`
      }
    });

    res.json({ application });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── DELETE /api/admin/gyms/:id ──────────────────────────────────────────────
router.delete("/gyms/:id", requireAuth, requireAdmin, async (req: Request, res: Response): Promise<void> => {
  try {
    const gymId = req.params.id as string;

    // First delete any related applications
    await prisma.gymApplication.deleteMany({
      where: { gymId }
    });

    // Delete the gym
    await prisma.gym.delete({
      where: { id: gymId }
    });

    await prisma.adminAuditLog.create({
      data: {
        adminId: req.dbUserId!,
        actionType: "DELETE_GYM",
        targetId: gymId,
        details: `Deleted gym ${gymId}`
      }
    });

    res.json({ success: true, message: "Gym deleted successfully" });
  } catch (err: any) {
    res.status(500).json({ error: "ServerError", message: err.message });
  }
});

// ─── GET /api/admin/admins ───────────────────────────────────────────────────
router.get("/admins", requireAuth, requireAdmin, async (_req: Request, res: Response): Promise<void> => {
  const admins = await prisma.user.findMany({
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
router.put("/admins/:userId", requireAuth, requireAdmin, async (req: Request, res: Response): Promise<void> => {
  const roleType = String(req.body?.roleType ?? "");
  if (!ADMIN_ROLES.includes(roleType as (typeof ADMIN_ROLES)[number])) {
    res.status(400).json({ error: "ValidationError", message: "Choose a valid admin role." });
    return;
  }
  const userId = req.params.userId as string;
  const target = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, systemRole: true } });
  if (!target || target.systemRole !== "ADMIN") {
    res.status(404).json({ error: "NotFound", message: "That user is not an admin." });
    return;
  }
  const profile = await prisma.adminProfile.upsert({
    where: { userId },
    update: { roleType: roleType as (typeof ADMIN_ROLES)[number] },
    create: { userId, roleType: roleType as (typeof ADMIN_ROLES)[number] },
  });
  await prisma.adminAuditLog.create({
    data: {
      adminId: req.dbUserId!,
      actionType: "SET_ADMIN_ROLE",
      targetId: userId,
      details: `Set admin role to ${profile.roleType}`,
    },
  });
  res.json({ userId, roleType: profile.roleType });
});

// ─── GET /api/admin/invoices ─────────────────────────────────────────────────
router.get("/invoices", requireAuth, requireAdmin, async (req: Request, res: Response): Promise<void> => {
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

  const rows = await (prisma as any).taxInvoice.findMany({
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
router.post("/invoices/:id/credit-note", requireAuth, requireAdmin, async (req: Request, res: Response): Promise<void> => {
  const targetId = String(req.params.id || "").trim();
  const amountPaise = Number(req.body?.amountPaise);
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "Cancellation / refund";
  if (!targetId || !Number.isInteger(amountPaise) || amountPaise <= 0) {
    res.status(400).json({ error: "ValidationError", message: "Valid original invoice ID and positive integer amountPaise required." });
    return;
  }
  try {
    const creditNote = await issueCreditNote({
      originalInvoiceIdOrNumber: targetId,
      creditGrossPaise: amountPaise,
      reason,
    });
    await prisma.adminAuditLog.create({
      data: {
        adminId: req.dbUserId!,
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
  } catch (err: unknown) {
    const coded = err as { statusCode?: number; code?: string; message?: string };
    res.status(coded.statusCode || 400).json({
      error: coded.code || "CreditNoteFailed",
      message: coded.message || "Could not issue credit note.",
    });
  }
});

export default router;
