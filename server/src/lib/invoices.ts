import prisma from "./prisma";
import {
  cancellationChargePreview,
  creditNoteAmounts,
  freshSupplyAllocation,
  illustrateInclusiveCharge,
  inclusiveGymPayout,
  membershipEndHaircutPreview,
  readModeBTaxConfig,
  verifiedAdvanceAllocation,
} from "./taxDocuments";
import {
  FITNESS_MEMBERSHIP_SAC,
  INDEPENDENT_FEE_GST_PERCENT,
  MEMBERSHIP_GST_PERCENT,
  extractInclusiveGst,
  validateGstin,
} from "./gst";
import {
  formatInr2DecimalsFromPaise,
  formatInrFromPaise,
  fyDocumentNumber,
  invoiceNumber,
  issuedOn,
  type InvoiceDocument,
} from "./invoicePdf";

const NOTE = "Payment record for this transaction.";
const PREVIEW_NOTE = "Pending CA classification and supplier approval. Not an issuable tax invoice.";

const INDIAN_STATE_CODES: Record<string, string> = {
  "jammu and kashmir": "01",
  "himachal pradesh": "02",
  "punjab": "03",
  "chandigarh": "04",
  "uttarakhand": "05",
  "haryana": "06",
  "delhi": "07",
  "rajasthan": "08",
  "uttar pradesh": "09",
  "bihar": "10",
  "sikkim": "11",
  "arunachal pradesh": "12",
  "nagaland": "13",
  "manipur": "14",
  "mizoram": "15",
  "tripura": "16",
  "meghalaya": "17",
  "assam": "18",
  "west bengal": "19",
  "jharkhand": "20",
  "odisha": "21",
  "chhattisgarh": "22",
  "madhya pradesh": "23",
  "gujarat": "24",
  "maharashtra": "27",
  "andhra pradesh": "37",
  "karnataka": "29",
  "goa": "30",
  "kerala": "32",
  "tamil nadu": "33",
  "puducherry": "34",
  "telangana": "36",
};

function placeOfSupplyLabel(state?: string | null, city?: string | null): { label: string; stateName: string } {
  let resolvedState = state?.trim() || "";
  if (!resolvedState && city) {
    const c = city.toLowerCase();
    if (c.includes("udaipur") || c.includes("banswara") || c.includes("jaipur")) resolvedState = "Rajasthan";
    else if (c.includes("patna") || c.includes("bihta")) resolvedState = "Bihar";
    else if (c.includes("mumbai") || c.includes("pune") || c.includes("thane")) resolvedState = "Maharashtra";
    else if (c.includes("delhi")) resolvedState = "Delhi";
    else if (c.includes("bangalore") || c.includes("bengaluru")) resolvedState = "Karnataka";
    else if (c.includes("hyderabad")) resolvedState = "Telangana";
    else if (c.includes("chennai")) resolvedState = "Tamil Nadu";
    else if (c.includes("kolkata")) resolvedState = "West Bengal";
    else if (c.includes("ahmedabad") || c.includes("surat")) resolvedState = "Gujarat";
  }
  if (!resolvedState) resolvedState = "Rajasthan";
  const code = INDIAN_STATE_CODES[resolvedState.toLowerCase()];
  return {
    label: code ? `${resolvedState} (${code})` : resolvedState,
    stateName: resolvedState,
  };
}

function isIntraState(stateName: string): boolean {
  return stateName.toLowerCase() === "rajasthan";
}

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
  user?: {
    name: string | null;
    phone: string | null;
    email: string | null;
    address?: string | null;
    city?: string | null;
    state?: string | null;
  } | null;
};

type GymMeta = {
  id: string;
  name: string;
  address: string;
  city: string;
  state: string;
  isGstRegistered: boolean | null;
  gstNumber: string | null;
};

type MembershipPaymentMeta = {
  primaryGymId?: string;
  gymName?: string;
  billPaise?: number;
  discountPaise?: number;
  waiverPaise?: number;
  redeemCredits?: number;
  creditDiscountPaise?: number;
  advancePaise?: number;
  advanceOrderId?: string;
  offerCode?: string;
  creatorCode?: string;
  creatorName?: string;
  recipientGstin?: string;
  recipientLegalName?: string;
  recipientAddress?: string;
  irn?: string;
};

