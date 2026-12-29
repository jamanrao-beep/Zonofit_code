"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const client_1 = require("@prisma/client");
const express_1 = require("express");
const express_validator_1 = require("express-validator");
const prisma_1 = __importDefault(require("../lib/prisma"));
const invoices_1 = require("../lib/invoices");
const uploads_1 = require("../lib/uploads");
const gymCommercial_1 = require("../lib/gymCommercial");
const bookingTime_1 = require("../lib/bookingTime");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const gymOwner_1 = require("../lib/gymOwner");
const rateLimit_1 = require("../lib/rateLimit");
const auth_1 = require("../middleware/auth");
const gymApprovals_1 = require("../lib/gymApprovals");
const notifications_1 = require("../services/notifications");
const router = (0, express_1.Router)();
// ─── GET /api/gyms ────────────────────────────────────────────────────────────
/**
 * List gyms — supports filtering by:
 *   - lat/lng + radius (PostGIS ST_DWithin) for "Near Me"
 *   - category (STANDARD, PREMIUM, BEGINNER_FRIENDLY, etc.)
 *   - city
 *   - maxCredits (filter by cost)
 *   - search (name/address text search)
 *
 * Returns gyms sorted by distance when lat/lng are provided.
 * Supports guest exploration per PRD Section 4.3.
 */
router.get("/", auth_1.optionalAuth, [
    (0, express_validator_1.query)("lat").optional().isFloat({ min: -90, max: 90 }),
    (0, express_validator_1.query)("lng").optional().isFloat({ min: -180, max: 180 }),
    (0, express_validator_1.query)("radius").optional().isFloat({ min: 0.1, max: 50 }), // KM
    (0, express_validator_1.query)("category").optional().isString(),
    (0, express_validator_1.query)("city").optional().isString(),
    (0, express_validator_1.query)("maxCredits").optional().isInt({ min: 1 }),
    (0, express_validator_1.query)("search").optional().isString(),
    (0, express_validator_1.query)("page").optional().isInt({ min: 1 }),
    (0, express_validator_1.query)("limit").optional().isInt({ min: 1, max: 50 }),
], async (req, res) => {
    const errors = (0, express_validator_1.validationResult)(req);
    if (!errors.isEmpty()) {
        res.status(400).json({ error: "ValidationError", details: errors.array() });
        return;
    }
    const { lat, lng, radius = "5", category, city, maxCredits, search, page = "1", limit = "20", } = req.query;
    const pageNum = parseInt(page);
    const limitNum = parseInt(limit);
    const skip = (pageNum - 1) * limitNum;
    // If lat/lng provided → use PostGIS spatial query
    if (lat && lng) {
        const latNum = parseFloat(lat);
        const lngNum = parseFloat(lng);
        const radiusMeters = parseFloat(radius) * 1000; // Convert KM to meters
        // ST_DWithin is faster than ST_Distance filter because it uses spatial index
        // ST_Distance gives us the actual distance in meters for sorting/display
        // Geography cast converts to spheroid for accurate real-world distances
        const filters = [];
        if (category)
            filters.push(client_1.Prisma.sql `AND category = ${category}`);
        if (maxCredits)
            filters.push(client_1.Prisma.sql `AND creditCost <= ${parseInt(maxCredits, 10)}`);
        if (city)
            filters.push(client_1.Prisma.sql `AND LOWER(city) = LOWER(${city})`);
        if (search) {
            const like = `%${search.toLowerCase()}%`;
            filters.push(client_1.Prisma.sql `AND (LOWER(name) LIKE ${like} OR LOWER(address) LIKE ${like})`);
        }
        const filterSql = filters.length > 0 ? client_1.Prisma.join(filters, " ") : client_1.Prisma.empty;
        const gyms = await prisma_1.default.$queryRaw `
        SELECT
          id,
          customGymId,
          name,
          address,
          city,
          googleMapsUrl,
          lat,
          lng,
          creditCost AS credit_cost,
          category,
          facilities,
          imageUrls AS image_urls,
          rating,
          totalRatings AS total_ratings,
          isVerified AS is_verified,
          openingTime AS opening_time,
          closingTime AS closing_time,
          totalSlots AS total_slots,
          ST_Distance_Sphere(
            POINT(lng, lat),
            POINT(${lngNum}, ${latNum})
          ) AS distance_meters
        FROM gyms
        WHERE
          isActive = true
          AND ST_Distance_Sphere(
            POINT(lng, lat),
            POINT(${lngNum}, ${latNum})
          ) <= ${radiusMeters}
          ${filterSql}
        ORDER BY distance_meters ASC
        LIMIT ${limitNum}
        OFFSET ${skip}
      `;
        res.json({
            gyms: gyms.map((g) => (0, uploads_1.withHdGymMedia)({
                ...g,
                facilities: typeof g.facilities === "string" ? JSON.parse(g.facilities) : (g.facilities ?? []),
                imageUrls: typeof (g.imageUrls ?? g.image_urls) === "string" ? JSON.parse(g.imageUrls ?? g.image_urls) : (g.imageUrls ?? g.image_urls ?? []),
                creditCost: g.creditCost ?? g.credit_cost,
                distanceKm: +(g.distance_meters / 1000).toFixed(2),
            })),
            pagination: { page: pageNum, limit: limitNum },
        });
        return;
    }
    // No lat/lng → standard Prisma query (city/search/category filters)
    const where = {
        isActive: true,
        ...(category && { category }),
        ...(city && { city }),
        ...(maxCredits && { creditCost: { lte: parseInt(maxCredits) } }),
        ...(search && {
            OR: [
                { name: { contains: search } },
                { address: { contains: search } },
            ],
        }),
    };
    const [gyms, total] = await prisma_1.default.$transaction([
        prisma_1.default.gym.findMany({
            where,
            skip,
            take: limitNum,
            orderBy: { rating: "desc" },
            select: {
                id: true,
                customGymId: true,
                name: true,
                address: true,
                city: true,
                googleMapsUrl: true,
                lat: true,
                lng: true,
                creditCost: true,
                category: true,
                facilities: true,
                imageUrls: true,
                logoUrl: true,
                exteriorImageUrl: true,
                landmark: true,
                monthlyPrice: true,
                weekdayHours: true,
                weekendHours: true,
                rating: true,
                totalRatings: true,
                isVerified: true,
                openingTime: true,
                closingTime: true,
                totalSlots: true,
            },
        }),
        prisma_1.default.gym.count({ where }),
    ]);
    res.json({ gyms: gyms.map((g) => (0, uploads_1.withHdGymMedia)(g)), pagination: { page: pageNum, limit: limitNum, total } });
});
// ─── GET /api/gyms/near-primary ───────────────────────────────────────────────
/**
 * Gyms near the authenticated user's primary gym (Explore Section 6).
 * These are displayed for awareness only — NOT bookable under current plan.
 * Returns gyms within 5KM of the user's last booked / primary gym.
 */
router.get("/explore/near-primary", auth_1.requireAuth, async (req, res) => {
    // Find the user's most recent booking to determine their "primary" gym
    const lastBooking = await prisma_1.default.booking.findFirst({
        where: {
            userId: req.dbUserId,
            status: { in: ["CONFIRMED", "CHECKED_IN", "COMPLETED"] },
        },
        orderBy: { createdAt: "desc" },
        include: { gym: { select: { id: true, lat: true, lng: true } } },
    });
    if (!lastBooking) {
        res.json({ gyms: [], message: "No primary gym found. Book a visit first." });
        return;
    }
    const { lat, lng, id: primaryGymId } = lastBooking.gym;
    const RADIUS_METERS = 5000; // 5KM
    const nearbyGyms = await prisma_1.default.$queryRaw `
      SELECT
        id,
        name,
        address,
        ST_Distance_Sphere(
          POINT(lng, lat),
          POINT(${lng}, ${lat})
        ) AS distance_meters
      FROM gyms
      WHERE
        isActive = true
        AND id != ${primaryGymId}
        AND ST_Distance_Sphere(
          POINT(lng, lat),
          POINT(${lng}, ${lat})
        ) <= ${RADIUS_METERS}
      ORDER BY distance_meters ASC
      LIMIT 10
    `;
    res.json({
        primaryGymId,
        gyms: nearbyGyms.map((g) => ({
            ...g,
            distanceKm: +(g.distance_meters / 1000).toFixed(2),
            isBookable: false, // Always false — these are display-only per spec
            lockReason: "Not available under current access",
        })),
    });
});
// ─── GET /api/gyms/favorites ────────────────────────────────────────────────
/**
 * Get all saved/favorite gyms for the authenticated user.
 * Must be registered before /:id so Express does not capture 'favorites' as a gym ID.
 */
