import crypto from "crypto";
import { Router, Request, Response } from "express";
import { body, validationResult } from "express-validator";
import prisma from "../lib/prisma";
import { currentSlotWindow } from "../lib/gymCommercial";
import { requireAuth } from "../middleware/auth";
import { createError } from "../middleware/errorHandler";
import { sendPushNotification } from "../services/notifications";
import { getSystemSettings } from "../services/settings";
import {
  clampDefaultGeofenceRadius,
  clampDwellMinutes,
  clampMaxAccuracyMeters,
  findMatchingGeofenceGym,
  isDwellSatisfied,
} from "../lib/geofence";
import { noteReferralVisitUndone, notifyReferralReward, settleFirstReferralVisit } from "../lib/referralRewards";

const router = Router();

function codesMatch(actual: string, expected: string): boolean {
  const actualBuf = Buffer.from(actual);
  const expectedBuf = Buffer.from(expected);
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

import {
  deskCodeFromBookingId,
  typedDeskCode,
  isBookingSlotPast,
  getSlotEndTimeString,
  checkBookingCheckInEligibility,
  kolkataDayBounds,
} from "../lib/bookingTime";

async function gymIdsForStaff(userId: string, systemRole?: string): Promise<string[]> {
  const owned = await prisma.gym.findMany({
    where: { ownerId: userId, isActive: true },
    select: { id: true },
  });
  if (owned.length > 0) return owned.map((gym) => gym.id);
  if (systemRole === "ADMIN") {
    const gyms = await prisma.gym.findMany({
      where: { isActive: true },
      select: { id: true },
    });
    return gyms.map((gym) => gym.id);
  }
  return [];
}

function startOfTodayInKolkata(): Date {
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  return new Date(`${date}T00:00:00+05:30`);
}

// ─── POST /api/checkin/verify ─────────────────────────────────────────────────
/**
 * Members cannot complete their own visit. The pass is shown to gym staff,
 * who confirm it on POST /api/checkin/staff. Client GPS is not accepted.
 */
router.post("/verify", requireAuth, async (_req: Request, res: Response): Promise<void> => {
  res.status(403).json({
    error: "StaffConfirmationRequired",
    message: "Show your pass to the front desk. A gym partner confirms the visit.",
  });
});

// ─── GET /api/checkin/pass/:bookingId ─────────────────────────────────────────
/**
 * Returns the QR pass data for a specific booking.
 * The mobile app uses this to render the QR code.
 * Only the booking owner can access their pass.
 */
router.get(
  "/pass/:bookingId",
  requireAuth,
  async (req: Request, res: Response): Promise<void> => {
    const bookingId = req.params.bookingId as string;

    const booking = await prisma.booking.findFirst({
      where: {
        id: bookingId,
        userId: req.dbUserId!,
        status: { in: ["CONFIRMED" as const, "CHECKED_IN" as const] },
      },
      include: {
        gym: { select: { name: true, address: true } },
        checkIn: { select: { status: true, verifiedAt: true, expiresAt: true } },
      },
    });

    if (!booking) {
      res.status(404).json({ error: "BookingNotFound", message: "Active booking not found." });
      return;
    }

    res.json({
      bookingId: booking.id,
      passCode: booking.passCode,
      gym: booking.gym,
      visitDate: booking.visitDate,
      timeSlot: booking.timeSlot,
      status: booking.status,
      checkIn: booking.checkIn,
    });
  }
);

// ─── POST /api/checkin/staff ──────────────────────────────────────────────────
/**
 * Gym staff confirm a member's pass code at the desk.
 * The member does not mark their own visit from this route.
 */
router.post(
  "/staff",
  requireAuth,
  [body("passCode").isString().notEmpty().withMessage("Pass code required.")],
  async (req: Request, res: Response): Promise<void> => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ error: "ValidationError", details: errors.array() });
      return;
    }

    const { passCode } = req.body as { passCode: string };
    const gymIds = await gymIdsForStaff(req.dbUserId!, req.systemRole);
    if (gymIds.length === 0) {
      res.status(403).json({ error: "Forbidden", message: "Only a gym partner can confirm a visit." });
      return;
    }

    const rawCode = passCode.trim();
    const desk = typedDeskCode(rawCode);

    try {
      const result = await prisma.$transaction(async (tx) => {
        const include = {
          checkIn: true,
          gym: { select: { name: true, slotsJson: true } },
          user: { select: { id: true, name: true, referredByUserId: true, totalWorkouts: true } },
        } as const;
        let booking = await tx.booking.findFirst({
          where: {
            gymId: { in: gymIds },
            status: "CONFIRMED",
            OR: [{ id: rawCode }, { passCode: rawCode }],
          },
          include,
        });
        if (!booking && desk) {
          const candidates = await tx.booking.findMany({
            where: { gymId: { in: gymIds }, status: { in: ["CONFIRMED", "CHECKED_IN"] } },
            include,
            orderBy: { createdAt: "desc" },
          });
          const matches = candidates.filter((row) => deskCodeFromBookingId(row.id) === desk);
          if (matches.length > 1 && matches.every((row) => row.status === "CONFIRMED")) {
            throw createError("More than one visit uses that code. Confirm the member from Today's Visitors.", 409, "AmbiguousCode");
          }
          booking = matches.find((row) => row.status === "CONFIRMED") ?? matches[0] ?? null;
        }
        if (!booking) throw createError("No confirmed visit matches that code. Use the desk code on the member pass, such as ZF-4F2A9C.", 404, "BookingNotFound");

        let checkIn = booking.checkIn;
        if (!checkIn) {
          const end = kolkataDayBounds(booking.visitDate).end;
          checkIn = await tx.checkIn.create({
            data: {
              bookingId: booking.id,
              method: "STAFF_APPROVAL",
              verificationCode: booking.passCode || booking.id,
              status: "PENDING",
              expiresAt: end,
            },
          });
        }

        if (checkIn.status === "VERIFIED" || booking.status === "CHECKED_IN") {
          throw createError("This visit has already been checked in.", 409, "AlreadyCheckedIn");
        }
        if (booking.status === "COMPLETED") {
          throw createError("This booking has already ended and was completed.", 400, "AlreadyCompleted");
        }

        // Validate if this booking can be checked in right now (date, time slot start, expiration)
        const eligibility = checkBookingCheckInEligibility(
          booking.visitDate,
          currentSlotWindow(booking.timeSlot, (booking.gym as any)?.slotsJson)
        );
        if (!eligibility.eligible) {
          if (eligibility.isExpired) {
            if (checkIn.status === "PENDING") {
              await tx.checkIn.update({ where: { id: checkIn.id }, data: { status: "EXPIRED" } });
            }
            await tx.booking.update({ where: { id: booking.id }, data: { status: "NO_SHOW" } });
            throw createError(eligibility.message || "This booking slot has expired.", 410, eligibility.code || "BookingExpired");
          }
          throw createError(eligibility.message || "This booking is not eligible for check-in right now.", 400, eligibility.code || "CheckInNotAllowed");
        }

        const typedIsPass = rawCode.toLowerCase() === booking.passCode.toLowerCase();
        const typedIsId = rawCode === booking.id;
        const typedIsDesk = desk !== null && desk === deskCodeFromBookingId(booking.id);
        const typedIsStored = codesMatch(rawCode, checkIn.verificationCode);
        if (!typedIsPass && !typedIsId && !typedIsDesk && !typedIsStored) {
          throw createError("Invalid verification code.", 400, "InvalidCode");
        }

        const alreadyCheckedInToday = await tx.checkIn.count({
          where: {
            status: "VERIFIED",
            verifiedAt: { gte: startOfTodayInKolkata() },
            booking: { userId: booking.userId },
          },
        });
        const updatedCheckIn = await tx.checkIn.update({
          where: { id: checkIn.id },
          data: {
            status: "VERIFIED",
            verifiedAt: new Date(),
            verifiedByStaff: req.dbUserId!,
          },
        });
        await tx.booking.update({ where: { id: booking.id }, data: { status: "CHECKED_IN" } });
        await tx.user.update({
          where: { id: booking.userId },
          data: {
            totalWorkouts: { increment: 1 },
            trainingHours: { increment: 1 },
            ...(alreadyCheckedInToday === 0 ? { streak: { increment: 1 } } : {}),
          },
        });

        // totalWorkouts on the loaded user is still the pre-increment count.
        const referral = booking.user?.referredByUserId && booking.user.totalWorkouts === 0
          ? await settleFirstReferralVisit(tx, {
              id: booking.user.id,
              name: booking.user.name,
              referredByUserId: booking.user.referredByUserId,
            })
          : null;

        return {
          bookingId: booking.id,
          deskCode: deskCodeFromBookingId(booking.id),
          memberName: booking.user?.name || "Member",
          verifiedAt: updatedCheckIn.verifiedAt,
          gymName: booking.gym.name,
          memberId: booking.userId,
          referral,
        };
      });

      sendPushNotification(
        result.memberId,
        "Check-in Verified",
        `You're all checked in at ${result.gymName}. Have a great workout.`
      ).catch(() => {});
      notifyReferralReward(result.referral);

      res.json({
        success: true,
        bookingId: result.bookingId,
        deskCode: result.deskCode,
        memberName: result.memberName,
        gymName: result.gymName,
        message: `Checked in ${result.memberName} at ${result.gymName}.`,
        verifiedAt: result.verifiedAt,
      });
    } catch (err: any) {
      const status = err.statusCode || 500;
      res.status(status).json({ error: err.code || "CheckInFailed", message: err.message || "Check-in failed." });
    }
  }
);