export function buildMembershipInvoice(order: PaymentRow, gym: GymMeta | null, meta: MembershipPaymentMeta): InvoiceDocument {
  const cfg = readModeBTaxConfig();
  const billPaise = Number.isInteger(meta.billPaise) && Number(meta.billPaise) > 0
    ? Number(meta.billPaise)
    : order.amountPaise + Number(meta.discountPaise || 0) + Number(meta.creditDiscountPaise || 0) + Number(meta.waiverPaise || 0);
  const creatorDiscountPaise = Math.max(0, Number(meta.discountPaise) || 0);
  const waiverPaise = Math.max(0, Number(meta.waiverPaise) || 0);
  const discountPaise = creatorDiscountPaise + waiverPaise;
  const creditPaise = Math.max(0, Number(meta.creditDiscountPaise) || 0);
  const redeemCredits = Number(meta.redeemCredits) || (creditPaise > 0 ? Math.round(creditPaise / cfg.creditValuePaise) : 0);
  const advancePaise = Math.max(0, Number(meta.advancePaise) || 0);

  // Supply value is the membership list price less point-of-supply discounts (Case 2).
  // Credits used at checkout (Case 3) are a payment allocation, NOT a price reduction for GST.
  const supplyGrossPaise = Math.max(0, billPaise - discountPaise);
  const cashPaidPaise = order.amountPaise;

  const zonoFitGstin = process.env.ZONOFIT_GSTIN?.trim() || null;
  const canIssueLiveTax = cfg.liveIssuingEnabled && Boolean(zonoFitGstin);

  const gymName = gym?.name || meta.gymName || "ZonoFit Partner Gym";
  const gymLocation = gym ? [gym.city, gym.state].filter(Boolean).join(", ") : "Udaipur, Rajasthan";
  const pos = placeOfSupplyLabel(gym?.state, gym?.city || order.user?.city);
  const intra = isIntraState(pos.stateName);
  const gymRegistered = gym?.isGstRegistered === true;

  const recipientGstinClean = meta.recipientGstin?.trim().toUpperCase() || "";
  const isB2B = Boolean(recipientGstinClean && validateGstin(recipientGstinClean));
  const offerCode = meta.offerCode || meta.creatorCode || (waiverPaise > 0 ? "REFERRAL" : undefined);

  // Mode B only: Flex Lifestyle Ventures is ALWAYS the principal supplier (no gym-as-supplier path).
  let caseCode: InvoiceDocument["caseCode"] = "1";
  if (
    cfg.creditTaxMode === "ADVANCE_ADJUSTMENT" &&
    advancePaise > 0 &&
    meta.advanceOrderId &&
    advancePaise + cashPaidPaise === supplyGrossPaise
  ) {
    caseCode = "4";
  } else if (creditPaise > 0 && supplyGrossPaise > 0 && creditPaise + cashPaidPaise === supplyGrossPaise) {
    caseCode = "3";
  } else if (!intra || isB2B) {
    caseCode = "10";
  } else if (discountPaise > 0 || offerCode) {
    caseCode = "2";
  } else {
    caseCode = "1";
  }

  const gst = extractInclusiveGst(supplyGrossPaise, MEMBERSHIP_GST_PERCENT, intra, cfg.oddPaisaTo);

  // Case 2 rule: Discount fields never become negative lines; they sit on the same line.
  const detailParts = [
    `SAC ${FITNESS_MEMBERSHIP_SAC}`,
    "1 month",
    caseCode === "3" || caseCode === "4" ? "renewal" : null,
    discountPaise > 0
      ? `List ${formatInr2DecimalsFromPaise(billPaise)} · Discount ${formatInr2DecimalsFromPaise(discountPaise)} · Net ${formatInr2DecimalsFromPaise(supplyGrossPaise)}`
      : null,
    offerCode ? `Offer: ${offerCode}` : null,
  ].filter(Boolean);

  const lines: InvoiceDocument["lines"] = [
    {
      label: `Monthly fitness membership — ${gymName}`,
      detail: detailParts.join(" · "),
      amountLabel: formatInr2DecimalsFromPaise(supplyGrossPaise),
    },
  ];

  const allocations: InvoiceDocument["allocations"] = [];
  let reconciliation: InvoiceDocument["reconciliation"] | undefined;
  let taxNote = "Tax is included in the net membership price (5% without ITC); never added on top.";

  if (caseCode === "4" && advancePaise > 0 && meta.advanceOrderId) {
    const alloc = verifiedAdvanceAllocation(
      supplyGrossPaise,
      advancePaise,
      cashPaidPaise,
      MEMBERSHIP_GST_PERCENT
    );
    allocations.push(
      { label: "Invoice total", amountLabel: formatInr2DecimalsFromPaise(supplyGrossPaise) },
      { label: `Less: advance received earlier (${meta.advanceOrderId})`, amountLabel: formatInr2DecimalsFromPaise(advancePaise) },
      { label: "Cash due now", amountLabel: formatInr2DecimalsFromPaise(cashPaidPaise) },
      { label: "Tax booked now (new)", amountLabel: formatInr2DecimalsFromPaise(alloc.incremental.taxPaise) },
      { label: "Total tax for the supply", amountLabel: formatInr2DecimalsFromPaise(alloc.totalTaxPaise) }
    );
    reconciliation = [
      {
        label: `Advance already taxed (${meta.advanceOrderId})`,
        grossLabel: formatInr2DecimalsFromPaise(alloc.advanceAlreadyTaxed.grossPaise),
        taxableLabel: formatInr2DecimalsFromPaise(alloc.advanceAlreadyTaxed.taxablePaise),
        ...(intra
          ? {
              cgstLabel: formatInr2DecimalsFromPaise(alloc.advanceAlreadyTaxed.cgstPaise),
              sgstLabel: formatInr2DecimalsFromPaise(alloc.advanceAlreadyTaxed.sgstPaise),
            }
          : { igstLabel: formatInr2DecimalsFromPaise(alloc.advanceAlreadyTaxed.igstPaise) }),
        taxLabel: formatInr2DecimalsFromPaise(alloc.advanceAlreadyTaxed.taxPaise),
      },
      {
        label: "Incremental on this invoice",
        grossLabel: formatInr2DecimalsFromPaise(alloc.incremental.grossPaise),
        taxableLabel: formatInr2DecimalsFromPaise(alloc.incremental.taxablePaise),
        ...(intra
          ? {
              cgstLabel: formatInr2DecimalsFromPaise(alloc.incremental.cgstPaise),
              sgstLabel: formatInr2DecimalsFromPaise(alloc.incremental.sgstPaise),
            }
          : { igstLabel: formatInr2DecimalsFromPaise(alloc.incremental.igstPaise) }),
        taxLabel: formatInr2DecimalsFromPaise(alloc.incremental.taxPaise),
      },
      {
        label: "Total for the supply",
        grossLabel: formatInr2DecimalsFromPaise(supplyGrossPaise),
        taxableLabel: formatInr2DecimalsFromPaise(alloc.supply.taxablePaise),
        ...(intra
          ? {
              cgstLabel: formatInr2DecimalsFromPaise(alloc.supply.cgstPaise),
              sgstLabel: formatInr2DecimalsFromPaise(alloc.supply.sgstPaise),
            }
          : { igstLabel: formatInr2DecimalsFromPaise(alloc.supply.igstPaise) }),
        taxLabel: formatInr2DecimalsFromPaise(alloc.totalTaxPaise),
      },
    ];
    taxNote = `Advance ${formatInr2DecimalsFromPaise(alloc.advanceAlreadyTaxed.taxPaise)} already taxed (${meta.advanceOrderId}); incremental tax booked now: ${formatInr2DecimalsFromPaise(alloc.incremental.taxPaise)}.`;
  } else if (caseCode === "3" && creditPaise > 0) {
    freshSupplyAllocation(supplyGrossPaise, creditPaise, cashPaidPaise, MEMBERSHIP_GST_PERCENT);
    const perCreditLabel = redeemCredits > 0 ? formatInrFromPaise(Math.round(creditPaise / redeemCredits)) : formatInrFromPaise(cfg.creditValuePaise);
    allocations.push(
      { label: "Invoice total", amountLabel: formatInr2DecimalsFromPaise(supplyGrossPaise) },
      { label: `Paid with credits (${redeemCredits} credits × ${perCreditLabel})`, amountLabel: formatInr2DecimalsFromPaise(creditPaise) },
      { label: "Cash / UPI top-up", amountLabel: formatInr2DecimalsFromPaise(cashPaidPaise) },
      { label: "Outstanding", amountLabel: formatInr2DecimalsFromPaise(0) }
    );
    taxNote = `Mode B renewal: 5% GST (${formatInr2DecimalsFromPaise(gst.taxPaise)}) is charged on the full ${formatInr2DecimalsFromPaise(supplyGrossPaise)} supply, never cash-only.`;
  } else {
    allocations.push(
      { label: "Amount paid (UPI / gateway)", amountLabel: formatInr2DecimalsFromPaise(cashPaidPaise) },
      { label: "Balance due", amountLabel: formatInr2DecimalsFromPaise(0) }
    );
  }

  const taxSummary: InvoiceDocument["taxSummary"] = {
    sac: FITNESS_MEMBERSHIP_SAC,
    taxableLabel: formatInr2DecimalsFromPaise(gst.taxablePaise),
    ...(intra
      ? {
          cgstLabel: formatInr2DecimalsFromPaise(gst.cgstPaise),
          sgstLabel: formatInr2DecimalsFromPaise(gst.sgstPaise),
        }
      : { igstLabel: formatInr2DecimalsFromPaise(gst.igstPaise) }),
    totalTaxLabel: formatInr2DecimalsFromPaise(gst.taxPaise),
    rateLabel: intra ? "CGST 2.5% + SGST 2.5% (no ITC)" : "IGST 5% (inter-state, no ITC)",
    note: taxNote,
  };

  const user = order.user;
  const needAddress = isB2B || supplyGrossPaise >= 5_000_000;
  const addressText = meta.recipientAddress || [user?.address, user?.city, user?.state].filter(Boolean).join(", ");
  const recipientLines = partyLines([
    user?.phone,
    user?.email,
    needAddress ? addressText : undefined,
    !isB2B ? "Unregistered (B2C)" : "Registered (B2B) — recipient ITC depends on GST law",
  ]);

  const title = canIssueLiveTax ? "Tax Invoice" : "Invoice";
  const subtitle =
    caseCode === "4"
      ? "Case 4 · Final Invoice with Verified Advance Adjustment (Mode B)"
      : caseCode === "3"
        ? "Case 3 · Renewal Paid with Credits + Cash (Mode B)"
        : caseCode === "2"
          ? "Case 2 · Membership with Offer Discount (Mode B)"
          : caseCode === "10"
            ? `Case 10 · ${!intra ? "Inter-State IGST" : ""}${!intra && isB2B ? " & " : ""}${isB2B ? "B2B GSTIN" : ""} Supply (Mode B)`
            : "Case 1 · Membership Supply (Mode B)";

  const docNumber = canIssueLiveTax
    ? fyDocumentNumber("ZF", order.createdAt, order.gatewayOrderId || order.id)
    : `SAMPLE-${invoiceNumber("ZF", order.gatewayOrderId || order.id)}`;

  return {
    id: order.id,
    number: docNumber,
    title,
    subtitle,
    caseCode,
    issuable: canIssueLiveTax,
    isSample: !canIssueLiveTax,
    status: "PAID",
    issuedOn: issuedOn(order.createdAt),
    placeOfSupply: pos.label,
    reverseCharge: "No",
    linkedDocLabel: caseCode === "4" && meta.advanceOrderId ? `Advance ${meta.advanceOrderId}` : undefined,
    offerCode,
    isB2B,
    recipientGstin: isB2B ? recipientGstinClean : undefined,
    irn: meta.irn,
    fromLabel: "Supplier / Legal Issuer",
    fromName: "FLEX LIFESTYLE VENTURES (ZonoFit operator)",
    fromLines: partyLines([
      "Banswara, Rajasthan · State code 08",
      zonoFitGstin ? `GSTIN: ${zonoFitGstin}` : "GSTIN: Pending verification (from admin settings)",
    ]),
    serviceLocationName: gymName,
    serviceLocationLines: [
      gymLocation,
      gymRegistered ? "Upstream partner (GST registered)" : "Upstream partner (non-GST)",
    ],
    toLabel: "Recipient",
    toName: (isB2B && meta.recipientLegalName) ? meta.recipientLegalName : user?.name || "Member",
    toLines: recipientLines.length > 0 ? recipientLines : ["Unregistered (B2C)"],
    lines,
    taxSummary,
    allocations,
    reconciliation,
    totalLabel: formatInr2DecimalsFromPaise(supplyGrossPaise),
    note: canIssueLiveTax
      ? "Tax-inclusive supply (5% without ITC) under SAC 999723. Issued by FLEX LIFESTYLE VENTURES."
      : `${NOTE} SAMPLE — Pending CA approval and live issuing toggle (live_issuing_enabled = false).`,
  };
}

