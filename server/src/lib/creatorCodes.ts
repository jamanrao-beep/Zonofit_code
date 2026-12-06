import crypto from "crypto";
import prisma from "./prisma";
import { createError } from "../middleware/errorHandler";
import { quotedFreeMonth } from "./referralRewards";

const MIN_CHARGE_PAISE = 100;

export type CreatorSnapshot = {
  codeId: string;
  code: string;
  creatorName: string;
  discountPercent: number;
  commissionPercent: number;
  billPaise: number;
  discountPaise: number;
  payablePaise: number;
  commissionPaise: number;
};

type CreatorRow = {
  id: string;
  code: string;
  creatorName: string;
  city: string;
  discountPercent: unknown;
  commissionPercent: unknown;
  isActive: unknown;
};

/** Whole numbers from MySQL integers, bigints, and decimal strings. Anything else is NaN. */
export function asCount(value: unknown): number {
  if (typeof value === "bigint") return Number(value);
  if (typeof value === "number" && Number.isFinite(value)) return Math.trunc(value);
  if (typeof value === "string" && /^-?\d+$/.test(value.trim())) return Number(value.trim());
  if (value && typeof value === "object") {
    const record = value as { toString?: () => string };
    const text = typeof record.toString === "function" ? record.toString() : "";
    if (/^-?\d+(\.0+)?$/.test(text)) return Number(text);
  }
  return Number.NaN;
}

function isActiveFlag(value: unknown): boolean {
  return value === true || value === 1 || value === 1n;
}

/** AMAN10 and AMAN10% are the same code. */
export function normalizeCreatorCode(raw: string): string {
  const compact = raw.trim().toUpperCase().replace(/\s+/g, "").replace(/[^A-Z0-9%]/g, "");
  if (!compact || compact === "%") return "";
  const withPercent = compact.endsWith("%") ? compact : `${compact}%`;
  return withPercent.slice(0, 32);
}

export function creatorCodeAliases(raw: string): string[] {
  const normalized = normalizeCreatorCode(raw);
  if (!normalized) return [];
  const without = normalized.endsWith("%") ? normalized.slice(0, -1) : normalized;
  return without && without !== normalized ? [normalized, without] : [normalized];
}

export function defaultCreatorCode(name: string, discountPercent = 10): string {
  const token = name.trim().split(/\s+/)[0] ?? "";
  const letters = token.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const pct = Number.isInteger(discountPercent) && discountPercent >= 0 && discountPercent <= 100
    ? discountPercent
    : 10;
  return `${(letters || "CREATOR").slice(0, 20)}${pct}%`;
}

export function parseCreatorPercent(
  value: unknown,
  fallback: number,
  label: string,
  max = 100
): number {
  if (value === undefined || value === null || value === "") return fallback;
  const num = typeof value === "number" ? value : Number(String(value).trim());
  if (!Number.isFinite(num) || !Number.isInteger(num) || num < 0 || num > max) {
    throw createError(`${label} must be a whole number between 0 and ${max}.`, 400, "ValidationError");
  }
  return num;
}

export function percentOfPaise(paise: number, percent: number): number {
  if (!Number.isInteger(paise) || paise < 0) return 0;
  if (!Number.isInteger(percent) || percent < 0 || percent > 100) return 0;
  return Math.floor((paise * percent) / 100);
}

/**
 * Commission is recorded only when the stored percents match the stored paise
 * and the member actually paid something at or under the discounted bill.
 */
export function creatorLedgerAmounts(input: {
  billPaise: unknown;
  discountPaise: unknown;
  commissionPaise: unknown;
  discountPercent: unknown;
  commissionPercent: unknown;
  chargedPaise: unknown;
}): { billPaise: number; discountPaise: number; commissionPaise: number; chargedPaise: number } | null {
  const billPaise = asCount(input.billPaise);
  const discountPaise = asCount(input.discountPaise);
  const commissionPaise = asCount(input.commissionPaise);
  const discountPercent = asCount(input.discountPercent);
  const commissionPercent = asCount(input.commissionPercent);
  const chargedPaise = asCount(input.chargedPaise);
  const numbers = [billPaise, discountPaise, commissionPaise, discountPercent, commissionPercent, chargedPaise];
  if (!numbers.every((n) => Number.isInteger(n))) return null;
  if (billPaise <= 0 || chargedPaise <= 0) return null;
  if (discountPercent < 0 || discountPercent > 100 || commissionPercent < 0 || commissionPercent > 100) return null;
  if (discountPaise !== percentOfPaise(billPaise, discountPercent)) return null;
  if (commissionPaise !== percentOfPaise(billPaise, commissionPercent)) return null;
  if (chargedPaise > billPaise - discountPaise) return null;
  return { billPaise, discountPaise, commissionPaise, chargedPaise };
}