// ─── POST /api/checkin/undo ───────────────────────────────────────────────────
/**
 * Gym staff undo / remove an accidental check-in.
 * Reverts the booking back to CONFIRMED and the checkIn back to PENDING.
 * Also decrements user workouts, training hours, streak, and membership completed visits.
 */
router.post(
  "/undo",
  requireAuth,
  [body("bookingId").isString().notEmpty().withMessage("Booking ID required.")],
  async (req: Request, res: Response): Promise<void> => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ error: "ValidationError", details: errors.array() });
      return;
    }

    const { bookingId } = req.body as { bookingId: string };
    const gymIds = await gymIdsForStaff(req.dbUserId!, req.systemRole);
    if (gymIds.length === 0) {
      res.status(403).json({ error: "Forbidden", message: "Only a gym partner can undo a visit check-in." });
      return;
    }

    const rawCode = bookingId.trim();
    const desk = typedDeskCode(rawCode);

    try {
      const result = await prisma.$transaction(async (tx) => {
        const include = {
          checkIn: true,
          gym: { select: { name: true } },
          user: { select: { id: true, name: true, totalWorkouts: true, trainingHours: true, streak: true } },
        } as const;

        let booking = await tx.booking.findFirst({
          where: {
            gymId: { in: gymIds },
            OR: [{ id: rawCode }, { passCode: rawCode }],
          },
          include,
        });

        if (!booking && desk) {
          const candidates = await tx.booking.findMany({
            where: {
              gymId: { in: gymIds },
              status: { in: ["CHECKED_IN", "COMPLETED"] },
            },
            include,
            orderBy: { updatedAt: "desc" },
          });
          booking = candidates.find((row) => deskCodeFromBookingId(row.id) === desk) ?? null;
        }

        if (!booking) {
          throw createError("No check-in record matches that code or booking.", 404, "BookingNotFound");
        }

        if (booking.status !== "CHECKED_IN" && booking.status !== "COMPLETED") {
          throw createError("This booking is not currently checked in.", 400, "NotCheckedIn");
        }

        // Revert check-in
        if (booking.checkIn) {
          await tx.checkIn.update({
            where: { id: booking.checkIn.id },
            data: {
              status: "PENDING",
              verifiedAt: null,
              verifiedByStaff: null,
            },
          });
        }

        // Revert booking status back to CONFIRMED
        await tx.booking.update({
          where: { id: booking.id },
          data: { status: "CONFIRMED" },
        });

        // Revert user stats. Streak moves once per India day, so undo it only
        // when this was the last verified visit today.
        if (booking.user) {
          const otherVerifiedToday = await tx.checkIn.count({
            where: {
              status: "VERIFIED",
              verifiedAt: { gte: startOfTodayInKolkata() },
              bookingId: { not: booking.id },
              booking: { userId: booking.userId },
            },
          });
          const newWorkouts = Math.max(0, (booking.user.totalWorkouts || 0) - 1);
          const newHours = Math.max(0, (booking.user.trainingHours || 0) - 1);
          const newStreak = otherVerifiedToday > 0
            ? Math.max(0, booking.user.streak || 0)
            : Math.max(0, (booking.user.streak || 0) - 1);

          await tx.user.update({
            where: { id: booking.user.id },
            data: {
              totalWorkouts: newWorkouts,
              trainingHours: newHours,
              streak: newStreak,
            },
          });
        }

        await noteReferralVisitUndone(tx, booking.userId);

        return {
          bookingId: booking.id,
          deskCode: deskCodeFromBookingId(booking.id),
          memberName: booking.user?.name || "Member",
          gymName: booking.gym?.name || "Gym",
        };
      });

      res.json({
        success: true,
        bookingId: result.bookingId,
        deskCode: result.deskCode,
        memberName: result.memberName,
        message: `Check-in for ${result.memberName} has been undone. Pass is back to booked.`,
      });
    } catch (err: any) {
      const status = err.statusCode || 500;
      res.status(status).json({ error: err.code || "UndoFailed", message: err.message || "Could not undo check-in." });
    }
  }
);

