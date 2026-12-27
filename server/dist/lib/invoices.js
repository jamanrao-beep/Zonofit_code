"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.readSupplierProfile = readSupplierProfile;
exports.inferStateFromCity = inferStateFromCity;
exports.buildMembershipInvoice = buildMembershipInvoice;
exports.buildGeneralCashTaxInvoice = buildGeneralCashTaxInvoice;
exports.paymentDocument = paymentDocument;
exports.allocateNextDocumentNumber = allocateNextDocumentNumber;
exports.issueTaxInvoiceForOrderInTx = issueTaxInvoiceForOrderInTx;
exports.emailPersistedInvoice = emailPersistedInvoice;
exports.creditNoteDocument = creditNoteDocument;
exports.issueCreditNote = issueCreditNote;
exports.payoutStatementDocument = payoutStatementDocument;
exports.previewTaxCase = previewTaxCase;
exports.loadInvoice = loadInvoice;
const uuid_1 = require("uuid");
const prisma_1 = __importDefault(require("./prisma"));
const constants_1 = require("./constants");
const gst_1 = require("./gst");
const taxDocuments_1 = require("./taxDocuments");
const invoicePdf_1 = require("./invoicePdf");
const mail_1 = require("./mail");
const SIX_YEARS_MS = 6 * 365 * 24 * 60 * 60 * 1000;
/**
 * Legal entity & yellow-box placeholders from the CA Bill Build Sheet (7 Dec 2026).
 * Unset env values remain explicit placeholders and never invent a GSTIN.
 */
function readSupplierProfile() {
    const gstinEnv = process.env.ZONOFIT_GSTIN?.trim();
    const addressEnv = process.env.ZONOFIT_BUSINESS_ADDRESS?.trim();
    const signatoryEnv = process.env.ZONOFIT_AUTHORISED_SIGNATORY?.trim();
    const supportEnv = process.env.ZONOFIT_SUPPORT_CONTACT?.trim();
    return {
        legalName: "Saransh Pandya (Proprietor)",
        tradeName: "FLEX LIFESTYLE VENTURES (ZonoFit)",
        gstin: gstinEnv || "08ITKPP7299M1ZB",
        address: addressEnv ||
            "1, Garhi Pratapur Banswara Road, Near Sugauri Lehnga and Beauty Hub, Shatri Colony, Partapur, Banswara, Rajasthan - 327022",
        state: "Rajasthan (code 08)",
        placeOfSupply: "Rajasthan (08)",
        authorisedSignatory: signatoryEnv || "Saransh Pandya",
        supportContact: supportEnv || "zonofitofficial@gmail.com | +91 96949 79694",
        hasConfiguredGstin: true,
    };
}
function partyLines(parts) {
    return parts.map((part) => part?.trim() || "").filter(Boolean);
}
function inferStateFromCity(city) {
    const c = (city || "").toLowerCase();
    if (c.includes("udaipur") || c.includes("banswara") || c.includes("jaipur") || c.includes("jodhpur") || c.includes("kota"))
        return "Rajasthan";
    if (c.includes("patna") || c.includes("bihta"))
        return "Bihar";
    if (c.includes("mumbai") || c.includes("pune") || c.includes("thane") || c.includes("nagpur") || c.includes("nashik"))
        return "Maharashtra";
    if (c.includes("delhi"))
        return "Delhi";
    if (c.includes("bangalore") || c.includes("bengaluru"))
        return "Karnataka";
    if (c.includes("hyderabad"))
        return "Telangana";
    if (c.includes("chennai"))
        return "Tamil Nadu";
    if (c.includes("kolkata"))
        return "West Bengal";
    if (c.includes("ahmedabad") || c.includes("surat"))
        return "Gujarat";
    return "Rajasthan";
}
function addDays(base, days) {
    return new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
}
function supplierFromLines(supplier) {
    return [
        `Trade name: ${supplier.tradeName}`,
        `GSTIN: ${supplier.gstin}`,
        `Address: ${supplier.address}`,
        `State: ${supplier.state}`,
    ];
}
function footerLeftLines(supplier) {
    return [
        "Computer-generated invoice. Membership is non-refundable as per ZonoFit Terms.",
        `Queries: ${supplier.supportContact}.`,
    ];
}
function footerRightLines(supplier) {
    return [
        "For FLEX LIFESTYLE VENTURES",
        `Authorised signatory: ${supplier.authorisedSignatory}`,
    ];
}
function customerDisplayName(order, meta) {
    const baseName = (meta.recipientLegalName || order.user?.name || "Member").trim();
    const city = (order.user?.city || "").trim();
    return city ? `${baseName}, ${city}` : baseName;
}
/**
 * Builds the single CA-approved GST Tax Invoice document for any confirmed paid cash order:
 * - Situation 1: New membership (GST on full cash paid)
 * - Situation 2: Renewal membership (20% expiry deduction shown info-only; GST strictly on new cash paid)
 * - Cash cancellation fee (e.g. ₹20 cash -> 19.05 + 0.48 + 0.47)
 * - Direct credit / cash top-up (> ₹0)
 *
 * Returns null whenever cash paid is ₹0 (never issue ₹0 bills).
 */