export function paymentDocument(order: PaymentRow, gym?: GymMeta | null): InvoiceDocument {
  let meta: MembershipPaymentMeta = {};
  try {
    meta = order.metaJson ? JSON.parse(order.metaJson) : {};
  } catch {
    meta = {};
  }

  if (order.purpose === "MEMBERSHIP") {
    return buildMembershipInvoice(order, gym || null, meta);
  }

  const lines: InvoiceDocument["lines"] = [];
  if (order.purpose === "CASH" || order.cashToAddPaise > 0) {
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
    fromLines: ["FLEX LIFESTYLE VENTURES · Udaipur, Rajasthan"],
    toName: user?.name || "Member",
    toLines: partyLines([user?.phone, user?.email]),
    lines,
    totalLabel: formatInrFromPaise(order.amountPaise),
    note: NOTE,
  };
}

async function resolveOrderGym(metaJson: string | null): Promise<GymMeta | null> {
  if (!metaJson) return null;
  try {
    const meta = JSON.parse(metaJson) as MembershipPaymentMeta;
    if (!meta.primaryGymId && !meta.gymName) return null;
    const or: Array<{ id?: string; customGymId?: string; name?: string }> = [];
    if (meta.primaryGymId) {
      or.push({ id: meta.primaryGymId }, { customGymId: meta.primaryGymId }, { name: meta.primaryGymId });
    }
    if (meta.gymName) or.push({ name: meta.gymName });
    const gym = await prisma.gym.findFirst({
      where: { OR: or },
      select: {
        id: true,
        name: true,
        address: true,
        city: true,
        state: true,
        isGstRegistered: true,
        gstNumber: true,
      },
    });
    return gym;
  } catch {
    return null;
  }
}