async function findCreatorRow(raw: string): Promise<CreatorRow | null> {
  const aliases = creatorCodeAliases(raw);
  if (aliases.length === 0) return null;
  const preferred = aliases[0];
  const alternate = aliases[1] ?? aliases[0];
  const rows = await prisma.$queryRaw<CreatorRow[]>`
    SELECT id, code, creatorName, city, discountPercent, commissionPercent, isActive
    FROM creator_codes
    WHERE code = ${preferred} OR code = ${alternate}
    ORDER BY CASE WHEN code = ${preferred} THEN 0 ELSE 1 END
    LIMIT 1
  `;
  return rows[0] ?? null;
}

function snapshotFromRow(row: CreatorRow, billPaise: number): CreatorSnapshot {
  const discountPercent = asCount(row.discountPercent);
  const commissionPercent = asCount(row.commissionPercent);
  if (!Number.isInteger(billPaise) || billPaise <= 0) {
    throw createError("This membership has no bill to discount.", 400, "CreatorCodeInvalid");
  }
  if (!Number.isInteger(discountPercent) || discountPercent < 0 || discountPercent > 100) {
    throw createError("That creator code is not active.", 400, "CreatorCodeInvalid");
  }
  if (!Number.isInteger(commissionPercent) || commissionPercent < 0 || commissionPercent > 100) {
    throw createError("That creator code is not active.", 400, "CreatorCodeInvalid");
  }
  const discountPaise = percentOfPaise(billPaise, discountPercent);
  const payablePaise = billPaise - discountPaise;
  if (payablePaise < MIN_CHARGE_PAISE) {
    throw createError(
      "This code makes the payment smaller than ₹1. Remove it and pay the full membership.",
      400,
      "CreatorCodeTooSmall"
    );
  }
  return {
    codeId: row.id,
    code: row.code,
    creatorName: row.creatorName,
    discountPercent,
    commissionPercent,
    billPaise,
    discountPaise,
    payablePaise,
    commissionPaise: percentOfPaise(billPaise, commissionPercent),
  };
}

/** Quotes a membership bill with an optional creator code, then applies any free month. */
export async function priceMembershipWithCreator(input: {
  userId: string;
  billPaise: number;
  creatorCode?: string | null;
}): Promise<{
  creator: CreatorSnapshot | null;
  payablePaise: number;
  waiverPaise: number;
  chargePaise: number;
  freeMonthId: string | null;
}> {
  const typed = (input.creatorCode ?? "").trim();
  if (!typed) {
    const offer = await quotedFreeMonth(input.userId, input.billPaise);
    return { creator: null, payablePaise: input.billPaise, ...offer };
  }
  const row = await findCreatorRow(typed);
  if (!row) {
    throw createError("Check the creator code and try again.", 400, "CreatorCodeInvalid");
  }
  if (!isActiveFlag(row.isActive)) {
    throw createError("That creator code is not active.", 400, "CreatorCodeInvalid");
  }
  const creator = snapshotFromRow(row, input.billPaise);
  const offer = await quotedFreeMonth(input.userId, creator.payablePaise);
  if (offer.chargePaise > 0 && offer.chargePaise < MIN_CHARGE_PAISE) {
    throw createError(
      "This code makes the payment smaller than ₹1. Remove it and pay the full membership.",
      400,
      "CreatorCodeTooSmall"
    );
  }
  return { creator, payablePaise: creator.payablePaise, ...offer };
}

type SqlClient = {
  $executeRaw: typeof prisma.$executeRaw;
};

/** One earned row per Pine Labs order. A repeat fulfillment does not add a second commission. */
export async function recordCreatorEarning(
  db: SqlClient,
  input: {
    codeId: string;
    userId: string;
    gatewayOrderId: string;
    billPaise: number;
    discountPaise: number;
    chargedPaise: number;
    commissionPaise: number;
  }
): Promise<void> {
  await db.$executeRaw`
    INSERT INTO creator_code_uses
      (id, codeId, userId, gatewayOrderId, billPaise, discountPaise, chargedPaise, commissionPaise, status)
    VALUES
      (
        ${crypto.randomUUID()},
        ${input.codeId},
        ${input.userId},
        ${input.gatewayOrderId},
        ${input.billPaise},
        ${input.discountPaise},
        ${input.chargedPaise},
        ${input.commissionPaise},
        'EARNED'
      )
    ON DUPLICATE KEY UPDATE status = 'EARNED'
  `;
}