function buildMembershipInvoice(order, gym, meta, overrides) {
    const cashPaidPaise = Math.max(0, Math.trunc(order.amountPaise || 0));
    if (cashPaidPaise <= 0) {
        // CA Rule: If credit/waiver covers full price (₹0 cash paid), NEVER issue a bill.
        return null;
    }
    const supplier = readSupplierProfile();
    const issuedDate = order.createdAt instanceof Date ? order.createdAt : new Date(order.createdAt);
    const startDate = overrides?.startDate || (meta.startDate ? new Date(meta.startDate) : issuedDate);
    const endDate = overrides?.endDate || (meta.endDate ? new Date(meta.endDate) : addDays(startDate, 29));
    const startStr = (0, invoicePdf_1.formatIstDate)(startDate);
    const endStr = (0, invoicePdf_1.formatIstDate)(endDate);
    const creatorDiscountPaise = Math.max(0, Math.trunc(Number(meta.discountPaise) || 0));
    const launchDiscountPaise = Math.max(0, Math.trunc(Number(meta.launchDiscountPaise) || 0));
    const waiverPaise = Math.max(0, Math.trunc(Number(meta.waiverPaise) || 0));
    const pointOfSupplyDiscountPaise = creatorDiscountPaise + launchDiscountPaise + waiverPaise;
    const creditAdjPaise = Math.max(0, Math.trunc(Number(meta.creditDiscountPaise) || 0));
    const rawBillPaise = Number.isInteger(meta.billPaise) && Number(meta.billPaise) > 0
        ? Number(meta.billPaise)
        : cashPaidPaise + pointOfSupplyDiscountPaise + creditAdjPaise;
    // Net price inclusive of GST after any upfront point-of-supply discount (before credit adjustment)
    const discountedPriceIncl = Math.max(0, rawBillPaise - pointOfSupplyDiscountPaise);
    const priceInclPaise = discountedPriceIncl === creditAdjPaise + cashPaidPaise
        ? discountedPriceIncl
        : creditAdjPaise + cashPaidPaise;
    const isRenewal = creditAdjPaise > 0 || Boolean(meta.isRenewal) || (Number(meta.cycleNumber) || 1) > 1;
    const situation = isRenewal ? "RENEWAL_MEMBERSHIP" : "NEW_MEMBERSHIP";
    // CA Rule: ALWAYS CGST (2.5%) + SGST (2.5%) on CASH PAID NOW ONLY (no IGST for now).
    const gst = (0, gst_1.caGst5Breakdown)(cashPaidPaise);
    const gymName = (gym?.name || meta.gymName || "Partner Gym").trim();
    const gymBranch = (meta.gymBranch || gym?.area || gym?.city || "").trim();
    const gymTitleSuffix = gymBranch && !gymName.toLowerCase().includes(gymBranch.toLowerCase())
        ? `${gymName}, ${gymBranch}`
        : gymName;
    const docNumber = overrides?.docNumber ||
        (0, invoicePdf_1.fyDocumentNumber)("ZF", issuedDate, Number(order.gatewayOrderId?.replace(/\D/g, "").slice(-6)) || 1);
    const offerTag = meta.offerCode || meta.launchCode || meta.creatorCode;
    const discountNote = pointOfSupplyDiscountPaise > 0
        ? ` · Discount ${(0, invoicePdf_1.formatInr2DecimalsFromPaise)(pointOfSupplyDiscountPaise)}${offerTag ? ` (${offerTag})` : ""}`
        : "";
    const planType = String(meta.planType || "MONTHLY").toUpperCase();
    const isTrialInvoice = planType === "DAY" || planType === "WEEKLY" || planType === "DAY_PASS" || planType === "WEEKLY_PASS";
    const resolvedPlanName = meta.planName?.trim() ||
        (planType === "DAY" || planType === "DAY_PASS"
            ? "Day Pass"
            : planType === "WEEKLY" || planType === "WEEKLY_PASS"
                ? "Weekly Pass"
                : planType === "THREE_MONTH"
                    ? "3-Month Membership"
                    : planType === "SIX_MONTH"
                        ? "6-Month Membership"
                        : "Monthly Membership");
    const validityDays = Number(meta.validityDays) > 0 ? Math.trunc(Number(meta.validityDays)) : (planType === "DAY" ? 1 : planType === "WEEKLY" ? 7 : 30);
    const validRangeLabel = validityDays <= 1 ? startStr : `${startStr} to ${endStr}`;
    const itemTitle = isRenewal && !isTrialInvoice
        ? `ZonoFit ${resolvedPlanName} (Renewal) — ${gymTitleSuffix}`
        : `ZonoFit ${resolvedPlanName} — ${gymTitleSuffix}`;
    const itemSubtitle = creditAdjPaise > 0
        ? `Price ${(0, invoicePdf_1.formatInr2DecimalsFromPaise)(priceInclPaise)} less previous credit ${(0, invoicePdf_1.formatInr2DecimalsFromPaise)(creditAdjPaise)} = ${(0, invoicePdf_1.formatInr2DecimalsFromPaise)(cashPaidPaise)} paid now. GST only on the amount paid now.`
        : pointOfSupplyDiscountPaise > 0
            ? `Price ${(0, invoicePdf_1.formatInr2DecimalsFromPaise)(rawBillPaise)} less discount ${(0, invoicePdf_1.formatInr2DecimalsFromPaise)(pointOfSupplyDiscountPaise)}${offerTag ? ` (${offerTag})` : ""} = ${(0, invoicePdf_1.formatInr2DecimalsFromPaise)(cashPaidPaise)} paid now. GST (5%) on discounted amount.`
            : `${resolvedPlanName} sold by ZonoFit · ${validityDays === 1 ? `Valid ${startStr}` : `${validityDays} days (${validRangeLabel})`}${discountNote}`;
    const paymentRef = overrides?.paymentReferenceId || meta.paymentReferenceId || order.gatewayOrderId || order.id;
    const creditsGranted = isTrialInvoice
        ? 0
        : typeof overrides?.creditsGranted === "number"
            ? overrides.creditsGranted
            : Number.isFinite(Number(meta.creditsToGrant)) && Number(meta.creditsToGrant) > 0
                ? Math.trunc(Number(meta.creditsToGrant))
                : Math.max(0, Math.trunc(order.creditsToAdd || 0));
    const creditsValuePaise = creditsGranted * constants_1.CREDIT_CONSTANTS.INR_PER_CREDIT_DISPLAY * 100;
    const totalVisitsMeta = Number(meta.totalVisits) > 0 ? Math.trunc(Number(meta.totalVisits)) : (planType === "DAY" ? 1 : planType === "WEEKLY" ? 3 : 25);
    const mandVisitsMeta = Number(meta.mandatoryVisits) > 0 ? Math.trunc(Number(meta.mandatoryVisits)) : (isTrialInvoice ? totalVisitsMeta : 10);
    const flexPaiseMeta = Number(meta.flexiblePaise) > 0 ? Math.trunc(Number(meta.flexiblePaise)) : creditsValuePaise;
    let bottomBanner;
    let renewalCreditBox;
    if (isTrialInvoice) {
        bottomBanner = `${totalVisitsMeta} visit${totalVisitsMeta > 1 ? "s" : ""} at ${gymTitleSuffix} · valid ${validRangeLabel} (no credits included)`;
    }
    else if (creditAdjPaise > 0) {
        const redeemCredits = Number(meta.redeemCredits) ||
            Math.round(creditAdjPaise / (constants_1.CREDIT_CONSTANTS.INR_PER_CREDIT_CONVERSION * 100));
        const leftoverAtExpiryPaise = Number(meta.leftoverAtExpiryPaise) ||
            redeemCredits * constants_1.CREDIT_CONSTANTS.INR_PER_CREDIT_DISPLAY * 100;
        const expiryDeductionPaise = Number(meta.expiryDeductionPaise) || Math.max(0, leftoverAtExpiryPaise - creditAdjPaise);
        const prevInvoiceNo = overrides?.previousInvoiceNumber || meta.previousInvoiceNumber || "Previous membership";
        bottomBanner = `Membership value: ${(0, invoicePdf_1.formatInr2DecimalsFromPaise)(priceInclPaise)} (${(0, invoicePdf_1.formatInr2DecimalsFromPaise)(creditAdjPaise)} previous credit + ${(0, invoicePdf_1.formatInr2DecimalsFromPaise)(cashPaidPaise)} paid now) · ${validRangeLabel}`;
        renewalCreditBox = {
            heading: "PREVIOUS MEMBERSHIP CREDIT — FOR INFORMATION ONLY (NOT PART OF THE TAX VALUE)",
            previousInvoiceLabel: `Previous invoice ${prevInvoiceNo} · leftover at expiry`,
            leftoverLabel: (0, invoicePdf_1.formatInr2DecimalsFromPaise)(leftoverAtExpiryPaise),
            deductionLabel: `-${(0, invoicePdf_1.formatInr2DecimalsFromPaise)(expiryDeductionPaise)}`,
            carriedForwardLabel: (0, invoicePdf_1.formatInr2DecimalsFromPaise)(creditAdjPaise),
            note: "The 20% deduction is not a charge on this invoice. No GST is added on it.",
        };
    }
    else {
        const flexNote = flexPaiseMeta !== creditsValuePaise && flexPaiseMeta > 0
            ? ` (flexible pool ${(0, invoicePdf_1.formatInr2DecimalsFromPaise)(flexPaiseMeta)})`
            : "";
        bottomBanner = `Credits issued: ${(0, invoicePdf_1.formatInr2DecimalsFromPaise)(creditsValuePaise)} (${creditsGranted} credits)${flexNote} · ${mandVisitsMeta} mandatory visits at ${gymTitleSuffix} · ${validRangeLabel}`;
    }
    return {
        id: order.id,
        number: docNumber,
        title: "Tax Invoice",
        documentType: "TAX_INVOICE",
        situation,
        issuable: true,
        isSample: false,
        status: "PAID",
        issuedOn: (0, invoicePdf_1.issuedOn)(issuedDate),
        placeOfSupply: supplier.placeOfSupply,
        reverseCharge: "No",
        paymentRef,
        offerCode: offerTag,
        recipientGstin: meta.recipientGstin?.trim().toUpperCase() || undefined,
        fromLabel: "Supplier",
        fromName: supplier.legalName,
        fromLines: supplierFromLines(supplier),
        toLabel: "Customer",
        toName: customerDisplayName(order, meta),
        toLines: partyLines([order.user?.phone, order.user?.email, order.user?.address]),
        items: [
            {
                index: 1,
                title: itemTitle,
                subtitle: itemSubtitle,
                sac: gst_1.FITNESS_MEMBERSHIP_SAC,
                qty: 1,
                priceInclLabel: (0, invoicePdf_1.formatInr2DecimalsFromPaise)(pointOfSupplyDiscountPaise > 0 ? rawBillPaise : priceInclPaise),
                creditAdjLabel: creditAdjPaise + pointOfSupplyDiscountPaise > 0
                    ? `-${(0, invoicePdf_1.formatInr2DecimalsFromPaise)(creditAdjPaise + pointOfSupplyDiscountPaise)}`
                    : "₹0.00",
                payableLabel: (0, invoicePdf_1.formatInr2DecimalsFromPaise)(cashPaidPaise),
                discountLineLabel: pointOfSupplyDiscountPaise > 0
                    ? `Less: Discount${offerTag ? ` (${offerTag})` : ""}`
                    : undefined,
                discountAmountLabel: pointOfSupplyDiscountPaise > 0
                    ? `-${(0, invoicePdf_1.formatInr2DecimalsFromPaise)(pointOfSupplyDiscountPaise)}`
                    : undefined,
                creditLineLabel: creditAdjPaise > 0 ? "Less: Previous Credits Adjusted" : undefined,
                creditAmountLabel: creditAdjPaise > 0 ? `-${(0, invoicePdf_1.formatInr2DecimalsFromPaise)(creditAdjPaise)}` : undefined,
            },
        ],
        lines: [
            {
                label: itemTitle,
                detail: itemSubtitle,
                amountLabel: (0, invoicePdf_1.formatInr2DecimalsFromPaise)(cashPaidPaise),
            },
        ],
        taxSectionHeading: creditAdjPaise > 0
            ? `TAX DETAILS (GST CHARGED ONLY ON ${(0, invoicePdf_1.formatInr2DecimalsFromPaise)(cashPaidPaise)} PAID NOW)`
            : "TAX DETAILS",
        taxSummary: {
            sac: gst_1.FITNESS_MEMBERSHIP_SAC,
            taxableLabel: (0, invoicePdf_1.formatInr2DecimalsFromPaise)(gst.taxablePaise),
            cgstLabel: (0, invoicePdf_1.formatInr2DecimalsFromPaise)(gst.cgstPaise),
            sgstLabel: (0, invoicePdf_1.formatInr2DecimalsFromPaise)(gst.sgstPaise),
            totalTaxLabel: (0, invoicePdf_1.formatInr2DecimalsFromPaise)(gst.taxPaise),
            rateLabel: "CGST 2.5% + SGST 2.5% (5%)",
        },
        amountInWords: (0, gst_1.paiseToInrWords)(cashPaidPaise),
        bottomBanner,
        renewalCreditBox,
        footerLeft: footerLeftLines(supplier),
        footerRight: footerRightLines(supplier),
        totalLabel: (0, invoicePdf_1.formatInr2DecimalsFromPaise)(cashPaidPaise),
        note: `Computer-generated invoice. Membership is non-refundable as per ZonoFit Terms. Queries: ${supplier.supportContact}.`,
    };
}
/**
 * Builds the single Tax Invoice document for a paid cash Cancellation Fee (e.g. ₹20 -> 19.05 + 0.48 + 0.47)
 * or paid cash Wallet/Credit top-up (> ₹0).
 * Returns null when paid amount is ₹0.
 */
