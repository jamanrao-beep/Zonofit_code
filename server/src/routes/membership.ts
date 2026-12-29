import { Router, Request, Response } from "express";
import { body, validationResult } from "express-validator";
import prisma from "../lib/prisma";
import { requireAuth } from "../middleware/auth";
import { membershipTaxBranches } from "../lib/taxDocuments";
import { priceMembershipWithCreator } from "../lib/creatorCodes";
import { redeemLaunchReferral } from "../lib/launchReferral";
import { redeemFreeMonth } from "../lib/referralRewards";
import {
  activatePaidMembership,
  cycleMembershipAllocation,
  parsePendingRenewal,
  quotePaidMembership,
  rolloverPendingRenewalIfDue,
  type MembershipActivationInput,
} from "../services/membershipActivate";
import { getUserGymApproval, recordGymEligibility, sanitizeEligibility } from "../lib/gymApprovals";
import { inferPlanTierFromMembership, isTrialPlanTier, normalizePlanTier, PLAN_SPEC } from "../lib/pricingEngine";
import { mandatoryVisitTotal } from "../lib/visitMath";
import { CREDIT_CONSTANTS, calculateRepurchaseCreditDiscountPaise } from "../lib/constants";
import { fulfillPaymentOrder } from "../services/payments";
import { confirmPluralPayment, createPluralOrder, isPluralConfigured } from "../services/plural";
import { sendPushNotification } from "../services/notifications";

const router = Router();

/** Member responses keep the gym name. The GSTIN stays off the customer payload. */
function hideSupplierGstin<T extends { primaryGym?: { gstNumber?: string | null } | null }>(membership: T): T {
  if (!membership.primaryGym) return membership;
  const { gstNumber: _gstNumber, ...primaryGym } = membership.primaryGym;
  return { ...membership, primaryGym };
}

/** Activates a cycle and redeems a free month in the same transaction. Visit math stays on the full price. */
async function activateAndMaybeRedeem(
  userId: string,
  input: MembershipActivationInput,
  freeMonthId: string | null,
  redeemLaunch: boolean,
) {
  return prisma.$transaction(async (tx) => {
    const activated = await activatePaidMembership(tx, userId, input);
    if (freeMonthId) {
      const redeemed = await redeemFreeMonth(tx, userId, freeMonthId);
      if (!redeemed) console.warn("[referral] free month was not redeemed");
    }
    if (redeemLaunch) {
      const redeemed = await redeemLaunchReferral(tx, userId);
      if (!redeemed) console.warn("[referral] launch offer was not redeemed");
    }
    return activated;
  });
}

function offerPayload(priced: Awaited<ReturnType<typeof priceMembershipWithCreator>>) {
  return {
    billPaise: priced.billPaise,
    creatorName: priced.creator?.creatorName ?? null,
    code: priced.creator?.code ?? null,
    discountPaise: priced.creator?.discountPaise ?? 0,
    discountPercent: priced.creator?.discountPercent ?? 0,
    launchCode: priced.launch?.code ?? null,
    launchPercent: priced.launch?.percent ?? 0,
    launchDiscountPaise: priced.launch?.discountPaise ?? 0,
    waiverPaise: priced.waiverPaise,
    chargePaise: priced.chargePaise,
    friendNote: priced.friendNote,
  };
}