export async function createCreatorCode(input: {
  name: string;
  code?: string | null;
  city?: string | null;
  discountPercent?: unknown;
  commissionPercent?: unknown;
}) {
  const creatorName = input.name.trim().slice(0, 80);
  if (!creatorName) throw createError("A creator name is required.", 400, "ValidationError");
  const city = (input.city?.trim() || "Udaipur").slice(0, 80);
  const discountPercent = parseCreatorPercent(input.discountPercent, 10, "Member discount %", 95);
  const commissionPercent = parseCreatorPercent(input.commissionPercent, 5, "Creator commission %", 100);
  const code = normalizeCreatorCode(
    input.code?.trim() ? input.code : defaultCreatorCode(creatorName, discountPercent)
  );
  if (!code) throw createError("Enter a creator code.", 400, "ValidationError");
  const existing = await findCreatorRow(code);
  if (existing) throw createError("That creator code already exists.", 409, "CreatorCodeTaken");
  const id = crypto.randomUUID();
  try {
    await prisma.$executeRaw`
      INSERT INTO creator_codes
        (id, code, creatorName, city, discountPercent, commissionPercent, isActive, createdAt, updatedAt)
      VALUES
        (${id}, ${code}, ${creatorName}, ${city}, ${discountPercent}, ${commissionPercent}, 1, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3))
    `;
  } catch (err) {
    if (/duplicate/i.test(String((err as { message?: string })?.message ?? ""))) {
      throw createError("That creator code already exists.", 409, "CreatorCodeTaken");
    }
    throw err;
  }
  return { id, code, creatorName, city, discountPercent, commissionPercent, isActive: true };
}

export async function setCreatorActive(id: string, isActive: boolean): Promise<void> {
  const updated = await prisma.$executeRaw`
    UPDATE creator_codes
    SET isActive = ${isActive ? 1 : 0}, updatedAt = CURRENT_TIMESTAMP(3)
    WHERE id = ${id}
  `;
  if (asCount(updated) < 1) throw createError("Creator code not found.", 404, "NotFound");
}

export async function updateCreatorCode(
  id: string,
  input: {
    name?: string | null;
    code?: string | null;
    city?: string | null;
    discountPercent?: unknown;
    commissionPercent?: unknown;
    isActive?: unknown;
  }
) {
  const rows = await prisma.$queryRaw<CreatorRow[]>`
    SELECT id, code, creatorName, city, discountPercent, commissionPercent, isActive
    FROM creator_codes
    WHERE id = ${id}
    LIMIT 1
  `;
  const existing = rows[0];
  if (!existing) throw createError("Creator code not found.", 404, "NotFound");

  const nextName = input.name !== undefined ? String(input.name ?? "").trim().slice(0, 80) : existing.creatorName;
  if (!nextName) throw createError("A creator name is required.", 400, "ValidationError");
  const nextCity = input.city !== undefined ? (String(input.city ?? "").trim() || "Udaipur").slice(0, 80) : existing.city;
  const currentDiscount = Math.max(0, Math.min(95, asCount(existing.discountPercent) || 0));
  const currentCommission = Math.max(0, Math.min(100, asCount(existing.commissionPercent) || 0));
  const nextDiscount = input.discountPercent !== undefined
    ? parseCreatorPercent(input.discountPercent, currentDiscount, "Member discount %", 95)
    : currentDiscount;
  const nextCommission = input.commissionPercent !== undefined
    ? parseCreatorPercent(input.commissionPercent, currentCommission, "Creator commission %", 100)
    : currentCommission;
  const nextIsActive = typeof input.isActive === "boolean" ? input.isActive : isActiveFlag(existing.isActive);

  let nextCode = existing.code;
  if (input.code !== undefined) {
    const trimmed = String(input.code ?? "").trim();
    const candidate = normalizeCreatorCode(trimmed || defaultCreatorCode(nextName, nextDiscount));
    if (!candidate) throw createError("Enter a creator code.", 400, "ValidationError");
    const conflict = await findCreatorRow(candidate);
    if (conflict && conflict.id !== existing.id) {
      throw createError("That creator code already exists.", 409, "CreatorCodeTaken");
    }
    nextCode = candidate;
  }

  try {
    await prisma.$executeRaw`
      UPDATE creator_codes
      SET creatorName = ${nextName},
          code = ${nextCode},
          city = ${nextCity},
          discountPercent = ${nextDiscount},
          commissionPercent = ${nextCommission},
          isActive = ${nextIsActive ? 1 : 0},
          updatedAt = CURRENT_TIMESTAMP(3)
      WHERE id = ${id}
    `;
  } catch (err) {
    if (/duplicate/i.test(String((err as { message?: string })?.message ?? ""))) {
      throw createError("That creator code already exists.", 409, "CreatorCodeTaken");
    }
    throw err;
  }

  return {
    id: existing.id,
    code: nextCode,
    creatorName: nextName,
    city: nextCity,
    discountPercent: nextDiscount,
    commissionPercent: nextCommission,
    isActive: nextIsActive,
  };
}

