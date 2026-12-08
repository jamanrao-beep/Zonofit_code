"use strict";
/**
 * Inclusive GST in integer paise.
 *
 * A shown price is the final amount. Tax is backed out of it.
 * taxable = round(gross × 10000 / (10000 + rate basis points)), half up.
 * tax = gross − taxable. CGST and SGST split that tax; an odd paisa goes to CGST.
 * Do not round 2.5% twice — that drops a paisa (₹80 becomes ₹3.80 of tax instead of ₹3.81).
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.FITNESS_MEMBERSHIP_SAC = exports.INDEPENDENT_FEE_GST_PERCENT = exports.MEMBERSHIP_GST_PERCENT = void 0;
exports.assertPaise = assertPaise;
exports.percentToBasisPoints = percentToBasisPoints;
exports.extractInclusiveGst = extractInclusiveGst;
exports.applyInclusiveDiscount = applyInclusiveDiscount;
exports.validateGstin = validateGstin;
exports.percentOfPaise = percentOfPaise;
exports.caGst5Breakdown = caGst5Breakdown;
exports.paiseToInrWords = paiseToInrWords;
const RATE_SCALE = 10000n;
const MAX_PAISE = 100_000_000_00;
exports.MEMBERSHIP_GST_PERCENT = 5;
exports.INDEPENDENT_FEE_GST_PERCENT = 18;
exports.FITNESS_MEMBERSHIP_SAC = "999723";
function assertPaise(value, label = "Amount") {
    if (!Number.isInteger(value) || value < 0 || value > MAX_PAISE) {
        throw new Error(`${label} must be a whole number of paise.`);
    }
    return value;
}
/** 5 → 500, 18 → 1800, 2.5 → 250. Rejects anything finer than 0.01%. */
function percentToBasisPoints(ratePercent) {
    if (!Number.isFinite(ratePercent) || ratePercent < 0 || ratePercent > 100) {
        throw new Error("GST rate must be between 0 and 100 percent.");
    }
    const scaled = ratePercent * 100;
    const bps = Math.round(scaled);
    if (Math.abs(scaled - bps) > 1e-8) {
        throw new Error("GST rate must be in steps of 0.01 percent.");
    }
    return bps;
}
function divRoundHalfUp(numerator, denominator) {
    if (denominator <= 0n)
        throw new Error("Invalid GST rate.");
    return (2n * numerator + denominator) / (2n * denominator);
}
function extractInclusiveGst(grossPaise, ratePercent, intraState = true, oddPaisaTo = "CGST") {
    const gross = assertPaise(grossPaise);
    const rateBps = percentToBasisPoints(ratePercent);
    const taxable = Number(divRoundHalfUp(BigInt(gross) * RATE_SCALE, RATE_SCALE + BigInt(rateBps)));
    const tax = gross - taxable;
    if (taxable < 0 || tax < 0 || taxable + tax !== gross) {
        throw new Error("GST split does not add back to the price.");
    }
    if (!intraState) {
        return {
            grossPaise: gross,
            taxablePaise: taxable,
            taxPaise: tax,
            cgstPaise: 0,
            sgstPaise: 0,
            igstPaise: tax,
            ratePercent,
            rateBps,
            intraState: false,
        };
    }
    const lowerHalf = Math.floor(tax / 2);
    const higherHalf = tax - lowerHalf;
    const cgstPaise = oddPaisaTo === "SGST" ? lowerHalf : higherHalf;
    const sgstPaise = oddPaisaTo === "SGST" ? higherHalf : lowerHalf;
    return {
        grossPaise: gross,
        taxablePaise: taxable,
        taxPaise: tax,
        cgstPaise,
        sgstPaise,
        igstPaise: 0,
        ratePercent,
        rateBps,
        intraState: true,
    };
}
/** Case 2: Discount applies to the tax-inclusive list price first, rounded half-up. */
function applyInclusiveDiscount(listPaise, discountPercent) {
    const list = assertPaise(listPaise, "List price");
    const discountBps = percentToBasisPoints(discountPercent);
    const discountPaise = Number(divRoundHalfUp(BigInt(list) * BigInt(discountBps), RATE_SCALE));
    return {
        listPaise: list,
        discountPaise,
        netPaise: Math.max(0, list - discountPaise),
    };
}
const GSTIN_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
/** Case 10B: Validate 15-character Indian GSTIN format and mod-36 check digit. */
function validateGstin(raw) {
    const gstin = raw.trim().toUpperCase();
    if (!GSTIN_REGEX.test(gstin))
        return false;
    let sum = 0;
    for (let i = 0; i < 14; i += 1) {
        const val = GSTIN_ALPHABET.indexOf(gstin[i]);
        if (val < 0)
            return false;
        const factor = i % 2 === 0 ? 1 : 2;
        const product = val * factor;
        sum += Math.floor(product / 36) + (product % 36);
    }
    const check = (36 - (sum % 36)) % 36;
    return GSTIN_ALPHABET[check] === gstin[14];
}
/** Whole-percent cut of an inclusive rupee amount. 20% of ₹1,000 is ₹200. */
function percentOfPaise(grossPaise, percent) {
    const gross = assertPaise(grossPaise);
    if (!Number.isInteger(percent) || percent < 0 || percent > 100) {
        throw new Error("Percent must be a whole number from 0 to 100.");
    }
    return Number(divRoundHalfUp(BigInt(gross) * BigInt(percent), 100n));
}
/**
 * ZonoFit CA Bill Build Sheet (7 Dec 2026) GST formula:
 * Always CGST (2.5%) + SGST (2.5%), no IGST for now.
 * taxable = round(paid / 1.05, 2)
 * gst = paid - taxable
 * cgst = round(gst / 2, 2)
 * sgst = gst - cgst
 */