/** Preview and payment use this same quote. Visits and credits stay on the full gym price. */
async function quoteMembershipCheckout(
  userId: string,
  input: {
    primaryGymId: string;
    gymName?: string;
    planId?: string;
    gymPlanId?: string;
    planType?: string;
    creatorCode?: string;
    useCredits?: boolean;
  },
) {
  const quoted = await quotePaidMembership(userId, input);
  const priced = await priceMembershipWithCreator({
    userId,
    billPaise: quoted.pricePaise,
    creatorCode: input.creatorCode,
    planType: quoted.breakdown.tier,
  });
  const canQueryWallet = Boolean(quoted.existingMembership && priced.chargePaise > 100);
  const walletForDiscount = canQueryWallet
    ? await prisma.creditWallet.findUnique({
        where: { userId },
        select: { balance: true },
      })
    : null;
  // 15-day post-expiry grace window auto-applies leftover credits (₹8/credit, 20% transfer cut)
  // on full memberships so the old balance resets cleanly instead of stacking.
  // Outside the grace window, credits only apply if the user explicitly opts in via useCredits: true.
  const shouldApplyCredits =
    canQueryWallet &&
    ((quoted.inGracePeriod && !quoted.breakdown.isTrialPass) || input.useCredits === true);
  const creditDiscount = shouldApplyCredits
    ? calculateRepurchaseCreditDiscountPaise(priced.chargePaise, walletForDiscount?.balance || 0)
    : {
        redeemCredits: 0,
        creditDiscountPaise: 0,
        netPayablePaise: priced.chargePaise,
        remainingCredits: walletForDiscount?.balance || 0,
      };
  return {
    quoted,
    priced,
    creditDiscount,
    availableWalletCredits: walletForDiscount?.balance || 0,
    useCreditsApplied: shouldApplyCredits && creditDiscount.redeemCredits > 0,
    grant: {
      initialVisits: quoted.breakdown.mandatoryVisits,
      perVisitCost: quoted.breakdown.perVisitCost,
      mandatoryAllocation: quoted.breakdown.mandatoryAllocation,
      remainingCreditsToAdd: quoted.breakdown.creditsToGrant,
    },
  };
}

function checkoutPayload(checkout: Awaited<ReturnType<typeof quoteMembershipCheckout>>) {
  const { quoted, priced, creditDiscount, availableWalletCredits, useCreditsApplied } = checkout;
  const b = quoted.breakdown;
  return {
    ...offerPayload(priced),
    planType: b.tier,
    planName: b.planName,
    durationMonths: b.durationMonths,
    validityDays: b.validityDays,
    isTrialPass: b.isTrialPass,
    cycleNumber: quoted.nextCycleNumber,
    startDate: quoted.startDate.toISOString(),
    endDate: quoted.endDate.toISOString(),
    totalVisits: b.totalVisits,
    mandatoryVisits: b.mandatoryVisits,
    flexibleVisits: b.flexibleVisits,
    perVisitRupees: b.perVisitCost,
    visitAllocationPaise: b.mandatoryAllocationPaise,
    flexiblePaise: b.flexiblePaise,
    creditsToGrant: b.creditsToGrant,
    availableWalletCredits,
    inGracePeriod: quoted.inGracePeriod,
    useCreditsApplied,
    redeemCredits: creditDiscount.redeemCredits,
    creditDiscountPaise: creditDiscount.creditDiscountPaise,
    remainingCredits: creditDiscount.remainingCredits,
    netPayablePaise: creditDiscount.netPayablePaise,
  };
}

// ─── GET /api/membership/gym-eligibility ─────────────────────────────────────
/** Returns whether this user already submitted eligibility or is approved at a specific gym. */
router.get("/gym-eligibility", requireAuth, async (req: Request, res: Response): Promise<void> => {
  const gymId = typeof req.query.gymId === "string" ? req.query.gymId.trim() : "";
  if (!gymId) {
    res.status(400).json({ error: "GymRequired", message: "gymId is required." });
    return;
  }
  try {
    const record = await getUserGymApproval(prisma, req.dbUserId!, gymId);
    const isRevoked = record?.approvalStatus === "REVOKED";
    const isApproved = record?.approvalStatus === "APPROVED";
    const hasEligibility = Boolean(record?.eligibility) && !isRevoked;
    res.json({
      gymId,
      hasEligibility,
      eligibility: isRevoked ? null : (record?.eligibility ?? null),
      approvalStatus: record?.approvalStatus ?? null,
      isApproved,
      skipEligibility: !isRevoked && (hasEligibility || isApproved),
    });
  } catch (err: any) {
    console.warn("[gym-eligibility] read failed:", err?.message || err);
    res.json({
      gymId,
      hasEligibility: false,
      eligibility: null,
      approvalStatus: null,
      isApproved: false,
      skipEligibility: false,
    });
  }
});