async function loadPayment(id: string, userId: string, isAdmin: boolean): Promise<InvoiceDocument | null> {
  const order = await prisma.paymentOrder.findFirst({
    where: {
      status: "FULFILLED",
      OR: [{ id }, { gatewayOrderId: id }],
    },
    include: {
      user: { select: { name: true, phone: true, email: true, address: true, city: true, state: true } },
    },
  });
  if (!order || (!isAdmin && order.userId !== userId)) return null;
  const gym = order.purpose === "MEMBERSHIP" ? await resolveOrderGym(order.metaJson) : null;
  return paymentDocument(order, gym);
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
    include: {
      user: { select: { name: true, phone: true, email: true, address: true, city: true, state: true } },
    },
  });
  rows.sort(
    (left, right) =>
      Math.abs(left.createdAt.getTime() - around.getTime()) -
      Math.abs(right.createdAt.getTime() - around.getTime())
  );
  return rows[0] ?? null;
}

/** Case 6: Cancellation — flat 2-credit charge (PENDING = record credits only; 5% / 18% when CA-approved). */
export function cancellationPreviewDocument(input: {
  id: string;
  createdAt: Date;
  creditsRetained: number;
  description: string;
  userName?: string | null;
  userPhone?: string | null;
  userEmail?: string | null;
  illustrativePaisePerCredit?: number;
}): InvoiceDocument {
  const cfg = readModeBTaxConfig();
  const mode = cfg.cancelFeeTaxMode;
  const preview = cancellationChargePreview(input.creditsRetained);
  const perCredit = input.illustrativePaisePerCredit ?? cfg.creditValuePaise;
  const grossPaise = preview.creditsRetained * perCredit;
  const zonoFitGstin = process.env.ZONOFIT_GSTIN?.trim() || null;

  if (mode === "FOLLOW_PRINCIPAL_5" || mode === "INDEPENDENT_18") {
    const rate = mode === "INDEPENDENT_18" ? INDEPENDENT_FEE_GST_PERCENT : MEMBERSHIP_GST_PERCENT;
    const gst = extractInclusiveGst(grossPaise, rate, true, cfg.oddPaisaTo);
    const live = cfg.liveIssuingEnabled && Boolean(zonoFitGstin);
    return {
      id: input.id,
      number: live ? fyDocumentNumber("ZF", input.createdAt, input.id) : `SAMPLE-${invoiceNumber("CAN", input.id)}`,
      title: live ? "Tax Invoice" : "Charge Record",
      subtitle: `Case 6 · Cancellation Charge (${mode})`,
      caseCode: "6",
      issuable: live,
      isSample: !live,
      status: "PAID",
      issuedOn: issuedOn(input.createdAt),
      placeOfSupply: "Rajasthan (08)",
      reverseCharge: "No",
      fromLabel: "Supplier / Legal Issuer",
      fromName: "FLEX LIFESTYLE VENTURES (ZonoFit operator)",
      fromLines: ["Banswara, Rajasthan · State code 08", zonoFitGstin ? `GSTIN: ${zonoFitGstin}` : "GSTIN: Pending verification"],
      toLabel: "Recipient",
      toName: input.userName || "Member",
      toLines: partyLines([input.userPhone, input.userEmail, "Unregistered (B2C)"]),
      lines: [
        {
          label: `Cancellation charge (${preview.creditsRetained} credits)`,
          detail: `${input.description || "Flat cancellation charge"} · ${mode}`,
          amountLabel: formatInr2DecimalsFromPaise(grossPaise),
        },
      ],
      taxSummary: {
        sac: FITNESS_MEMBERSHIP_SAC,
        taxableLabel: formatInr2DecimalsFromPaise(gst.taxablePaise),
        cgstLabel: formatInr2DecimalsFromPaise(gst.cgstPaise),
        sgstLabel: formatInr2DecimalsFromPaise(gst.sgstPaise),
        totalTaxLabel: formatInr2DecimalsFromPaise(gst.taxPaise),
        rateLabel: `${rate}% inclusive`,
      },
      totalLabel: formatInr2DecimalsFromPaise(grossPaise),
      note: live ? `Cancellation charge taxed under ${mode}.` : PREVIEW_NOTE,
    };
  }

  const at5 = illustrateInclusiveCharge(grossPaise, MEMBERSHIP_GST_PERCENT);
  const at18 = illustrateInclusiveCharge(grossPaise, INDEPENDENT_FEE_GST_PERCENT);
  return {
    id: input.id,
    number: invoiceNumber("CAN", input.id),
    title: mode === "NO_NEW_TAX" ? "Charge Record (No New Tax)" : "Charge Preview",
    subtitle: "Case 6 · Cancellation Charge (Credits Only — No Tax Invoice)",
    caseCode: "6",
    issuable: false,
    isSample: true,
    status: mode === "NO_NEW_TAX" ? "Settled in Credits" : "Pending CA Approval",
    issuedOn: issuedOn(input.createdAt),
    fromLabel: "Charged By",
    fromName: "FLEX LIFESTYLE VENTURES (ZonoFit operator)",
    fromLines: [`cancel_fee_tax_mode: ${mode}`],
    toLabel: "Customer",
    toName: input.userName || "Member",
    toLines: partyLines([input.userPhone, input.userEmail]),
    lines: [
      {
        label: "Cancellation charge (credits retained)",
        detail: input.description || "2 credits kept on cancellation",
        amountLabel: `${preview.creditsRetained} credits`,
      },
    ],
    taxSummary: {
      taxableLabel: mode === "NO_NEW_TAX" ? "₹0.00" : "Pending classification",
      totalTaxLabel: mode === "NO_NEW_TAX" ? "₹0.00" : "Pending (no document issued)",
      rateLabel: mode,
      note: `Illustrative on ${preview.creditsRetained} credits × ${formatInr2DecimalsFromPaise(perCredit)} (${formatInr2DecimalsFromPaise(grossPaise)}): 5% ancillary = ${formatInr2DecimalsFromPaise(at5.taxablePaise)} + ${formatInr2DecimalsFromPaise(at5.taxPaise)} (${formatInr2DecimalsFromPaise(at5.cgstPaise)}/${formatInr2DecimalsFromPaise(at5.sgstPaise)}); 18% independent = ${formatInr2DecimalsFromPaise(at18.taxablePaise)} + ${formatInr2DecimalsFromPaise(at18.taxPaise)} (${formatInr2DecimalsFromPaise(at18.cgstPaise)}/${formatInr2DecimalsFromPaise(at18.sgstPaise)}).`,
    },
    totalLabel: `${preview.creditsRetained} credits`,
    note: PREVIEW_NOTE,
  };
}

