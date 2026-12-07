import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import * as SecureStore from "expo-secure-store";
import { apiFetch, invalidateApiCache } from "@/lib/api";
import { useCreditsStore } from "./useCreditsStore";
import { useUserStore } from "./useUserStore";
import { useAuthStore } from "./useAuthStore";
import { isBookingSlotPast, isBookingSlotStarted } from "@/lib/bookingTime";

let bookingsEpoch = 0;
let bookingsFlight: Promise<void> | null = null;
let bookingsFetchedAt = 0;
const BOOKINGS_FRESH_MS = 2500;

/** A book or cancel owns the snapshot. Drop in-flight list responses and skip a repeat fetch for a moment. */
function noteBookingsMutation() {
  bookingsEpoch += 1;
  bookingsFetchedAt = Date.now();
  invalidateApiCache("/api/bookings");
}

function sameBookingSnapshot(
  current: {
    bookingStatus: BookingStatus;
    bookingId: string | null;
    bookedGymId: string | null;
    bookedGymName: string | null;
    bookedGymAddress: string | null;
    bookedGymImage: string | null;
    bookedDate: string | null;
    bookedVisitDateIso: string | null;
    bookedCreatedAt: string | null;
    bookedTime: string | null;
    bookedCost: number;
    bookedTokenNumber: number | null;
    bookedGymPrefix: string | null;
    pastBookings: PastBooking[];
  },
  next: {
    bookingStatus: BookingStatus;
    bookingId: string | null;
    bookedGymId: string | null;
    bookedGymName: string | null;
    bookedGymAddress: string | null;
    bookedGymImage: string | null;
    bookedDate: string | null;
    bookedVisitDateIso: string | null;
    bookedCreatedAt: string | null;
    bookedTime: string | null;
    bookedCost: number;
    bookedTokenNumber: number | null;
    bookedGymPrefix: string | null;
    pastBookings: PastBooking[];
  }
) {
  if (
    current.bookingStatus !== next.bookingStatus ||
    current.bookingId !== next.bookingId ||
    current.bookedGymId !== next.bookedGymId ||
    current.bookedGymName !== next.bookedGymName ||
    current.bookedGymAddress !== next.bookedGymAddress ||
    current.bookedGymImage !== next.bookedGymImage ||
    current.bookedDate !== next.bookedDate ||
    current.bookedVisitDateIso !== next.bookedVisitDateIso ||
    current.bookedCreatedAt !== next.bookedCreatedAt ||
    current.bookedTime !== next.bookedTime ||
    current.bookedCost !== next.bookedCost ||
    current.bookedTokenNumber !== next.bookedTokenNumber ||
    current.bookedGymPrefix !== next.bookedGymPrefix
  ) {
    return false;
  }
  const past = current.pastBookings || [];
  const incoming = next.pastBookings || [];
  if (past.length !== incoming.length) return false;
  for (let i = 0; i < past.length; i += 1) {
    const left = past[i];
    const right = incoming[i];
    if (
      left.id !== right.id ||
      left.status !== right.status ||
      left.credits !== right.credits ||
      left.time !== right.time ||
      left.gymName !== right.gymName
    ) {
      return false;
    }
  }
  return true;
}

const secureStorage = {
  getItem: async (name: string): Promise<string | null> => {
    try {
      return await SecureStore.getItemAsync(name);
    } catch {
      return null;
    }
  },
  setItem: async (name: string, value: string): Promise<void> => {
    try {
      await SecureStore.setItemAsync(name, value);
    } catch (e) {
      console.warn("SecureStore setItem failed:", e);
    }
  },
  removeItem: async (name: string): Promise<void> => {
    try {
      await SecureStore.deleteItemAsync(name);
    } catch (e) {
      console.warn("SecureStore deleteItem failed:", e);
    }
  },
};

export type BookingStatus = "Not Booked" | "Booked" | "Checked In";

export interface PastBooking {
  id: string;
  gymId: string;
  gymName: string;
  gymAddress?: string | null;
  date: string;
  time: string;
  status: "Completed" | "Cancelled" | "Checked In";
  credits: number;
}