// ─── POST /api/membership/gym-eligibility ────────────────────────────────────
/** Persists the user's one-time eligibility declaration for a specific gym. */
router.post(
  "/gym-eligibility",
  requireAuth,
  [
    body("gymId").isString().notEmpty().withMessage("A gym is required."),
    body("eligibility").isString().notEmpty().withMessage("Select an eligibility option."),
    body("previousGym").optional({ values: "falsy" }).isString().isLength({ max: 160 }),
    body("previousPlatform").optional({ values: "falsy" }).isString().isLength({ max: 160 }),
  ],
  async (req: Request, res: Response): Promise<void> => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ error: "ValidationError", details: errors.array() });
      return;
    }
    const clean = sanitizeEligibility(req.body.eligibility);
    if (!clean) {
      res.status(400).json({ error: "InvalidEligibility", message: "Select a valid eligibility option." });
      return;
    }
    try {
      await recordGymEligibility(prisma, {
        userId: req.dbUserId!,
        gymId: String(req.body.gymId).trim(),
        eligibility: clean,
        previousGym: req.body.previousGym,
        previousPlatform: req.body.previousPlatform,
      });
      res.json({ saved: true, eligibility: clean });
    } catch (err: any) {
      res.status(500).json({ error: "SaveFailed", message: err?.message || "Could not save eligibility." });
    }
  }
);

// ─── GET /api/membership/plans ────────────────────────────────────────────────
/**
 * Returns all active membership plans (public — no auth required).
 * Used on the membership selection screen.
 */
router.get("/plans", async (_req, res: Response): Promise<void> => {
  const plans = await prisma.membershipPlan.findMany({
    where: { isActive: true },
    orderBy: { priceInPaise: "asc" },
  });

  res.json({
    plans: plans.map((p) => ({
      ...p,
      priceINR: p.priceInPaise / 100,
    })),
  });
});

// ─── GET /api/membership/me ───────────────────────────────────────────────────
/**
 * Returns the authenticated user's current membership.
 */
