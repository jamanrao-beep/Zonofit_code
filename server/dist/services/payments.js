"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.fulfillPaymentOrder = fulfillPaymentOrder;
const prisma_1 = __importDefault(require("../lib/prisma"));
const errorHandler_1 = require("../middleware/errorHandler");
const creatorCodes_1 = require("../lib/creatorCodes");
const invoices_1 = require("../lib/invoices");
const launchReferral_1 = require("../lib/launchReferral");
const referralRewards_1 = require("../lib/referralRewards");
const bookings_1 = require("../routes/bookings");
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
 * Issues a sequential Tax Invoice (when cash paid > ₹0) and emails the PDF asynchronously.
 */
async function fulfillPaymentOrder(input) {
    const { updatedOrder, issuedInvoice } = await prisma_1.default.$transaction(async (tx) => {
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
        if (order.status === "FULFILLED") {
            return { updatedOrder: order, issuedInvoice: null };
        }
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
                if (latest?.status === "FULFILLED") {
                    return { updatedOrder: latest, issuedInvoice: null };
                }
                throw (0, errorHandler_1.createError)("Payment is already being processed.", 409, "PaymentConflict");
            }
        }
        const meta = order.metaJson ? JSON.parse(order.metaJson) : {};
        let invoiceStartDate;
        let invoiceEndDate;
        let creditsGranted;
        if (order.purpose === "MEMBERSHIP") {
            if (!meta.primaryGymId)
                throw (0, errorHandler_1.createError)("Membership payment is missing a gym.", 400, "GymRequired");
            const activated = await (0, membershipActivate_1.activatePaidMembership)(tx, order.userId, {
                planId: meta.planId,
                gymPlanId: meta.gymPlanId,
                planType: meta.planType,
                primaryGymId: meta.primaryGymId,
                gymName: meta.gymName,
                paymentReferenceId: order.gatewayOrderId,
                redeemCredits: meta.redeemCredits,
                creditDiscountPaise: meta.creditDiscountPaise,
                eligibility: meta.eligibility,
                previousGym: meta.previousGym,
                previousPlatform: meta.previousPlatform,
            });
            invoiceStartDate = activated.pendingRenewal
                ? new Date(activated.pendingRenewal.startDate)
                : activated.membership.startDate;
            invoiceEndDate = activated.pendingRenewal
                ? new Date(activated.pendingRenewal.endDate)
                : activated.membership.endDate;
            creditsGranted = activated.remainingCreditsToAdd;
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
            await (0, notifications_1.sendPushNotification)(order.userId, activated.breakdown.isTrialPass ? `${activated.breakdown.planName} activated` : "Membership activated", activated.breakdown.isTrialPass
                ? `Your ${activated.breakdown.planName} at ${activated.gym.name || meta.gymName || "your gym"} is active! ${activated.initialVisits} visit(s) ready.`
                : `Your ${activated.breakdown.planName} at ${activated.gym.name || meta.gymName || "your primary gym"} is now active! ${activated.initialVisits} primary visits and ${activated.remainingCreditsToAdd} credits are ready in your wallet.`).catch(() => { });
        }
        else if (order.purpose === "CANCELLATION_FEE") {
            if (!meta.bookingId) {
                throw (0, errorHandler_1.createError)("Cancellation order is missing bookingId.", 400, "BookingRequired");
            }
            await (0, bookings_1.applyCashCancellationInTx)(tx, order.userId, meta.bookingId, input.referenceId || order.gatewayOrderId);
            await (0, notifications_1.sendPushNotification)(order.userId, "Booking cancelled", `Your booking at ${meta.gymName || "your gym"} was cancelled (₹${(order.amountPaise / 100).toFixed(2)} fee paid).`).catch(() => { });
        }
        else {
            await grantPurchase(tx, order, order.gatewayOrderId);
        }
        const updated = await tx.paymentOrder.update({
            where: { gatewayOrderId: order.gatewayOrderId },
            data: { status: "FULFILLED" },
        });
        // CA Rule: Issue sequential Tax Invoice ONLY when cash paid > ₹0 (no bill on ₹0 orders)
        const invoiceRecord = updated.amountPaise > 0
            ? await (0, invoices_1.issueTaxInvoiceForOrderInTx)(tx, {
                order: updated,
                paymentReferenceId: input.referenceId || updated.gatewayOrderId,
                startDate: invoiceStartDate,
                endDate: invoiceEndDate,
                creditsGranted,
            })
            : null;
        return { updatedOrder: updated, issuedInvoice: invoiceRecord };
    });
    if (issuedInvoice && !issuedInvoice.alreadyExisted) {
        void (0, invoices_1.emailPersistedInvoice)(issuedInvoice);
    }
    return updatedOrder;
}
//# sourceMappingURL=payments.js.map