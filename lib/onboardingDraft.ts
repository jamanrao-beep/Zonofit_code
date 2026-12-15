import * as SecureStore from "expo-secure-store";
import { useAuthStore } from "@/store/useAuthStore";
import { useGuestStore } from "@/store/useGuestStore";

const DRAFT_KEY = "zonofit_onboarding_draft";

export type OnboardingStep = "city" | "gym" | "preview" | "experience" | "payment";

export type OnboardingDraft = {
  step: OnboardingStep;
  userId?: string;
  gymId?: string;
  gymName?: string;
  city?: string;
  address?: string;
  price?: string;
};

type ReplaceRouter = {
  replace: (href: any) => void;
};

let memory: OnboardingDraft | null = null;

function realName(name?: string | null) {
  return !!name && name !== "ZonoFit Member" && name !== "Google User";
}

export function getOnboardingDraft() {
  return memory;
}

export async function loadOnboardingDraft() {
  try {
    const raw = await SecureStore.getItemAsync(DRAFT_KEY);
    if (!raw) {
      memory = null;
      return null;
    }
    const parsed = JSON.parse(raw) as OnboardingDraft;
    if (!parsed?.step) {
      memory = null;
      return null;
    }
    const signedInId = useAuthStore.getState().user?.id;
    if (parsed.userId && signedInId && parsed.userId !== signedInId) {
      memory = null;
      await SecureStore.deleteItemAsync(DRAFT_KEY);
      return null;
    }
    memory = parsed;
    if (parsed.gymId && !useGuestStore.getState().selectedGymId) {
      useGuestStore.setState({
        selectedGymId: parsed.gymId,
        selectedGymName: parsed.gymName || null,
      });
    }
    return parsed;
  } catch {
    memory = null;
    return null;
  }
}

export async function saveOnboardingDraft(patch: Partial<OnboardingDraft> & { step: OnboardingStep }) {
  const signedInId = useAuthStore.getState().user?.id;
  const next: OnboardingDraft = {
    ...(memory || { step: patch.step }),
    ...patch,
    userId: signedInId || memory?.userId,
  };
  memory = next;
  await SecureStore.setItemAsync(DRAFT_KEY, JSON.stringify(next));
  if (next.gymId) {
    const guest = useGuestStore.getState();
    if (guest.selectedGymId !== next.gymId || (next.gymName && guest.selectedGymName !== next.gymName)) {
      useGuestStore.setState({
        selectedGymId: next.gymId,
        selectedGymName: next.gymName || guest.selectedGymName,
      });
    }
  }
}

export async function rememberSelectedGym(
  gymId: string,
  gymName?: string,
  extra?: { city?: string; address?: string; price?: string },
) {
  const prev = memory;
  const changedGym = !!prev?.gymId && prev.gymId !== gymId;
  const step: OnboardingStep =
    !changedGym && (prev?.step === "experience" || prev?.step === "payment")
      ? prev.step
      : "preview";
  await saveOnboardingDraft({
    step,
    gymId,
    gymName: gymName || prev?.gymName,
    city: extra?.city ?? prev?.city,
    address: extra?.address ?? prev?.address,
    price: extra?.price ?? prev?.price,
  });
}

export async function clearOnboardingDraft() {
  memory = null;
  try {
    await SecureStore.deleteItemAsync(DRAFT_KEY);
  } catch {
    // Already gone.
  }
}

function draftParams(draft: OnboardingDraft, extra?: Record<string, string>) {
  return {
    ...(extra || {}),
    ...(draft.gymId ? { gymId: draft.gymId } : {}),
    ...(draft.gymName ? { gymName: draft.gymName } : {}),
    ...(draft.city ? { city: draft.city } : {}),
    ...(draft.address ? { address: draft.address } : {}),
    ...(draft.price ? { price: draft.price } : {}),
  };
}

/** Where a signed-in member should land. A membership with a primary gym opens the app. Anything earlier reopens the screen they left. */
export function signedInEntryHref() {
  const { isOnboarded, user } = useAuthStore.getState();
  if (isOnboarded && user?.primaryGym) {
    return { href: "/(tabs)" as const };
  }

  const phoneDigits = (user?.phone || "").replace(/\D/g, "");
  const needsProfile = phoneDigits.length < 10 || !realName(user?.username);
  if (needsProfile) {
    return { href: "/(auth)/create-account" as const };
  }

  const draft = memory;
  if ((draft?.step === "payment" || draft?.step === "experience") && draft.gymId) {
    return {
      href: {
        pathname: draft.step === "payment" ? "/onboarding/order-summary" : "/onboarding/eligibility",
        params: draftParams(draft, draft.step === "payment" ? { mode: "purchase", isFirstTime: "true" } : {}),
      },
    };
  }
  if (draft?.step === "preview" && draft.gymId) {
    return {
      href: {
        pathname: `/gym/${draft.gymId}`,
        params: {
          name: draft.gymName || "",
          city: draft.city || "",
          address: draft.address || "",
          price: draft.price || "",
        },
      },
      viewingGym: true,
    };
  }
  if (draft?.step === "gym" || draft?.gymId) {
    return { href: "/onboarding/choose-gym" as const };
  }
  return { href: "/onboarding/select-city" as const };
}

export function openSignedInEntry(router: ReplaceRouter) {
  const entry = signedInEntryHref();
  if ("viewingGym" in entry && entry.viewingGym) {
    useAuthStore.getState().setIsViewingOnboardingGym(true);
  }
  router.replace(entry.href);
}