function caGst5Breakdown(paidPaise) {
    return extractInclusiveGst(paidPaise, exports.MEMBERSHIP_GST_PERCENT, true, "CGST");
}
const ONES = [
    "",
    "One",
    "Two",
    "Three",
    "Four",
    "Five",
    "Six",
    "Seven",
    "Eight",
    "Nine",
    "Ten",
    "Eleven",
    "Twelve",
    "Thirteen",
    "Fourteen",
    "Fifteen",
    "Sixteen",
    "Seventeen",
    "Eighteen",
    "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
function twoDigitsToWords(n) {
    if (n === 0)
        return "";
    if (n < 20)
        return ONES[n];
    const t = Math.floor(n / 10);
    const o = n % 10;
    return o > 0 ? `${TENS[t]} ${ONES[o]}` : TENS[t];
}
function integerToIndianWords(num) {
    if (num === 0)
        return "Zero";
    let n = Math.floor(num);
    const parts = [];
    const crore = Math.floor(n / 10_000_000);
    n %= 10_000_000;
    if (crore > 0)
        parts.push(`${integerToIndianWords(crore)} Crore`);
    const lakh = Math.floor(n / 100_000);
    n %= 100_000;
    if (lakh > 0)
        parts.push(`${twoDigitsToWords(lakh)} Lakh`);
    const thousand = Math.floor(n / 1000);
    n %= 1000;
    if (thousand > 0)
        parts.push(`${twoDigitsToWords(thousand)} Thousand`);
    const hundred = Math.floor(n / 100);
    n %= 100;
    if (hundred > 0)
        parts.push(`${ONES[hundred]} Hundred`);
    if (n > 0)
        parts.push(twoDigitsToWords(n));
    return parts.join(" ");
}
function paiseToInrWords(paise) {
    const safe = assertPaise(paise, "Amount");
    const rupees = Math.floor(safe / 100);
    const remPaise = safe % 100;
    const rupeeWords = `Rupees ${integerToIndianWords(rupees)}`;
    if (remPaise === 0) {
        return `${rupeeWords} Only`;
    }
    return `${rupeeWords} and ${twoDigitsToWords(remPaise)} Paise Only`;
}
//# sourceMappingURL=gst.js.map