/** Case 7: Membership-end 20% haircut credit adjustment record (no stacking). */
export function haircutPreviewDocument(input: {
  id: string;
  createdAt: Date;
  unusedPaise: number;
  haircutPercent?: number;
  haircutAppliedBefore?: boolean;
  userName?: string | null;
  userPhone?: string | null;
  userEmail?: string | null;
}): InvoiceDocument {
  const cfg = readModeBTaxConfig();
  const mode = cfg.haircutTaxMode;
  const preview = membershipEndHaircutPreview(input.unusedPaise, input.haircutPercent ?? 20);
  return {
    id: input.id,
    number: invoiceNumber("ADJ", input.id),
    title: "Credit Adjustment Record",
    subtitle: "Case 7 · Membership End 20% Haircut + 80% Carry Forward",
    caseCode: "7",
    issuable: false,
    isSample: true,
    status: mode === "PENDING" ? "Pending CA Classification" : mode,
    issuedOn: issuedOn(input.createdAt),
    fromLabel: "Adjusted By",
    fromName: "FLEX LIFESTYLE VENTURES (ZonoFit operator)",
    fromLines: [
      `haircut_tax_mode: ${mode}`,
      `Haircut applied before: ${input.haircutAppliedBefore ? "Yes" : "No (no stacking by default)"}`,
    ],
    toLabel: "Customer",
    toName: input.userName || "Member",
    toLines: partyLines([input.userPhone, input.userEmail]),
    lines: [
      {
        label: "Unused credit lot value",
        detail: "Same primary gym balance",
        amountLabel: formatInr2DecimalsFromPaise(preview.unusedPaise),
      },
      {
        label: `Haircut (${preview.haircutPercent}%)`,
        detail: "Deducted once at membership end (no stacking)",
        amountLabel: formatInr2DecimalsFromPaise(-preview.haircutPaise),
      },
      {
        label: "Carried forward (80%)",
        detail: "Available next month at same primary gym",
        amountLabel: formatInr2DecimalsFromPaise(preview.carriedForwardPaise),
      },
    ],
    taxSummary:
      mode === "FOLLOW_PRINCIPAL_5" || mode === "INDEPENDENT_18"
        ? (() => {
            const picked = mode === "INDEPENDENT_18" ? preview.ifIndependentFee : preview.ifAncillaryToMembership;
            return {
              sac: FITNESS_MEMBERSHIP_SAC,
              taxableLabel: formatInr2DecimalsFromPaise(picked.taxablePaise),
              cgstLabel: formatInr2DecimalsFromPaise(picked.cgstPaise),
              sgstLabel: formatInr2DecimalsFromPaise(picked.sgstPaise),
              totalTaxLabel: formatInr2DecimalsFromPaise(picked.taxPaise),
              rateLabel: mode,
            };
          })()
        : {
            taxableLabel: mode === "NO_NEW_TAX" ? "₹0.00" : "Pending classification",
            totalTaxLabel: mode === "NO_NEW_TAX" ? "₹0.00" : "Pending (deferred until CA sign-off)",
            rateLabel: mode,
            note: `Options on ${formatInr2DecimalsFromPaise(preview.haircutPaise)}: 18% independent = ${formatInr2DecimalsFromPaise(preview.ifIndependentFee.taxablePaise)} + ${formatInr2DecimalsFromPaise(preview.ifIndependentFee.taxPaise)} (${formatInr2DecimalsFromPaise(preview.ifIndependentFee.cgstPaise)}/${formatInr2DecimalsFromPaise(preview.ifIndependentFee.sgstPaise)}); 5% ancillary = ${formatInr2DecimalsFromPaise(preview.ifAncillaryToMembership.taxablePaise)} + ${formatInr2DecimalsFromPaise(preview.ifAncillaryToMembership.taxPaise)} (${formatInr2DecimalsFromPaise(preview.ifAncillaryToMembership.cgstPaise)}/${formatInr2DecimalsFromPaise(preview.ifAncillaryToMembership.sgstPaise)}).`,
          },
    totalLabel: formatInr2DecimalsFromPaise(preview.carriedForwardPaise),
    note: PREVIEW_NOTE,
  };
}

