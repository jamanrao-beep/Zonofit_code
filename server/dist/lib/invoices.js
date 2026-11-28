"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.loadInvoice = loadInvoice;
const prisma_1 = __importDefault(require("./prisma"));
const taxDocuments_1 = require("./taxDocuments");
const invoicePdf_1 = require("./invoicePdf");
const NOTE = "Payment record for this transaction.";
function partyLines(parts) {
    return parts.map((part) => part?.trim() || "").filter(Boolean);
}
function rupeesInText(text) {
    const match = text.match(/₹\s*([\d,]+(?:\.\d+)?)/);
    if (!match)
        return null;
    const amount = Number(match[1].replace(/,/g, ""));
    if (!Number.isFinite(amount))
        return null;
    return Math.round(amount * 100);
}
function paymentDocument(order) {
    let meta = {};
    try {
        meta = order.metaJson ? JSON.parse(order.metaJson) : {};
    }
    catch {
        meta = {};
    }
    const lines = [];
    if (order.purpose === "MEMBERSHIP") {
        const bill = Number.isInteger(meta.billPaise) ? Number(meta.billPaise) : order.amountPaise;
        lines.push({
            label: "Membership",
            detail: meta.gymName ? `Primary gym · ${meta.gymName}` : "ZonoFit membership",
            amountLabel: (0, invoicePdf_1.formatInrFromPaise)(bill),
        });
        if (Number(meta.discountPaise) > 0) {
            lines.push({
                label: "Creator discount",
                detail: meta.creatorName ? `${meta.creatorName} · ${meta.creatorCode || ""}`.trim() : "Creator code",
                amountLabel: (0, invoicePdf_1.formatInrFromPaise)(-Number(meta.discountPaise)),
            });
        }
        if (Number(meta.waiverPaise) > 0) {
            lines.push({
                label: "Referral month",
                detail: "Applied to this membership",
                amountLabel: (0, invoicePdf_1.formatInrFromPaise)(-Number(meta.waiverPaise)),
            });
        }
    }
    else if (order.purpose === "CASH" || order.cashToAddPaise > 0) {
        lines.push({
            label: "Cash added to wallet",
            detail: "ZonoFit wallet",
            amountLabel: (0, invoicePdf_1.formatInrFromPaise)(order.amountPaise),
        });
    }
    else {
        lines.push({
            label: order.creditsToAdd > 0 ? `${order.creditsToAdd} fitness credits` : "Credit purchase",
            detail: "Added to your ZonoFit wallet",
            amountLabel: (0, invoicePdf_1.formatInrFromPaise)(order.amountPaise),
        });
    }
    const user = order.user;
    return {
        id: order.id,
        number: (0, invoicePdf_1.invoiceNumber)("PAY", order.gatewayOrderId || order.id),
        title: "Invoice",
        status: "Paid",
        issuedOn: (0, invoicePdf_1.issuedOn)(order.createdAt),
        fromName: "ZonoFit",
        fromLines: ["Udaipur, Rajasthan"],
        toName: user?.name || "Member",
        toLines: partyLines([user?.phone, user?.email]),
        lines,
        totalLabel: (0, invoicePdf_1.formatInrFromPaise)(order.amountPaise),
        note: NOTE,
    };
}
async function loadPayment(id, userId, isAdmin) {
    const order = await prisma_1.default.paymentOrder.findFirst({
        where: {
            status: "FULFILLED",
            OR: [{ id }, { gatewayOrderId: id }],
        },
        include: { user: { select: { name: true, phone: true, email: true } } },
    });
    if (!order || (!isAdmin && order.userId !== userId))
        return null;
    return paymentDocument(order);
}
async function closestPayment(userId, around, purposes) {
    const start = new Date(around.getTime() - 15 * 60 * 1000);
    const end = new Date(around.getTime() + 15 * 60 * 1000);
    const rows = await prisma_1.default.paymentOrder.findMany({
        where: {
            userId,
            status: "FULFILLED",
            purpose: { in: purposes },
            createdAt: { gte: start, lte: end },
        },
        include: { user: { select: { name: true, phone: true, email: true } } },
    });
    rows.sort((left, right) => Math.abs(left.createdAt.getTime() - around.getTime()) -
        Math.abs(right.createdAt.getTime() - around.getTime()));
    return rows[0] ?? null;
}
async function loadWallet(id, userId, isAdmin) {
    const row = await prisma_1.default.creditTransaction.findUnique({
        where: { id },
        include: { user: { select: { name: true, phone: true, email: true } } },
    });
    if (!row || (!isAdmin && row.userId !== userId))
        return null;
    const moneyTypes = ["PURCHASE", "CONVERSION", "RECONVERSION", "MEMBERSHIP_GRANT", "MARKETPLACE_SPEND"];
    if (!moneyTypes.includes(row.type))
        return null;
    if (row.type === "PURCHASE" || row.type === "MEMBERSHIP_GRANT") {
        const purposes = row.type === "MEMBERSHIP_GRANT" ? ["MEMBERSHIP"] : ["CREDITS", "CASH"];
        let order = null;
        if (row.referenceId) {
            order = await prisma_1.default.paymentOrder.findFirst({
                where: {
                    userId: row.userId,
                    status: "FULFILLED",
                    OR: [{ gatewayOrderId: row.referenceId }, { id: row.referenceId }],
                },
                include: { user: { select: { name: true, phone: true, email: true } } },
            });
        }
        if (!order)
            order = await closestPayment(row.userId, row.createdAt, purposes);
        if (order)
            return paymentDocument(order);
    }
    const parsed = rupeesInText(row.description);
    const amountPaise = parsed ?? 0;
    const user = row.user;
    return {
        id: row.id,
        number: (0, invoicePdf_1.invoiceNumber)("WAL", row.id),
        title: "Invoice",
        status: "Paid",
        issuedOn: (0, invoicePdf_1.issuedOn)(row.createdAt),
        fromName: "ZonoFit",
        fromLines: ["Udaipur, Rajasthan"],
        toName: user?.name || "Member",
        toLines: partyLines([user?.phone, user?.email]),
        lines: [
            {
                label: row.description,
                detail: row.type.replaceAll("_", " ").toLowerCase(),
                amountLabel: (0, invoicePdf_1.formatInrFromPaise)(amountPaise),
            },
        ],
        totalLabel: (0, invoicePdf_1.formatInrFromPaise)(amountPaise),
        note: NOTE,
    };
}
async function loadShop(id, userId, isAdmin) {
    const first = await prisma_1.default.marketplaceOrder.findUnique({
        where: { id },
        include: {
            item: { select: { title: true } },
            user: { select: { id: true, name: true, phone: true, email: true } },
        },
    });
    if (!first || (!isAdmin && first.userId !== userId))
        return null;
    const start = new Date(first.createdAt.getTime() - 8000);
    const end = new Date(first.createdAt.getTime() + 8000);
    const orders = await prisma_1.default.marketplaceOrder.findMany({
        where: { userId: first.userId, createdAt: { gte: start, lte: end } },
        include: { item: { select: { title: true } } },
        orderBy: { createdAt: "asc" },
    });
    const total = orders.reduce((sum, order) => sum + order.totalPaise, 0);
    const credits = orders.reduce((sum, order) => sum + order.creditsSpent, 0);
    return {
        id: first.id,
        number: (0, invoicePdf_1.invoiceNumber)("SHOP", first.id),
        title: "Invoice",
        status: first.status === "CANCELLED" ? "Cancelled" : "Paid",
        issuedOn: (0, invoicePdf_1.issuedOn)(first.createdAt),
        fromName: "ZonoFit",
        fromLines: ["Shop · Udaipur"],
        toName: first.user?.name || "Member",
        toLines: partyLines([first.user?.phone, first.user?.email]),
        lines: orders.map((order) => ({
            label: order.item?.title || "Shop item",
            detail: [`Qty ${order.quantity}`, order.selectedSize, order.selectedColor].filter(Boolean).join(" · "),
            amountLabel: (0, invoicePdf_1.formatInrFromPaise)(order.totalPaise),
        })),
        totalLabel: (0, invoicePdf_1.formatInrFromPaise)(total),
        note: credits > 0 ? `${NOTE} Paid with ${credits} credits.` : NOTE,
    };
}
async function loadPayout(id, userId, isAdmin) {
    const payout = await prisma_1.default.gymPayout.findUnique({
        where: { id },
        include: {
            gym: {
                select: {
                    name: true,
                    address: true,
                    city: true,
                    state: true,
                    gstNumber: true,
                    isGstRegistered: true,
                    ownerId: true,
                },
            },
        },
    });
    if (!payout)
        return null;
    if (!isAdmin && payout.gym.ownerId !== userId)
        return null;
    const registered = payout.gym.isGstRegistered === true;
    const tax = (0, taxDocuments_1.inclusiveGymPayout)(payout.amountPaise, registered);
    const lines = [
        {
            label: payout.description || (payout.payoutType === "UPFRONT_10_VISITS" ? "Upfront 10 visits" : "Visit payout"),
            detail: `${payout.visitCount} visits · ${(0, invoicePdf_1.issuedOn)(payout.periodStart)} to ${(0, invoicePdf_1.issuedOn)(payout.periodEnd)}`,
            amountLabel: (0, invoicePdf_1.formatInrFromPaise)(payout.amountPaise),
        },
    ];
    if (tax.gstCharged && tax.taxablePaise != null) {
        lines.push({ label: "Taxable value included", detail: "Inside the payout amount", amountLabel: (0, invoicePdf_1.formatInrFromPaise)(tax.taxablePaise) }, { label: "CGST included", detail: "Inside the payout amount", amountLabel: (0, invoicePdf_1.formatInrFromPaise)(tax.cgstPaise) }, { label: "SGST included", detail: "Inside the payout amount", amountLabel: (0, invoicePdf_1.formatInrFromPaise)(tax.sgstPaise) });
    }
    return {
        id: payout.id,
        number: (0, invoicePdf_1.invoiceNumber)("GYM", payout.id),
        title: "Invoice",
        status: payout.status === "PAID" ? "Paid" : "Pending",
        issuedOn: (0, invoicePdf_1.issuedOn)(payout.payoutDate || payout.createdAt),
        fromName: payout.gym.name,
        fromLines: partyLines([
            payout.gym.address,
            [payout.gym.city, payout.gym.state].filter(Boolean).join(", "),
            registered && payout.gym.gstNumber ? `GSTIN ${payout.gym.gstNumber}` : "",
        ]),
        toName: "ZonoFit",
        toLines: ["Udaipur, Rajasthan"],
        lines,
        totalLabel: (0, invoicePdf_1.formatInrFromPaise)(payout.amountPaise),
        note: registered ? `${NOTE} GST shown above is included in the payout.` : NOTE,
    };
}
async function loadInvoice(kind, id, userId, systemRole) {
    if (!id || id.length > 80)
        return null;
    const isAdmin = systemRole === "ADMIN";
    if (kind === "payment")
        return loadPayment(id, userId, isAdmin);
    if (kind === "wallet")
        return loadWallet(id, userId, isAdmin);
    if (kind === "shop")
        return loadShop(id, userId, isAdmin);
    if (kind === "payout")
        return loadPayout(id, userId, isAdmin);
    return null;
}
//# sourceMappingURL=invoices.js.map