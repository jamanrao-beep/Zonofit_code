import prisma from "./prisma";
import { inclusiveGymPayout } from "./taxDocuments";
import {
  formatInrFromPaise,
  invoiceNumber,
  issuedOn,
  type InvoiceDocument,
} from "./invoicePdf";

const NOTE = "Payment record for this transaction.";

function partyLines(parts: Array<string | null | undefined>): string[] {
  return parts.map((part) => part?.trim() || "").filter(Boolean);
}

function rupeesInText(text: string): number | null {
  const match = text.match(/₹\s*([\d,]+(?:\.\d+)?)/);
  if (!match) return null;
  const amount = Number(match[1].replace(/,/g, ""));
  if (!Number.isFinite(amount)) return null;
  return Math.round(amount * 100);
}

type PaymentRow = {
  id: string;
  userId: string;
  gatewayOrderId: string;
  amountPaise: number;
  creditsToAdd: number;
  cashToAddPaise: number;
  purpose: string;
  metaJson: string | null;
  status: string;
  createdAt: Date;
  user?: { name: string | null; phone: string | null; email: string | null } | null;
};

function paymentDocument(order: PaymentRow): InvoiceDocument {
  let meta: {
    gymName?: string;
    billPaise?: number;
    discountPaise?: number;
    waiverPaise?: number;
    creatorCode?: string;
    creatorName?: string;
  } = {};
  try {
    meta = order.metaJson ? JSON.parse(order.metaJson) : {};
  } catch {
    meta = {};
  }
  const lines: InvoiceDocument["lines"] = [];
  if (order.purpose === "MEMBERSHIP") {
    const bill = Number.isInteger(meta.billPaise) ? Number(meta.billPaise) : order.amountPaise;
    lines.push({
      label: "Membership",
      detail: meta.gymName ? `Primary gym · ${meta.gymName}` : "ZonoFit membership",
      amountLabel: formatInrFromPaise(bill),
    });
    if (Number(meta.discountPaise) > 0) {
      lines.push({
        label: "Creator discount",
        detail: meta.creatorName ? `${meta.creatorName} · ${meta.creatorCode || ""}`.trim() : "Creator code",
        amountLabel: formatInrFromPaise(-Number(meta.discountPaise)),
      });
    }
    if (Number(meta.waiverPaise) > 0) {
      lines.push({
        label: "Referral month",
        detail: "Applied to this membership",
        amountLabel: formatInrFromPaise(-Number(meta.waiverPaise)),
      });
    }
  } else if (order.purpose === "CASH" || order.cashToAddPaise > 0) {
    lines.push({
      label: "Cash added to wallet",
      detail: "ZonoFit wallet",
      amountLabel: formatInrFromPaise(order.amountPaise),
    });
  } else {
    lines.push({
      label: order.creditsToAdd > 0 ? `${order.creditsToAdd} fitness credits` : "Credit purchase",
      detail: "Added to your ZonoFit wallet",
      amountLabel: formatInrFromPaise(order.amountPaise),
    });
  }
  const user = order.user;
  return {
    id: order.id,
    number: invoiceNumber("PAY", order.gatewayOrderId || order.id),
    title: "Invoice",
    status: "Paid",
    issuedOn: issuedOn(order.createdAt),
    fromName: "ZonoFit",
    fromLines: ["Udaipur, Rajasthan"],
    toName: user?.name || "Member",
    toLines: partyLines([user?.phone, user?.email]),
    lines,
    totalLabel: formatInrFromPaise(order.amountPaise),
    note: NOTE,
  };
}

async function loadPayment(id: string, userId: string, isAdmin: boolean): Promise<InvoiceDocument | null> {
  const order = await prisma.paymentOrder.findFirst({
    where: {
      status: "FULFILLED",
      OR: [{ id }, { gatewayOrderId: id }],
    },
    include: { user: { select: { name: true, phone: true, email: true } } },
  });
  if (!order || (!isAdmin && order.userId !== userId)) return null;
  return paymentDocument(order);
}

async function closestPayment(userId: string, around: Date, purposes: string[]) {
  const start = new Date(around.getTime() - 15 * 60 * 1000);
  const end = new Date(around.getTime() + 15 * 60 * 1000);
  const rows = await prisma.paymentOrder.findMany({
    where: {
      userId,
      status: "FULFILLED",
      purpose: { in: purposes },
      createdAt: { gte: start, lte: end },
    },
    include: { user: { select: { name: true, phone: true, email: true } } },
  });
  rows.sort(
    (left, right) =>
      Math.abs(left.createdAt.getTime() - around.getTime()) -
      Math.abs(right.createdAt.getTime() - around.getTime())
  );
  return rows[0] ?? null;
}