router.get(
  "/me",
  requireAuth,
  async (req: Request, res: Response): Promise<void> => {
    await rolloverPendingRenewalIfDue(req.dbUserId!).catch(() => {});
    const membership = await prisma.membership.findUnique({
      where: { userId: req.dbUserId! },
      include: { 
        plan: true,
        primaryGym: { select: { id: true, name: true, city: true, address: true } }
      },
    });

    if (!membership) {
      res.json({ membership: null });
      return;
    }

    const now = new Date();
    const isExpired = membership.endDate < now || membership.status === "EXPIRED";
    const daysRemaining = isExpired
      ? 0
      : Math.ceil(
          (membership.endDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
        );

    const inferredTier = inferPlanTierFromMembership(membership);
    const spec = PLAN_SPEC[inferredTier];
    const isTrialPass = isTrialPlanTier(inferredTier);
    const cycleNumber = isTrialPass ? 0 : (typeof membership.cycleNumber === "number" ? membership.cycleNumber : 0);
    const maxCycles = 12;
    const cyclesRemaining = Math.max(0, maxCycles - cycleNumber);
    const mandatoryVisits = mandatoryVisitTotal(membership.mandatoryVisits || spec.mandatoryVisits, cycleNumber);
    const primaryGymVisits = typeof membership.primaryGymVisits === "number"
      ? membership.primaryGymVisits
      : mandatoryVisits;
    const mandatoryVisitsRemaining = isExpired ? 0 : Math.min(mandatoryVisits, Math.max(0, primaryGymVisits));
    const completedVisits = Math.max(0, mandatoryVisits - Math.min(mandatoryVisits, Math.max(0, primaryGymVisits)));

    const pendingRenewal = parsePendingRenewal((membership as any).pendingRenewalJson);

    // PRD Rules:
    // 1. Repurchase/upgrade allowed for trial passes (anytime for full plans, or when visits=0),
    //    or for full memberships when expired / within 3 days of expiry AND cycleNumber < 12.
    // 2. Buy additional credits allowed ONLY when a non-trial membership is active.
    const canRepurchase =
      !pendingRenewal &&
      (isExpired || isTrialPass || daysRemaining <= 3) &&
      cycleNumber < maxCycles;
    const isExpiringSoon = !isExpired && !isTrialPass && daysRemaining <= 3;
    const canBuyAdditionalCredits = !isExpired && !isTrialPass;

    res.json({
      membership: {
        ...membership,
        planType: inferredTier,
        planName: isTrialPass ? spec.planName : (membership.plan?.name || spec.planName),
        durationMonths: spec.durationMonths,
        validityDays: spec.validityDays,
        isTrialPass,
        gymName: membership.primaryGym?.name || "ZonoFit Partner Gym",
        plan: membership.plan ? {
          ...membership.plan,
          priceINR: membership.plan.priceInPaise / 100,
        } : null,
        isExpired,
        isExpiringSoon,
        daysRemaining,
        cycleNumber,
        maxCycles,
        cyclesRemaining,
        mandatoryVisits,
        completedVisits,
        mandatoryVisitsRemaining,
        canRepurchase,
        canBuyAdditionalCredits,
        pendingRenewal,
        gymApprovalStatus: (membership as any).gymApprovalStatus || "APPROVED",
        gymApprovedAt: (membership as any).gymApprovedAt || null,
      },
    });
  }
);

// ─── POST /api/membership/creator-code ───────────────────────────────────────
/** Previews a creator discount. The charge is quoted again when the order is created. */
router.post(
  "/creator-code",
  requireAuth,
  [
    body("primaryGymId").isString().notEmpty().withMessage("A gym is required."),
    body("gymName").optional().isString(),
    body("planId").optional().isString(),
    body("gymPlanId").optional().isString(),
    body("planType").optional({ values: "falsy" }).isString().isLength({ max: 24 }),
    body("useCredits").optional().isBoolean(),
    body("creatorCode").isString().isLength({ min: 1, max: 32 }).withMessage("Enter a creator code."),
  ],
  async (req: Request, res: Response): Promise<void> => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ error: "ValidationError", details: errors.array() });
      return;
    }
    const { primaryGymId, gymName, planId, gymPlanId, planType, useCredits, creatorCode } = req.body as {
      primaryGymId: string;
      gymName?: string;
      planId?: string;
      gymPlanId?: string;
      planType?: string;
      useCredits?: boolean;
      creatorCode: string;
    };
    try {
      const checkout = await quoteMembershipCheckout(req.dbUserId!, {
        primaryGymId,
        gymName,
        planId,
        gymPlanId,
        planType,
        useCredits,
        creatorCode,
      });
      res.status(200).json(checkoutPayload(checkout));
    } catch (err: any) {
      const status = err.statusCode || err.status || 500;
      res.status(status).json({
        error: err.code || "CreatorCodeFailed",
        message: err.message || "Could not apply that creator code.",
      });
    }
  }
);