function earnedAtIso(value: unknown): string {
  const date = value instanceof Date ? value : new Date(String(value ?? ""));
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

type UseRow = {
  id: string;
  codeId: string;
  billPaise: unknown;
  discountPaise: unknown;
  chargedPaise: unknown;
  commissionPaise: unknown;
  status: string;
  createdAt: Date;
  memberName: string | null;
  memberPhone: string | null;
};

/** Admin ledger. Older marketing-coupon counters are listed beside a creator and are not added into commission. */
export async function listCreatorsForAdmin() {
  const codes = await prisma.$queryRaw<CreatorRow[]>`
    SELECT id, code, creatorName, city, discountPercent, commissionPercent, isActive
    FROM creator_codes
    ORDER BY createdAt DESC
  `;
  const uses = await prisma.$queryRaw<UseRow[]>`
    SELECT u.id, u.codeId, u.billPaise, u.discountPaise, u.chargedPaise, u.commissionPaise,
           u.status, u.createdAt, users.name AS memberName, users.phone AS memberPhone
    FROM creator_code_uses u
    LEFT JOIN users ON users.id = u.userId
    ORDER BY u.createdAt DESC
  `;
  const coupons = await prisma.$queryRaw<Array<{ code: string; usageCount: unknown }>>`
    SELECT code, usageCount FROM marketing_coupons
  `.catch(() => []);

  const legacyByKey = new Map<string, number>();
  for (const coupon of coupons) {
    const key = normalizeCreatorCode(coupon.code).replace(/%$/, "");
    if (!key) continue;
    legacyByKey.set(key, (legacyByKey.get(key) ?? 0) + Math.max(0, asCount(coupon.usageCount) || 0));
  }

  return codes.map((code) => {
    const earned = uses.filter((row) => row.codeId === code.id && row.status === "EARNED");
    const sum = (pick: (row: UseRow) => unknown) => earned.reduce((total, row) => total + (asCount(pick(row)) || 0), 0);
    const legacyUses = legacyByKey.get(normalizeCreatorCode(code.code).replace(/%$/, "")) ?? 0;
    return {
      id: code.id,
      code: code.code,
      creatorName: code.creatorName,
      city: code.city,
      discountPercent: asCount(code.discountPercent),
      commissionPercent: asCount(code.commissionPercent),
      isActive: isActiveFlag(code.isActive),
      paidUses: earned.length,
      billPaise: sum((row) => row.billPaise),
      discountPaise: sum((row) => row.discountPaise),
      chargedPaise: sum((row) => row.chargedPaise),
      commissionPaise: sum((row) => row.commissionPaise),
      legacyUses,
      legacyNote:
        legacyUses > 0
          ? `${legacyUses} older coupon use${legacyUses === 1 ? "" : "s"} were counted before bills were saved. Those are not included in the commission total.`
          : null,
      uses: earned.map((row) => ({
        id: row.id,
        memberName: row.memberName || "Member",
        memberPhone: row.memberPhone || "",
        createdAt: earnedAtIso(row.createdAt),
        billPaise: asCount(row.billPaise) || 0,
        discountPaise: asCount(row.discountPaise) || 0,
        chargedPaise: asCount(row.chargedPaise) || 0,
        commissionPaise: asCount(row.commissionPaise) || 0,
        status: row.status,
      })),
    };
  });
}