async function loadWallet(id: string, userId: string, isAdmin: boolean): Promise<InvoiceDocument | null> {
  const row = await prisma.creditTransaction.findUnique({
    where: { id },
    include: { user: { select: { name: true, phone: true, email: true } } },
  });
  if (!row || (!isAdmin && row.userId !== userId)) return null;
  const moneyTypes = ["PURCHASE", "CONVERSION", "RECONVERSION", "MEMBERSHIP_GRANT", "MARKETPLACE_SPEND"];
  if (!moneyTypes.includes(row.type)) return null;

  if (row.type === "PURCHASE" || row.type === "MEMBERSHIP_GRANT") {
    const purposes = row.type === "MEMBERSHIP_GRANT" ? ["MEMBERSHIP"] : ["CREDITS", "CASH"];
    let order = null;
    if (row.referenceId) {
      order = await prisma.paymentOrder.findFirst({
        where: {
          userId: row.userId,
          status: "FULFILLED",
          OR: [{ gatewayOrderId: row.referenceId }, { id: row.referenceId }],
        },
        include: { user: { select: { name: true, phone: true, email: true } } },
      });
    }
    if (!order) order = await closestPayment(row.userId, row.createdAt, purposes);
    if (order) return paymentDocument(order);
  }

  const parsed = rupeesInText(row.description);
  const amountPaise = parsed ?? 0;
  const user = row.user;
  return {
    id: row.id,
    number: invoiceNumber("WAL", row.id),
    title: "Invoice",
    status: "Paid",
    issuedOn: issuedOn(row.createdAt),
    fromName: "ZonoFit",
    fromLines: ["Udaipur, Rajasthan"],
    toName: user?.name || "Member",
    toLines: partyLines([user?.phone, user?.email]),
    lines: [
      {
        label: row.description,
        detail: row.type.replaceAll("_", " ").toLowerCase(),
        amountLabel: formatInrFromPaise(amountPaise),
      },
    ],
    totalLabel: formatInrFromPaise(amountPaise),
    note: NOTE,
  };
}

async function loadShop(id: string, userId: string, isAdmin: boolean): Promise<InvoiceDocument | null> {
  const first = await prisma.marketplaceOrder.findUnique({
    where: { id },
    include: {
      item: { select: { title: true } },
      user: { select: { id: true, name: true, phone: true, email: true } },
    },
  });
  if (!first || (!isAdmin && first.userId !== userId)) return null;
  const start = new Date(first.createdAt.getTime() - 8000);
  const end = new Date(first.createdAt.getTime() + 8000);
  const orders = await prisma.marketplaceOrder.findMany({
    where: { userId: first.userId, createdAt: { gte: start, lte: end } },
    include: { item: { select: { title: true } } },
    orderBy: { createdAt: "asc" },
  });
  const total = orders.reduce((sum, order) => sum + order.totalPaise, 0);
  const credits = orders.reduce((sum, order) => sum + order.creditsSpent, 0);
  return {
    id: first.id,
    number: invoiceNumber("SHOP", first.id),
    title: "Invoice",
    status: first.status === "CANCELLED" ? "Cancelled" : "Paid",
    issuedOn: issuedOn(first.createdAt),
    fromName: "ZonoFit",
    fromLines: ["Shop · Udaipur"],
    toName: first.user?.name || "Member",
    toLines: partyLines([first.user?.phone, first.user?.email]),
    lines: orders.map((order) => ({
      label: order.item?.title || "Shop item",
      detail: [`Qty ${order.quantity}`, order.selectedSize, order.selectedColor].filter(Boolean).join(" · "),
      amountLabel: formatInrFromPaise(order.totalPaise),
    })),
    totalLabel: formatInrFromPaise(total),
    note: credits > 0 ? `${NOTE} Paid with ${credits} credits.` : NOTE,
  };
}

async function loadPayout(id: string, userId: string, isAdmin: boolean): Promise<InvoiceDocument | null> {
  const payout = await prisma.gymPayout.findUnique({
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
  if (!payout) return null;
  if (!isAdmin && payout.gym.ownerId !== userId) return null;
  const registered = payout.gym.isGstRegistered === true;
  const tax = inclusiveGymPayout(payout.amountPaise, registered);
  const lines: InvoiceDocument["lines"] = [
    {
      label: payout.description || (payout.payoutType === "UPFRONT_10_VISITS" ? "Upfront 10 visits" : "Visit payout"),
      detail: `${payout.visitCount} visits · ${issuedOn(payout.periodStart)} to ${issuedOn(payout.periodEnd)}`,
      amountLabel: formatInrFromPaise(payout.amountPaise),
    },
  ];
  if (tax.gstCharged && tax.taxablePaise != null) {
    lines.push(
      { label: "Taxable value included", detail: "Inside the payout amount", amountLabel: formatInrFromPaise(tax.taxablePaise) },
      { label: "CGST included", detail: "Inside the payout amount", amountLabel: formatInrFromPaise(tax.cgstPaise) },
      { label: "SGST included", detail: "Inside the payout amount", amountLabel: formatInrFromPaise(tax.sgstPaise) }
    );
  }
  return {
    id: payout.id,
    number: invoiceNumber("GYM", payout.id),
    title: "Invoice",
    status: payout.status === "PAID" ? "Paid" : "Pending",
    issuedOn: issuedOn(payout.payoutDate || payout.createdAt),
    fromName: payout.gym.name,
    fromLines: partyLines([
      payout.gym.address,
      [payout.gym.city, payout.gym.state].filter(Boolean).join(", "),
      registered && payout.gym.gstNumber ? `GSTIN ${payout.gym.gstNumber}` : "",
    ]),
    toName: "ZonoFit",
    toLines: ["Udaipur, Rajasthan"],
    lines,
    totalLabel: formatInrFromPaise(payout.amountPaise),
    note: registered ? `${NOTE} GST shown above is included in the payout.` : NOTE,
  };
}

export async function loadInvoice(
  kind: string,
  id: string,
  userId: string,
  systemRole?: string | null
): Promise<InvoiceDocument | null> {
  if (!id || id.length > 80) return null;
  const isAdmin = systemRole === "ADMIN";
  if (kind === "payment") return loadPayment(id, userId, isAdmin);
  if (kind === "wallet") return loadWallet(id, userId, isAdmin);
  if (kind === "shop") return loadShop(id, userId, isAdmin);
  if (kind === "payout") return loadPayout(id, userId, isAdmin);
  return null;
}