// ─── POST /api/membership/quote ──────────────────────────────────────────────
/** Prices the membership from the gym record, including saved offers and wallet credits. */
router.post(
  "/quote",
  requireAuth,
  [
    body("primaryGymId").isString().notEmpty().withMessage("A gym is required."),
    body("gymName").optional().isString(),
    body("planId").optional().isString(),
    body("gymPlanId").optional().isString(),
    body("planType").optional({ values: "falsy" }).isString().isLength({ max: 24 }),
    body("useCredits").optional().isBoolean(),
    body("creatorCode").optional({ values: "falsy" }).isString().isLength({ max: 32 }),
  ],
  async (req: Request, res: Response): Promise<void> => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ error: "ValidationError", details: errors.array() });
      return;
    }
    const { primaryGymId, gymName, planId, gymPlanId, planType, useCredits, creatorCode } = req.body as {
      primaryGymId: string;
      gymName?: string;
      planId?: string;
      gymPlanId?: string;
      planType?: string;
      useCredits?: boolean;
      creatorCode?: string;
    };
    try {
      const checkout = await quoteMembershipCheckout(req.dbUserId!, {
        primaryGymId,
        gymName,
        planId,
        gymPlanId,
        planType,
        useCredits,
        creatorCode,
      });
      res.status(200).json(checkoutPayload(checkout));
    } catch (err: any) {
      const status = err.statusCode || err.status || 500;
      res.status(status).json({
        error: err.code || "MembershipQuoteFailed",
        message: err.message || "Could not price this membership.",
      });
    }
  }
);

// ─── POST /api/membership/create-order ───────────────────────────────────────
/**
 * Starts a membership payment. The price comes from the database plan.
 * A covered referral month activates here. Every other charge opens Pine Labs.
 */
