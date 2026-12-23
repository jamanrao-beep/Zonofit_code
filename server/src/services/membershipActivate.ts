import { Prisma } from "@prisma/client";
import prisma from "../lib/prisma";
import { membershipTaxBranches } from "../lib/taxDocuments";
import { createError } from "../middleware/errorHandler";
import { visitPayoutInr } from "../lib/gymCommercial";
import { CREDIT_CONSTANTS } from "../lib/constants";

type Tx = Prisma.TransactionClient;

export interface MembershipActivationInput {
  planId?: string | null;
  gymPlanId?: string | null;
  primaryGymId: string;
  gymName?: string | null;
  paymentReferenceId?: string | null;
  redeemCredits?: number;
  creditDiscountPaise?: number;
}

export interface PendingRenewal {
  cycleNumber: number;
  planId: string | null;
  gymPlanId: string | null;
  primaryGymId: string;
  gymName: string;
  startDate: string;
  endDate: string;
  mandatoryVisits: number;
  creditsToGrant: number;
  upfrontPayoutPaise: number;
  paymentReferenceId: string | null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parsePendingRenewal(raw?: string | null): PendingRenewal | null {
  if (!raw || typeof raw !== "string") return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PendingRenewal>;
    if (!parsed || typeof parsed !== "object" || !parsed.startDate || !parsed.endDate || !parsed.primaryGymId) {
      return null;
    }
    return {
      cycleNumber: Number(parsed.cycleNumber) || 2,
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
  } catch {
    return null;
  }
}

/**
 * Transitions a queued renewal into the active cycle once the previous cycle's
 * endDate has passed. Sets Visits Left = next cycle's mandatoryVisits and resets
 * completedVisits = 0.
 */
export async function rolloverPendingRenewalInTx(tx: Tx, userId: string): Promise<boolean> {
  const existing = await tx.membership.findUnique({ where: { userId } });
  if (!existing || !existing.pendingRenewalJson) return false;

  const pending = parsePendingRenewal(existing.pendingRenewalJson);
  if (!pending) return false;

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
  if (pending.upfrontPayoutPaise > 0) {
    await (tx as any).gymPayout.create({
      data: {
        gymId: pending.primaryGymId,
        payoutType: "UPFRONT_10_VISITS",
        visitCount: pending.mandatoryVisits,
        amountPaise: pending.upfrontPayoutPaise,
        status: "PENDING",
        periodStart: scheduledStart,
        periodEnd: new Date(scheduledStart.getTime() + 72 * 60 * 60 * 1000),
        description: `Upfront ${pending.mandatoryVisits}-visit lump sum for ${userRow?.name || "Member"}'s membership (Cycle ${pending.cycleNumber}) at ${pending.gymName}`,
      },
    });
  }

  return true;
}

export async function rolloverPendingRenewalIfDue(userId: string): Promise<boolean> {
  const row = await prisma.membership.findUnique({
    where: { userId },
    select: { pendingRenewalJson: true, endDate: true },
  });
  if (!row?.pendingRenewalJson) return false;
  const pending = parsePendingRenewal(row.pendingRenewalJson);
  if (!pending) return false;
  if (new Date(pending.startDate) > new Date()) return false;
  return prisma.$transaction((tx) => rolloverPendingRenewalInTx(tx, userId));
}

async function resolveGym(tx: Tx, primaryGymId: string, gymName?: string | null) {
  if (UUID_RE.test(primaryGymId)) {
    const byId = await tx.gym.findFirst({ where: { id: primaryGymId, isActive: true } });
    if (byId) return byId;
  }

  const or: Prisma.GymWhereInput[] = [
    { customGymId: primaryGymId },
    { name: primaryGymId },
  ];
  if (gymName && gymName.trim()) or.push({ name: gymName.trim() });

  const gym = await tx.gym.findFirst({ where: { isActive: true, OR: or } });
  if (!gym) {
    throw createError("That gym is not on the live ZonoFit network.", 404, "GymNotFound");
  }
  return gym;
}

export function cycleMembershipAllocation(membershipPrice: number, _cycleNumber = 1) {
  const initialVisits = 10;
  const perVisitCost = Math.round((membershipPrice / 25) * 100) / 100;
  const mandatoryAllocation = Math.round(perVisitCost * initialVisits * 100) / 100;
  const remainingCreditsToAdd = Math.max(0, Math.round((membershipPrice - mandatoryAllocation) / 10));
  return { initialVisits, perVisitCost, mandatoryAllocation, remainingCreditsToAdd };
}

/**
 * Grants or schedules a paid membership cycle. Caller must already have confirmed payment.
 * Price and credit grant come from the database plan, never from the client.
 */
export async function activatePaidMembership(tx: Tx, userId: string, input: MembershipActivationInput) {
  await rolloverPendingRenewalInTx(tx, userId);

  const existing = await tx.membership.findUnique({ where: { userId } });
  const now = new Date();
  const currentCycle = existing?.cycleNumber || 0;

  if (currentCycle >= 12) {
    throw createError("The 12 cycle membership limit has been reached.", 400, "CycleLimitReached");
  }

  const isCurrentActive = Boolean(existing && existing.status === "ACTIVE" && existing.endDate > now);
  if (isCurrentActive && existing) {
    const daysLeft = Math.ceil((existing.endDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
    if (daysLeft > 3) {
      throw createError("An active membership can be renewed only in the last 3 days.", 400, "RenewalTooEarly");
    }
    if (existing.pendingRenewalJson) {
      throw createError("Your next membership cycle is already scheduled.", 400, "RenewalAlreadyScheduled");
    }
  }

  const gym = await resolveGym(tx, input.primaryGymId, input.gymName);
  const nextCycleNumber = currentCycle + 1;
  const baseDate = isCurrentActive && existing ? existing.endDate : now;

  let planId: string | null = null;
  let gymPlanId: string | null = null;
  let pricePaise = 0;
  let durationDays = 30;

  if (input.gymPlanId) {
    const gymPlan = UUID_RE.test(input.gymPlanId)
      ? await tx.gymPlan.findFirst({ where: { id: input.gymPlanId, isActive: true, gymId: gym.id } })
      : null;
    if (!gymPlan) throw createError("Gym plan not found.", 404, "PlanNotFound");
    gymPlanId = gymPlan.id;
    pricePaise = gymPlan.priceInPaise;
    durationDays = gymPlan.billingCycle === "YEARLY" ? 365 : 30;
  } else if (input.planId) {
    const plan = UUID_RE.test(input.planId)
      ? await tx.membershipPlan.findFirst({ where: { id: input.planId, isActive: true } })
      : await tx.membershipPlan.findFirst({
          where: { isActive: true, name: input.planId },
        });
    if (!plan) throw createError("Membership plan not found.", 404, "PlanNotFound");
    planId = plan.id;
    pricePaise = plan.priceInPaise;
    durationDays = plan.durationDays || 30;
  } else {
    const gymPlan = await tx.gymPlan.findFirst({
      where: { gymId: gym.id, isActive: true },
      orderBy: { priceInPaise: "asc" },
    });
    if (gymPlan) {
      gymPlanId = gymPlan.id;
      durationDays = gymPlan.billingCycle === "YEARLY" ? 365 : 30;
    }
    if (gym.monthlyPrice && gym.monthlyPrice > 0) {
      pricePaise = gym.monthlyPrice * 100;
    } else if (gymPlan && gymPlan.priceInPaise > 0) {
      pricePaise = gymPlan.priceInPaise;
    }
  }

  if (pricePaise < 100) {
    throw createError("This gym does not have a payable membership price yet.", 400, "PriceNotConfigured");
  }

  const membershipPrice = pricePaise / 100;
  const planMonths = Math.max(1, Math.round(durationDays / 30));
  if (currentCycle + planMonths > 12) {
    throw createError("The 12-month cumulative membership limit has been reached.", 400, "CycleLimitReached");
  }
  const { initialVisits, remainingCreditsToAdd } = cycleMembershipAllocation(membershipPrice, nextCycleNumber);
  const endDate = new Date(baseDate.getTime() + durationDays * 24 * 60 * 60 * 1000);

  let wallet = await tx.creditWallet.findUnique({ where: { userId } });
  if (!wallet) throw createError("Wallet not found.", 404, "WalletNotFound");

  const requestedRedeem = Math.max(0, Math.floor(input.redeemCredits || 0));
  const actualRedeem = Math.min(wallet.balance, requestedRedeem);
  if (actualRedeem > 0) {
    wallet = await tx.creditWallet.update({
      where: { userId },
      data: { balance: { decrement: actualRedeem } },
    });
    const leftoverRupees = actualRedeem * CREDIT_CONSTANTS.INR_PER_CREDIT_DISPLAY;
    const expiryDeductionRupees = actualRedeem * (CREDIT_CONSTANTS.INR_PER_CREDIT_DISPLAY - CREDIT_CONSTANTS.INR_PER_CREDIT_CONVERSION);
    const carriedForwardRupees = actualRedeem * CREDIT_CONSTANTS.INR_PER_CREDIT_CONVERSION;
    await tx.creditTransaction.create({
      data: {
        userId,
        walletId: wallet.id,
        type: "CONVERSION",
        amount: -actualRedeem,
        balanceAfter: wallet.balance,
        description: `Leftover ${actualRedeem} credits (₹${leftoverRupees}) — 20% expiry deduction (₹${expiryDeductionRupees}), ₹${carriedForwardRupees} carried forward & adjusted toward Cycle ${nextCycleNumber} renewal at ${gym.name}.`,
        ...(input.paymentReferenceId ? { referenceId: input.paymentReferenceId } : {}),
      },
    });
  }

  const singleVisitPayout = visitPayoutInr(gym);
  const upfrontPayoutPaise = singleVisitPayout > 0 ? Math.max(100, Math.round(initialVisits * singleVisitPayout * 100)) : 0;

  // If the current cycle is still active, preserve its remaining Visits Left and Completed Visits
  // and schedule the new cycle to activate automatically when existing.endDate expires.
  if (isCurrentActive && existing) {
    const queued: PendingRenewal = {
      cycleNumber: nextCycleNumber,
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
      gym,
      nextCycleNumber,
      inrWalletDeductedPaise: actualRedeem * CREDIT_CONSTANTS.INR_PER_CREDIT_CONVERSION * 100,
      redeemedCredits: actualRedeem,
      queued: true,
      pendingRenewal: queued,
      pricePaise,
      tax: membershipTaxBranches({
        grossPaise: pricePaise,
        gymGstRegistered: gym.isGstRegistered === true,
      }),
    };
  }

  const needsGymApproval = !existing || nextCycleNumber === 1 || existing.primaryGymId !== gym.id;
  const nextGymApprovalStatus = needsGymApproval ? "PENDING" : ((existing as any).gymApprovalStatus || "APPROVED");
  const nextGymApprovedAt = needsGymApproval ? null : ((existing as any).gymApprovedAt ?? null);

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
      gymApprovalStatus: "PENDING",
      gymApprovedAt: null,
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

  const updatedWallet = await tx.creditWallet.update({
    where: { userId },
    data: { balance: { increment: remainingCreditsToAdd } },
  });

  await tx.creditTransaction.create({
    data: {
      userId,
      walletId: wallet.id,
      type: "MEMBERSHIP_GRANT",
      amount: remainingCreditsToAdd,
      balanceAfter: updatedWallet.balance,
      description: `Membership ${nextCycleNumber} of 12 activated — ${initialVisits} visits at ${gym.name}, ${remainingCreditsToAdd} credits added.`,
      ...(input.paymentReferenceId ? { referenceId: input.paymentReferenceId } : {}),
    },
  });

  const userRow = await tx.user.findUnique({ where: { id: userId }, select: { name: true, phone: true } });

  if (upfrontPayoutPaise > 0) {
    await (tx as any).gymPayout.create({
      data: {
        gymId: gym.id,
        payoutType: "UPFRONT_10_VISITS",
        visitCount: initialVisits,
        amountPaise: upfrontPayoutPaise,
        status: "PENDING",
        periodStart: now,
        periodEnd: new Date(now.getTime() + 72 * 60 * 60 * 1000),
        description: `Upfront ${initialVisits}-visit lump sum for ${userRow?.name || "Member"}'s membership (Cycle ${nextCycleNumber}) at ${gym.name}`,
      },
    });
  }

  return {
    membership,
    wallet: updatedWallet,
    remainingCreditsToAdd,
    initialVisits,
    gym,
    nextCycleNumber,
    inrWalletDeductedPaise: actualRedeem * CREDIT_CONSTANTS.INR_PER_CREDIT_CONVERSION * 100,
    redeemedCredits: actualRedeem,
    queued: false,
    pendingRenewal: null as PendingRenewal | null,
    pricePaise,
    tax: membershipTaxBranches({
      grossPaise: pricePaise,
      gymGstRegistered: gym.isGstRegistered === true,
    }),
  };
}

/** Price and gym for a membership checkout. Does not grant access. */
export async function quotePaidMembership(userId: string, input: MembershipActivationInput) {
  await rolloverPendingRenewalIfDue(userId);
  return prisma.$transaction(async (tx) => {
    const existing = await tx.membership.findUnique({ where: { userId } });
    const now = new Date();
    const currentCycle = existing?.cycleNumber || 0;
    if (currentCycle >= 12) {
      throw createError("The 12 cycle membership limit has been reached.", 400, "CycleLimitReached");
    }
    if (existing && existing.status === "ACTIVE" && existing.endDate > now) {
      const daysLeft = Math.ceil((existing.endDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
      if (daysLeft > 3) {
        throw createError("An active membership can be renewed only in the last 3 days.", 400, "RenewalTooEarly");
      }
      if (existing.pendingRenewalJson) {
        throw createError("Your next membership cycle is already scheduled.", 400, "RenewalAlreadyScheduled");
      }
    }

    const gym = await resolveGym(tx, input.primaryGymId, input.gymName);
    let planId: string | null = null;
    let gymPlanId: string | null = null;
    let pricePaise = 0;

    if (input.gymPlanId) {
      const gymPlan = UUID_RE.test(input.gymPlanId)
        ? await tx.gymPlan.findFirst({ where: { id: input.gymPlanId, isActive: true, gymId: gym.id } })
        : null;
      if (!gymPlan) throw createError("Gym plan not found.", 404, "PlanNotFound");
      gymPlanId = gymPlan.id;
      pricePaise = gymPlan.priceInPaise;
    } else if (input.planId) {
      const plan = UUID_RE.test(input.planId)
        ? await tx.membershipPlan.findFirst({ where: { id: input.planId, isActive: true } })
        : await tx.membershipPlan.findFirst({ where: { isActive: true, name: input.planId } });
      if (!plan) throw createError("Membership plan not found.", 404, "PlanNotFound");
      planId = plan.id;
      pricePaise = plan.priceInPaise;
    } else {
      const gymPlan = await tx.gymPlan.findFirst({
        where: { gymId: gym.id, isActive: true },
        orderBy: { priceInPaise: "asc" },
      });
      if (gymPlan) {
        gymPlanId = gymPlan.id;
      }
      if (gym.monthlyPrice && gym.monthlyPrice > 0) {
        pricePaise = gym.monthlyPrice * 100;
      } else if (gymPlan && gymPlan.priceInPaise > 0) {
        pricePaise = gymPlan.priceInPaise;
      }
    }

    if (pricePaise < 100) {
      throw createError("This gym does not have a payable membership price yet.", 400, "PriceNotConfigured");
    }

    return {
      pricePaise,
      gym,
      planId,
      gymPlanId,
      nextCycleNumber: currentCycle + 1,
      tax: membershipTaxBranches({
        grossPaise: pricePaise,
        gymGstRegistered: gym.isGstRegistered === true,
      }),
    };
  });
}
