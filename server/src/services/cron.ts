import cron from "node-cron";
import { Expo } from "expo-server-sdk";
import { purgeStaleOtps } from "../lib/otpStore";
import { purgeExpiredRateLimits } from "../lib/rateLimit";
import prisma from "../lib/prisma";
import { kolkataDateKey, kolkataDayBounds } from "../lib/bookingTime";
import { membershipExpiryCreditPolicy } from "../lib/taxDocuments";

const expo = new Expo();

export function initCronJobs() {
  console.log("Initializing cron jobs...");

  // Drop email and phone codes 10 minutes after they expire, so unused rows do not stay.
  cron.schedule("*/10 * * * *", async () => {
    try {
      await purgeStaleOtps();
      await purgeExpiredRateLimits();
    } catch (err) {
      console.error("[CRON] Could not clear old verification codes:", err);
    }
  });

  // Run every day at midnight Asia/Kolkata (0 0 * * *)
  cron.schedule(
    "0 0 * * *",
    async () => {
      console.log("[CRON] Running daily expiry checks...");
      try {
        await processMembershipExpiries();
        await processCashExpiries();
        await processGymPlanMonthlyCredits();
        console.log("[CRON] Daily checks completed successfully.");
      } catch (err) {
        console.error("[CRON] Error running daily checks:", err);
      }
    },
    { timezone: "Asia/Kolkata" }
  );
}

async function sendPushNotification(userId: string, title: string, body: string, data = {}) {
  try {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user?.expoPushToken || !Expo.isExpoPushToken(user.expoPushToken)) {
      return;
    }

    const messages = [{
      to: user.expoPushToken,
      sound: 'default' as const,
      title,
      body,
      data,
      priority: 'high' as const,
      channelId: 'default',
    }];

    const chunks = expo.chunkPushNotifications(messages);
    for (const chunk of chunks) {
      await expo.sendPushNotificationsAsync(chunk);
    }
  } catch (error) {
    console.error("Error sending push notification to", userId, error);
  }
}

async function createNotification(userId: string, title: string, body: string, type: string) {
  // Save to database
  await (prisma as any).notification.create({
    data: { userId, title, body, type }
  });
  // Push to device
  await sendPushNotification(userId, title, body, { type });
}

async function processMembershipExpiries() {
  const now = new Date();
  const { start: threeDaysStart, end: threeDaysEnd } = kolkataDayBounds(new Date(Date.now() + 3 * 24 * 60 * 60 * 1000));

  // 1. Notify users whose membership expires in 3 days (IST calendar day)
  const upcomingExpiries = await prisma.membership.findMany({
    where: {
      status: "ACTIVE",
      endDate: {
        gte: threeDaysStart,
        lte: threeDaysEnd,
      }
    }
  });

  for (const membership of upcomingExpiries) {
    await createNotification(
      membership.userId,
      "Membership Expiring Soon",
      "Your gym membership expires in 3 days. Unused credits stay in your wallet.",
      "WARNING"
    );
  }

  // 2. Process memberships that expired today
  const expiredMemberships = await prisma.membership.findMany({
    where: {
      status: "ACTIVE",
      endDate: {
        lt: now
      }
    }
  });

  const creditPolicy = membershipExpiryCreditPolicy();

  for (const membership of expiredMemberships) {
    await prisma.membership.update({
      where: { id: membership.id },
      data: { status: "EXPIRED" },
    });

    if (creditPolicy.convertToCash || creditPolicy.postHaircut) {
      throw new Error(creditPolicy.reason);
    }
  }
}