// ─── POST /api/checkin/proximity-ping ─────────────────────────────────────────
/**
 * Physical location verification: Checks if the user is inside a partner gym's geofence
 * (default 30m, configurable globally or per-gym in Admin Portal).
 * Filters out low-accuracy GPS fixes and requires configured dwell before flagging an alert.
 */
router.post(
  "/proximity-ping",
  requireAuth,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const lat = typeof req.body?.lat === "number" ? req.body.lat : parseFloat(req.body?.lat);
      const lng = typeof req.body?.lng === "number" ? req.body.lng : parseFloat(req.body?.lng);
      const accuracyRaw =
        typeof req.body?.accuracyMeters === "number"
          ? req.body.accuracyMeters
          : parseFloat(req.body?.accuracyMeters);
      const accuracyMeters = Number.isFinite(accuracyRaw) && accuracyRaw > 0 ? accuracyRaw : null;

      if (Number.isNaN(lat) || Number.isNaN(lng)) {
        res.status(400).json({ error: "InvalidCoordinates", message: "Valid lat and lng required." });
        return;
      }

      const settings = await getSystemSettings();
      const defaultRadiusMeters = clampDefaultGeofenceRadius(settings.geofenceRadiusMeters);
      const maxAccuracyMeters = clampMaxAccuracyMeters(settings.geofenceMaxAccuracyMeters);
      const dwellMinutes = clampDwellMinutes(settings.geofenceDwellMinutes);

      // Drop noisy indoor/cell-tower GPS readings so shopping nearby or poor signals don't cause false flags.
      if (maxAccuracyMeters > 0 && accuracyMeters !== null && accuracyMeters > maxAccuracyMeters) {
        res.json({
          withinGeofence: false,
          ignoredLowAccuracy: true,
          accuracyMeters: Math.round(accuracyMeters),
          maxAccuracyMeters,
        });
        return;
      }

      const activeGyms = await prisma.gym.findMany({
        where: { isActive: true },
        select: {
          id: true,
          name: true,
          city: true,
          address: true,
          lat: true,
          lng: true,
          geofenceRadiusMeters: true,
        },
      });

      const match = findMatchingGeofenceGym(lat, lng, activeGyms, defaultRadiusMeters);

      if (!match.matchedGym) {
        await prisma.geofenceDwell.deleteMany({
          where: { userId: req.dbUserId! },
        });
        const closestRadius = match.closestGym?.geofenceRadiusMeters ?? defaultRadiusMeters;
        res.json({
          withinGeofence: false,
          distanceMeters: Number.isFinite(match.closestDistanceMeters) ? Math.round(match.closestDistanceMeters) : null,
          radiusMeters: closestRadius,
        });
        return;
      }

      const targetGym = match.matchedGym;
      const distMeters = Math.round(match.matchedDistanceMeters);
      const radiusMeters = match.matchedRadiusMeters;

      const todayStart = startOfTodayInKolkata();
      const todayEnd = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);

      const activeBooking = await prisma.booking.findFirst({
        where: {
          userId: req.dbUserId!,
          gymId: targetGym.id,
          visitDate: { gte: todayStart, lt: todayEnd },
          status: { in: ["CONFIRMED", "CHECKED_IN", "COMPLETED"] },
        },
      });

      if (activeBooking) {
        await prisma.geofenceDwell.deleteMany({
          where: { userId: req.dbUserId!, gymId: targetGym.id },
        });
        res.json({
          withinGeofence: true,
          gym: { id: targetGym.id, name: targetGym.name, city: targetGym.city },
          distanceMeters: distMeters,
          radiusMeters,
          hasActiveBooking: true,
          alertLogged: false,
        });
        return;
      }

      const now = new Date();
      let dwellSatisfied = dwellMinutes <= 0;
      let pingCount = 1;

      if (dwellMinutes > 0) {
        const existingDwell = await prisma.geofenceDwell.findUnique({
          where: { userId_gymId: { userId: req.dbUserId!, gymId: targetGym.id } },
        });

        if (!existingDwell) {
          await prisma.geofenceDwell.create({
            data: {
              userId: req.dbUserId!,
              gymId: targetGym.id,
              distanceMeters: distMeters,
              firstSeenAt: now,
              lastSeenAt: now,
              pingCount: 1,
            },
          });
        } else {
          const check = isDwellSatisfied({
            dwellMinutes,
            firstSeenAt: existingDwell.firstSeenAt,
            lastSeenAt: existingDwell.lastSeenAt,
            now,
          });
          if (check.stale) {
            await prisma.geofenceDwell.update({
              where: { id: existingDwell.id },
              data: {
                distanceMeters: distMeters,
                firstSeenAt: now,
                lastSeenAt: now,
                pingCount: 1,
              },
            });
          } else {
            pingCount = existingDwell.pingCount + 1;
            await prisma.geofenceDwell.update({
              where: { id: existingDwell.id },
              data: {
                distanceMeters: distMeters,
                lastSeenAt: now,
                pingCount,
              },
            });
            dwellSatisfied = check.satisfied;
          }
        }
      }

      let alertLogged = false;
      if (dwellSatisfied) {
        const recentAlert = await prisma.locationAlert.findFirst({
          where: {
            userId: req.dbUserId!,
            gymId: targetGym.id,
            detectedAt: { gte: new Date(Date.now() - 3 * 60 * 60 * 1000) },
          },
        });

        if (!recentAlert) {
          await prisma.locationAlert.create({
            data: {
              userId: req.dbUserId!,
              gymId: targetGym.id,
              distanceMeters: distMeters,
              status: "FLAGGED",
            },
          });
          alertLogged = true;
        }
      }

      res.json({
        withinGeofence: true,
        gym: { id: targetGym.id, name: targetGym.name, city: targetGym.city },
        distanceMeters: distMeters,
        radiusMeters,
        hasActiveBooking: false,
        dwellPending: !dwellSatisfied,
        pingCount,
        alertLogged,
      });
    } catch (err: any) {
      console.error("[ProximityPing Error]", err);
      res.status(500).json({ error: "ServerError", message: err.message || "Failed to process proximity check" });
    }
  }
);

export default router;
