import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import * as SecureStore from "expo-secure-store";
import { apiFetch, uploadProfilePicture, invalidateApiCache } from "@/lib/api";
import { useCreditsStore } from "./useCreditsStore";
import { useAuthStore } from "./useAuthStore";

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

let profileEpoch = 0;
let profileFlight: Promise<void> | null = null;
let profileFetchedAt = 0;
const PROFILE_FRESH_MS = 8000;

function noteProfileMutation() {
  profileEpoch += 1;
  profileFetchedAt = Date.now();
  invalidateApiCache("/api/users");
}

interface UserState {
  name: string;
  email: string;
  phone: string | null;
  dob: string | null;
  address: string | null;
  avatarUrl: string | null;
  visitsRemaining: number;
  membershipStatus: string;
  gymApprovalStatus: "PENDING" | "APPROVED" | null;
  gymApprovedAt: string | null;
  perVisitRupees: number;
  planName: string;
  primaryGymId: string | null;
  primaryGymName: string | null;
  primaryGymMonthlyPrice: number | null;
  primaryGymCreditCost: number | null;
  membershipExpiry: string;
  currentMonth: number;
  totalMonths: number;
  identityStage: string;
  progressPercentage: number;
  nextMilestone: string;
  streak: number;
  totalWorkouts: number;
  trainingHours: number;
  loading: boolean;
  memberSince: string;
  
  // Actions
  fetchProfile: (token: string, options?: { force?: boolean }) => Promise<void>;
  setPrimaryGym: (gymId: string, gymName: string) => void;
  decrementVisits: () => void;
  holdProfileSnapshot: () => void;
  incrementStreak: () => void;
  recordWorkout: (hours: number) => void;
  updatePlan: (planId: string, amountPaidPaise: number, primaryGymId?: string) => Promise<{ success: boolean; message?: string }>;
  purchaseGymPlan: (gymPlanId: string, amountPaidPaise: number) => Promise<{ success: boolean; message?: string }>;
  uploadAvatar: (uri: string) => Promise<{ success: boolean; message?: string }>;
  updateVerificationDetails: (payload: {
    name?: string;
    phone?: string;
    dob?: string;
    address?: string;
  }) => Promise<{ success: boolean; message?: string }>;
  reset: () => void;
}