function buildGeneralCashTaxInvoice(order, meta, overrides) {
    const cashPaidPaise = Math.max(0, Math.trunc(order.amountPaise || 0));
    if (cashPaidPaise <= 0)
        return null;
    const supplier = readSupplierProfile();
    const issuedDate = order.createdAt instanceof Date ? order.createdAt : new Date(order.createdAt);
    const gst = (0, gst_1.caGst5Breakdown)(cashPaidPaise);
    const docNumber = overrides?.docNumber ||
        (0, invoicePdf_1.fyDocumentNumber)("ZF", issuedDate, Number(order.gatewayOrderId?.replace(/\D/g, "").slice(-6)) || 1);
    const paymentRef = overrides?.paymentReferenceId || meta.paymentReferenceId || order.gatewayOrderId || order.id;
    const isCancelFee = order.purpose === "CANCELLATION_FEE";
    const isCashTopUp = order.purpose === "CASH" || order.cashToAddPaise > 0;
    const situation = isCancelFee
        ? "CANCELLATION_FEE"
        : isCashTopUp
            ? "CASH_TOPUP"
            : "CREDIT_TOPUP";
    const gymSuffix = overrides?.gymName || meta.gymName ? ` — ${overrides?.gymName || meta.gymName}` : "";
    const titleText = isCancelFee
        ? `ZonoFit Cancellation Fee${gymSuffix}`
        : isCashTopUp
            ? "ZonoFit Wallet Cash Top-up"
            : `${order.creditsToAdd > 0 ? `${order.creditsToAdd} ` : ""}ZonoFit Fitness Credits`;
    const discountPaise = Math.max(0, Math.trunc(Number(meta.discountPaise) || 0));
    const originalPricePaise = Math.max(cashPaidPaise, Math.trunc(Number(meta.originalPricePaise) || cashPaidPaise + discountPaise));
    const offerTag = meta.offerCode || meta.launchCode || meta.creatorCode;
    const subtitleText = isCancelFee
        ? "Late cancellation fee paid in cash. GST included at 5%."
        : discountPaise > 0
            ? `Price ${(0, invoicePdf_1.formatInr2DecimalsFromPaise)(originalPricePaise)} less discount ${(0, invoicePdf_1.formatInr2DecimalsFromPaise)(discountPaise)}${offerTag ? ` (${offerTag})` : ""} = ${(0, invoicePdf_1.formatInr2DecimalsFromPaise)(cashPaidPaise)} paid now. GST (5%) on discounted amount.`
            : isCashTopUp
                ? "Cash added to your ZonoFit wallet."
                : "Additional fitness credits purchased for ZonoFit network.";
    return {
        id: order.id,
        number: docNumber,
        title: "Tax Invoice",
        documentType: "TAX_INVOICE",
        situation,
        issuable: true,
        isSample: false,
        status: "PAID",
        issuedOn: (0, invoicePdf_1.issuedOn)(issuedDate),
        placeOfSupply: supplier.placeOfSupply,
        reverseCharge: "No",
        paymentRef,
        fromLabel: "Supplier",
        fromName: supplier.legalName,
        fromLines: supplierFromLines(supplier),
        toLabel: "Customer",
        toName: customerDisplayName(order, meta),
        toLines: partyLines([order.user?.phone, order.user?.email, order.user?.address]),
        items: [
            {
                index: 1,
                title: titleText,
                subtitle: subtitleText,
                sac: gst_1.FITNESS_MEMBERSHIP_SAC,
                qty: 1,
                priceInclLabel: (0, invoicePdf_1.formatInr2DecimalsFromPaise)(originalPricePaise),
                creditAdjLabel: discountPaise > 0 ? `-${(0, invoicePdf_1.formatInr2DecimalsFromPaise)(discountPaise)}` : "₹0.00",
                payableLabel: (0, invoicePdf_1.formatInr2DecimalsFromPaise)(cashPaidPaise),
                discountLineLabel: discountPaise > 0 ? `Less: Discount${offerTag ? ` (${offerTag})` : ""}` : undefined,
                discountAmountLabel: discountPaise > 0 ? `-${(0, invoicePdf_1.formatInr2DecimalsFromPaise)(discountPaise)}` : undefined,
            },
        ],
        lines: [
            {
                label: titleText,
                detail: subtitleText,
                amountLabel: (0, invoicePdf_1.formatInr2DecimalsFromPaise)(cashPaidPaise),
            },
        ],
        taxSectionHeading: "TAX DETAILS",
        taxSummary: {
            sac: gst_1.FITNESS_MEMBERSHIP_SAC,
            taxableLabel: (0, invoicePdf_1.formatInr2DecimalsFromPaise)(gst.taxablePaise),
            cgstLabel: (0, invoicePdf_1.formatInr2DecimalsFromPaise)(gst.cgstPaise),
            sgstLabel: (0, invoicePdf_1.formatInr2DecimalsFromPaise)(gst.sgstPaise),
            totalTaxLabel: (0, invoicePdf_1.formatInr2DecimalsFromPaise)(gst.taxPaise),
            rateLabel: "CGST 2.5% + SGST 2.5% (5%)",
        },
        amountInWords: (0, gst_1.paiseToInrWords)(cashPaidPaise),
        footerLeft: footerLeftLines(supplier),
        footerRight: footerRightLines(supplier),
        totalLabel: (0, invoicePdf_1.formatInr2DecimalsFromPaise)(cashPaidPaise),
        note: `Computer-generated invoice. Queries: ${supplier.supportContact}.`,
    };
}
function paymentDocument(order, gym, overrides) {
    if (order.amountPaise <= 0)
        return null;
    let meta = {};
    try {
        meta = order.metaJson ? JSON.parse(order.metaJson) : {};
    }
    catch {
        meta = {};
    }
    if (order.purpose === "MEMBERSHIP") {
        return buildMembershipInvoice(order, gym || null, meta, overrides);
    }
    return buildGeneralCashTaxInvoice(order, meta, {
        docNumber: overrides?.docNumber,
        paymentReferenceId: overrides?.paymentReferenceId,
        gymName: gym?.name || meta.gymName,
    });
}
/**
 * Allocates the next sequential invoice or credit-note number inside a DB transaction.
 * Locks the counter row (`FOR UPDATE`), guarantees zero gaps or duplicates under concurrency,
 * and automatically resets to 1 on 1 April (IST).
 */