async function loadWallet(id: string, userId: string, isAdmin: boolean): Promise<InvoiceDocument | null> {
  const row = await prisma.creditTransaction.findUnique({
    where: { id },
    include: { user: { select: { name: true, phone: true, email: true, address: true, city: true, state: true } } },
  });
  if (!row || (!isAdmin && row.userId !== userId)) return null;

  const cfg = readModeBTaxConfig();
  const isCancellationFee = row.type === "VISIT_SPEND" && /cancel/i.test(row.description);
  if (isCancellationFee) {
    // Case 6 / G6: In PENDING mode, record credits only — no ₹ value, no tax, no document.
    if (cfg.cancelFeeTaxMode === "PENDING" && !isAdmin) return null;
    if (cfg.cancelFeeTaxMode === "PENDING") return null;
    return cancellationPreviewDocument({
      id: row.id,
      createdAt: row.createdAt,
      creditsRetained: Math.abs(row.amount) || 2,
      description: row.description,
      userName: row.user?.name,
      userPhone: row.user?.phone,
      userEmail: row.user?.email,
    });
  }

  if (row.type === "EXPIRY" || (row.type === "CONVERSION" && /haircut/i.test(row.description))) {
    if (cfg.haircutTaxMode === "PENDING") return null;
    const unusedCredits = Math.max(0, Math.abs(row.amount) * 5);
    return haircutPreviewDocument({
      id: row.id,
      createdAt: row.createdAt,
      unusedPaise: (rupeesInText(row.description) ?? unusedCredits * cfg.creditValuePaise) || 100000,
      userName: row.user?.name,
      userPhone: row.user?.phone,
      userEmail: row.user?.email,
    });
  }

  const moneyTypes = ["PURCHASE", "CONVERSION", "RECONVERSION", "MEMBERSHIP_GRANT", "MARKETPLACE_SPEND"];
  if (!moneyTypes.includes(row.type)) return null;

  if (row.type === "PURCHASE" || row.type === "MEMBERSHIP_GRANT" || (row.type === "CONVERSION" && row.referenceId)) {
    const purposes = row.type === "PURCHASE" ? ["CREDITS", "CASH"] : ["MEMBERSHIP"];
    let order = null;
    if (row.referenceId) {
      order = await prisma.paymentOrder.findFirst({
        where: {
          userId: row.userId,
          status: "FULFILLED",
          OR: [{ gatewayOrderId: row.referenceId }, { id: row.referenceId }],
        },
        include: {
          user: { select: { name: true, phone: true, email: true, address: true, city: true, state: true } },
        },
      });
    }
    if (!order && (row.type === "PURCHASE" || row.type === "MEMBERSHIP_GRANT")) {
      order = await closestPayment(row.userId, row.createdAt, purposes);
    }
    if (order) {
      const gym = order.purpose === "MEMBERSHIP" ? await resolveOrderGym(order.metaJson) : null;
      return paymentDocument(order, gym);
    }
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
    fromLines: ["FLEX LIFESTYLE VENTURES · Udaipur, Rajasthan"],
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

/** Case 8: GST Credit Note (ZFCN/{FY}/XXXXXX) — reverses taxable value and tax in the same ratio. */
export function creditNoteDocument(input: {
  id: string;
  createdAt: Date;
  originalInvoiceNumber: string;
  originalInvoiceDate: string;
  reason: string;
  originalGrossPaise: number;
  originalTaxablePaise: number;
  originalCgstPaise: number;
  originalSgstPaise: number;
  originalIgstPaise: number;
  remainingCreditablePaise: number;
  creditGrossPaise: number;
  ratePercent?: number;
  intraState?: boolean;
  gymName?: string;
  gymCity?: string;
  userName?: string | null;
  userPhone?: string | null;
  userEmail?: string | null;
}): InvoiceDocument {
  const cfg = readModeBTaxConfig();
  const zonoFitGstin = process.env.ZONOFIT_GSTIN?.trim() || null;
  const live = cfg.liveIssuingEnabled && Boolean(zonoFitGstin);
  const intra = input.intraState !== false;
  const calc = creditNoteAmounts(input);

  return {
    id: input.id,
    number: live ? fyDocumentNumber("ZFCN", input.createdAt, input.id) : `SAMPLE-${invoiceNumber("CN", input.id)}`,
    title: "Credit Note",
    subtitle: "Case 8 · GST Credit Note (Full or Partial Reversal)",
    caseCode: "8",
    issuable: live,
    isSample: !live,
    status: "ISSUED",
    issuedOn: issuedOn(input.createdAt),
    placeOfSupply: intra ? "Rajasthan (08)" : "Inter-State",
    reverseCharge: "No",
    linkedDocLabel: `Original ${input.originalInvoiceNumber} (${input.originalInvoiceDate})`,
    fromLabel: "Supplier / Legal Issuer",
    fromName: "FLEX LIFESTYLE VENTURES (ZonoFit operator)",
    fromLines: partyLines([
      "Banswara, Rajasthan · State code 08",
      zonoFitGstin ? `GSTIN: ${zonoFitGstin}` : "GSTIN: Pending verification (from admin settings)",
    ]),
    serviceLocationName: input.gymName || "Primary gym",
    serviceLocationLines: input.gymCity ? [input.gymCity] : ["Upstream partner"],
    toLabel: "Recipient",
    toName: input.userName || "Member",
    toLines: partyLines([input.userPhone, input.userEmail, "Unregistered (B2C)"]),
    lines: [
      {
        label: `Reversal — Monthly fitness membership`,
        detail: `SAC ${FITNESS_MEMBERSHIP_SAC} · against ${input.originalInvoiceNumber} · Reason: ${input.reason}`,
        amountLabel: formatInr2DecimalsFromPaise(calc.grossPaise),
      },
    ],
    taxSummary: {
      sac: FITNESS_MEMBERSHIP_SAC,
      taxableLabel: formatInr2DecimalsFromPaise(calc.taxablePaise),
      ...(intra
        ? {
            cgstLabel: formatInr2DecimalsFromPaise(calc.cgstPaise),
            sgstLabel: formatInr2DecimalsFromPaise(calc.sgstPaise),
          }
        : { igstLabel: formatInr2DecimalsFromPaise(calc.igstPaise) }),
      totalTaxLabel: formatInr2DecimalsFromPaise(calc.taxPaise),
      rateLabel: `${input.ratePercent ?? MEMBERSHIP_GST_PERCENT}% reversed`,
      note: "Reverses output GST in the exact same ratio as the original invoice.",
    },
    allocations: [
      { label: "Taxable value credited", amountLabel: formatInr2DecimalsFromPaise(calc.taxablePaise) },
      ...(intra
        ? [
            { label: "CGST reversed", amountLabel: formatInr2DecimalsFromPaise(calc.cgstPaise) },
            { label: "SGST reversed", amountLabel: formatInr2DecimalsFromPaise(calc.sgstPaise) },
          ]
        : [{ label: "IGST reversed", amountLabel: formatInr2DecimalsFromPaise(calc.igstPaise) }]),
      { label: "Total credited", amountLabel: formatInr2DecimalsFromPaise(calc.grossPaise) },
    ],
    totalLabel: formatInr2DecimalsFromPaise(calc.grossPaise),
    note: `Credit note against ${input.originalInvoiceNumber}. Never edit an issued invoice.`,
  };
}

/** Case 9: Inclusive gym payout statement (ZFPO/{FY}/XXXXXX — not a customer invoice). */
export function payoutStatementDocument(payout: {
  id: string;
  amountPaise: number;
  visitCount: number;
  payoutType: string;
  description: string | null;
  status: string;
  periodStart: Date;
  periodEnd: Date;
  payoutDate: Date | null;
  createdAt: Date;
  gym: {
    name: string;
    address: string;
    city: string;
    state: string;
    gstNumber: string | null;
    isGstRegistered: boolean | null;
  };
}): InvoiceDocument {
  const registered = payout.gym.isGstRegistered === true;
  const tax = inclusiveGymPayout(payout.amountPaise, registered);
  const pos = placeOfSupplyLabel(payout.gym.state, payout.gym.city);
  const zonoFitGstin = process.env.ZONOFIT_GSTIN?.trim() || null;

  const lines: InvoiceDocument["lines"] = [
    {
      label:
        payout.description ||
        (registered
          ? "Member visits — registered gym, eligible 5%"
          : "Member visits — unregistered gym"),
      detail: `${payout.visitCount} visits · ${issuedOn(payout.periodStart)} to ${issuedOn(payout.periodEnd)}`,
      amountLabel: formatInr2DecimalsFromPaise(payout.amountPaise),
    },
  ];
  const taxSummary: InvoiceDocument["taxSummary"] = tax.gstCharged && tax.taxablePaise != null
    ? {
        taxableLabel: formatInr2DecimalsFromPaise(tax.taxablePaise),
        cgstLabel: formatInr2DecimalsFromPaise(tax.cgstPaise),
        sgstLabel: formatInr2DecimalsFromPaise(tax.sgstPaise),
        totalTaxLabel: formatInr2DecimalsFromPaise(tax.taxPaise),
        rateLabel: `${MEMBERSHIP_GST_PERCENT}% inclusive`,
        note: "Input tax credit available to ZonoFit: ₹0.00 (5% rate is conditional on no ITC). Request gym B2B invoice to Flex Lifestyle Ventures.",
      }
    : {
        taxableLabel: formatInr2DecimalsFromPaise(payout.amountPaise),
        totalTaxLabel: "No GST (unregistered gym)",
        note: "Input tax credit available to ZonoFit: ₹0.00. Pay contract gross; keep gym receipt / bill of supply.",
      };

  return {
    id: payout.id,
    number: fyDocumentNumber("ZFPO", payout.payoutDate || payout.createdAt, payout.id),
    title: "Payout Statement",
    subtitle: "Case 9 · Gym Payout Statement — Not a Customer Invoice",
    caseCode: "9",
    issuable: false,
    status: payout.status === "PAID" ? "PAID" : "UNPAID",
    issuedOn: issuedOn(payout.payoutDate || payout.createdAt),
    placeOfSupply: pos.label,
    fromLabel: "Payer",
    fromName: "FLEX LIFESTYLE VENTURES (ZonoFit operator)",
    fromLines: partyLines([
      "Banswara, Rajasthan · State code 08",
      zonoFitGstin ? `GSTIN: ${zonoFitGstin}` : "GSTIN: Pending verification",
    ]),
    toLabel: "Payee (Partner Gym)",
    toName: payout.gym.name,
    toLines: partyLines([
      payout.gym.address,
      [payout.gym.city, payout.gym.state].filter(Boolean).join(", "),
      registered
        ? (payout.gym.gstNumber ? `Gym GSTIN: ${payout.gym.gstNumber}` : "GST-registered · Gym GSTIN pending verification")
        : "Unregistered gym — no GST",
    ]),
    lines,
    taxSummary,
    allocations: [
      { label: "Payable to gym (inclusive)", amountLabel: formatInr2DecimalsFromPaise(payout.amountPaise) },
      {
        label: registered ? "GST inside payable (registered gym)" : "GST inside payable",
        amountLabel: registered ? formatInr2DecimalsFromPaise(tax.taxPaise) : "₹0.00",
      },
      { label: "Input tax credit available to ZonoFit", amountLabel: "₹0.00" },
    ],
    totalLabel: formatInr2DecimalsFromPaise(payout.amountPaise),
    note: registered
      ? "Payout statement — not a customer invoice. GST shown sits inside the contract gross; ITC = ₹0.00."
      : "Payout statement — not a customer invoice. Payable gross with no GST; ITC = ₹0.00.",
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
  return payoutStatementDocument(payout);
}

/**
 * Generates Mode B sample documents for Cases 1–10 matching the final Mode B build spec.
 * Marked explicitly as SAMPLE — Pending CA approval (not for live billing).
 */
export function previewTaxCase(caseCode: string): InvoiceDocument | null {
  const now = new Date();
  const sampleDate = "Payment date (IST) · SAMPLE";
  const sampleGym: GymMeta = {
    id: "demo-gym-1",
    name: "Primary gym name",
    address: "Udaipur, Rajasthan",
    city: "Udaipur",
    state: "Rajasthan",
    isGstRegistered: true,
    gstNumber: null,
  };
  const demoUser = {
    name: "Member name",
    phone: "9876543210",
    email: null,
    address: null,
    city: "Udaipur",
    state: "Rajasthan",
  };

  switch (caseCode.toUpperCase()) {
    case "1":
      return buildMembershipInvoice(
        {
          id: "DEMO-CASE-1",
          userId: "demo-user",
          gatewayOrderId: "ZF2627000123",
          amountPaise: 300000,
          creditsToAdd: 180,
          cashToAddPaise: 0,
          purpose: "MEMBERSHIP",
          metaJson: JSON.stringify({ billPaise: 300000 }),
          status: "FULFILLED",
          createdAt: now,
          user: demoUser,
        },
        sampleGym,
        { billPaise: 300000 }
      );
    case "2":
      return buildMembershipInvoice(
        {
          id: "DEMO-CASE-2",
          userId: "demo-user",
          gatewayOrderId: "ZF2627000124",
          amountPaise: 262500,
          creditsToAdd: 158,
          cashToAddPaise: 0,
          purpose: "MEMBERSHIP",
          metaJson: JSON.stringify({ billPaise: 300000, discountPaise: 37500, offerCode: "SCRATCH-12.5" }),
          status: "FULFILLED",
          createdAt: now,
          user: demoUser,
        },
        sampleGym,
        { billPaise: 300000, discountPaise: 37500, offerCode: "SCRATCH-12.5" }
      );
    case "3":
      return buildMembershipInvoice(
        {
          id: "DEMO-CASE-3",
          userId: "demo-user",
          gatewayOrderId: "ZF2627000125",
          amountPaise: 200000,
          creditsToAdd: 180,
          cashToAddPaise: 0,
          purpose: "MEMBERSHIP",
          metaJson: JSON.stringify({ billPaise: 300000, redeemCredits: 100, creditDiscountPaise: 100000 }),
          status: "FULFILLED",
          createdAt: now,
          user: demoUser,
        },
        sampleGym,
        { billPaise: 300000, redeemCredits: 100, creditDiscountPaise: 100000 }
      );
    case "4": {
      const alloc = verifiedAdvanceAllocation(300000, 100000, 200000);
      return {
        id: "DEMO-CASE-4",
        number: "SAMPLE-ZF-2627-000126",
        title: "Sample Final Tax Invoice",
        subtitle: "Case 4 · Renewal with Verified Taxed Advance [CA-gated] (Mode B)",
        caseCode: "4",
        issuable: false,
        isSample: true,
        status: "PAID",
        issuedOn: sampleDate,
        placeOfSupply: "Rajasthan (08)",
        reverseCharge: "No",
        linkedDocLabel: "Advance ZF-ADV-000045",
        fromLabel: "Supplier / Legal Issuer",
        fromName: "FLEX LIFESTYLE VENTURES (ZonoFit operator)",
        fromLines: ["Banswara, Rajasthan · State code 08", "GSTIN: [your GSTIN — from admin settings]"],
        serviceLocationName: "Primary gym name, Udaipur",
        serviceLocationLines: ["Upstream partner (GST or non-GST)"],
        toLabel: "Recipient",
        toName: "Member name",
        toLines: ["Unregistered (B2C) · Mobile on record"],
        lines: [
          {
            label: "Monthly fitness membership — next month",
            detail: "SAC 999723 · 1 month",
            amountLabel: "₹3,000.00",
          },
        ],
        taxSummary: {
          sac: "999723",
          taxableLabel: formatInr2DecimalsFromPaise(alloc.supply.taxablePaise),
          cgstLabel: formatInr2DecimalsFromPaise(alloc.supply.cgstPaise),
          sgstLabel: formatInr2DecimalsFromPaise(alloc.supply.sgstPaise),
          totalTaxLabel: formatInr2DecimalsFromPaise(alloc.totalTaxPaise),
          rateLabel: "5% inclusive (no ITC)",
          note: "Advance ₹47.62 already taxed; incremental tax booked now: ₹95.24.",
        },
        allocations: [
          { label: "Invoice total", amountLabel: "₹3,000.00" },
          { label: "Less: advance received earlier (ZF-ADV-000045)", amountLabel: "₹1,000.00" },
          { label: "Cash due now", amountLabel: "₹2,000.00" },
          { label: "Tax booked now (new)", amountLabel: "₹95.24" },
          { label: "Total tax for the supply", amountLabel: "₹142.86" },
        ],
        reconciliation: [
          {
            label: "Advance already taxed (ZF-ADV-000045)",
            grossLabel: "₹1,000.00",
            taxableLabel: "₹952.38",
            cgstLabel: "₹23.81",
            sgstLabel: "₹23.81",
            taxLabel: "₹47.62",
          },
          {
            label: "Incremental on this invoice",
            grossLabel: "₹2,000.00",
            taxableLabel: "₹1,904.76",
            cgstLabel: "₹47.62",
            sgstLabel: "₹47.62",
            taxLabel: "₹95.24",
          },
          {
            label: "Total for the supply",
            grossLabel: "₹3,000.00",
            taxableLabel: "₹2,857.14",
            cgstLabel: "₹71.43",
            sgstLabel: "₹71.43",
            taxLabel: "₹142.86",
          },
        ],
        totalLabel: "₹3,000.00",
        note: PREVIEW_NOTE,
      };
    }
    case "5":
      return {
        id: "DEMO-CASE-5",
        number: "LEDGER-VISIT-CREDIT",
        title: "Credit Redemption Record",
        subtitle: "Case 5 · Extra Visits Paid with Credits — No Customer GST Invoice",
        caseCode: "5",
        issuable: false,
        isSample: true,
        status: "Ledger Event Only",
        issuedOn: sampleDate,
        fromLabel: "Recorded By",
        fromName: "FLEX LIFESTYLE VENTURES (ZonoFit operator)",
        fromLines: ["Redemption is not a fresh cash supply"],
        toLabel: "Member",
        toName: "Member name",
        toLines: ["Gym payout accrued on attendance"],
        lines: [
          {
            label: "Extra visit booked with credits (12 credits)",
            detail: "Formula: ₹3,000 ÷ 25 = ₹120.00 (12 credits × ₹10); gym liability ₹80.00 on attendance",
            amountLabel: "12 credits",
          },
        ],
        taxSummary: {
          taxableLabel: "No new customer GST document",
          totalTaxLabel: "₹0.00 (tax sat on purchase)",
          note: "Gym liability accrues ₹80.00 inclusive (taxable ₹76.19 + tax ₹3.81) on attendance for Case 9 payout.",
        },
        totalLabel: "12 credits",
        note: "Redemption creates ledger + gym liability rows only; zero customer GST invoices.",
      };
    case "6":
      return cancellationPreviewDocument({
        id: "DEMO-CASE-6",
        createdAt: now,
        creditsRetained: 2,
        description: "Cancellation > 2h before visit — flat 2-credit charge",
        userName: "Member name",
      });
    case "7":
      return haircutPreviewDocument({
        id: "DEMO-CASE-7",
        createdAt: now,
        unusedPaise: 100000,
        haircutPercent: 20,
        userName: "Member name",
      });
    case "8":
      return creditNoteDocument({
        id: "DEMO-CASE-8",
        createdAt: now,
        originalInvoiceNumber: "ZF/2627/000123",
        originalInvoiceDate: "01 Dec 2026",
        reason: "Service not delivered",
        originalGrossPaise: 300000,
        originalTaxablePaise: 285714,
        originalCgstPaise: 7143,
        originalSgstPaise: 7143,
        originalIgstPaise: 0,
        remainingCreditablePaise: 300000,
        creditGrossPaise: 300000,
        ratePercent: 5,
        intraState: true,
        gymName: "Primary gym name",
        gymCity: "Udaipur",
        userName: "Member name",
      });
    case "9":
      return payoutStatementDocument({
        id: "DEMO-CASE-9",
        amountPaise: 200000,
        visitCount: 25,
        payoutType: "ATTENDED_VISITS",
        description: "Member visits — registered gym, eligible 5%",
        status: "UNPAID",
        periodStart: now,
        periodEnd: now,
        payoutDate: null,
        createdAt: now,
        gym: {
          name: "Primary gym, Udaipur",
          address: "Udaipur, Rajasthan",
          city: "Udaipur",
          state: "Rajasthan",
          gstNumber: null,
          isGstRegistered: true,
        },
      });
    case "10":
    case "10A":
      return buildMembershipInvoice(
        {
          id: "DEMO-CASE-10A",
          userId: "demo-user",
          gatewayOrderId: "ZF2627000130",
          amountPaise: 300000,
          creditsToAdd: 180,
          cashToAddPaise: 0,
          purpose: "MEMBERSHIP",
          metaJson: JSON.stringify({ billPaise: 300000 }),
          status: "FULFILLED",
          createdAt: now,
          user: { ...demoUser, city: "Mumbai", state: "Maharashtra" },
        },
        { ...sampleGym, city: "Mumbai", state: "Maharashtra" },
        { billPaise: 300000 }
      );
    case "10B":
      return buildMembershipInvoice(
        {
          id: "DEMO-CASE-10B",
          userId: "demo-user",
          gatewayOrderId: "ZF2627000131",
          amountPaise: 300000,
          creditsToAdd: 180,
          cashToAddPaise: 0,
          purpose: "MEMBERSHIP",
          metaJson: JSON.stringify({ billPaise: 300000 }),
          status: "FULFILLED",
          createdAt: now,
          user: demoUser,
        },
        sampleGym,
        {
          billPaise: 300000,
          recipientLegalName: "Acme Corp India Pvt Ltd",
          recipientGstin: "08ABCDE1234F1Z0",
          recipientAddress: "Plot 10, Udaipur, Rajasthan",
        }
      );
    default:
      return null;
  }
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
  if (kind === "case" && isAdmin) return previewTaxCase(id);
  return null;
}