export const useUserStore = create<UserState>()(
  persist(
    (set, get) => ({
  name: "Member",
  email: "",
  phone: null,
  dob: null,
  address: null,
  avatarUrl: null,
  visitsRemaining: 0,
  membershipStatus: "No Active Membership",
  gymApprovalStatus: null,
  gymApprovedAt: null,
  perVisitRupees: 0,
  planName: "No Active Plan",
  primaryGymId: "",
  primaryGymName: "",
  primaryGymMonthlyPrice: null,
  primaryGymCreditCost: null,
  membershipExpiry: "N/A",
  currentMonth: 0,
  totalMonths: 12,
  identityStage: "New Member",
  progressPercentage: 0,
  nextMilestone: "First Visit",
  streak: 0,
  totalWorkouts: 0,
  trainingHours: 0,
  loading: false,
  memberSince: "Recently",

  setPrimaryGym: (gymId: string, gymName: string) => {
    const current = get();
    if (current.primaryGymId === gymId && current.primaryGymName === gymName) {
      return;
    }
    noteProfileMutation();
    set({ primaryGymId: gymId, primaryGymName: gymName });
    try {
      const { useCreditsStore } = require("./useCreditsStore");
      const currentMem = useCreditsStore.getState().membershipInfo;
      if (currentMem && currentMem.gymName !== gymName) {
        useCreditsStore.setState({
          membershipInfo: { ...currentMem, gymName }
        });
      }
    } catch {}
  },

  reset: () => set({
    name: "Member",
    email: "",
    phone: null,
    dob: null,
    address: null,
    avatarUrl: null,
    visitsRemaining: 0,
    membershipStatus: "No Active Membership",
    gymApprovalStatus: null,
    gymApprovedAt: null,
    perVisitRupees: 0,
    planName: "No Active Plan",
    primaryGymId: "",
    primaryGymName: "",
    primaryGymMonthlyPrice: null,
    primaryGymCreditCost: null,
    membershipExpiry: "N/A",
    currentMonth: 0,
    totalMonths: 12,
    identityStage: "New Member",
    progressPercentage: 0,
    nextMilestone: "First Visit",
    streak: 0,
    totalWorkouts: 0,
    trainingHours: 0,
    loading: false,
    memberSince: "Recently",
  }),

  fetchProfile: async (token, options) => {
    if (!token) return;
    const force = options?.force === true;
    if (force) profileEpoch += 1;
    if (!force && profileFlight) return profileFlight;
    if (!force && profileFetchedAt && Date.now() - profileFetchedAt < PROFILE_FRESH_MS) return;

    const epoch = profileEpoch;
    const run = (async () => {
    let succeeded = false;
    try {
      const data = await apiFetch("/api/users/me", { token });
      if (epoch !== profileEpoch) return;
      
      const membership = data.membership;
      const plan = membership?.plan;
      
      let finalAvatarUrl = data.avatarUrl || null;
      if (finalAvatarUrl && (finalAvatarUrl.includes('dicebear.com') || finalAvatarUrl.includes('ui-avatars.com'))) {
        finalAvatarUrl = null;
      }
      
      const fetchedGymName = membership?.gymName || membership?.primaryGym?.name || data.primaryGym?.name || data.primaryGymName;
      const fetchedGymId = membership?.primaryGymId || membership?.primaryGym?.id || data.primaryGymId;

      set((state) => {
        if (epoch !== profileEpoch) return state;
        const planType = String(membership?.planType || "").toUpperCase();
        const isTrialPass = Boolean(
          membership?.isTrialPass ||
          planType === "DAY" ||
          planType === "WEEKLY" ||
          planType === "DAY_PASS" ||
          planType === "WEEKLY_PASS"
        );
        const isMembershipExpired = Boolean(
          membership &&
          (membership.isExpired ||
            membership.status === "EXPIRED" ||
            (membership.endDate && new Date(membership.endDate).getTime() < Date.now()))
        );
        const hasActivePaidPrimary = Boolean(membership && !isMembershipExpired && !isTrialPass && membership.status === "ACTIVE");

        // Primary gym ONLY belongs to an active Monthly / 3-Month / 6-Month membership.
        // Never leak a previewed gym or trial-pass gym into Primary Gym.
        const resolvedName = hasActivePaidPrimary && fetchedGymName && fetchedGymName !== "FitZone Pro"
          ? fetchedGymName
          : "";
        const resolvedId = hasActivePaidPrimary && fetchedGymId && fetchedGymId !== "83431d3a-313a-450c-b78e-62732160b6ef"
          ? fetchedGymId
          : "";

        const activeCycle =
          !membership || isTrialPass
            ? 0
            : (typeof membership.cycleNumber === "number" ? Math.max(0, membership.cycleNumber) : 0);

        const nextVisitsRemaining =
          membership && !isMembershipExpired && typeof membership.primaryGymVisits === "number"
            ? Math.max(0, membership.primaryGymVisits)
            : 0;

        const next = {
          name: data.name || "Member",
          email: data.email || "",
          phone: data.phone || null,
          dob: data.dob || null,
          address: data.address || null,
          avatarUrl: finalAvatarUrl,
          visitsRemaining: nextVisitsRemaining,
          membershipStatus: membership
            ? (isMembershipExpired ? "EXPIRED" : membership.status)
            : "No Active Membership",
          gymApprovalStatus: membership && !isMembershipExpired
            ? (membership.gymApprovalStatus || "APPROVED")
            : null,
          gymApprovedAt: membership?.gymApprovedAt || null,
          perVisitRupees: membership && typeof membership.perVisitRupees === "number" ? membership.perVisitRupees : 0,
          planName: membership
            ? (membership.planName || plan?.name || "Monthly Membership")
            : "No Active Plan",
          primaryGymId: resolvedId,
          primaryGymName: resolvedName,
          primaryGymMonthlyPrice: hasActivePaidPrimary && typeof membership?.monthlyPrice === "number" && membership.monthlyPrice >= 0
            ? membership.monthlyPrice
            : null,
          primaryGymCreditCost: hasActivePaidPrimary && typeof membership?.creditCost === "number" && membership.creditCost >= 0
            ? membership.creditCost
            : null,
          membershipExpiry: membership ? new Date(membership.endDate).toLocaleDateString() : "N/A",
          currentMonth: activeCycle,
          totalMonths: membership?.maxCycles ?? 12,
          streak: Math.max(0, data.progress?.streak ?? 0),
          totalWorkouts: Math.max(0, data.progress?.totalWorkouts ?? 0),
          trainingHours: Math.max(0, data.progress?.trainingHours ?? 0),
          identityStage: data.progress?.identityStage || "Starter",
          memberSince: membership?.startDate 
            ? new Date(membership.startDate).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) 
            : (data.createdAt ? new Date(data.createdAt).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) : "Recently"),
          loading: false,
        };
        if (
          state.name === next.name &&
          state.email === next.email &&
          state.phone === next.phone &&
          state.dob === next.dob &&
          state.address === next.address &&
          state.avatarUrl === next.avatarUrl &&
          state.visitsRemaining === next.visitsRemaining &&
          state.membershipStatus === next.membershipStatus &&
          state.gymApprovalStatus === next.gymApprovalStatus &&
          state.gymApprovedAt === next.gymApprovedAt &&
          state.perVisitRupees === next.perVisitRupees &&
          state.planName === next.planName &&
          state.primaryGymId === next.primaryGymId &&
          state.primaryGymName === next.primaryGymName &&
          state.primaryGymMonthlyPrice === next.primaryGymMonthlyPrice &&
          state.primaryGymCreditCost === next.primaryGymCreditCost &&
          state.membershipExpiry === next.membershipExpiry &&
          state.currentMonth === next.currentMonth &&
          state.totalMonths === next.totalMonths &&
          state.streak === next.streak &&
          state.totalWorkouts === next.totalWorkouts &&
          state.trainingHours === next.trainingHours &&
          state.identityStage === next.identityStage &&
          state.memberSince === next.memberSince &&
          state.loading === next.loading
        ) {
          return state;
        }
        return next;
      });
      succeeded = true;
    } catch (err: any) {
      console.warn("Failed to fetch user profile:", err?.message || err);
    } finally {
      if (succeeded && epoch === profileEpoch) profileFetchedAt = Date.now();
    }
    })();

    profileFlight = run;
    run.finally(() => {
      if (profileFlight === run) profileFlight = null;
    });
    return run;
  },

  decrementVisits: () => {
    noteProfileMutation();
    set((state) => ({
      visitsRemaining: Math.max(0, state.visitsRemaining - 1),
    }));
  },

  holdProfileSnapshot: () => {
    noteProfileMutation();
  },

  incrementStreak: () => set((state) => ({
    streak: state.streak + 1,
  })),

  recordWorkout: (hours: number) => set((state) => ({
    totalWorkouts: state.totalWorkouts + 1,
    trainingHours: state.trainingHours + hours,
    streak: state.streak + 1,
    // recalculate progress slightly
    progressPercentage: Math.min(100, Math.round(((state.totalWorkouts + 1) / 75) * 100)),
  })),

  updatePlan: async () => ({
    success: false,
    message: "Pay for membership from checkout. Pine Labs confirms the payment before access starts.",
  }),

  purchaseGymPlan: async () => ({
    success: false,
    message: "Pay for membership from checkout. Pine Labs confirms the payment before access starts.",
  }),

  uploadAvatar: async (uri: string) => {
    try {
      const token = useAuthStore.getState().token;
      if (!token) throw new Error("Not authenticated");
      
      const data = await uploadProfilePicture(uri, token);
      noteProfileMutation();
      set({ avatarUrl: data.avatarUrl });
      return { success: true };
    } catch (err: any) {
      console.error("Failed to upload avatar:", err);
      return { success: false, message: err.message || "Upload failed" };
    }
  },

  updateVerificationDetails: async (payload) => {
    try {
      const token = useAuthStore.getState().token;
      if (!token) throw new Error("Not authenticated");
      const data = await apiFetch("/api/users/me", {
        method: "PATCH",
        token,
        body: JSON.stringify(payload),
      });
      noteProfileMutation();
      const updated = data?.user || {};
      set((state) => ({
        name: updated.name ?? state.name,
        phone: updated.phone !== undefined ? updated.phone : state.phone,
        dob: updated.dob !== undefined ? updated.dob : state.dob,
        address: updated.address !== undefined ? updated.address : state.address,
      }));
      return { success: true };
    } catch (err: any) {
      return { success: false, message: err?.message || "Could not update details." };
    }
  },
}),
    {
      name: "zonofit_user_state",
      storage: createJSONStorage(() => secureStorage),
      partialize: (state) => ({
        name: state.name,
        email: state.email,
        phone: state.phone,
        dob: state.dob,
        address: state.address,
        avatarUrl: state.avatarUrl,
        visitsRemaining: state.visitsRemaining,
        membershipStatus: state.membershipStatus,
        gymApprovalStatus: state.gymApprovalStatus,
        gymApprovedAt: state.gymApprovedAt,
        perVisitRupees: state.perVisitRupees,
        planName: state.planName,
        primaryGymId: state.primaryGymId,
        primaryGymName: state.primaryGymName,
        primaryGymMonthlyPrice: state.primaryGymMonthlyPrice,
        primaryGymCreditCost: state.primaryGymCreditCost,
        membershipExpiry: state.membershipExpiry,
        currentMonth: state.currentMonth,
        totalMonths: state.totalMonths,
        identityStage: state.identityStage,
        progressPercentage: state.progressPercentage,
        nextMilestone: state.nextMilestone,
        streak: state.streak,
        totalWorkouts: state.totalWorkouts,
        trainingHours: state.trainingHours,
        memberSince: state.memberSince,
      }),
    }
  )
);