async function allocateNextDocumentNumber(tx, series, issuedAt) {
    const fyCode = (0, invoicePdf_1.financialYearCode)(issuedAt);
    const counterId = `${series}:${fyCode}`;
    await tx.$executeRawUnsafe("INSERT IGNORE INTO `invoice_counters` (`id`, `series`, `fyCode`, `nextSeq`, `updatedAt`) VALUES (?, ?, ?, 1, CURRENT_TIMESTAMP(3))", counterId, series, fyCode);
    const locked = await tx.$queryRawUnsafe("SELECT `nextSeq` FROM `invoice_counters` WHERE `id` = ? FOR UPDATE", counterId);
    const seqNumber = Math.max(1, Number(locked[0]?.nextSeq ?? 1));
    await tx.$executeRawUnsafe("UPDATE `invoice_counters` SET `nextSeq` = ?, `updatedAt` = CURRENT_TIMESTAMP(3) WHERE `id` = ?", seqNumber + 1, counterId);
    return {
        number: (0, invoicePdf_1.fyDocumentNumber)(series, issuedAt, seqNumber),
        fyCode,
        seqNumber,
    };
}
async function resolveOrderGym(db, metaJson) {
    if (!metaJson)
        return null;
    try {
        const meta = JSON.parse(metaJson);
        if (!meta.primaryGymId && !meta.gymName)
            return null;
        const or = [];
        if (meta.primaryGymId) {
            or.push({ id: meta.primaryGymId }, { customGymId: meta.primaryGymId }, { name: meta.primaryGymId });
        }
        if (meta.gymName)
            or.push({ name: meta.gymName });
        return db.gym.findFirst({
            where: { OR: or },
            select: {
                id: true,
                name: true,
                address: true,
                area: true,
                city: true,
                state: true,
                isGstRegistered: true,
                gstNumber: true,
            },
        });
    }
    catch {
        return null;
    }
}
/**
 * Issues and stores an immutable GST Tax Invoice inside the fulfillment transaction.
 * - Only runs when `order.amountPaise > 0`. Returns null for ₹0 orders.
 * - Idempotent on `order.id`: never mutates or renumbers an already issued invoice.
 */