interface BookingState {
  bookingStatus: BookingStatus;
  bookingId: string | null;
  bookedGymId: string | null;
  bookedGymName: string | null;
  bookedGymAddress: string | null;
  bookedGymImage: string | null;
  bookedDate: string | null;
  bookedVisitDateIso: string | null;
  bookedCreatedAt: string | null;
  bookedTime: string | null;
  bookedCost: number;
  bookedTokenNumber: number | null;
  bookedGymPrefix: string | null;
  pastBookings: PastBooking[];
  loading: boolean;
  isCancelling: boolean;
  lastBookingError: string | null;
  appliedCoupon: { code: string; discountType: string; discountValue: number } | null;
  
  // Actions
  applyCoupon: (coupon: any) => void;
  clearCoupon: () => void;
  fetchBookings: (token: string, options?: { force?: boolean }) => Promise<void>;
  bookVisit: (gymId: string, gymName: string, date: string, time: string, creditCost: number, couponCode?: string) => Promise<boolean>;
  checkIn: () => Promise<boolean>;
  cancelBooking: () => Promise<{ success: boolean; message?: string }>;
  calculateRefund: () => { percentage: number; refundAmount: number } | null;
}

export const useBookingStore = create<BookingState>()(
  persist(
    (set, get) => ({
  bookingStatus: "Not Booked",
  bookingId: null,
  bookedGymId: null,
  bookedGymName: null,
  bookedGymAddress: null,
  bookedGymImage: null,
  bookedDate: null,
  bookedVisitDateIso: null,
  bookedCreatedAt: null,
  bookedTime: null,
  bookedCost: 0,
  bookedTokenNumber: null,
  bookedGymPrefix: null,
  pastBookings: [],
  loading: false,
  isCancelling: false,
  lastBookingError: null,
  appliedCoupon: null,

  applyCoupon: (coupon) => set({ appliedCoupon: coupon }),
  clearCoupon: () => set({ appliedCoupon: null }),

  calculateRefund: () => {
    const { bookedVisitDateIso, bookedTime, bookedCreatedAt, bookedCost } = get();
    if (!bookedVisitDateIso || !bookedTime || !bookedCreatedAt) return null;

    const slotPart = bookedTime.split(/[-–—]/)[0].trim();
    const timeParts = slotPart.match(/(\d+):(\d+)\s*(AM|PM)?/i);
    if (!timeParts) return null;
    let hour = parseInt(timeParts[1], 10);
    const minute = parseInt(timeParts[2], 10);
    const meridian = timeParts[3]?.toUpperCase();
    if (meridian === "PM" && hour < 12) hour += 12;
    if (meridian === "AM" && hour === 12) hour = 0;

    const workoutTime = new Date(bookedVisitDateIso);
    workoutTime.setHours(hour, minute, 0, 0);

    const timeUntilWorkoutHours = (workoutTime.getTime() - Date.now()) / (1000 * 60 * 60);
    if (timeUntilWorkoutHours < 2) return null;

    return {
      percentage: 0,
      refundAmount: Math.max(0, bookedCost - 2),
    };
  },

  fetchBookings: async (token, options) => {
    if (!token) return;
    const force = options?.force === true;
    if (bookingsFlight) return bookingsFlight;
    if (!force && bookingsFetchedAt && Date.now() - bookingsFetchedAt < BOOKINGS_FRESH_MS) return;

    const epoch = bookingsEpoch;
    const run = (async () => {
    let succeeded = false;
    try {
      const data = await apiFetch("/api/bookings", { token });
      if (epoch !== bookingsEpoch) return;
      const bookings = data.bookings || [];

      const past = bookings
        .filter((b: any) => {
          if (["COMPLETED", "CANCELLED"].includes(b.status)) return true;
          if (isBookingSlotPast(b.visitDate, b.timeSlot)) return true;
          return false;
        })
        .map((b: any) => {
          const gymRequiresVerification = b.gym?.requiresVerification !== false;
          const slotIsPast = isBookingSlotPast(b.visitDate, b.timeSlot);
          // When gym verification is OFF, passing of slot time means automatically checked in (never missed)
          const autoVerified = !gymRequiresVerification && slotIsPast && b.status !== "CANCELLED";

          let status: "Completed" | "Cancelled" | "Checked In" | "Missed" = "Completed";
          if (b.status === "CANCELLED") {
            status = "Cancelled";
          } else if (autoVerified) {
            status = "Checked In";
          } else if (b.status === "CHECKED_IN") {
            status = "Checked In";
          } else if (b.checkIn?.verifiedAt) {
            status = "Completed";
          } else if (gymRequiresVerification && (b.status === "NO_SHOW" || slotIsPast)) {
            status = "Missed";
          } else {
            status = "Checked In";
          }

          return {
            id: b.id,
            gymId: b.gymId,
            gymName: b.gym?.name || "Gym",
            gymAddress: [b.gym?.address, b.gym?.city].filter(Boolean).join(", ") || null,
            date: new Date(b.visitDate).toLocaleDateString(),
            time: b.timeSlot,
            status,
            credits: b.creditsDeducted || 0,
          };
        });

      // Find an active upcoming or today's booking
      const upcoming = bookings.find((b: any) => {
        if (!["PENDING", "CONFIRMED", "CHECKED_IN"].includes(b.status)) return false;
        const gymRequiresVerification = b.gym?.requiresVerification !== false;
        if (gymRequiresVerification && isBookingSlotPast(b.visitDate, b.timeSlot)) return false;
        return true;
      });
      
      if (upcoming) {
        const gymRequiresVerification = upcoming.gym?.requiresVerification !== false;
        const slotHasStarted = isBookingSlotStarted(upcoming.visitDate, upcoming.timeSlot);
        const autoCheckedInNow = !gymRequiresVerification && slotHasStarted && upcoming.status !== "CANCELLED";
        const effectiveBookingStatus = (upcoming.status === "CHECKED_IN" || autoCheckedInNow)
          ? "Checked In"
          : "Booked";

        const upcomingImages = Array.isArray(upcoming.gym?.imageUrls) ? upcoming.gym.imageUrls : [];
        const upcomingAddress = [upcoming.gym?.address, upcoming.gym?.city].filter(Boolean).join(", ") || null;
        const upcomingImage = (typeof upcomingImages[0] === "string" && upcomingImages[0]) || null;

        const next = {
          bookingStatus: effectiveBookingStatus as BookingStatus,
          bookingId: upcoming.id as string,
          bookedGymId: upcoming.gymId as string,
          bookedGymName: (upcoming.gym?.name || "Gym") as string,
          bookedGymAddress: upcomingAddress,
          bookedGymImage: upcomingImage,
          bookedDate: new Date(upcoming.visitDate).toLocaleDateString(),
          bookedVisitDateIso: upcoming.visitDate as string,
          bookedCreatedAt: (upcoming.createdAt as string) || null,
          bookedTime: upcoming.timeSlot as string,
          bookedCost: Number(upcoming.creditsDeducted) || 0,
          bookedTokenNumber: upcoming.tokenNumber || null,
          bookedGymPrefix: upcoming.gymPrefix || null,
          pastBookings: past as PastBooking[],
        };
        if (epoch !== bookingsEpoch) return;
        if (!sameBookingSnapshot(get(), next)) set(next);
      } else {
        const next = {
          bookingStatus: "Not Booked" as BookingStatus,
          bookingId: null,
          bookedGymId: null,
          bookedGymName: null,
          bookedGymAddress: null,
          bookedGymImage: null,
          bookedDate: null,
          bookedVisitDateIso: null,
          bookedCreatedAt: null,
          bookedTime: null,
          bookedCost: 0,
          bookedTokenNumber: null,
          bookedGymPrefix: null,
          pastBookings: past.length > 0 ? (past as PastBooking[]) : get().pastBookings,
        };
        if (epoch !== bookingsEpoch) return;
        if (!sameBookingSnapshot(get(), next)) set(next);
      }
      succeeded = true;
    } catch (err: any) {
      console.warn("Failed to fetch bookings:", err?.message || err);
    } finally {
      if (succeeded && epoch === bookingsEpoch) bookingsFetchedAt = Date.now();
    }
    })();

    bookingsFlight = run;
    run.finally(() => {
      if (bookingsFlight === run) bookingsFlight = null;
    });
    return run;
  },

  bookVisit: async (gymId, gymName, date, time, creditCost, couponCode) => {
    if (get().loading || get().bookingStatus !== "Not Booked") {
      set({
        lastBookingError:
          get().bookingStatus !== "Not Booked"
            ? "You already have an active booking today."
            : "Booking is already in progress.",
      });
      return false;
    }

    const availableCredits = useCreditsStore.getState().credits;
    if (creditCost > 0 && availableCredits < creditCost) {
      console.warn("[Booking] Insufficient credits:", { availableCredits, creditCost });
      set({ lastBookingError: `Insufficient credits. Need ${creditCost} credits, available: ${availableCredits}.` });
      return false;
    }

    set({ loading: true, lastBookingError: null });

    try {
      const token = useAuthStore.getState().token;
      if (!token || token.startsWith("mock_")) {
        set({ lastBookingError: "Please sign in with a valid account to book a visit." });
        return false;
      }
      let visitDateIso = new Date().toISOString();
      if (date) {
        const parsed = new Date(date);
        if (!isNaN(parsed.getTime())) visitDateIso = parsed.toISOString();
      }

      const data = await apiFetch("/api/bookings", {
        method: "POST",
        token,
        body: JSON.stringify({
          gymId,
          visitDate: visitDateIso,
          timeSlot: time,
          couponCode,
        }),
      });
      if (!data?.booking?.id) {
        set({ lastBookingError: "Booking could not be confirmed by the server." });
        return false;
      }

      noteBookingsMutation();
      const bookingId = data.booking.id;
      visitDateIso = data.booking.visitDate || visitDateIso;
      const deductedCost = data.booking.creditsDeducted ?? creditCost;
      if (typeof data.newCreditBalance === "number" || deductedCost === 0) {
        useCreditsStore.getState().noteLocalWalletChange();
      }
      if (typeof data.newCreditBalance === "number") {
        useCreditsStore.setState({ credits: data.newCreditBalance });
      }
      if (deductedCost === 0) {
        useUserStore.getState().decrementVisits();
        const currentMembership = useCreditsStore.getState().membershipInfo;
        if (currentMembership) {
          useCreditsStore.setState({
            membershipInfo: {
              ...currentMembership,
              mandatoryVisitsRemaining: Math.max(0, (currentMembership.mandatoryVisitsRemaining || 0) - 1),
              completedVisits: (currentMembership.completedVisits || 0) + 1,
            },
          });
        }
      }

      set({
        bookingStatus: "Booked",
        bookingId,
        bookedGymId: gymId,
        bookedGymName: gymName,
        bookedGymAddress: [data.booking?.gym?.address, data.booking?.gym?.city].filter(Boolean).join(", ") || null,
        bookedGymImage: (Array.isArray(data.booking?.gym?.imageUrls) && typeof data.booking.gym.imageUrls[0] === "string" ? data.booking.gym.imageUrls[0] : null),
        bookedDate: date,
        bookedVisitDateIso: visitDateIso,
        bookedCreatedAt: new Date().toISOString(),
        bookedTime: data.booking.timeSlot || time,
        bookedCost: deductedCost,
        bookedTokenNumber: data.booking?.tokenNumber || null,
        bookedGymPrefix: data.booking?.gymPrefix || null,
        appliedCoupon: null,
      });

      return true;
    } catch (err: any) {
      const msg = err?.message || "Could not confirm booking.";
      console.warn("API booking failed:", msg);
      noteBookingsMutation();
      set({ lastBookingError: msg });
      return false;
    } finally {
      set({ loading: false });
    }
  },

  checkIn: async () => {
    // A visit is checked in only after gym staff confirm the pass.
    // fetchBookings reflects that server status. This does not mark it locally.
    return false;
  },

  cancelBooking: async (): Promise<{ success: boolean; message?: string }> => {
    if (get().isCancelling) {
      return { success: false, message: "Cancellation already in progress." };
    }

    const { bookingStatus, bookedGymName, bookedCost, bookingId, bookedGymId } = get();
    if (bookingStatus !== "Booked" || !bookingId) {
      return { success: false, message: "No active booking to cancel." };
    }

    const currentWalletCredits = useCreditsStore.getState().credits;

    // Enforce 2 Credits fee requirement for mandatory visits
    if (bookedCost === 0 && currentWalletCredits < 2) {
      throw new Error(
        `Cannot cancel booking: A flat 2 Credits fee is required, but your wallet balance is only ${currentWalletCredits} Credits. Please recharge credits to cancel.`
      );
    }

    set({ isCancelling: true });
    noteBookingsMutation();

    try {
      const token = useAuthStore.getState().token;
      const localOnly = !token || token.startsWith("mock_") || bookingId.startsWith("bk_test_");

      if (!localOnly) {
        // "{}" is required. Content-Type JSON with an empty body never gets a response.
        const apiResult = await apiFetch(`/api/bookings/${bookingId}/cancel`, {
          method: "POST",
          body: "{}",
          token,
          timeoutMs: 20000,
        });
        if (typeof apiResult?.newCreditBalance === "number") {
          useCreditsStore.getState().noteLocalWalletChange();
          useCreditsStore.setState({ credits: apiResult.newCreditBalance });
        } else {
          useCreditsStore.getState().releaseWalletCache();
          useCreditsStore.getState().fetchWallet(token, { force: true }).catch(() => {});
        }
      } else if (bookedCost === 0 || bookedCost === undefined) {
        useCreditsStore.setState((s) => ({ credits: Math.max(0, s.credits - 2) }));
      } else if (bookedCost > 0) {
        const refundCredits = Math.max(0, bookedCost - 2);
        useCreditsStore.setState((s) => ({ credits: s.credits + refundCredits }));
      }

      const mem = useCreditsStore.getState().membershipInfo;
      const visitCap = mem?.mandatoryVisits && mem.mandatoryVisits > 0 ? mem.mandatoryVisits : null;
      if (bookedCost === 0) {
        useUserStore.getState().holdProfileSnapshot();
        useUserStore.setState((s) => ({
          visitsRemaining: visitCap ? Math.min(visitCap, Math.max(0, s.visitsRemaining) + 1) : Math.max(0, s.visitsRemaining) + 1,
        }));
      }
      if (mem && bookedCost === 0) {
        useCreditsStore.setState({
          membershipInfo: {
            ...mem,
            mandatoryVisitsRemaining: visitCap
              ? Math.min(visitCap, Math.max(0, mem.mandatoryVisitsRemaining || 0) + 1)
              : Math.max(0, (mem.mandatoryVisitsRemaining || 0) + 1),
            completedVisits: Math.max(0, (mem.completedVisits || 0) - 1),
          },
        });
      }

      set((state) => ({
        bookingStatus: "Not Booked",
        bookingId: null,
        bookedGymId: null,
        bookedGymName: null,
        bookedGymAddress: null,
        bookedGymImage: null,
        bookedDate: null,
        bookedTime: null,
        bookedCost: 0,
        pastBookings: [
          {
            id: Date.now().toString(),
            gymId: bookedGymId || "",
            gymName: bookedGymName || "Partner Gym",
            gymAddress: get().bookedGymAddress,
            date: new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
            time: "Cancelled",
            status: "Cancelled",
            credits: bookedCost ?? 0,
          },
          ...state.pastBookings,
        ],
      }));

      return { success: true, message: "Booking cancelled successfully." };
    } catch (err) {
      console.error("Failed to cancel booking:", err);
      throw err;
    } finally {
      set({ isCancelling: false });
    }
  },
}),
    {
      name: "zonofit_booking_state",
      storage: createJSONStorage(() => secureStorage),
      partialize: (state) => ({
        bookingStatus: state.bookingStatus,
        bookingId: state.bookingId,
        bookedGymId: state.bookedGymId,
        bookedGymName: state.bookedGymName,
        bookedGymAddress: state.bookedGymAddress,
        bookedGymImage: state.bookedGymImage,
        bookedDate: state.bookedDate,
        bookedVisitDateIso: state.bookedVisitDateIso,
        bookedCreatedAt: state.bookedCreatedAt,
        bookedTime: state.bookedTime,
        bookedCost: state.bookedCost,
        pastBookings: (state.pastBookings || []).slice(0, 15),
      }),
      onRehydrateStorage: () => (state) => {
        if (state && state.bookingStatus === "Booked" && isBookingSlotPast(state.bookedVisitDateIso || state.bookedDate, state.bookedTime)) {
          state.bookingStatus = "Not Booked";
          state.bookingId = null;
          state.bookedGymId = null;
          state.bookedGymName = null;
          state.bookedGymAddress = null;
          state.bookedGymImage = null;
          state.bookedDate = null;
          state.bookedVisitDateIso = null;
          state.bookedCreatedAt = null;
          state.bookedTime = null;
          state.bookedCost = 0;
        }
      },
    }
  )
);