async function processCashExpiries() {
  const now = new Date();
  const { start: threeDaysStart, end: threeDaysEnd } = kolkataDayBounds(new Date(Date.now() + 3 * 24 * 60 * 60 * 1000));

  // 1. Notify users whose cash expires in 3 days (IST calendar day)
  const upcomingCashExpiries = await (prisma as any).creditWallet.findMany({
    where: {
      convertibleCashBalanceInPaise: { gt: 0 },
      cashExpiryDate: {
        gte: threeDaysStart,
        lte: threeDaysEnd,
      }
    }
  });

  for (const wallet of upcomingCashExpiries) {
    await createNotification(
      wallet.userId,
      "Cash Expiring Soon",
      `Your converted cash balance of ₹${wallet.convertibleCashBalanceInPaise/100} will expire in 3 days!`,
      "WARNING"
    );
  }

  // 2. Process cash that expired today
  const expiredCashWallets = await (prisma as any).creditWallet.findMany({
    where: {
      convertibleCashBalanceInPaise: { gt: 0 },
      cashExpiryDate: {
        lt: now
      }
    }
  });

  for (const wallet of expiredCashWallets) {
    let expiredAmountPaise = wallet.convertibleCashBalanceInPaise;
    await prisma.$transaction(async (tx) => {
      // Zero out cash and remove expiry date
      await (tx as any).creditWallet.update({
        where: { id: wallet.id },
        data: {
          convertibleCashBalanceInPaise: 0,
          cashExpiryDate: null
        }
      });
    });

    await createNotification(
      wallet.userId,
      "Cash Expired",
      `Your converted cash balance of ₹${expiredAmountPaise/100} has expired and been removed from your wallet.`,
      "INFO"
    );
  }
}

async function processGymPlanMonthlyCredits() {
  const now = new Date();
  
  // Find all ACTIVE memberships that have a gymPlanId
  const activeGymMemberships = await prisma.membership.findMany({
    where: {
      status: "ACTIVE",
      gymPlanId: { not: null },
    },
    include: {
      gymPlan: {
        include: { gym: true }
      }
    }
  });

  for (const membership of activeGymMemberships) {
    if (!membership.gymPlan || !membership.gymPlan.gym) continue;
    // Monthly memberships receive their exact upfront credits on cycle activation/renewal.
    // Only multi-month (YEARLY) plans receive recurring monthly credit drops while still active.
    if (membership.gymPlan.billingCycle !== "YEARLY" || membership.endDate <= now) continue;

    const startKey = kolkataDateKey(membership.startDate);
    const nowKey = kolkataDateKey(now);
    const isRenewalDay = startKey.slice(8, 10) === nowKey.slice(8, 10) && startKey.slice(0, 7) !== nowKey.slice(0, 7);
                         
    if (isRenewalDay) {
      // Calculate months active
      const diffTime = Math.abs(now.getTime() - membership.startDate.getTime());
      const diffMonths = Math.ceil(diffTime / (1000 * 60 * 60 * 24 * 30));
      
      const gymPlan = membership.gymPlan;
      if (!gymPlan || !gymPlan.gym) continue;
      const gym = gymPlan.gym;
      
      const cutDays = diffMonths <= gymPlan.initialPeriodMonths ? gymPlan.initialCutoffDays : gymPlan.subsequentCutoffDays;
      const netCreditDays = 30 - cutDays;
      const creditsToAdd = netCreditDays * gym.creditCost;
      
      if (creditsToAdd > 0) {
        await prisma.$transaction(async (tx) => {
          const wallet = await tx.creditWallet.update({
            where: { userId: membership.userId },
            data: { balance: { increment: creditsToAdd } }
          });
          
          await tx.creditTransaction.create({
            data: {
              userId: membership.userId,
              walletId: wallet.id,
              type: "PURCHASE",
              amount: creditsToAdd,
              balanceAfter: wallet.balance,
              description: `Monthly gym plan credits deposited for ${gymPlan.name}.`
            }
          });
        });
        
        await createNotification(
          membership.userId,
          "Monthly Credits Deposited",
          `Your monthly gym plan credits (${creditsToAdd}) have been deposited!`,
          "INFO"
        );
      }
    }
  }
}