router.post(
  "/create-order",
  requireAuth,
  [
    body("primaryGymId").isString().notEmpty().withMessage("A gym is required."),
    body("gymName").optional().isString(),
    body("planId").optional().isString(),
    body("gymPlanId").optional().isString(),
    body("planType").optional({ values: "falsy" }).isString().isLength({ max: 24 }),
    body("useCredits").optional().isBoolean(),
    body("eligibility").optional({ values: "falsy" }).isString().isLength({ max: 32 }),
    body("previousGym").optional({ values: "falsy" }).isString().isLength({ max: 160 }),
    body("previousPlatform").optional({ values: "falsy" }).isString().isLength({ max: 160 }),
    body("address").optional().isString(),
    body("city").optional().isString(),
    body("state").optional().isString(),
    body("pincode").optional().isString(),
    body("creatorCode").optional({ values: "falsy" }).isString().isLength({ max: 32 }),
  ],
  async (req: Request, res: Response): Promise<void> => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ error: "ValidationError", details: errors.array() });
      return;
    }

    const {
      primaryGymId,
      gymName,
      planId,
      gymPlanId,
      planType,
      useCredits,
      eligibility,
      previousGym,
      previousPlatform,
      address,
      city,
      state,
      pincode,
      creatorCode,
    } = req.body as {
      primaryGymId: string;
      gymName?: string;
      planId?: string;
      gymPlanId?: string;
      planType?: string;
      useCredits?: boolean;
      eligibility?: string;
      previousGym?: string;
      previousPlatform?: string;
      address?: string;
      city?: string;
      state?: string;
      pincode?: string;
      creatorCode?: string;
    };

    try {
      const checkout = await quoteMembershipCheckout(req.dbUserId!, {
        primaryGymId,
        gymName,
        planId,
        gymPlanId,
        planType,
        useCredits,
        creatorCode,
      });
      const quote = checkout.quoted;
      const priced = checkout.priced;
      const creditDiscount = checkout.creditDiscount;
      const offer = {
        chargePaise: priced.chargePaise,
        waiverPaise: priced.waiverPaise,
        freeMonthId: priced.freeMonthId,
      };
      const chargePaise = creditDiscount.netPayablePaise;
      const creatorMeta =
        priced.creator && chargePaise > 0
          ? {
              creatorCodeId: priced.creator.codeId,
              creatorCode: priced.creator.code,
              creatorName: priced.creator.creatorName,
              billPaise: priced.creator.billPaise,
              discountPaise: priced.creator.discountPaise,
              discountPercent: priced.creator.discountPercent,
              commissionPaise: priced.creator.commissionPaise,
              commissionPercent: priced.creator.commissionPercent,
            }
          : null;
      const tax = membershipTaxBranches({
        grossPaise: chargePaise,
        gymGstRegistered: quote.gym.isGstRegistered === true,
      });
      const activationInput = {
        primaryGymId: quote.gym.id,
        gymName: gymName || quote.gym.name,
        planId: quote.planId,
        gymPlanId: quote.gymPlanId,
        planType: quote.breakdown.tier,
        redeemCredits: creditDiscount.redeemCredits,
        creditDiscountPaise: creditDiscount.creditDiscountPaise,
        eligibility: sanitizeEligibility(eligibility),
        previousGym: previousGym || null,
        previousPlatform: previousPlatform || null,
      };

      if (chargePaise === 0) {
        const activationResult = await activateAndMaybeRedeem(
          req.dbUserId!,
          activationInput,
          offer.waiverPaise > 0 ? offer.freeMonthId : null,
          (priced.launch?.discountPaise ?? 0) > 0,
        );

        await sendPushNotification(
          req.dbUserId!,
          activationResult.breakdown.isTrialPass ? `${activationResult.breakdown.planName} activated` : "Membership activated",
          activationResult.breakdown.isTrialPass
            ? `Your ${activationResult.breakdown.planName} at ${activationResult.gym.name} is active! ${activationResult.initialVisits} visit(s) ready.`
            : `Your ${activationResult.breakdown.planName} at ${activationResult.gym.name} is active! ${activationResult.initialVisits} primary visits and ${activationResult.remainingCreditsToAdd} credits added to your wallet.`
        ).catch(() => {});

        res.status(200).json({
          directAccepted: true,
          success: true,
          message: "Your free referral month is active.",
          membership: hideSupplierGstin({
            ...activationResult.membership,
            planType: activationResult.breakdown.tier,
            planName: activationResult.breakdown.planName,
            durationMonths: activationResult.breakdown.durationMonths,
            validityDays: activationResult.breakdown.validityDays,
            isTrialPass: activationResult.breakdown.isTrialPass,
            gymName: activationResult.gym.name,
            plan: activationResult.membership.plan
              ? {
                  ...activationResult.membership.plan,
                  priceINR: activationResult.membership.plan.priceInPaise / 100,
                }
              : null,
            cycleNumber: activationResult.nextCycleNumber,
            maxCycles: 12,
          }),
          newCreditBalance: activationResult.wallet.balance,
          gymId: activationResult.gym.id,
          gymName: activationResult.gym.name,
          amount: chargePaise,
          waiverPaise: offer.waiverPaise,
          currency: "INR",
          tax,
        });
        return;
      }

      if (!isPluralConfigured()) {
        res.status(503).json({
          error: "PaymentsNotConfigured",
          message: "Card payments are not configured.",
        });
        return;
      }

      const merchantReference = `mem_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const user = await prisma.user.findUnique({
        where: { id: req.dbUserId! },
        select: { phone: true, email: true, name: true, address: true, city: true, state: true, pincode: true },
      });

      const customerAddress = address?.trim() || user?.address || undefined;
      const customerCity = city?.trim() || user?.city || undefined;
      const customerState = state?.trim() || user?.state || undefined;
      const customerPincode = pincode?.trim() || user?.pincode || undefined;

      if (address?.trim() || city?.trim() || pincode?.trim()) {
        await prisma.user.update({
          where: { id: req.dbUserId! },
          data: {
            ...(address?.trim() ? { address: address.trim() } : {}),
            ...(city?.trim() ? { city: city.trim() } : {}),
            ...(state?.trim() ? { state: state.trim() } : {}),
            ...(pincode?.trim() ? { pincode: pincode.trim() } : {}),
          },
        }).catch(() => {});
      }

      const pluralOrder = await createPluralOrder({
        merchantReference,
        amountPaise: chargePaise,
        userId: req.dbUserId!,
        customerPhone: user?.phone || undefined,
        customerEmail: user?.email || undefined,
        customerName: user?.name || undefined,
        customerAddress,
        customerCity,
        customerState,
        customerPincode,
      });

      const leftoverAtExpiryPaise =
        creditDiscount.redeemCredits * CREDIT_CONSTANTS.INR_PER_CREDIT_DISPLAY * 100;
      const expiryDeductionPaise = Math.max(
        0,
        leftoverAtExpiryPaise - creditDiscount.creditDiscountPaise
      );
      await (prisma as any).paymentOrder.create({
        data: {
          userId: req.dbUserId!,
          gatewayOrderId: pluralOrder.orderId,
          amountPaise: chargePaise,
          creditsToAdd: 0,
          cashToAddPaise: 0,
          purpose: "MEMBERSHIP",
          metaJson: JSON.stringify({
            merchantReference,
            gateway: "PLURAL",
            planId: quote.planId,
            gymPlanId: quote.gymPlanId,
            planType: quote.breakdown.tier,
            planName: quote.breakdown.planName,
            durationMonths: quote.breakdown.durationMonths,
            validityDays: quote.breakdown.validityDays,
            totalVisits: quote.breakdown.totalVisits,
            mandatoryVisits: quote.breakdown.mandatoryVisits,
            flexiblePaise: quote.breakdown.flexiblePaise,
            perVisitPaise: quote.breakdown.perVisitPaise,
            startDate: quote.startDate.toISOString(),
            endDate: quote.endDate.toISOString(),
            primaryGymId: quote.gym.id,
            gymName: gymName || quote.gym.name,
            billPaise: quote.pricePaise,
            cycleNumber: quote.nextCycleNumber,
            isRenewal: !quote.breakdown.isTrialPass && (quote.nextCycleNumber > quote.breakdown.durationMonths || creditDiscount.redeemCredits > 0),
            creditsToGrant: quote.breakdown.creditsToGrant,
            redeemCredits: creditDiscount.redeemCredits,
            creditDiscountPaise: creditDiscount.creditDiscountPaise,
            ...(sanitizeEligibility(eligibility)
              ? {
                  eligibility: sanitizeEligibility(eligibility),
                  previousGym: previousGym || null,
                  previousPlatform: previousPlatform || null,
                }
              : {}),
            leftoverAtExpiryPaise,
            expiryDeductionPaise,
            tax,
            ...(offer.freeMonthId && offer.waiverPaise > 0
              ? { freeMonthId: offer.freeMonthId, waiverPaise: offer.waiverPaise }
              : {}),
            ...(priced.launch
              ? {
                  launchCode: priced.launch.code,
                  launchPercent: priced.launch.percent,
                  launchDiscountPaise: priced.launch.discountPaise,
                }
              : {}),
            ...(creatorMeta ?? {}),
            ...([priced.launch?.code, priced.creator?.code].filter(Boolean).length > 0
              ? { offerCode: [priced.launch?.code, priced.creator?.code].filter(Boolean).join(", ") }
              : {}),
          }),
          status: "CREATED",
        },
      });

      res.status(200).json({
        gateway: "PLURAL",
        orderId: pluralOrder.orderId,
        razorpayOrderId: pluralOrder.orderId,
        redirectUrl: pluralOrder.redirectUrl,
        amount: chargePaise,
        waiverPaise: offer.waiverPaise,
        billPaise: quote.pricePaise,
        discountPaise: priced.creator?.discountPaise ?? 0,
        launchCode: priced.launch?.code ?? null,
        launchPercent: priced.launch?.percent ?? 0,
        launchDiscountPaise: priced.launch?.discountPaise ?? 0,
        redeemCredits: creditDiscount.redeemCredits,
        creditDiscountPaise: creditDiscount.creditDiscountPaise,
        creatorName: priced.creator?.creatorName ?? null,
        creatorCode: priced.creator?.code ?? null,
        currency: "INR",
        gymId: quote.gym.id,
        gymName: quote.gym.name,
        tax,
      });
    } catch (err: any) {
      const status = err.statusCode || err.status || 500;
      res.status(status).json({
        error: err.code || "MembershipOrderFailed",
        message: status === 503 ? err.message : err.message || "Could not start membership payment.",
      });
    }
  }
);

// ─── POST /api/membership/activate ───────────────────────────────────────────
/**
 * Confirms a Pine Labs membership payment and returns the activated membership.
 * A missing or unpaid order does not grant access.
 */
router.post(
  "/activate",
  requireAuth,
  async (req: Request, res: Response): Promise<void> => {
    const orderLookupId = (req.body?.orderId || req.body?.razorpayOrderId) as string | undefined;
    const gymName = typeof req.body?.gymName === "string" ? req.body.gymName : undefined;

    if (!orderLookupId || typeof orderLookupId !== "string") {
      res.status(400).json({
        error: "OrderRequired",
        message: "A Pine Labs payment is required before membership can start.",
      });
      return;
    }

    if (!isPluralConfigured()) {
      res.status(503).json({
        error: "PaymentsNotConfigured",
        message: "Card payments are not configured.",
      });
      return;
    }

    try {
      const order = await (prisma as any).paymentOrder.findFirst({
        where: {
          OR: [
            { gatewayOrderId: orderLookupId },
            { metaJson: { contains: orderLookupId } },
          ],
        },
      });

      if (!order) {
        res.status(404).json({ error: "OrderNotFound", message: "Payment order not found." });
        return;
      }
      if (order.userId !== req.dbUserId) {
        res.status(403).json({ error: "Forbidden", message: "This payment does not belong to you." });
        return;
      }
      if (order.purpose !== "MEMBERSHIP") {
        res.status(400).json({ error: "WrongOrder", message: "This payment is not a membership order." });
        return;
      }

      if (order.status !== "FULFILLED") {
        const paid = await confirmPluralPayment(order.gatewayOrderId);
        if (!paid) {
          res.status(402).json({
            error: "PaymentPending",
            message: "Pine Labs has not confirmed this payment yet.",
          });
          return;
        }
        await fulfillPaymentOrder({
          gatewayOrderId: order.gatewayOrderId,
          referenceId: paid.paymentId,
          paidPaise: paid.amountPaise,
          userId: req.dbUserId,
        });
      }

      const membership = await prisma.membership.findUnique({
        where: { userId: req.dbUserId! },
        include: { plan: true, gymPlan: true, primaryGym: true },
      });
      const wallet = await prisma.creditWallet.findUnique({ where: { userId: req.dbUserId! } });

      if (!membership) {
        res.status(400).json({
          error: "ActivationFailed",
          message: "Membership was not activated.",
        });
        return;
      }

      const pendingRenewal = parsePendingRenewal((membership as any).pendingRenewalJson);
      const inferredTier = inferPlanTierFromMembership(membership);
      const spec = PLAN_SPEC[inferredTier];
      const isTrialPass = isTrialPlanTier(inferredTier);

      res.status(200).json({
        membership: hideSupplierGstin({
          ...membership,
          planType: inferredTier,
          planName: isTrialPass ? spec.planName : (membership.plan?.name || spec.planName),
          durationMonths: spec.durationMonths,
          validityDays: spec.validityDays,
          isTrialPass,
          gymName: membership.primaryGym?.name || gymName,
          plan: membership.plan
            ? { ...membership.plan, priceINR: membership.plan.priceInPaise / 100 }
            : null,
          cycleNumber: isTrialPass ? 0 : membership.cycleNumber,
          maxCycles: 12,
          pendingRenewal,
        }),
        queued: Boolean(pendingRenewal),
        pendingRenewal,
        newCreditBalance: wallet?.balance ?? 0,
        message: pendingRenewal
          ? "Your next membership cycle is scheduled."
          : "Membership activated successfully.",
      });
    } catch (err: any) {
      const status = err.statusCode || err.status || 500;
      res.status(status).json({
        error: err.code || "ActivationFailed",
        message: err.message || "Membership could not be activated.",
      });
    }
  }
);

export default router;