async function issueTaxInvoiceForOrderInTx(tx, params) {
    const { order } = params;
    if (!order || order.amountPaise <= 0)
        return null;
    const existing = await tx.taxInvoice.findUnique({
        where: { orderId: order.id },
    });
    const user = order.user ??
        (await tx.user.findUnique({
            where: { id: order.userId },
            select: { name: true, phone: true, email: true, address: true, city: true, state: true },
        }));
    if (existing) {
        return {
            id: existing.id,
            invoiceNumber: existing.invoiceNumber,
            document: JSON.parse(existing.documentJson),
            recipientEmail: user?.email ?? null,
            recipientName: user?.name ?? null,
            alreadyExisted: true,
        };
    }
    let meta = {};
    try {
        meta = order.metaJson ? JSON.parse(order.metaJson) : {};
    }
    catch {
        meta = {};
    }
    const gym = await resolveOrderGym(tx, order.metaJson);
    let previousInvoiceNumber = meta.previousInvoiceNumber ?? null;
    if (!previousInvoiceNumber && order.purpose === "MEMBERSHIP") {
        const prev = await tx.taxInvoice.findFirst({
            where: {
                userId: order.userId,
                documentType: "TAX_INVOICE",
                situation: { in: ["NEW_MEMBERSHIP", "RENEWAL_MEMBERSHIP"] },
            },
            orderBy: { issuedAt: "desc" },
            select: { invoiceNumber: true },
        });
        previousInvoiceNumber = prev?.invoiceNumber ?? null;
    }
    const issuedAt = order.createdAt instanceof Date ? order.createdAt : new Date();
    const allocated = await allocateNextDocumentNumber(tx, "ZF", issuedAt);
    const enrichedOrder = { ...order, user };
    const doc = paymentDocument(enrichedOrder, gym, {
        docNumber: allocated.number,
        paymentReferenceId: params.paymentReferenceId,
        previousInvoiceNumber,
        startDate: params.startDate,
        endDate: params.endDate,
        creditsGranted: params.creditsGranted,
    });
    if (!doc)
        return null;
    const gst = (0, gst_1.caGst5Breakdown)(order.amountPaise);
    const creditAdjPaise = order.purpose === "MEMBERSHIP" ? Math.max(0, Math.trunc(Number(meta.creditDiscountPaise) || 0)) : 0;
    const priceInclPaise = order.amountPaise + creditAdjPaise;
    const retainUntil = new Date(issuedAt.getTime() + SIX_YEARS_MS);
    const created = await tx.taxInvoice.create({
        data: {
            id: (0, uuid_1.v4)(),
            invoiceNumber: allocated.number,
            documentType: "TAX_INVOICE",
            situation: doc.situation || order.purpose,
            fyCode: allocated.fyCode,
            seqNumber: allocated.seqNumber,
            userId: order.userId,
            orderId: order.id,
            gatewayOrderId: order.gatewayOrderId,
            paymentReferenceId: params.paymentReferenceId || order.gatewayOrderId,
            bookingId: meta.bookingId || null,
            paidPaise: order.amountPaise,
            taxablePaise: gst.taxablePaise,
            cgstPaise: gst.cgstPaise,
            sgstPaise: gst.sgstPaise,
            totalTaxPaise: gst.taxPaise,
            priceInclPaise,
            creditAdjustedPaise: creditAdjPaise,
            documentJson: JSON.stringify(doc),
            issuedAt,
            retainUntil,
        },
    });
    return {
        id: created.id,
        invoiceNumber: created.invoiceNumber,
        document: doc,
        recipientEmail: user?.email ?? null,
        recipientName: user?.name ?? null,
        alreadyExisted: false,
    };
}
/**
 * Fires after transaction commit: generates PDF and emails it to the user (non-blocking).
 */
