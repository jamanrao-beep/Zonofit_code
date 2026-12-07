"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.fulfillPaymentOrder = fulfillPaymentOrder;
const prisma_1 = __importDefault(require("../lib/prisma"));
const errorHandler_1 = require("../middleware/errorHandler");
const creatorCodes_1 = require("../lib/creatorCodes");
const launchReferral_1 = require("../lib/launchReferral");
const referralRewards_1 = require("../lib/referralRewards");
const membershipActivate_1 = require("./membershipActivate");
const notifications_1 = require("./notifications");
async function grantPurchase(tx, order, referenceId) {
    const wallet = await tx.creditWallet.findUnique({ where: { userId: order.userId } });
    if (!wallet)
        throw (0, errorHandler_1.createError)("Wallet not found.", 404, "WalletNotFound");
    const updatedWallet = await tx.creditWallet.update({
        where: { userId: order.userId },
        data: {
            balance: { increment: order.creditsToAdd },
            nonConvertibleCashBalanceInPaise: { increment: order.cashToAddPaise },
        },
    });
    await tx.creditTransaction.create({
        data: {
            userId: order.userId,
            walletId: wallet.id,
            type: "PURCHASE",
            amount: order.creditsToAdd,
            balanceAfter: updatedWallet.balance,
            description: order.creditsToAdd > 0
                ? `Purchased ${order.creditsToAdd} credits`
                : `Topped up ₹${order.cashToAddPaise / 100}`,
            referenceId,
        },
    });
}
/**
 * Applies a confirmed Pine Labs order once.
 * `paidPaise` must match the order when the gateway reports an amount.
 */
async function fulfillPaymentOrder(input) {
    return prisma_1.default.$transaction(async (tx) => {
        const order = await tx.paymentOrder.findFirst({
            where: {
                OR: [
                    { gatewayOrderId: input.gatewayOrderId },
                    { metaJson: { contains: input.gatewayOrderId } },
                ],
            },
        });
        if (!order)
            throw (0, errorHandler_1.createError)("Payment order not found.", 404, "OrderNotFound");
        if (input.userId && order.userId !== input.userId) {
            throw (0, errorHandler_1.createError)("This payment does not belong to you.", 403, "Forbidden");
        }
        if (order.status === "FULFILLED")
            return order;
        if (typeof input.paidPaise === "number" && input.paidPaise !== order.amountPaise) {
            throw (0, errorHandler_1.createError)("Paid amount does not match the order.", 400, "AmountMismatch");
        }
        if (order.status === "CREATED") {
            const claimed = await tx.paymentOrder.updateMany({
                where: { gatewayOrderId: order.gatewayOrderId, status: "CREATED" },
                data: { status: "PAID" },
            });
            if (claimed.count !== 1) {
                const latest = await tx.paymentOrder.findUnique({ where: { gatewayOrderId: order.gatewayOrderId } });
                if (latest?.status === "FULFILLED")
                    return latest;
                throw (0, errorHandler_1.createError)("Payment is already being processed.", 409, "PaymentConflict");
            }
        }
        const meta = order.metaJson ? JSON.parse(order.metaJson) : {};
        if (order.purpose === "MEMBERSHIP") {
            if (!meta.primaryGymId)
                throw (0, errorHandler_1.createError)("Membership payment is missing a gym.", 400, "GymRequired");
            const activated = await (0, membershipActivate_1.activatePaidMembership)(tx, order.userId, {
                planId: meta.planId,
                gymPlanId: meta.gymPlanId,
                primaryGymId: meta.primaryGymId,
                gymName: meta.gymName,
                paymentReferenceId: order.gatewayOrderId,
                redeemCredits: meta.redeemCredits,
                creditDiscountPaise: meta.creditDiscountPaise,
            });
            if (meta.freeMonthId && (meta.waiverPaise ?? 0) > 0) {
                try {
                    const redeemed = await (0, referralRewards_1.redeemFreeMonth)(tx, order.userId, meta.freeMonthId);
                    if (!redeemed)
                        console.warn("[referral] free month was not redeemed");
                }
                catch {
                    console.warn("[referral] free month was not redeemed");
                }
            }
            if ((meta.launchDiscountPaise ?? 0) > 0) {
                try {
                    const redeemed = await (0, launchReferral_1.redeemLaunchReferral)(tx, order.userId);
                    if (!redeemed)
                        console.warn("[referral] launch offer was not redeemed");
                }
                catch {
                    console.warn("[referral] launch offer was not redeemed");
                }
            }
            if (meta.creatorCodeId) {
                const ledger = (0, creatorCodes_1.creatorLedgerAmounts)({
                    billPaise: meta.billPaise,
                    discountPaise: meta.discountPaise,
                    commissionPaise: meta.commissionPaise,
                    discountPercent: meta.discountPercent,
                    commissionPercent: meta.commissionPercent,
                    chargedPaise: order.amountPaise,
                });
                if (!ledger) {
                    throw (0, errorHandler_1.createError)("Creator code on this payment does not match the bill.", 400, "CreatorCodeMismatch");
                }
                await (0, creatorCodes_1.recordCreatorEarning)(tx, {
                    codeId: meta.creatorCodeId,
                    userId: order.userId,
                    gatewayOrderId: order.gatewayOrderId,
                    billPaise: ledger.billPaise,
                    discountPaise: ledger.discountPaise,
                    chargedPaise: ledger.chargedPaise,
                    commissionPaise: ledger.commissionPaise,
                });
            }
            await (0, notifications_1.sendPushNotification)(order.userId, "Membership activated", `Your membership at ${activated.gym.name || meta.gymName || "your primary gym"} is now active! ${activated.initialVisits} primary visits and ${activated.remainingCreditsToAdd} credits are ready in your wallet.`).catch(() => { });
        }
        else {
            await grantPurchase(tx, order, order.gatewayOrderId);
        }
        return tx.paymentOrder.update({
            where: { gatewayOrderId: order.gatewayOrderId },
            data: { status: "FULFILLED" },
        });
    });
}
//# sourceMappingURL=payments.js.map