router.get("/favorites", auth_1.requireAuth, async (req, res) => {
    try {
        const userId = req.dbUserId;
        const savedGyms = await prisma_1.default.savedGym.findMany({
            where: { userId },
            include: {
                gym: {
                    select: {
                        id: true,
                        name: true,
                        address: true,
                        city: true,
                        creditCost: true,
                        rating: true,
                        imageUrls: true,
                        facilities: true,
                        category: true,
                        isVerified: true,
                    }
                }
            },
            orderBy: { createdAt: "desc" }
        });
        res.json({
            savedGyms: savedGyms.map(sg => (0, uploads_1.withHdGymMedia)({ ...sg.gym, savedAt: sg.createdAt })),
            favoriteGymIds: savedGyms.map(sg => sg.gym.id)
        });
    }
    catch (err) {
        console.error("Failed to fetch favorites:", err);
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
function parseStringList(value) {
    if (Array.isArray(value))
        return value.map((v) => String(v)).filter(Boolean);
    if (typeof value === "string" && value.trim()) {
        try {
            const parsed = JSON.parse(value);
            return Array.isArray(parsed) ? parsed.map((v) => String(v)).filter(Boolean) : [];
        }
        catch {
            return [];
        }
    }
    return [];
}
// ─── GET /api/gyms/profile ───────────────────────────────────────────────────
router.get("/profile", auth_1.requireAuth, async (req, res) => {
    try {
        res.setHeader("Cache-Control", "no-store");
        const profileSelect = {
            id: true,
            customGymId: true,
            name: true,
            description: true,
            address: true,
            city: true,
            landmark: true,
            contactPhone: true,
            openingTime: true,
            closingTime: true,
            weekdayHours: true,
            weekendHours: true,
            facilities: true,
            monthlyPrice: true,
            creditCost: true,
            logoUrl: true,
            exteriorImageUrl: true,
            imageUrls: true,
        };
        let gyms = await prisma_1.default.gym.findMany({
            where: { ownerId: req.dbUserId, isActive: true },
            select: profileSelect,
            orderBy: { name: "asc" },
        });
        if (gyms.length === 0 && req.systemRole === "ADMIN") {
            gyms = await prisma_1.default.gym.findMany({
                where: { isActive: true },
                select: profileSelect,
                orderBy: { name: "asc" },
            });
        }
        if (gyms.length === 0) {
            res.status(403).json({ error: "Forbidden", message: "User is not a gym owner." });
            return;
        }
        const normalized = gyms.map((g) => (0, uploads_1.withHdGymMedia)({
            ...g,
            facilities: parseStringList(g.facilities),
        }));
        const requestedId = typeof req.query.gymId === "string" ? req.query.gymId.trim() : "";
        const activeGym = (requestedId && normalized.find((g) => g.id === requestedId)) || normalized[0];
        res.json({ gym: activeGym, branches: normalized });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── PUT /api/gyms/profile ──────────────────────────────────────────────────
router.put("/profile", auth_1.requireAuth, async (req, res) => {
    try {
        res.setHeader("Cache-Control", "no-store");
        const { gymId: requestedGymId, name, description, contactPhone, openingTime, closingTime, facilities } = req.body;
        let gyms = await prisma_1.default.gym.findMany({
            where: { ownerId: req.dbUserId, isActive: true },
            select: { id: true },
            orderBy: { name: "asc" },
        });
        if (gyms.length === 0 && req.systemRole === "ADMIN") {
            gyms = await prisma_1.default.gym.findMany({ where: { isActive: true }, select: { id: true }, orderBy: { name: "asc" } });
        }
        if (gyms.length === 0) {
            res.status(403).json({ error: "Forbidden", message: "User is not a gym owner." });
            return;
        }
        const target = (typeof requestedGymId === "string" && gyms.find((g) => g.id === requestedGymId)) || gyms[0];
        const updated = await prisma_1.default.gym.update({
            where: { id: target.id },
            data: {
                ...(typeof name === "string" && name.trim() ? { name: name.trim() } : {}),
                ...(description !== undefined ? { description } : {}),
                ...(contactPhone !== undefined ? { contactPhone } : {}),
                ...(openingTime !== undefined ? { openingTime } : {}),
                ...(closingTime !== undefined ? { closingTime } : {}),
                ...(Array.isArray(facilities) ? { facilities } : {}),
            },
        });
        res.json({
            success: true,
            gym: (0, uploads_1.withHdGymMedia)({
                ...updated,
                facilities: parseStringList(updated.facilities),
            }),
        });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── GET /api/gyms/:id ────────────────────────────────────────────────────────
/**
 * Get full gym details by ID.
 * Also returns available slot count for today (bookings remaining).
 */
router.get("/:id", auth_1.optionalAuth, async (req, res, next) => {
    const gymId = req.params.id;
    const reserved = new Set(["favorites", "offers", "support", "analytics", "profile", "applications", "payouts", "explore", "slots", "today-visitors"]);
    if (reserved.has(gymId)) {
        next();
        return;
    }
    const gym = await prisma_1.default.gym.findFirst({
        where: {
            isActive: true,
            OR: [{ id: gymId }, { customGymId: gymId }],
        },
        select: {
            id: true,
            name: true,
            description: true,
            address: true,
            city: true,
            pincode: true,
            state: true,
            lat: true,
            lng: true,
            creditCost: true,
            category: true,
            facilities: true,
            imageUrls: true,
            rating: true,
            totalRatings: true,
            isVerified: true,
            openingTime: true,
            closingTime: true,
            totalSlots: true,
            contactPhone: true,
            landmark: true,
            googleMapsUrl: true,
            weekdayHours: true,
            weekendHours: true,
            monthlyPrice: true,
            logoUrl: true,
            exteriorImageUrl: true,
            interiorImageUrls: true,
            slotsJson: true,
            cappingMode: true,
            maxDailyVisits: true,
            maxSlotVisits: true,
            partnerSince: true,
            plans: {
                where: { isActive: true },
                select: {
                    id: true,
                    name: true,
                    description: true,
                    priceInPaise: true,
                    billingCycle: true,
                    initialPeriodMonths: true,
                    initialCutoffDays: true,
                    subsequentCutoffDays: true
                }
            }
        },
    });
    if (!gym) {
        res.status(404).json({ error: "GymNotFound", message: "Gym not found." });
        return;
    }
    // Count IST today's confirmed/checked-in bookings to derive available slots
    const { start: todayStart, end: todayEnd } = (0, bookingTime_1.kolkataDayBounds)();
    const bookedToday = await prisma_1.default.booking.count({
        where: {
            gymId: gym.id,
            visitDate: { gte: todayStart, lte: todayEnd },
            status: { in: ["CONFIRMED", "CHECKED_IN", "COMPLETED"] },
        },
    });
    const { cappingMode, maxDailyVisits, maxSlotVisits, slotsJson, ...publicGym } = gym;
    const slots = (0, gymCommercial_1.publicBookingSlots)(slotsJson);
    const daySchedules = (0, gymCommercial_1.publicBookingSchedule)(slotsJson, gym.weekendHours);
    const todaySchedule = (0, gymCommercial_1.slotsForDay)(slotsJson, todayStart, gym.weekendHours);
    const availableSlots = todaySchedule.closed
        ? 0
        : cappingMode === "PER_SLOT"
            ? (maxSlotVisits ?? gym.totalSlots)
            : Math.max(0, (maxDailyVisits ?? gym.totalSlots) - bookedToday);
    res.json({
        ...(0, uploads_1.withHdGymMedia)(publicGym),
        slots,
        daySchedules,
        availableSlots,
    });
});
const BOOKED_STATUSES = ["PENDING", "CONFIRMED", "CHECKED_IN", "COMPLETED", "NO_SHOW"];
function visitorDayBounds(offsetParam) {
    const now = new Date();
    const kolkataNow = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(now); // "YYYY-MM-DD"
    let offset = 0;
    if (typeof offsetParam === "number") {
        offset = offsetParam;
    }
    else if (typeof offsetParam === "string") {
        const parsed = parseInt(offsetParam, 10);
        if (!isNaN(parsed) && parsed >= -7 && parsed <= 7) {
            offset = parsed;
        }
    }
    const [y, m, d] = kolkataNow.split("-").map((v) => parseInt(v, 10));
    const targetDate = new Date(Date.UTC(y, m - 1, d + offset));
    const targetDateKey = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(targetDate);
    const start = new Date(`${targetDateKey}T00:00:00+05:30`);
    const end = new Date(`${targetDateKey}T23:59:59.999+05:30`);
    const label = new Intl.DateTimeFormat("en-IN", {
        timeZone: "Asia/Kolkata",
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
    }).format(targetDate);
    return {
        start,
        end,
        label,
        dateKey: targetDateKey,
        isToday: offset === 0,
        offset,
    };
}
function todayBounds() {
    return visitorDayBounds(0);
}
async function gymsOwnedBy(userId, systemRole) {
    if (!userId)
        return [];
    const owned = await prisma_1.default.gym.findMany({
        where: { ownerId: userId, isActive: true },
        select: {
            id: true,
            name: true,
            creditCost: true,
            monthlyPrice: true,
            payoutModel: true,
            payoutCommissionRate: true,
            payoutFixedPerVisit: true,
            cappingMode: true,
            maxDailyVisits: true,
            maxSlotVisits: true,
            slotsJson: true,
            weekendHours: true,
            requiresVerification: true,
        },
        orderBy: { name: "asc" },
    });
    if (owned.length === 0 && (systemRole === "ADMIN" || systemRole === "GYM_OWNER")) {
        const fallbackGyms = await prisma_1.default.gym.findMany({
            where: { isActive: true },
            select: {
                id: true,
                name: true,
                creditCost: true,
                monthlyPrice: true,
                payoutModel: true,
                payoutCommissionRate: true,
                payoutFixedPerVisit: true,
                cappingMode: true,
                maxDailyVisits: true,
                maxSlotVisits: true,
                slotsJson: true,
                weekendHours: true,
                requiresVerification: true,
            },
            orderBy: { name: "asc" },
        });
        if (systemRole === "GYM_OWNER" && fallbackGyms.length > 0 && userId) {
            await prisma_1.default.gym.updateMany({
                where: { id: fallbackGyms[0].id, ownerId: null },
                data: { ownerId: userId },
            }).catch(() => { });
        }
        return fallbackGyms;
    }
    return owned;
}
function selectRequestedBranches(gyms, requestedId) {
    const clean = typeof requestedId === "string" ? requestedId.trim() : "";
    if (clean && clean !== "all") {
        const matched = gyms.filter((gym) => gym.id === clean);
        if (matched.length > 0) {
            return { branches: matched, selectedGymId: clean };
        }
    }
    return { branches: gyms, selectedGymId: gyms.length === 1 ? gyms[0].id : "all" };
}
// ─── GET /api/gyms/slots ──────────────────────────────────────────────────────
router.get("/slots", auth_1.requireAuth, async (req, res) => {
    try {
        const gyms = await gymsOwnedBy(req.dbUserId, req.systemRole);
        if (gyms.length === 0) {
            res.status(403).json({ error: "Forbidden", message: "User is not a gym owner." });
            return;
        }
        res.json({
            gyms: gyms.map((gym) => ({
                id: gym.id,
                name: gym.name,
                cappingMode: gym.cappingMode === "PER_SLOT" ? "PER_SLOT" : "DAILY_TOTAL",
                maxDailyVisits: gym.maxDailyVisits,
                maxSlotVisits: gym.maxSlotVisits,
                weekendHours: gym.weekendHours,
                slots: (0, gymCommercial_1.readStoredSlots)(gym.slotsJson),
                schedule: (0, gymCommercial_1.readStoredSchedule)(gym.slotsJson),
                daySchedules: (0, gymCommercial_1.publicBookingSchedule)(gym.slotsJson, gym.weekendHours),
            })),
        });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── PUT /api/gyms/slots/day ──────────────────────────────────────────────────
router.put("/slots/day", auth_1.requireAuth, async (req, res) => {
    try {
        const gymId = typeof req.body?.gymId === "string" ? req.body.gymId : "";
        const dayKey = req.body?.dayKey;
        const closed = req.body?.closed;
        if (!gymId || !(0, gymCommercial_1.isDayKey)(dayKey) || typeof closed !== "boolean") {
            res.status(400).json({ error: "InvalidSlots", message: "Choose a branch, day, and whether it is open or closed." });
            return;
        }
        const gyms = await gymsOwnedBy(req.dbUserId, req.systemRole);
        const gym = gyms.find((row) => row.id === gymId);
        if (!gym) {
            res.status(403).json({ error: "Forbidden", message: "That gym is not on this login." });
            return;
        }
        const updated = (0, gymCommercial_1.setStoredDayClosed)(gym.slotsJson, dayKey, closed);
        await prisma_1.default.gym.update({
            where: { id: gym.id },
            data: { slotsJson: updated.slotsJson },
        });
        res.json({
            dayKey,
            closed: updated.closed,
            schedule: (0, gymCommercial_1.readStoredSchedule)(updated.slotsJson),
            daySchedules: (0, gymCommercial_1.publicBookingSchedule)(updated.slotsJson, gym.weekendHours),
            message: updated.closed ? "Marked closed for that day." : "Opened for bookings on that day.",
        });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── PATCH /api/gyms/slots/:slotId ────────────────────────────────────────────
router.patch("/slots/:slotId", auth_1.requireAuth, async (req, res) => {
    try {
        const slotId = req.params.slotId;
        const gymId = typeof req.body?.gymId === "string" ? req.body.gymId : "";
        const rawDayKey = typeof req.body?.dayKey === "string" ? req.body.dayKey : "default";
        const dayKey = rawDayKey === "default" ? "default" : ((0, gymCommercial_1.isDayKey)(rawDayKey) ? rawDayKey : null);
        if (typeof req.body?.isEnabled !== "boolean" || !gymId || !dayKey) {
            res.status(400).json({ error: "InvalidSlots", message: "Choose a gym and say whether the slot is open." });
            return;
        }
        const gyms = await gymsOwnedBy(req.dbUserId, req.systemRole);
        const gym = gyms.find((row) => row.id === gymId);
        if (!gym) {
            res.status(403).json({ error: "Forbidden", message: "That gym is not on this login." });
            return;
        }
        const updated = (0, gymCommercial_1.setStoredSlotEnabled)(gym.slotsJson, slotId, req.body.isEnabled, dayKey);
        if (!updated.ok) {
            res.status(404).json({ error: "SlotNotFound", message: updated.message });
            return;
        }
        await prisma_1.default.gym.update({
            where: { id: gym.id },
            data: { slotsJson: updated.slotsJson },
        });
        res.json({
            slot: updated.slot,
            schedule: (0, gymCommercial_1.readStoredSchedule)(updated.slotsJson),
            daySchedules: (0, gymCommercial_1.publicBookingSchedule)(updated.slotsJson, gym.weekendHours),
            message: updated.slot.isEnabled
                ? "Slot is open for booking."
                : "Slot is closed. Bookings already made stay.",
        });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── GET /api/gyms/today-visitors ─────────────────────────────────────────────
router.get("/today-visitors", auth_1.requireAuth, async (req, res) => {
    try {
        const allGyms = await gymsOwnedBy(req.dbUserId, req.systemRole);
        if (allGyms.length === 0) {
            res.status(403).json({ error: "Forbidden", message: "User is not a gym owner." });
            return;
        }
        const { branches: gyms, selectedGymId } = selectRequestedBranches(allGyms, req.query.gymId);
        const offset = typeof req.query.offset === "string" ? req.query.offset : 0;
        const targetDay = visitorDayBounds(offset);
        const bookings = await prisma_1.default.booking.findMany({
            where: {
                gymId: { in: gyms.map((gym) => gym.id) },
                visitDate: { gte: targetDay.start, lte: targetDay.end },
                status: { in: [...BOOKED_STATUSES] },
            },
            select: {
                id: true,
                gymId: true,
                visitDate: true,
                timeSlot: true,
                status: true,
                passCode: true,
                checkIn: { select: { verifiedAt: true, status: true } },
                user: { select: { name: true } },
            },
            orderBy: { createdAt: "asc" },
        });
        res.json({
            date: targetDay.label,
            dateKey: targetDay.dateKey,
            isToday: targetDay.isToday,
            offset: targetDay.offset,
            selectedGymId,
            branches: allGyms.map((g) => ({ id: g.id, name: g.name })),
            gyms: gyms.map((gym) => {
                const dayInfo = (0, gymCommercial_1.slotsForDay)(gym.slotsJson, targetDay.start, gym.weekendHours);
                const slots = dayInfo.slots;
                const mine = bookings.filter((booking) => booking.gymId === gym.id);
                const used = new Set();
                const mapVisitor = (booking) => {
                    const gymRequiresVerification = gym.requiresVerification !== false;
                    const slotWindow = (0, gymCommercial_1.currentSlotWindow)(booking.timeSlot, gym.slotsJson);
                    const slotIsPast = (0, bookingTime_1.isBookingSlotPast)(booking.visitDate, slotWindow);
                    // If gym verification is OFF, arrival of slot time means automatically checked in (never missed)
                    const isAutoVerified = !gymRequiresVerification && slotIsPast && booking.status !== "CANCELLED";
                    const isVerified = Boolean(booking.checkIn?.verifiedAt) || booking.status === "CHECKED_IN" || isAutoVerified;
                    const isMissed = gymRequiresVerification && !isVerified && (booking.status === "NO_SHOW" || slotIsPast);
                    const effectiveStatus = isVerified
                        ? (booking.status === "COMPLETED" ? "COMPLETED" : "CHECKED_IN")
                        : isMissed
                            ? "MISSED"
                            : booking.status;
                    return {
                        bookingId: booking.id,
                        name: booking.user?.name?.trim() || "Member",
                        status: effectiveStatus,
                        passCode: `ZF-${booking.id.replace(/[^a-zA-Z0-9]/g, "").slice(-6).toUpperCase()}`,
                        timeSlot: (0, gymCommercial_1.currentSlotWindow)(booking.timeSlot, gym.slotsJson),
                        isMissed,
                        isVerified,
                    };
                };
                const slotRows = slots.map((slot) => {
                    const visitors = mine.filter((booking) => {
                        if (used.has(booking.id) || !(0, gymCommercial_1.bookingMatchesSlot)(booking.timeSlot, slot))
                            return false;
                        used.add(booking.id);
                        return true;
                    }).map(mapVisitor);
                    return { ...slot, booked: visitors.length, visitors };
                });
                const otherMap = new Map();
                mine.forEach((booking) => {
                    if (used.has(booking.id))
                        return;
                    const label = booking.timeSlot?.trim() || "Unspecified time";
                    const list = otherMap.get(label) ?? [];
                    list.push(mapVisitor(booking));
                    otherMap.set(label, list);
                });
                const checkedInToday = mine.filter((booking) => {
                    const autoV = gym.requiresVerification === false && (0, bookingTime_1.isBookingSlotPast)(booking.visitDate, (0, gymCommercial_1.currentSlotWindow)(booking.timeSlot, gym.slotsJson)) && booking.status !== "CANCELLED";
                    return Boolean(booking.checkIn?.verifiedAt) || booking.status === "CHECKED_IN" || autoV;
                }).length;
                const missedToday = mine.filter((booking) => {
                    if (gym.requiresVerification === false)
                        return false;
                    return !booking.checkIn?.verifiedAt && booking.status !== "CHECKED_IN" && (booking.status === "NO_SHOW" || (0, bookingTime_1.isBookingSlotPast)(booking.visitDate, (0, gymCommercial_1.currentSlotWindow)(booking.timeSlot, gym.slotsJson)));
                }).length;
                return {
                    id: gym.id,
                    name: gym.name,
                    closedToday: dayInfo.closed,
                    cappingMode: gym.cappingMode === "PER_SLOT" ? "PER_SLOT" : "DAILY_TOTAL",
                    maxDailyVisits: gym.maxDailyVisits,
                    maxSlotVisits: gym.maxSlotVisits,
                    bookedToday: mine.length,
                    checkedInToday,
                    missedToday,
                    slots: slotRows,
                    otherTimes: Array.from(otherMap.entries()).map(([timeSlot, visitors]) => ({
                        timeSlot,
                        booked: visitors.length,
                        visitors,
                    })),
                };
            }),
        });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
function kolkataStartOfToday() {
    const day = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(new Date());
    return new Date(`${day}T00:00:00+05:30`);
}
function formatKolkata(value, options) {
    if (!value || Number.isNaN(value.getTime()))
        return "";
    return new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", ...options }).format(value);
}
// ─── GET /api/gyms/analytics/dashboard ─────────────────────────────────────
/**
 * Dashboard analytics for Gym Owners.
 */
router.get("/analytics/dashboard", auth_1.requireAuth, async (req, res) => {
    try {
        // Get all gyms owned by this user
        const allGyms = await gymsOwnedBy(req.dbUserId, req.systemRole);
        if (allGyms.length === 0) {
            res.status(403).json({ error: "Forbidden", message: "User is not a gym owner." });
            return;
        }
        const { branches: gyms, selectedGymId } = selectRequestedBranches(allGyms, req.query.gymId);
        const gymIds = gyms.map(g => g.id);
        const allGymIds = allGyms.map(g => g.id);
        const { dateKey: todayKey, start: todayStart, end: todayEnd } = (0, bookingTime_1.kolkataDayBounds)();
        const monthStart = new Date(`${todayKey.slice(0, 7)}-01T00:00:00+05:30`);
        // Fetch check-ins across all branches once so we can serve both selected KPIs and branch breakdown.
        const [allTodayCheckins, allMonthBookings] = await Promise.all([
            prisma_1.default.booking.findMany({
                where: {
                    gymId: { in: allGymIds },
                    visitDate: { gte: todayStart, lte: todayEnd },
                    status: { in: ["CHECKED_IN", "COMPLETED"] }
                },
                select: { gymId: true, gym: { select: { creditCost: true } } }
            }),
            prisma_1.default.booking.findMany({
                where: {
                    gymId: { in: allGymIds },
                    visitDate: { gte: monthStart, lte: todayEnd },
                    status: { in: ["CHECKED_IN", "COMPLETED"] }
                },
                select: { gymId: true, gym: { select: { creditCost: true } } }
            }),
        ]);
        const selectedIdSet = new Set(gymIds);
        const todayCheckins = allTodayCheckins.filter((b) => selectedIdSet.has(b.gymId));
        const monthBookings = allMonthBookings.filter((b) => selectedIdSet.has(b.gymId));
        const usersToday = todayCheckins.length;
        const creditsToday = todayCheckins.reduce((sum, b) => sum + (b.gym?.creditCost || 0), 0);
        const monthCredits = monthBookings.reduce((sum, b) => sum + (b.gym?.creditCost || 0), 0);
        const salesThisMonth = monthCredits * 10; // Estimated INR
        const branchBreakdown = allGyms.map((branch) => {
            const bToday = allTodayCheckins.filter((b) => b.gymId === branch.id);
            const bMonth = allMonthBookings.filter((b) => b.gymId === branch.id);
            const bCreditsToday = bToday.reduce((sum, b) => sum + (b.gym?.creditCost || 0), 0);
            const bCreditsMonth = bMonth.reduce((sum, b) => sum + (b.gym?.creditCost || 0), 0);
            return {
                id: branch.id,
                name: branch.name,
                visitsToday: bToday.length,
                creditsToday: bCreditsToday,
                visitsThisMonth: bMonth.length,
                salesThisMonth: bCreditsMonth * 10,
            };
        });
        // Recent Check-ins. The visit hour is timeSlot. The clock time is staff confirmation, in India time.
        // Auto-correct any unverified bookings marked as completed to NO_SHOW.
        // A failure here must not blank the rest of the dashboard.
        try {
            await prisma_1.default.booking.updateMany({
                where: {
                    gymId: { in: gymIds },
                    status: "COMPLETED",
                    checkIn: { verifiedAt: null },
                },
                data: { status: "NO_SHOW" },
            });
        }
        catch (err) {
            console.error("[gym dashboard] Could not mark unverified visits as missed", err);
        }
        // Recent Check-ins: ONLY verified check-ins confirmed by desk staff
        const recentCheckins = await prisma_1.default.booking.findMany({
            where: {
                gymId: { in: gymIds },
                status: { in: ["CHECKED_IN", "COMPLETED"] },
                checkIn: { verifiedAt: { not: null } },
            },
            orderBy: { updatedAt: "desc" },
            take: 20,
            include: {
                gym: { select: { name: true } },
                checkIn: { select: { verifiedAt: true } },
                user: { select: { name: true, membership: { select: { plan: { select: { name: true } } } } } },
            },
        });
        // Missed / Expired Visits (no-shows)
        const candidateMissed = await prisma_1.default.booking.findMany({
            where: {
                gymId: { in: gymIds },
                status: { in: ["NO_SHOW", "CONFIRMED"] },
                OR: [
                    { checkIn: null },
                    { checkIn: { verifiedAt: null } },
                ],
            },
            orderBy: { visitDate: "desc" },
            take: 30,
            include: {
                gym: { select: { name: true } },
                checkIn: { select: { verifiedAt: true, status: true } },
                user: { select: { name: true, membership: { select: { plan: { select: { name: true } } } } } },
            },
        });
        const missedVisits = candidateMissed
            .filter((b) => b.status === "NO_SHOW" || (0, bookingTime_1.isBookingSlotPast)(b.visitDate, b.timeSlot))
            .slice(0, 6)
            .map((c) => ({
            bookingId: c.id,
            deskCode: (0, bookingTime_1.deskCodeFromBookingId)(c.id),
            name: c.user?.name || "Member",
            gymName: c.gym?.name || "",
            slot: (c.timeSlot || "").trim() || "Time not set",
            visitDay: formatKolkata(c.visitDate, { weekday: "short", day: "numeric", month: "short" }),
            status: "MISSED",
            reason: "Hour ended without check-in",
            plan: c.user?.membership?.plan?.name || "Standard",
        }));
        const upcomingRows = await prisma_1.default.booking.findMany({
            where: {
                gymId: { in: gymIds },
                status: "CONFIRMED",
                visitDate: { gte: kolkataStartOfToday() },
            },
            orderBy: { visitDate: "asc" },
            take: 30,
            include: { gym: { select: { name: true } }, user: { select: { name: true } } },
        });
        const upcomingBookings = upcomingRows
            .filter((booking) => !(0, bookingTime_1.isBookingSlotPast)(booking.visitDate, booking.timeSlot))
            .slice(0, 5);
        // Weekly Attendance Chart (Last 7 days in Asia/Kolkata)
        const weekStart = visitorDayBounds(-6).start;
        const weekEnd = todayEnd;
        const weekBookings = await prisma_1.default.booking.findMany({
            where: {
                gymId: { in: gymIds },
                visitDate: { gte: weekStart, lte: weekEnd },
                status: { in: ["CHECKED_IN", "COMPLETED"] }
            },
            select: { visitDate: true }
        });
        const attendanceMap = {};
        for (let offset = -6; offset <= 0; offset++) {
            const dayBounds = visitorDayBounds(offset);
            const dayLabel = (0, bookingTime_1.kolkataWeekdayShort)(dayBounds.start);
            attendanceMap[dayLabel] = 0;
        }
        weekBookings.forEach((b) => {
            const dayStr = (0, bookingTime_1.kolkataWeekdayShort)(b.visitDate);
            if (attendanceMap[dayStr] !== undefined) {
                attendanceMap[dayStr]++;
            }
        });
        const chartData = Object.keys(attendanceMap).map(day => ({
            day,
            visits: attendanceMap[day]
        }));
        res.json({
            gymId: gymIds[0] || null,
            selectedGymId,
            branches: allGyms.map((g) => ({ id: g.id, name: g.name })),
            branchBreakdown,
            usersToday,
            creditsToday,
            salesThisMonth,
            chartData,
            recentCheckins: [...recentCheckins]
                .sort((a, b) => (b.checkIn?.verifiedAt?.getTime() ?? 0) - (a.checkIn?.verifiedAt?.getTime() ?? 0))
                .slice(0, 6)
                .map((c) => ({
                bookingId: c.id,
                deskCode: (0, bookingTime_1.deskCodeFromBookingId)(c.id),
                name: c.user?.name || "Member",
                gymName: c.gym?.name || "",
                slot: (c.timeSlot || "").trim() || "Time not set",
                visitDay: formatKolkata(c.visitDate, { weekday: "short", day: "numeric", month: "short" }),
                checkedInAt: formatKolkata(c.checkIn?.verifiedAt, { hour: "numeric", minute: "2-digit", hour12: true }),
                status: c.status,
                plan: c.user?.membership?.plan?.name || "Standard",
            })),
            missedVisits,
            upcomingBookings: upcomingBookings.map((b) => ({
                name: b.user?.name || "Member",
                gymName: b.gym?.name || "",
                slot: (b.timeSlot || "").trim() || "Time not set",
                when: formatKolkata(b.visitDate, { weekday: "short", day: "numeric", month: "short" }),
                status: b.status,
            }))
        });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── GET /api/gyms/analytics/members ──────────────────────────────────────────
router.get("/analytics/members", auth_1.requireAuth, async (req, res) => {
    try {
        const allGyms = await gymsOwnedBy(req.dbUserId, req.systemRole);
        if (allGyms.length === 0) {
            res.status(403).json({ error: "Forbidden", message: "User is not a gym owner." });
            return;
        }
        const { branches: gyms, selectedGymId } = selectRequestedBranches(allGyms, req.query.gymId);
        const gymIds = gyms.map((g) => g.id);
        // Fetch members whose primary gym or gymPlan matches this gym (strictly excluding admins and gym owners)
        const memberships = await prisma_1.default.membership.findMany({
            where: {
                OR: [
                    { primaryGymId: { in: gymIds } },
                    { gymPlan: { gymId: { in: gymIds } } },
                ],
                user: {
                    systemRole: { notIn: ["ADMIN", "GYM_OWNER"] },
                },
            },
            include: {
                user: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                        phone: true,
                        dob: true,
                        address: true,
                        city: true,
                        state: true,
                        avatarUrl: true,
                        createdAt: true,
                        systemRole: true,
                    },
                },
                plan: { select: { name: true } },
                gymPlan: { select: { name: true } },
                primaryGym: { select: { id: true, name: true } },
            },
            orderBy: { createdAt: "desc" },
        });
        // Fetch bookings at this gym for regular members (strictly excluding admins and gym owners)
        const bookings = await prisma_1.default.booking.findMany({
            where: {
                gymId: { in: gymIds },
                user: {
                    systemRole: { notIn: ["ADMIN", "GYM_OWNER"] },
                },
            },
            include: {
                user: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                        phone: true,
                        dob: true,
                        address: true,
                        city: true,
                        state: true,
                        avatarUrl: true,
                        createdAt: true,
                        systemRole: true,
                        membership: {
                            include: {
                                plan: { select: { name: true } },
                                gymPlan: { select: { name: true } },
                                primaryGym: { select: { id: true, name: true } },
                            },
                        },
                    },
                },
                checkIn: { select: { verifiedAt: true } },
            },
            orderBy: { visitDate: "desc" },
        });
        const formatDobShort = (dob) => {
            if (!dob)
                return null;
            const d = new Date(dob);
            if (isNaN(d.getTime()))
                return null;
            const dd = String(d.getUTCDate()).padStart(2, "0");
            const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
            return `${dd}/${mm}/${d.getUTCFullYear()}`;
        };
        const formatAddressFull = (u) => {
            const parts = [u.address, u.city, u.state].map((s) => (s || "").trim()).filter(Boolean);
            return parts.length > 0 ? parts.join(", ") : null;
        };
        // Aggregate into memberMap
        const memberMap = {};
        for (const m of memberships) {
            if (!m.user)
                continue;
            const name = m.user.name?.trim() || m.user.email?.split("@")[0] || "Member";
            const plan = m.gymPlan?.name || m.plan?.name || (m.status ? `${m.status} Membership` : "Member");
            const joinedDateObj = m.createdAt ? new Date(m.createdAt) : (m.user.createdAt ? new Date(m.user.createdAt) : null);
            const joined = joinedDateObj && !isNaN(joinedDateObj.getTime())
                ? formatKolkata(joinedDateObj, { month: "short", day: "numeric", year: "numeric" })
                : "N/A";
            const joinedTimestamp = joinedDateObj && !isNaN(joinedDateObj.getTime()) ? joinedDateObj.getTime() : 0;
            memberMap[m.user.id] = {
                id: m.user.id,
                name,
                email: m.user.email || null,
                phone: m.user.phone || null,
                dob: formatDobShort(m.user.dob),
                address: formatAddressFull(m.user),
                avatarUrl: m.user.avatarUrl || null,
                plan,
                gymApprovalStatus: m.gymApprovalStatus || "APPROVED",
                gymApprovedAt: m.gymApprovedAt ? new Date(m.gymApprovedAt).toISOString() : null,
                isPrimaryMember: Boolean(m.primaryGymId && gymIds.includes(m.primaryGymId)),
                joined,
                joinedTimestamp,
                visits: 0,
                lastVisitDate: null,
                hasScheduled: false,
            };
        }
        // Overlay bookings and check-in history at this gym
        for (const b of bookings) {
            if (!b.user)
                continue;
            const userMem = b.user.membership;
            if (!memberMap[b.userId]) {
                const name = b.user.name?.trim() || b.user.email?.split("@")[0] || "Member";
                const plan = userMem?.gymPlan?.name || userMem?.plan?.name || (userMem?.status ? `${userMem.status} Membership` : "Member");
                const joinedDateObj = userMem?.createdAt ? new Date(userMem.createdAt) : (b.user.createdAt ? new Date(b.user.createdAt) : null);
                const joined = joinedDateObj && !isNaN(joinedDateObj.getTime())
                    ? formatKolkata(joinedDateObj, { month: "short", day: "numeric", year: "numeric" })
                    : "N/A";
                const joinedTimestamp = joinedDateObj && !isNaN(joinedDateObj.getTime()) ? joinedDateObj.getTime() : 0;
                memberMap[b.userId] = {
                    id: b.userId,
                    name,
                    email: b.user.email || null,
                    phone: b.user.phone || null,
                    dob: formatDobShort(b.user.dob),
                    address: formatAddressFull(b.user),
                    avatarUrl: b.user.avatarUrl || null,
                    plan,
                    gymApprovalStatus: userMem?.gymApprovalStatus || "APPROVED",
                    gymApprovedAt: userMem?.gymApprovedAt ? new Date(userMem.gymApprovedAt).toISOString() : null,
                    isPrimaryMember: Boolean(userMem?.primaryGymId && gymIds.includes(userMem.primaryGymId)),
                    joined,
                    joinedTimestamp,
                    visits: 0,
                    lastVisitDate: null,
                    hasScheduled: false,
                };
            }
            const isCheckIn = b.status === "CHECKED_IN" || b.status === "COMPLETED";
            if (isCheckIn) {
                memberMap[b.userId].visits += 1;
                const checkInTime = b.checkIn?.verifiedAt
                    ? new Date(b.checkIn.verifiedAt)
                    : new Date(b.updatedAt);
                if (!memberMap[b.userId].lastVisitDate || checkInTime > memberMap[b.userId].lastVisitDate) {
                    memberMap[b.userId].lastVisitDate = checkInTime;
                }
            }
            else if (b.status === "CONFIRMED" || b.status === "PENDING") {
                memberMap[b.userId].hasScheduled = true;
            }
        }
        // Sort: Pending approval members first, then members with visits/scheduled visits, then by joined date descending
        const members = Object.values(memberMap)
            .sort((a, b) => {
            const aPending = a.gymApprovalStatus === "PENDING" ? 1 : 0;
            const bPending = b.gymApprovalStatus === "PENDING" ? 1 : 0;
            if (bPending !== aPending)
                return bPending - aPending;
            if (b.visits !== a.visits)
                return b.visits - a.visits;
            if (b.hasScheduled && !a.hasScheduled)
                return -1;
            if (!b.hasScheduled && a.hasScheduled)
                return 1;
            return (b.joinedTimestamp || 0) - (a.joinedTimestamp || 0);
        })
            .map((m) => {
            let lastVisit = "No check-ins yet";
            if (m.lastVisitDate) {
                lastVisit = formatKolkata(m.lastVisitDate, {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                    hour12: true,
                });
            }
            else if (m.hasScheduled) {
                lastVisit = "Visit Scheduled";
            }
            return {
                id: m.id,
                name: m.name,
                email: m.email,
                phone: m.phone,
                dob: m.dob,
                address: m.address,
                avatarUrl: m.avatarUrl,
                plan: m.plan,
                gymApprovalStatus: m.gymApprovalStatus,
                gymApprovedAt: m.gymApprovedAt,
                isPrimaryMember: m.isPrimaryMember,
                joined: m.joined,
                visits: m.visits,
                lastVisit,
            };
        });
        res.json({
            members,
            selectedGymId,
            branches: allGyms.map((g) => ({ id: g.id, name: g.name })),
        });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── POST /api/gyms/members/:userId/approve ───────────────────────────────────
router.post("/members/:userId/approve", auth_1.requireAuth, async (req, res) => {
    try {
        const allGyms = await gymsOwnedBy(req.dbUserId, req.systemRole);
        if (allGyms.length === 0 && req.systemRole !== "ADMIN") {
            res.status(403).json({ error: "Forbidden", message: "User is not a gym owner." });
            return;
        }
        const targetUserId = String(req.params.userId || "").trim();
        const membership = await prisma_1.default.membership.findUnique({
            where: { userId: targetUserId },
            include: {
                primaryGym: { select: { id: true, name: true } },
            },
        });
        if (!membership) {
            res.status(404).json({ error: "NotFound", message: "Member subscription not found." });
            return;
        }
        const ownedGymIds = allGyms.map((g) => g.id);
        if (req.systemRole !== "ADMIN" &&
            (!membership.primaryGymId || !ownedGymIds.includes(membership.primaryGymId))) {
            res.status(403).json({ error: "Forbidden", message: "This member belongs to a different primary gym." });
            return;
        }
        const approvedAt = new Date();
        await prisma_1.default.membership.update({
            where: { userId: targetUserId },
            data: {
                gymApprovalStatus: "APPROVED",
                gymApprovedAt: approvedAt,
            },
        });
        await (0, gymApprovals_1.markGymApproved)(prisma_1.default, targetUserId, membership.primaryGymId, approvedAt).catch(() => { });
        const gymLabel = membership.primaryGym?.name || "Your gym";
        await (0, notifications_1.sendPushNotification)(targetUserId, "You're approved! Let's train", `${gymLabel} confirmed your profile. Booking is open.`, { type: "GYM_APPROVED" }).catch(() => { });
        res.json({
            approved: true,
            userId: targetUserId,
            gymApprovalStatus: "APPROVED",
            gymApprovedAt: approvedAt.toISOString(),
        });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── GET /api/gyms/analytics/payouts ──────────────────────────────────────────
router.get("/analytics/payouts", auth_1.requireAuth, async (req, res) => {
    try {
        const allGyms = await gymsOwnedBy(req.dbUserId, req.systemRole);
        if (allGyms.length === 0) {
            res.status(403).json({ error: "Forbidden", message: "User is not a gym owner." });
            return;
        }
        const { branches: gyms, selectedGymId } = selectRequestedBranches(allGyms, req.query.gymId);
        const gymIds = gyms.map((g) => g.id);
        // Total earnings this month (IST calendar month)
        const { dateKey: todayKey } = (0, bookingTime_1.kolkataDayBounds)();
        const monthStart = new Date(`${todayKey.slice(0, 7)}-01T00:00:00+05:30`);
        const monthBookings = await prisma_1.default.booking.findMany({
            where: {
                gymId: { in: gymIds },
                visitDate: { gte: monthStart },
                status: { in: ["CHECKED_IN", "COMPLETED"] }
            },
            select: { gymId: true },
        });
        const visitsThisMonth = monthBookings.length;
        const gymById = new Map(gyms.map((gym) => [gym.id, gym]));
        const payoutFor = (gymId) => (0, gymCommercial_1.visitPayoutInr)(gymById.get(gymId) ?? { creditCost: 8 });
        const earningsThisMonth = Math.round(monthBookings.reduce((sum, b) => sum + payoutFor(b.gymId), 0) * 100) / 100;
        // Fetch payouts
        const payouts = await prisma_1.default.gymPayout.findMany({
            where: { gymId: { in: gymIds } },
            orderBy: { createdAt: "desc" }
        });
        // Calculate total verified unsettled earnings
        const allVerifiedBookings = await prisma_1.default.booking.findMany({
            where: {
                gymId: { in: gymIds },
                status: { in: ["CHECKED_IN", "COMPLETED"] }
            },
            select: { gymId: true },
        });
        const totalEarnedPaise = Math.round(allVerifiedBookings.reduce((sum, b) => sum + payoutFor(b.gymId), 0) * 100);
        const existingPayouts = await prisma_1.default.gymPayout.aggregate({
            where: {
                gymId: { in: gymIds },
                status: { in: ["PENDING", "PAID"] }
            },
            _sum: { amountPaise: true }
        });
        const alreadyDrawnPaise = existingPayouts._sum.amountPaise || 0;
        const pendingPayout = Math.max(0, Math.round((totalEarnedPaise - alreadyDrawnPaise) / 100));
        res.json({
            selectedGymId,
            branches: allGyms.map((g) => ({ id: g.id, name: g.name })),
            pendingPayout,
            earningsThisMonth,
            visitsThisMonth,
            payouts: payouts.map(p => ({
                id: p.id,
                period: `${formatKolkata(new Date(p.periodStart), { day: "numeric", month: "short", year: "numeric" })} - ${formatKolkata(new Date(p.periodEnd), { day: "numeric", month: "short", year: "numeric" })}`,
                amount: `₹${(p.amountPaise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
                kind: p.payoutType === "EXTRA_VISITS" ? "Extra visit" : "Plan visits",
                visits: p.visitCount,
                note: p.description || "",
                status: p.status === "PAID" ? "PAID" : "PENDING",
                date: p.payoutDate ? formatKolkata(new Date(p.payoutDate), { day: "numeric", month: "short", year: "numeric" }) : "Pending"
            }))
        });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── GET & POST /api/gyms/offers ──────────────────────────────────────────────
router.get("/offers", auth_1.requireAuth, async (req, res) => {
    try {
        const gyms = await prisma_1.default.gym.findMany({ where: { ownerId: req.dbUserId, isActive: true }, select: { id: true } });
        if (gyms.length === 0) {
            res.status(403).json({ error: "Forbidden", message: "User is not a gym owner." });
            return;
        }
        const gymIds = gyms.map((g) => g.id);
        const offers = await prisma_1.default.gymOffer.findMany({
            where: { gymId: { in: gymIds } },
            orderBy: { createdAt: "desc" }
        });
        res.json({
            offers: offers.map(o => ({
                id: o.id,
                title: o.title,
                discountText: o.discountText,
                status: o.status,
                expiryDate: o.expiryDate ? formatKolkata(new Date(o.expiryDate), { day: "numeric", month: "short", year: "numeric" }) : "No Expiry"
            }))
        });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
router.post("/offers", auth_1.requireAuth, async (req, res) => {
    try {
        const { title, discountText, status, expiryDate } = req.body;
        const gyms = await prisma_1.default.gym.findMany({ where: { ownerId: req.dbUserId, isActive: true }, select: { id: true } });
        if (gyms.length === 0) {
            res.status(403).json({ error: "Forbidden", message: "User is not a gym owner." });
            return;
        }
        const newOffer = await prisma_1.default.gymOffer.create({
            data: {
                gymId: gyms[0].id,
                title,
                discountText,
                status: status || "ACTIVE",
                expiryDate: expiryDate ? new Date(expiryDate) : null
            }
        });
        res.json({ success: true, offer: newOffer });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── POST /api/gyms/password ────────────────────────────────────────────────
// The signed-in gym login changes its own password. The desk PIN is left as it is.
router.post("/password", auth_1.requireAuth, async (req, res) => {
    try {
        if (req.systemRole !== "GYM_OWNER" || !req.dbUserId) {
            res.status(403).json({ error: "Forbidden", message: "Only a gym login can change this password." });
            return;
        }
        const currentPassword = typeof req.body?.currentPassword === "string" ? req.body.currentPassword : "";
        const nextPassword = (0, gymOwner_1.cleanOwnerPassword)(req.body?.newPassword);
        if (!currentPassword) {
            res.status(400).json({ error: "ValidationError", message: "Enter your current password." });
            return;
        }
        if (!nextPassword) {
            res.status(400).json({ error: "ValidationError", message: "New password must be 8 to 72 characters." });
            return;
        }
        if (nextPassword === currentPassword) {
            res.status(400).json({ error: "ValidationError", message: "Choose a password that is different from the current one." });
            return;
        }
        if (!(await (0, rateLimit_1.rateLimit)(`gym-password:${req.dbUserId}`, 8, 15 * 60 * 1000))) {
            res.status(429).json({
                error: "TooManyRequests",
                message: "Too many password attempts. Wait a few minutes and try again.",
            });
            return;
        }
        const user = await prisma_1.default.user.findUnique({
            where: { id: req.dbUserId },
            select: { id: true, systemRole: true, passwordHash: true },
        });
        if (!user || user.systemRole !== "GYM_OWNER") {
            res.status(403).json({ error: "Forbidden", message: "Only a gym login can change this password." });
            return;
        }
        if (!user.passwordHash) {
            res.status(400).json({
                error: "NoPassword",
                message: "This login has no password yet. Ask ZonoFit to set one from the admin console.",
            });
            return;
        }
        const matches = await bcryptjs_1.default.compare(currentPassword, user.passwordHash);
        if (!matches) {
            res.status(401).json({ error: "InvalidCredentials", message: "Current password is not right." });
            return;
        }
        await (0, gymOwner_1.updateGymOwnerLogin)(prisma_1.default, user.id, { password: nextPassword });
        res.json({ success: true, message: "Password updated. Use it the next time you sign in." });
    }
    catch (err) {
        const message = err instanceof Error ? err.message : "Could not update the password.";
        res.status(500).json({ error: "ServerError", message });
    }
});
// ─── GET /api/gyms/analytics/performance ──────────────────────────────────────
router.get("/analytics/performance", auth_1.requireAuth, async (req, res) => {
    try {
        const allGyms = await gymsOwnedBy(req.dbUserId, req.systemRole);
        if (allGyms.length === 0) {
            res.status(403).json({ error: "Forbidden", message: "User is not a gym owner." });
            return;
        }
        const { branches: gyms, selectedGymId } = selectRequestedBranches(allGyms, req.query.gymId);
        const gymIds = gyms.map((g) => g.id);
        const weekStart = visitorDayBounds(-6).start;
        const bookings = await prisma_1.default.booking.findMany({
            where: {
                gymId: { in: gymIds },
                visitDate: { gte: weekStart },
                status: { in: ["CHECKED_IN", "COMPLETED"] },
            },
            select: { userId: true, visitDate: true },
        });
        const days = [];
        for (let offset = -6; offset <= 0; offset++) {
            days.push({ key: (0, bookingTime_1.kolkataWeekdayShort)(visitorDayBounds(offset).start) });
        }
        const usersByDay = new Map();
        for (const day of days)
            usersByDay.set(day.key, new Set());
        for (const booking of bookings) {
            usersByDay.get((0, bookingTime_1.kolkataWeekdayShort)(booking.visitDate))?.add(booking.userId);
        }
        const weekUserIds = [...new Set(bookings.map((booking) => booking.userId))];
        const priorVisitors = weekUserIds.length === 0
            ? []
            : await prisma_1.default.booking.findMany({
                where: {
                    gymId: { in: gymIds },
                    userId: { in: weekUserIds },
                    visitDate: { lt: weekStart },
                    status: { in: ["CHECKED_IN", "COMPLETED"] },
                },
                select: { userId: true },
                distinct: ["userId"],
            });
        const seenBefore = new Set(priorVisitors.map((visit) => visit.userId));
        const chartData = days.map((day) => {
            const users = usersByDay.get(day.key) ?? new Set();
            let returning = 0;
            let firstTime = 0;
            for (const userId of users) {
                if (seenBefore.has(userId))
                    returning += 1;
                else
                    firstTime += 1;
            }
            for (const userId of users)
                seenBefore.add(userId);
            const retention = users.size === 0 ? 0 : Math.round((returning / users.size) * 100);
            return { name: day.key, newMembers: firstTime, retention };
        });
        res.json({
            chartData,
            selectedGymId,
            branches: allGyms.map((g) => ({ id: g.id, name: g.name })),
        });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── POST /api/gyms/support ────────────────────────────────────────────────
router.post("/support", auth_1.requireAuth, async (req, res) => {
    try {
        const { subject, message } = req.body;
        const gym = await prisma_1.default.gym.findFirst({ where: { ownerId: req.dbUserId, isActive: true } });
        const ticket = await prisma_1.default.supportTicket.create({
            data: {
                subject,
                message,
                status: "OPEN",
                priority: "MEDIUM",
                userId: req.dbUserId,
                gymId: gym ? gym.id : null
            }
        });
        res.json({ ticket });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── GET /api/gyms/support ─────────────────────────────────────────────────
router.get("/support", auth_1.requireAuth, async (req, res) => {
    try {
        const tickets = await prisma_1.default.supportTicket.findMany({
            where: { userId: req.dbUserId },
            orderBy: { createdAt: "desc" }
        });
        res.json({ tickets });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── POST /api/gyms/payouts/request ────────────────────────────────────────
router.post("/payouts/request", auth_1.requireAuth, async (req, res) => {
    try {
        const { amountPaise } = req.body;
        const requestedPaise = parseInt(amountPaise, 10);
        if (isNaN(requestedPaise) || requestedPaise <= 0) {
            res.status(400).json({ error: "InvalidAmount", message: "A valid positive amount is required." });
            return;
        }
        const gym = await prisma_1.default.gym.findFirst({ where: { ownerId: req.dbUserId, isActive: true } });
        if (!gym) {
            res.status(403).json({ error: "Forbidden", message: "Not a gym owner" });
            return;
        }
        // Calculate total verified earnings for this gym
        const completedBookings = await prisma_1.default.booking.count({
            where: {
                gymId: gym.id,
                status: { in: ["CHECKED_IN", "COMPLETED"] }
            }
        });
        const payoutPerVisitINR = (0, gymCommercial_1.visitPayoutInr)(gym);
        const totalEarnedPaise = Math.round(completedBookings * payoutPerVisitINR * 100);
        // Sum already requested or paid payouts
        const existingPayouts = await prisma_1.default.gymPayout.aggregate({
            where: {
                gymId: gym.id,
                status: { in: ["PENDING", "PAID"] }
            },
            _sum: { amountPaise: true }
        });
        const alreadyDrawnPaise = existingPayouts._sum.amountPaise || 0;
        const availablePaise = Math.max(0, totalEarnedPaise - alreadyDrawnPaise);
        if (availablePaise <= 0) {
            res.status(400).json({
                error: "InsufficientEarnings",
                message: "No unsettled earnings available for payout. Completed verified visits required."
            });
            return;
        }
        if (requestedPaise > availablePaise) {
            res.status(400).json({
                error: "AmountExceedsEarnings",
                message: `Requested amount (₹${requestedPaise / 100}) exceeds available balance of ₹${availablePaise / 100}.`
            });
            return;
        }
        const payout = await prisma_1.default.gymPayout.create({
            data: {
                gymId: gym.id,
                periodStart: new Date(),
                periodEnd: new Date(),
                amountPaise: requestedPaise,
                status: "PENDING"
            }
        });
        res.json({ payout, message: "Payout requested successfully" });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── POST /api/gyms/applications ───────────────────────────────────────────
router.post("/applications", auth_1.requireAuth, async (req, res) => {
    try {
        const { name, city, address, description, facilities, logoUrl, coverImageUrl, tagline, landmark, area, establishedYear, gymSizeSqFt, trainerCount, branchesCount, services, rules, operatingHours } = req.body;
        // Create a disabled Gym record
        const gym = await prisma_1.default.gym.create({
            data: {
                name,
                city,
                address,
                description,
                logoUrl: logoUrl || null,
                coverImageUrl: coverImageUrl || null,
                tagline: tagline || null,
                landmark: landmark || null,
                area: area || null,
                establishedYear: establishedYear ? parseInt(establishedYear, 10) : null,
                gymSizeSqFt: gymSizeSqFt ? parseInt(gymSizeSqFt, 10) : null,
                trainerCount: trainerCount ? parseInt(trainerCount, 10) : null,
                branchesCount: branchesCount ? parseInt(branchesCount, 10) : null,
                state: (0, invoices_1.inferStateFromCity)(city),
                lat: 0,
                lng: 0,
                creditCost: 10, // default
                isVerified: false,
                isActive: false,
                ownerId: req.dbUserId || null,
                facilities: Array.isArray(facilities) ? facilities : (facilities ? [facilities] : []),
                services: Array.isArray(services) ? services : (services ? [services] : []),
                rules: Array.isArray(rules) ? rules : (rules ? [rules] : [])
            }
        });
        // Create Operating Hours if provided
        if (operatingHours && Array.isArray(operatingHours)) {
            const hoursData = operatingHours.map((h) => ({
                gymId: gym.id,
                dayOfWeek: parseInt(h.dayOfWeek, 10),
                startTime: h.startTime,
                endTime: h.endTime,
                capacity: parseInt(h.capacity, 10),
                isActive: true
            }));
            if (hoursData.length > 0) {
                await prisma_1.default.gymOperatingHour.createMany({
                    data: hoursData
                });
            }
        }
        // Create the Application record
        const application = await prisma_1.default.gymApplication.create({
            data: {
                gymId: gym.id,
                status: "PENDING",
                notes: `Application created by user ${req.dbUserId}`
            }
        });
        res.json({ application, gym });
    }
    catch (err) {
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── POST /api/gyms/:id/favorite ────────────────────────────────────────────
/**
 * Toggle favorite/saved status for a gym.
 * If already saved, removes it. If not saved, adds it.
 * Returns { isSaved: boolean }
 */
router.post("/:id/favorite", auth_1.requireAuth, async (req, res) => {
    try {
        const gymId = req.params.id;
        const userId = req.dbUserId;
        // Check if already saved
        const existing = await prisma_1.default.savedGym.findUnique({
            where: { userId_gymId: { userId, gymId } }
        });
        if (existing) {
            // Unsave
            await prisma_1.default.savedGym.delete({
                where: { id: existing.id }
            });
            const count = await prisma_1.default.savedGym.count({ where: { gymId } });
            res.json({ isSaved: false, favoritesCount: count });
        }
        else {
            // Save
            await prisma_1.default.savedGym.create({
                data: { userId, gymId }
            });
            const count = await prisma_1.default.savedGym.count({ where: { gymId } });
            res.json({ isSaved: true, favoritesCount: count });
        }
    }
    catch (err) {
        console.error("Failed to toggle gym favorite:", err);
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
// ─── GET /api/gyms/:id/favorite ─────────────────────────────────────────────
/**
 * Check if a specific gym is saved/favorited by the authenticated user.
 */
router.get("/:id/favorite", auth_1.requireAuth, async (req, res) => {
    try {
        const gymId = req.params.id;
        const userId = req.dbUserId;
        const existing = await prisma_1.default.savedGym.findUnique({
            where: { userId_gymId: { userId, gymId } }
        });
        const count = await prisma_1.default.savedGym.count({ where: { gymId } });
        res.json({ isSaved: !!existing, favoritesCount: count });
    }
    catch (err) {
        console.error("Failed to check gym favorite:", err);
        res.status(500).json({ error: "ServerError", message: err.message });
    }
});
exports.default = router;
//# sourceMappingURL=gyms.js.map