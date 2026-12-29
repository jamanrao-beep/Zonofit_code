"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.parsePendingRenewal = parsePendingRenewal;
exports.rolloverPendingRenewalInTx = rolloverPendingRenewalInTx;
exports.rolloverPendingRenewalIfDue = rolloverPendingRenewalIfDue;
exports.cycleMembershipAllocation = cycleMembershipAllocation;
exports.activatePaidMembership = activatePaidMembership;
exports.quotePaidMembership = quotePaidMembership;
const prisma_1 = __importDefault(require("../lib/prisma"));
const taxDocuments_1 = require("../lib/taxDocuments");
const errorHandler_1 = require("../middleware/errorHandler");
const gymCommercial_1 = require("../lib/gymCommercial");
const constants_1 = require("../lib/constants");
const gymApprovals_1 = require("../lib/gymApprovals");
const pricingEngine_1 = require("../lib/pricingEngine");
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function parsePendingRenewal(raw) {
    if (!raw || typeof raw !== "string")
        return null;
    try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object" || !parsed.startDate || !parsed.endDate || !parsed.primaryGymId) {
            return null;
        }
        return {
            cycleNumber: Number(parsed.cycleNumber) || 1,
            planType: parsed.planType ? (0, pricingEngine_1.normalizePlanTier)(parsed.planType) : undefined,
            planName: parsed.planName ? String(parsed.planName) : undefined,
            durationMonths: typeof parsed.durationMonths === "number" ? parsed.durationMonths : undefined,
            validityDays: typeof parsed.validityDays === "number" ? parsed.validityDays : undefined,
            upfrontPayoutVisits: typeof parsed.upfrontPayoutVisits === "number" ? parsed.upfrontPayoutVisits : undefined,
            planId: parsed.planId ?? null,
            gymPlanId: parsed.gymPlanId ?? null,
            primaryGymId: String(parsed.primaryGymId),
            gymName: String(parsed.gymName || "ZonoFit Partner Gym"),
            startDate: String(parsed.startDate),
            endDate: String(parsed.endDate),
            mandatoryVisits: Number(parsed.mandatoryVisits) || 10,
            creditsToGrant: Math.max(0, Number(parsed.creditsToGrant) || 0),
            upfrontPayoutPaise: Math.max(100, Number(parsed.upfrontPayoutPaise) || 100),
            paymentReferenceId: parsed.paymentReferenceId ?? null,
        };
    }
    catch {
        return null;
    }
}
/**
 * Transitions a queued renewal into the active cycle once the previous cycle's
 * endDate has passed. Sets Visits Left = next cycle's mandatoryVisits and resets
 * completedVisits = 0.
 */