async function emailPersistedInvoice(record) {
    if (!record || !record.recipientEmail)
        return;
    try {
        const pdfBuffer = (0, invoicePdf_1.invoiceToPdf)(record.document);
        const firstItem = record.document.items?.[0]?.title || record.document.lines[0]?.label || "ZonoFit";
        const result = await (0, mail_1.sendInvoiceEmail)({
            to: record.recipientEmail,
            customerName: record.recipientName,
            invoiceNumber: record.invoiceNumber,
            totalLabel: record.document.totalLabel,
            issuedOn: record.document.issuedOn,
            description: firstItem,
            pdfBuffer,
            isCreditNote: record.document.documentType === "CREDIT_NOTE",
        });
        await prisma_1.default.taxInvoice.update({
            where: { id: record.id },
            data: result.sent
                ? { emailedAt: new Date(), emailError: null }
                : { emailError: result.error || "EmailFailed" },
        }).catch(() => { });
    }
    catch (err) {
        const msg = err instanceof Error ? err.message : "EmailError";
        await prisma_1.default.taxInvoice.update({
            where: { id: record.id },
            data: { emailError: msg.slice(0, 500) },
        }).catch(() => { });
    }
}
/** Builds a GST Credit Note document linked to an issued original invoice. */
function creditNoteDocument(input) {
    const supplier = readSupplierProfile();
    const calc = (0, taxDocuments_1.creditNoteAmounts)({
        ...input,
        ratePercent: gst_1.MEMBERSHIP_GST_PERCENT,
        intraState: true,
    });
    const docNumber = input.number || (0, invoicePdf_1.fyDocumentNumber)("ZFCN", input.createdAt, 1);
    const gymLabel = input.gymName
        ? `${input.gymName}${input.gymCity ? `, ${input.gymCity}` : ""}`
        : "ZonoFit Membership";
    const customerName = `${input.userName || "Member"}${input.gymCity ? `, ${input.gymCity}` : ""}`;
    return {
        id: input.id,
        number: docNumber,
        title: "Credit Note",
        documentType: "CREDIT_NOTE",
        situation: "CREDIT_NOTE",
        issuable: true,
        isSample: false,
        status: "ISSUED",
        issuedOn: (0, invoicePdf_1.issuedOn)(input.createdAt),
        placeOfSupply: supplier.placeOfSupply,
        reverseCharge: "No",
        linkedDocLabel: `${input.originalInvoiceNumber} (${input.originalInvoiceDate})`,
        paymentRef: input.originalInvoiceNumber,
        fromLabel: "Supplier",
        fromName: supplier.legalName,
        fromLines: supplierFromLines(supplier),
        toLabel: "Customer",
        toName: customerName,
        toLines: partyLines([input.userPhone, input.userEmail]),
        items: [
            {
                index: 1,
                title: `Credit Note — ${gymLabel}`,
                subtitle: `Reversal against invoice ${input.originalInvoiceNumber} · Reason: ${input.reason}`,
                sac: gst_1.FITNESS_MEMBERSHIP_SAC,
                qty: 1,
                priceInclLabel: (0, invoicePdf_1.formatInr2DecimalsFromPaise)(calc.grossPaise),
                creditAdjLabel: "₹0.00",
                payableLabel: (0, invoicePdf_1.formatInr2DecimalsFromPaise)(calc.grossPaise),
            },
        ],
        lines: [
            {
                label: `Credit Note — ${gymLabel}`,
                detail: `Against ${input.originalInvoiceNumber} · Reason: ${input.reason}`,
                amountLabel: (0, invoicePdf_1.formatInr2DecimalsFromPaise)(calc.grossPaise),
            },
        ],
        taxSectionHeading: "TAX REVERSAL DETAILS",
        taxSummary: {
            sac: gst_1.FITNESS_MEMBERSHIP_SAC,
            taxableLabel: (0, invoicePdf_1.formatInr2DecimalsFromPaise)(calc.taxablePaise),
            cgstLabel: (0, invoicePdf_1.formatInr2DecimalsFromPaise)(calc.cgstPaise),
            sgstLabel: (0, invoicePdf_1.formatInr2DecimalsFromPaise)(calc.sgstPaise),
            totalTaxLabel: (0, invoicePdf_1.formatInr2DecimalsFromPaise)(calc.taxPaise),
            rateLabel: "CGST 2.5% + SGST 2.5% reversed",
        },
        amountInWords: (0, gst_1.paiseToInrWords)(calc.grossPaise),
        bottomBanner: `Credit note issued against ${input.originalInvoiceNumber}. Original invoices are never edited or deleted.`,
        footerLeft: footerLeftLines(supplier),
        footerRight: footerRightLines(supplier),
        totalLabel: (0, invoicePdf_1.formatInr2DecimalsFromPaise)(calc.grossPaise),
        note: `Credit note against ${input.originalInvoiceNumber}. Queries: ${supplier.supportContact}.`,
    };
}
/** Issues an immutable sequential Credit Note (`ZF/CN/YY-YY/0001`) linked to an issued invoice. */
async function issueCreditNote(params) {
    const created = await prisma_1.default.$transaction(async (tx) => {
        const original = await tx.taxInvoice.findFirst({
            where: {
                documentType: "TAX_INVOICE",
                OR: [
                    { id: params.originalInvoiceIdOrNumber },
                    { invoiceNumber: params.originalInvoiceIdOrNumber },
                ],
            },
        });
        if (!original) {
            throw Object.assign(new Error("Original invoice not found."), { statusCode: 404, code: "InvoiceNotFound" });
        }
        const priorNotes = await tx.taxInvoice.findMany({
            where: { originalInvoiceId: original.id, documentType: "CREDIT_NOTE" },
            select: { paidPaise: true },
        });
        const alreadyCredited = priorNotes.reduce((sum, n) => sum + n.paidPaise, 0);
        const remainingCreditablePaise = Math.max(0, original.paidPaise - alreadyCredited);
        const creditPaise = (0, gst_1.assertPaise)(params.creditGrossPaise, "Credit note amount");
        const calc = (0, taxDocuments_1.creditNoteAmounts)({
            originalGrossPaise: original.paidPaise,
            originalTaxablePaise: original.taxablePaise,
            originalCgstPaise: original.cgstPaise,
            originalSgstPaise: original.sgstPaise,
            originalIgstPaise: 0,
            remainingCreditablePaise,
            creditGrossPaise: creditPaise,
            ratePercent: gst_1.MEMBERSHIP_GST_PERCENT,
            intraState: true,
        });
        const issuedAt = new Date();
        const allocated = await allocateNextDocumentNumber(tx, "ZFCN", issuedAt);
        const origDoc = JSON.parse(original.documentJson);
        const user = await tx.user.findUnique({
            where: { id: original.userId },
            select: { name: true, phone: true, email: true },
        });
        const doc = creditNoteDocument({
            id: (0, uuid_1.v4)(),
            createdAt: issuedAt,
            number: allocated.number,
            originalInvoiceNumber: original.invoiceNumber,
            originalInvoiceDate: origDoc.issuedOn,
            reason: params.reason.trim() || "Refund / reversal",
            originalGrossPaise: original.paidPaise,
            originalTaxablePaise: original.taxablePaise,
            originalCgstPaise: original.cgstPaise,
            originalSgstPaise: original.sgstPaise,
            originalIgstPaise: 0,
            remainingCreditablePaise,
            creditGrossPaise: creditPaise,
            userName: user?.name || origDoc.toName,
            userPhone: user?.phone,
            userEmail: user?.email,
        });
        const row = await tx.taxInvoice.create({
            data: {
                id: doc.id,
                invoiceNumber: allocated.number,
                documentType: "CREDIT_NOTE",
                situation: "CREDIT_NOTE",
                fyCode: allocated.fyCode,
                seqNumber: allocated.seqNumber,
                userId: original.userId,
                originalInvoiceId: original.id,
                originalInvoiceNumber: original.invoiceNumber,
                paidPaise: calc.grossPaise,
                taxablePaise: calc.taxablePaise,
                cgstPaise: calc.cgstPaise,
                sgstPaise: calc.sgstPaise,
                totalTaxPaise: calc.taxPaise,
                priceInclPaise: calc.grossPaise,
                creditAdjustedPaise: 0,
                documentJson: JSON.stringify(doc),
                issuedAt,
                retainUntil: new Date(issuedAt.getTime() + SIX_YEARS_MS),
            },
        });
        return {
            id: row.id,
            invoiceNumber: row.invoiceNumber,
            document: doc,
            recipientEmail: user?.email ?? null,
            recipientName: user?.name ?? null,
            alreadyExisted: false,
        };
    });
    void emailPersistedInvoice(created);
    return created;
}
/** Partner-facing payout statement (never shown on customer invoices). */
function payoutStatementDocument(payout) {
    const registered = payout.gym.isGstRegistered === true;
    const tax = (0, taxDocuments_1.inclusiveGymPayout)(payout.amountPaise, registered);
    const supplier = readSupplierProfile();
    const lines = [
        {
            label: payout.description ||
                (registered ? "Member visits — registered gym, eligible 5%" : "Member visits — unregistered gym"),
            detail: `${payout.visitCount} visits · ${(0, invoicePdf_1.issuedOn)(payout.periodStart)} to ${(0, invoicePdf_1.issuedOn)(payout.periodEnd)}`,
            amountLabel: (0, invoicePdf_1.formatInr2DecimalsFromPaise)(payout.amountPaise),
        },
    ];
    const taxSummary = tax.gstCharged && tax.taxablePaise != null
        ? {
            taxableLabel: (0, invoicePdf_1.formatInr2DecimalsFromPaise)(tax.taxablePaise),
            cgstLabel: (0, invoicePdf_1.formatInr2DecimalsFromPaise)(tax.cgstPaise),
            sgstLabel: (0, invoicePdf_1.formatInr2DecimalsFromPaise)(tax.sgstPaise),
            totalTaxLabel: (0, invoicePdf_1.formatInr2DecimalsFromPaise)(tax.taxPaise),
            rateLabel: `${gst_1.MEMBERSHIP_GST_PERCENT}% inclusive`,
            note: "Input tax credit available to ZonoFit: ₹0.00 (5% rate is conditional on no ITC).",
        }
        : {
            taxableLabel: (0, invoicePdf_1.formatInr2DecimalsFromPaise)(payout.amountPaise),
            totalTaxLabel: "No GST (unregistered gym)",
            note: "Input tax credit available to ZonoFit: ₹0.00.",
        };
    return {
        id: payout.id,
        number: (0, invoicePdf_1.fyDocumentNumber)("ZFPO", payout.payoutDate || payout.createdAt, 1),
        title: "Payout Statement",
        documentType: "PAYOUT_STATEMENT",
        situation: "PAYOUT",
        issuable: false,
        status: payout.status === "PAID" ? "PAID" : "UNPAID",
        issuedOn: (0, invoicePdf_1.issuedOn)(payout.payoutDate || payout.createdAt),
        placeOfSupply: supplier.placeOfSupply,
        fromLabel: "Payer",
        fromName: supplier.legalName,
        fromLines: supplierFromLines(supplier),
        toLabel: "Payee (Partner Gym)",
        toName: payout.gym.name,
        toLines: partyLines([
            payout.gym.address,
            [payout.gym.city, payout.gym.state].filter(Boolean).join(", "),
            registered
                ? payout.gym.gstNumber
                    ? `Gym GSTIN: ${payout.gym.gstNumber}`
                    : "GST-registered · Gym GSTIN pending"
                : "Unregistered gym — no GST",
        ]),
        lines,
        taxSummary,
        totalLabel: (0, invoicePdf_1.formatInr2DecimalsFromPaise)(payout.amountPaise),
        note: "Partner payout statement — internal B2B settlement document only.",
    };
}
async function loadPersistedInvoice(idOrNumber, userId, isAdmin) {
    const row = await prisma_1.default.taxInvoice.findFirst({
        where: {
            OR: [{ id: idOrNumber }, { invoiceNumber: idOrNumber }, { orderId: idOrNumber }, { gatewayOrderId: idOrNumber }],
        },
    });
    if (!row || (!isAdmin && row.userId !== userId))
        return null;
    try {
        return JSON.parse(row.documentJson);
    }
    catch {
        return null;
    }
}
async function loadPayment(id, userId, isAdmin) {
    // Prefer immutable persisted TaxInvoice when present
    const persisted = await loadPersistedInvoice(id, userId, isAdmin);
    if (persisted)
        return persisted;
    const order = await prisma_1.default.paymentOrder.findFirst({
        where: {
            status: "FULFILLED",
            OR: [{ id }, { gatewayOrderId: id }],
        },
        include: {
            user: { select: { name: true, phone: true, email: true, address: true, city: true, state: true } },
        },
    });
    if (!order || (!isAdmin && order.userId !== userId))
        return null;
    if (order.amountPaise <= 0)
        return null;
    const gym = order.purpose === "MEMBERSHIP" ? await resolveOrderGym(prisma_1.default, order.metaJson) : null;
    return paymentDocument(order, gym);
}
async function loadWallet(id, userId, isAdmin) {
    const row = await prisma_1.default.creditTransaction.findUnique({
        where: { id },
        include: { user: { select: { name: true, phone: true, email: true, address: true, city: true, state: true } } },
    });
    if (!row || (!isAdmin && row.userId !== userId))
        return null;
    // CA Rules: credit cancellation fees, expiry deductions, and credit visits NEVER get a GST bill.
    const isCancellationFee = row.type === "VISIT_SPEND" && /cancel/i.test(row.description);
    if (isCancellationFee || row.type === "EXPIRY")
        return null;
    if (row.type !== "PURCHASE" && row.type !== "MEMBERSHIP_GRANT")
        return null;
    if (row.referenceId) {
        const persisted = await loadPersistedInvoice(row.referenceId, userId, isAdmin);
        if (persisted)
            return persisted;
        const order = await prisma_1.default.paymentOrder.findFirst({
            where: {
                userId: row.userId,
                status: "FULFILLED",
                OR: [{ gatewayOrderId: row.referenceId }, { id: row.referenceId }],
            },
            include: {
                user: { select: { name: true, phone: true, email: true, address: true, city: true, state: true } },
            },
        });
        if (order && order.amountPaise > 0) {
            const gym = order.purpose === "MEMBERSHIP" ? await resolveOrderGym(prisma_1.default, order.metaJson) : null;
            return paymentDocument(order, gym);
        }
    }
    return null;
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
    if (total <= 0)
        return null;
    const supplier = readSupplierProfile();
    return {
        id: first.id,
        number: (0, invoicePdf_1.invoiceNumber)("SHOP", first.id),
        title: "Tax Invoice",
        documentType: "COMMERCIAL_RECEIPT",
        status: first.status === "CANCELLED" ? "Cancelled" : "Paid",
        issuedOn: (0, invoicePdf_1.issuedOn)(first.createdAt),
        placeOfSupply: supplier.placeOfSupply,
        fromName: supplier.legalName,
        fromLines: supplierFromLines(supplier),
        toName: first.user?.name || "Member",
        toLines: partyLines([first.user?.phone, first.user?.email]),
        lines: orders.map((order) => ({
            label: order.item?.title || "Shop item",
            detail: [`Qty ${order.quantity}`, order.selectedSize, order.selectedColor].filter(Boolean).join(" · "),
            amountLabel: (0, invoicePdf_1.formatInrFromPaise)(order.totalPaise),
        })),
        totalLabel: (0, invoicePdf_1.formatInrFromPaise)(total),
        note: `Queries: ${supplier.supportContact}.`,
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
    return payoutStatementDocument(payout);
}
/**
 * Generates explicit admin-only preview documents from parameterized inputs (never pre-fed into live billing).
 */
function previewTaxCase(situation, params) {
    const samplePrice = params?.pricePaise && params.pricePaise > 0 ? params.pricePaise : 0;
    if (samplePrice <= 0)
        return null;
    const now = new Date();
    const sampleGym = {
        id: "preview-gym",
        name: "Partner Gym",
        area: "Udaipur",
        address: "Udaipur, Rajasthan",
        city: "Udaipur",
        state: "Rajasthan",
        isGstRegistered: false,
        gstNumber: null,
    };
    const sampleUser = {
        name: "Customer Name",
        phone: null,
        email: null,
        address: null,
        city: "Udaipur",
        state: "Rajasthan",
    };
    const key = situation.trim().toUpperCase();
    if (key === "1" || key === "NEW" || key === "NEW_MEMBERSHIP") {
        return buildMembershipInvoice({
            id: "PREVIEW-NEW",
            userId: "preview-user",
            gatewayOrderId: "PAY-PREVIEW-1",
            amountPaise: samplePrice,
            creditsToAdd: Math.round((samplePrice / 100) * 0.6 / 10),
            cashToAddPaise: 0,
            purpose: "MEMBERSHIP",
            metaJson: JSON.stringify({ billPaise: samplePrice }),
            status: "FULFILLED",
            createdAt: now,
            user: sampleUser,
        }, sampleGym, { billPaise: samplePrice });
    }
    if (key === "2" || key === "RENEWAL" || key === "RENEWAL_MEMBERSHIP") {
        const leftover = params?.leftoverPaise && params.leftoverPaise > 0 ? params.leftoverPaise : 0;
        const expiryCut = Math.round(leftover * 0.2);
        const creditAdj = leftover - expiryCut;
        const paid = Math.max(0, samplePrice - creditAdj);
        return buildMembershipInvoice({
            id: "PREVIEW-RENEWAL",
            userId: "preview-user",
            gatewayOrderId: "PAY-PREVIEW-2",
            amountPaise: paid,
            creditsToAdd: Math.round((samplePrice / 100) * 0.6 / 10),
            cashToAddPaise: 0,
            purpose: "MEMBERSHIP",
            metaJson: JSON.stringify({
                billPaise: samplePrice,
                creditDiscountPaise: creditAdj,
                leftoverAtExpiryPaise: leftover,
                expiryDeductionPaise: expiryCut,
                isRenewal: true,
            }),
            status: "FULFILLED",
            createdAt: now,
            user: sampleUser,
        }, sampleGym, {
            billPaise: samplePrice,
            creditDiscountPaise: creditAdj,
            leftoverAtExpiryPaise: leftover,
            expiryDeductionPaise: expiryCut,
            isRenewal: true,
        });
    }
    return null;
}
async function loadInvoice(kind, id, userId, systemRole) {
    if (!id || id.length > 80)
        return null;
    const isAdmin = systemRole === "ADMIN";
    if (kind === "payment")
        return loadPayment(id, userId, isAdmin);
    if (kind === "wallet")
        return loadWallet(id, userId, isAdmin);
    if (kind === "credit-note" || kind === "tax-invoice")
        return loadPersistedInvoice(id, userId, isAdmin);
    if (kind === "shop")
        return loadShop(id, userId, isAdmin);
    if (kind === "payout")
        return loadPayout(id, userId, isAdmin);
    return null;
}
//# sourceMappingURL=invoices.js.map