async function rolloverPendingRenewalInTx(tx, userId) {
    const existing = await tx.membership.findUnique({ where: { userId } });
    if (!existing || !existing.pendingRenewalJson)
        return false;
    const pending = parsePendingRenewal(existing.pendingRenewalJson);
    if (!pending)
        return false;
    const now = new Date();
    const scheduledStart = new Date(pending.startDate);
    if (isNaN(scheduledStart.getTime()) || scheduledStart > now) {
        return false;
    }
    const nextEnd = new Date(pending.endDate);
    await tx.membership.update({
        where: { userId },
        data: {
            planId: pending.planId,
            gymPlanId: pending.gymPlanId,
            status: nextEnd > now ? "ACTIVE" : "EXPIRED",
            startDate: scheduledStart,
            endDate: nextEnd,
            primaryGymId: pending.primaryGymId,
            primaryGymVisits: pending.mandatoryVisits,
            cycleNumber: pending.cycleNumber,
            mandatoryVisits: pending.mandatoryVisits,
            completedVisits: 0,
            pendingRenewalJson: null,
            ...(existing.primaryGymId !== pending.primaryGymId
                ? { gymApprovalStatus: "PENDING", gymApprovedAt: null }
                : {}),
        },
    });
    if (pending.creditsToGrant > 0) {
        const wallet = await tx.creditWallet.findUnique({ where: { userId } });
        if (wallet) {
            const updatedWallet = await tx.creditWallet.update({
                where: { userId },
                data: { balance: { increment: pending.creditsToGrant } },
            });
            await tx.creditTransaction.create({
                data: {
                    userId,
                    walletId: wallet.id,
                    type: "MEMBERSHIP_GRANT",
                    amount: pending.creditsToGrant,
                    balanceAfter: updatedWallet.balance,
                    description: `Membership ${pending.cycleNumber} of 12 started — ${pending.mandatoryVisits} visits at ${pending.gymName}, ${pending.creditsToGrant} credits added.`,
                    ...(pending.paymentReferenceId ? { referenceId: pending.paymentReferenceId } : {}),
                },
            });
        }
    }
    const userRow = await tx.user.findUnique({ where: { id: userId }, select: { name: true } });
    const payoutVisits = pending.upfrontPayoutVisits ?? Math.min(10, pending.mandatoryVisits);
    if (pending.upfrontPayoutPaise > 0) {
        await tx.gymPayout.create({
            data: {
                gymId: pending.primaryGymId,
                payoutType: "UPFRONT_10_VISITS",
                visitCount: payoutVisits,
                amountPaise: pending.upfrontPayoutPaise,
                status: "PENDING",
                periodStart: scheduledStart,
                periodEnd: new Date(scheduledStart.getTime() + 72 * 60 * 60 * 1000),
                description: `Upfront ${payoutVisits}-visit lump sum for ${userRow?.name || "Member"}'s ${pending.planName || "membership"} (Cycle ${pending.cycleNumber}) at ${pending.gymName}`,
            },
        });
    }
    return true;
}
async function rolloverPendingRenewalIfDue(userId) {
    const row = await prisma_1.default.membership.findUnique({
        where: { userId },
        select: { pendingRenewalJson: true, endDate: true },
    });
    if (!row?.pendingRenewalJson)
        return false;
    const pending = parsePendingRenewal(row.pendingRenewalJson);
    if (!pending)
        return false;
    if (new Date(pending.startDate) > new Date())
        return false;
    return prisma_1.default.$transaction((tx) => rolloverPendingRenewalInTx(tx, userId));
}
async function resolveGym(tx, primaryGymId, gymName) {
    if (UUID_RE.test(primaryGymId)) {
        const byId = await tx.gym.findFirst({ where: { id: primaryGymId, isActive: true } });
        if (byId)
            return byId;
    }
    const or = [
        { customGymId: primaryGymId },
        { name: primaryGymId },
    ];
    if (gymName && gymName.trim())
        or.push({ name: gymName.trim() });
    const gym = await tx.gym.findFirst({ where: { isActive: true, OR: or } });
    if (!gym) {
        throw (0, errorHandler_1.createError)("That gym is not on the live ZonoFit network.", 404, "GymNotFound");
    }
    return gym;
}
function cycleMembershipAllocation(membershipPrice, _cycleNumber = 1, planType = "MONTHLY") {
    const breakdown = (0, pricingEngine_1.computeReceiptBreakdown)(planType, Math.round(Math.max(0, membershipPrice) * 100));
    return {
        initialVisits: breakdown.mandatoryVisits,
        perVisitCost: breakdown.perVisitCost,
        mandatoryAllocation: breakdown.mandatoryAllocation,
        remainingCreditsToAdd: breakdown.creditsToGrant,
    };
}
/**
 * Resolves authoritative server price & exact calculator receipt breakdown
 * from the database gym/plan and requested planType.
 */
async function resolvePlanPricing(tx, gym, input) {
    const requestedTier = (0, pricingEngine_1.normalizePlanTier)(input.planType);
    let planId = null;
    let gymPlanId = null;
    let pricePaise = 0;
    if (input.gymPlanId) {
        const gymPlan = UUID_RE.test(input.gymPlanId)
            ? await tx.gymPlan.findFirst({ where: { id: input.gymPlanId, isActive: true, gymId: gym.id } })
            : null;
        if (!gymPlan)
            throw (0, errorHandler_1.createError)("Gym plan not found.", 404, "PlanNotFound");
        gymPlanId = gymPlan.id;
        pricePaise = gymPlan.priceInPaise;
    }
    else if (input.planId) {
        const plan = UUID_RE.test(input.planId)
            ? await tx.membershipPlan.findFirst({ where: { id: input.planId, isActive: true } })
            : await tx.membershipPlan.findFirst({ where: { isActive: true, name: input.planId } });
        if (!plan)
            throw (0, errorHandler_1.createError)("Membership plan not found.", 404, "PlanNotFound");
        planId = plan.id;
        pricePaise = plan.priceInPaise;
    }
    else if (gym.monthlyPrice && gym.monthlyPrice > 0) {
        const computed = (0, pricingEngine_1.computePlans)(gym.monthlyPrice);
        const matched = computed.plans.find((p) => p.tier === requestedTier);
        if (!matched) {
            throw (0, errorHandler_1.createError)("Selected plan is not available for this gym.", 400, "PlanNotFound");
        }
        pricePaise = matched.userPricePaise;
        if (requestedTier === "MONTHLY") {
            const gymPlan = await tx.gymPlan.findFirst({
                where: { gymId: gym.id, isActive: true },
                orderBy: { priceInPaise: "asc" },
            });
            if (gymPlan)
                gymPlanId = gymPlan.id;
        }
    }
    else if (requestedTier === "MONTHLY") {
        const gymPlan = await tx.gymPlan.findFirst({
            where: { gymId: gym.id, isActive: true },
            orderBy: { priceInPaise: "asc" },
        });
        if (gymPlan && gymPlan.priceInPaise > 0) {
            gymPlanId = gymPlan.id;
            pricePaise = gymPlan.priceInPaise;
        }
    }
    if (pricePaise < 100) {
        throw (0, errorHandler_1.createError)("This gym does not have a payable membership price yet.", 400, "PriceNotConfigured");
    }
    const breakdown = (0, pricingEngine_1.computeReceiptBreakdown)(requestedTier, pricePaise);
    return {
        planId,
        gymPlanId,
        pricePaise,
        breakdown,
    };
}
function checkCanPurchase(existing, requestedTier, now) {
    const existingTier = existing ? (0, pricingEngine_1.inferPlanTierFromMembership)(existing) : null;
    const isExistingTrial = existingTier ? (0, pricingEngine_1.isTrialPlanTier)(existingTier) : false;
    const isRequestedTrial = (0, pricingEngine_1.isTrialPlanTier)(requestedTier);
    const currentCycle = existing && !isExistingTrial ? Math.max(0, existing.cycleNumber || 0) : 0;
    const requestedMonths = requestedTier === "SIX_MONTH"
        ? 6
        : requestedTier === "THREE_MONTH"
            ? 3
            : requestedTier === "MONTHLY"
                ? 1
                : 0;
    if (!isRequestedTrial) {
        if (currentCycle >= 12) {
            throw (0, errorHandler_1.createError)("The 12-month cumulative membership limit has been reached.", 400, "CycleLimitReached");
        }
        if (currentCycle + requestedMonths > 12) {
            throw (0, errorHandler_1.createError)(`You have ${12 - currentCycle} month(s) left in your 12-month journey. Choose a shorter plan.`, 400, "CycleLimitReached");
        }
    }
    const isCurrentActive = Boolean(existing && existing.status === "ACTIVE" && existing.endDate > now);
    if (isCurrentActive && existing) {
        if (isExistingTrial) {
            // Trial pass holders can always upgrade immediately to a full membership,
            // or buy another pass once all visits on their current pass are used.
            if (isRequestedTrial && existing.primaryGymVisits > 0) {
                throw (0, errorHandler_1.createError)("Finish the visits on your current pass first, or upgrade to a Monthly / 3-Month / 6-Month membership.", 400, "RenewalTooEarly");
            }
            return {
                currentCycle,
                isCurrentActive: false, // Replace the trial pass immediately, do not queue behind it.
                isExistingTrial: true,
                existingTier,
            };
        }
        const daysLeft = Math.ceil((existing.endDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
        if (daysLeft > 3) {
            throw (0, errorHandler_1.createError)("An active membership can be renewed only in the last 3 days.", 400, "RenewalTooEarly");
        }
        if (existing.pendingRenewalJson) {
            throw (0, errorHandler_1.createError)("Your next membership cycle is already scheduled.", 400, "RenewalAlreadyScheduled");
        }
    }
    return {
        currentCycle,
        isCurrentActive,
        isExistingTrial,
        existingTier,
    };
}
/**
 * Grants or schedules a paid pass or membership cycle. Caller must already have confirmed payment.
 * Price and credit grant come from the database plan & pricing engine, never from the client.
 */
async function activatePaidMembership(tx, userId, input) {
    await rolloverPendingRenewalInTx(tx, userId);
    const existing = await tx.membership.findUnique({ where: { userId } });
    const now = new Date();
    const gym = await resolveGym(tx, input.primaryGymId, input.gymName);
    const { planId, gymPlanId, pricePaise, breakdown } = await resolvePlanPricing(tx, gym, input);
    const { currentCycle, isCurrentActive, isExistingTrial } = checkCanPurchase(existing, breakdown.tier, now);
    const nextCycleNumber = breakdown.isTrialPass ? 0 : currentCycle + breakdown.durationMonths;
    const baseDate = isCurrentActive && existing ? new Date(existing.endDate.getTime() + 1000) : now;
    const endDate = (0, pricingEngine_1.computeInclusiveEndDate)(baseDate, breakdown.durationMonths, breakdown.validityDays);
    const initialVisits = breakdown.mandatoryVisits;
    const remainingCreditsToAdd = breakdown.creditsToGrant;
    let wallet = await tx.creditWallet.findUnique({ where: { userId } });
    if (!wallet)
        throw (0, errorHandler_1.createError)("Wallet not found.", 404, "WalletNotFound");
    const requestedRedeem = Math.max(0, Math.floor(input.redeemCredits || 0));
    const actualRedeem = Math.min(wallet.balance, requestedRedeem);
    if (actualRedeem > 0) {
        wallet = await tx.creditWallet.update({
            where: { userId },
            data: { balance: { decrement: actualRedeem } },
        });
        const leftoverRupees = actualRedeem * constants_1.CREDIT_CONSTANTS.INR_PER_CREDIT_DISPLAY;
        const expiryDeductionRupees = actualRedeem * (constants_1.CREDIT_CONSTANTS.INR_PER_CREDIT_DISPLAY - constants_1.CREDIT_CONSTANTS.INR_PER_CREDIT_CONVERSION);
        const carriedForwardRupees = actualRedeem * constants_1.CREDIT_CONSTANTS.INR_PER_CREDIT_CONVERSION;
        await tx.creditTransaction.create({
            data: {
                userId,
                walletId: wallet.id,
                type: "CONVERSION",
                amount: -actualRedeem,
                balanceAfter: wallet.balance,
                description: `Leftover ${actualRedeem} credits (₹${leftoverRupees}) — 20% expiry deduction (₹${expiryDeductionRupees}), ₹${carriedForwardRupees} carried forward & adjusted toward ${breakdown.planName} at ${gym.name}.`,
                ...(input.paymentReferenceId ? { referenceId: input.paymentReferenceId } : {}),
            },
        });
    }
    // Decision 4: never pay gym upfront for upcoming months on 3M/6M.
    // DAY pays 1 visit, WEEKLY pays 3 visits, MONTHLY/3M/6M pay Month 1 (10 visits).
    const singleVisitPayout = (0, gymCommercial_1.visitPayoutInr)(gym);
    const upfrontPayoutVisits = breakdown.upfrontPayoutVisits;
    const upfrontPayoutPaise = singleVisitPayout > 0 ? Math.max(100, Math.round(upfrontPayoutVisits * singleVisitPayout * 100)) : 0;
    // If the current non-trial cycle is still active (within last 3 days), queue renewal behind it.
    if (isCurrentActive && existing) {
        const queued = {
            cycleNumber: nextCycleNumber,
            planType: breakdown.tier,
            planName: breakdown.planName,
            durationMonths: breakdown.durationMonths,
            validityDays: breakdown.validityDays,
            upfrontPayoutVisits,
            planId,
            gymPlanId,
            primaryGymId: gym.id,
            gymName: gym.name,
            startDate: existing.endDate.toISOString(),
            endDate: endDate.toISOString(),
            mandatoryVisits: initialVisits,
            creditsToGrant: remainingCreditsToAdd,
            upfrontPayoutPaise,
            paymentReferenceId: input.paymentReferenceId ?? null,
        };
        const membership = await tx.membership.update({
            where: { userId },
            data: { pendingRenewalJson: JSON.stringify(queued) },
            include: { plan: true, gymPlan: true, primaryGym: true },
        });
        return {
            membership,
            wallet,
            remainingCreditsToAdd,
            initialVisits,
            breakdown,
            gym,
            nextCycleNumber,
            inrWalletDeductedPaise: actualRedeem * constants_1.CREDIT_CONSTANTS.INR_PER_CREDIT_CONVERSION * 100,
            redeemedCredits: actualRedeem,
            queued: true,
            pendingRenewal: queued,
            pricePaise,
            tax: (0, taxDocuments_1.membershipTaxBranches)({
                grossPaise: pricePaise,
                gymGstRegistered: gym.isGstRegistered === true,
            }),
        };
    }
    // Client rule: Day Pass & Weekly Pass skip gym verification and open booking immediately.
    // Monthly, 3-Month, and 6-Month ask eligibility and require gym approval ONLY ONCE per (user, gym)
    // unless an admin explicitly revokes that approval from Gyms & Approvals.
    if (input.eligibility) {
        await (0, gymApprovals_1.recordGymEligibility)(tx, {
            userId,
            gymId: gym.id,
            eligibility: input.eligibility,
            previousGym: input.previousGym,
            previousPlatform: input.previousPlatform,
        });
    }
    const priorApproval = !breakdown.isTrialPass
        ? await (0, gymApprovals_1.getUserGymApproval)(tx, userId, gym.id)
        : null;
    const alreadyApprovedAtGym = priorApproval?.approvalStatus === "APPROVED";
    const needsGymApproval = !breakdown.isTrialPass && !alreadyApprovedAtGym;
    const nextGymApprovalStatus = needsGymApproval ? "PENDING" : "APPROVED";
    const nextGymApprovedAt = needsGymApproval
        ? null
        : breakdown.isTrialPass
            ? now
            : (priorApproval?.approvedAt ?? now);
    const membership = await tx.membership.upsert({
        where: { userId },
        create: {
            userId,
            planId,
            gymPlanId,
            status: "ACTIVE",
            startDate: now,
            endDate,
            primaryGymId: gym.id,
            primaryGymVisits: initialVisits,
            cycleNumber: nextCycleNumber,
            mandatoryVisits: initialVisits,
            completedVisits: 0,
            pendingRenewalJson: null,
            gymApprovalStatus: nextGymApprovalStatus,
            gymApprovedAt: nextGymApprovedAt,
        },
        update: {
            planId,
            gymPlanId,
            status: "ACTIVE",
            startDate: now,
            endDate,
            primaryGymId: gym.id,
            primaryGymVisits: initialVisits,
            cycleNumber: nextCycleNumber,
            mandatoryVisits: initialVisits,
            completedVisits: 0,
            pendingRenewalJson: null,
            gymApprovalStatus: nextGymApprovalStatus,
            gymApprovedAt: nextGymApprovedAt,
        },
        include: { plan: true, gymPlan: true, primaryGym: true },
    });
    const updatedWallet = remainingCreditsToAdd > 0
        ? await tx.creditWallet.update({
            where: { userId },
            data: { balance: { increment: remainingCreditsToAdd } },
        })
        : wallet;
    if (remainingCreditsToAdd > 0) {
        await tx.creditTransaction.create({
            data: {
                userId,
                walletId: wallet.id,
                type: "MEMBERSHIP_GRANT",
                amount: remainingCreditsToAdd,
                balanceAfter: updatedWallet.balance,
                description: `${breakdown.planName} (Month ${nextCycleNumber} of 12) activated — ${initialVisits} visits at ${gym.name}, ${remainingCreditsToAdd} credits added.`,
                ...(input.paymentReferenceId ? { referenceId: input.paymentReferenceId } : {}),
            },
        });
    }
    const userRow = await tx.user.findUnique({ where: { id: userId }, select: { name: true, phone: true } });
    if (upfrontPayoutPaise > 0) {
        await tx.gymPayout.create({
            data: {
                gymId: gym.id,
                payoutType: breakdown.isTrialPass ? "TRIAL_PASS" : "UPFRONT_10_VISITS",
                visitCount: upfrontPayoutVisits,
                amountPaise: upfrontPayoutPaise,
                status: "PENDING",
                periodStart: now,
                periodEnd: new Date(now.getTime() + 72 * 60 * 60 * 1000),
                description: `Upfront ${upfrontPayoutVisits}-visit lump sum for ${userRow?.name || "Member"}'s ${breakdown.planName} at ${gym.name}`,
            },
        });
    }
    return {
        membership,
        wallet: updatedWallet,
        remainingCreditsToAdd,
        initialVisits,
        breakdown,
        gym,
        nextCycleNumber,
        inrWalletDeductedPaise: actualRedeem * constants_1.CREDIT_CONSTANTS.INR_PER_CREDIT_CONVERSION * 100,
        redeemedCredits: actualRedeem,
        queued: false,
        pendingRenewal: null,
        pricePaise,
        tax: (0, taxDocuments_1.membershipTaxBranches)({
            grossPaise: pricePaise,
            gymGstRegistered: gym.isGstRegistered === true,
        }),
    };
}
/** Price and gym for a pass or membership checkout. Does not grant access. */
async function quotePaidMembership(userId, input) {
    await rolloverPendingRenewalIfDue(userId);
    return prisma_1.default.$transaction(async (tx) => {
        const existing = await tx.membership.findUnique({ where: { userId } });
        const now = new Date();
        const gym = await resolveGym(tx, input.primaryGymId, input.gymName);
        const { planId, gymPlanId, pricePaise, breakdown } = await resolvePlanPricing(tx, gym, input);
        const { currentCycle, isCurrentActive, isExistingTrial } = checkCanPurchase(existing, breakdown.tier, now);
        const startDate = isCurrentActive && existing ? new Date(existing.endDate.getTime() + 1000) : now;
        const endDate = (0, pricingEngine_1.computeInclusiveEndDate)(startDate, breakdown.durationMonths, breakdown.validityDays);
        const nextCycleNumber = breakdown.isTrialPass ? 0 : currentCycle + breakdown.durationMonths;
        const isExpired = Boolean(existing && (existing.status === "EXPIRED" || existing.endDate < now));
        const daysSinceExpiry = existing && isExpired
            ? Math.max(0, Math.floor((now.getTime() - existing.endDate.getTime()) / (24 * 60 * 60 * 1000)))
            : null;
        const inGracePeriod = Boolean(existing && !isExistingTrial && isExpired && daysSinceExpiry !== null && daysSinceExpiry <= constants_1.CREDIT_CONSTANTS.CREDITS_EXPIRE_DAYS_AFTER_MEMBERSHIP);
        return {
            pricePaise,
            breakdown,
            gym,
            planId,
            gymPlanId,
            existingMembership: existing,
            isExistingTrial,
            isExpired,
            inGracePeriod,
            startDate,
            endDate,
            nextCycleNumber,
            tax: (0, taxDocuments_1.membershipTaxBranches)({
                grossPaise: pricePaise,
                gymGstRegistered: gym.isGstRegistered === true,
            }),
        };
    });
}
//# sourceMappingURL=membershipActivate.js.map