import React, { useState, useEffect, useRef, useCallback } from "react";
import { 
  View, 
  Text, 
  StyleSheet, 
  Pressable, 
  ScrollView, 
  StatusBar, 
  Alert, 
  BackHandler,
  Image,
  ActivityIndicator,
  TextInput,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter, useLocalSearchParams } from "expo-router";
import { GymPlansModal } from "@/components/GymPlansModal";
import {
  isTrialPlanTier,
  normalizePlanTier,
  planDisplayTitle,
  planDurationBadge,
  type PlanTierKey,
} from "@/lib/pricingEngine";
import { Ionicons } from "@expo/vector-icons";
import { useAuthStore } from "@/store/useAuthStore";
import { useGuestStore } from "@/store/useGuestStore";
import { useAddressStore } from "@/store/useAddressStore";
import { useCreditsStore } from "@/store/useCreditsStore";
import { useUserStore } from "@/store/useUserStore";
import DeliveryAddressModal from "@/components/DeliveryAddressModal";
import { CREDIT_CASH_VALUE, CREDIT_FITNESS_VALUE } from "@/constants/credits";
import { apiFetch } from "@/lib/api";
import { ackBack } from "@/lib/tapAck";
import { getOnboardingDraft, saveOnboardingDraft } from "@/lib/onboardingDraft";
import { afterPaint } from "@/lib/afterPaint";
import { usePatientHint } from "@/lib/usePatientHint";

type MembershipOffer = {
  planType: PlanTierKey;
  planName: string;
  durationMonths: number;
  validityDays: number;
  isTrialPass: boolean;
  startDate: string | null;
  endDate: string | null;
  billPaise: number;
  launchCode: string | null;
  launchPercent: number;
  launchDiscountPaise: number;
  creatorName: string | null;
  code: string | null;
  discountPaise: number;
  discountPercent: number;
  waiverPaise: number;
  chargePaise: number;
  friendNote: string | null;
  totalVisits: number;
  mandatoryVisits: number;
  flexibleVisits: number;
  perVisitRupees: number;
  visitAllocationPaise: number;
  flexiblePaise: number;
  creditsToGrant: number;
  availableWalletCredits: number;
  inGracePeriod: boolean;
  useCreditsApplied: boolean;
  redeemCredits: number;
  creditDiscountPaise: number;
  remainingCredits: number;
  netPayablePaise: number;
};

function wholeNumber(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isInteger(n) ? n : null;
}

function readOffer(quote: any): MembershipOffer {
  const billPaise = wholeNumber(quote?.billPaise);
  const chargePaise = wholeNumber(quote?.chargePaise);
  const netPayablePaise = wholeNumber(quote?.netPayablePaise);
  const visitAllocationPaise = wholeNumber(quote?.visitAllocationPaise);
  const mandatoryVisits = wholeNumber(quote?.mandatoryVisits);
  const creditsToGrant = wholeNumber(quote?.creditsToGrant);
  const redeemCredits = wholeNumber(quote?.redeemCredits);
  const creditDiscountPaise = wholeNumber(quote?.creditDiscountPaise);
  const remainingCredits = wholeNumber(quote?.remainingCredits);
  const launchDiscountPaise = wholeNumber(quote?.launchDiscountPaise) ?? 0;
  const discountPaise = wholeNumber(quote?.discountPaise) ?? 0;
  const waiverPaise = wholeNumber(quote?.waiverPaise) ?? 0;
  const perVisitRupees = Number(quote?.perVisitRupees);
  if (
    billPaise === null || billPaise < 100 ||
    chargePaise === null || chargePaise < 0 ||
    netPayablePaise === null || netPayablePaise < 0 ||
    visitAllocationPaise === null || visitAllocationPaise < 0 ||
    mandatoryVisits === null || mandatoryVisits <= 0 ||
    creditsToGrant === null || creditsToGrant < 0 ||
    redeemCredits === null || redeemCredits < 0 ||
    creditDiscountPaise === null || creditDiscountPaise < 0 ||
    remainingCredits === null || remainingCredits < 0 ||
    !Number.isFinite(perVisitRupees) || perVisitRupees < 0
  ) {
    throw new Error("Could not load the membership price.");
  }
  const expectedCharge = Math.max(0, billPaise - launchDiscountPaise - discountPaise - waiverPaise);
  if (chargePaise !== expectedCharge || netPayablePaise !== chargePaise - creditDiscountPaise) {
    throw new Error("Could not load the membership price.");
  }
  if (netPayablePaise > 0 && netPayablePaise < 100) {
    throw new Error("Could not load the membership price.");
  }
  const planType = normalizePlanTier(quote?.planType);
  const isTrialPass = Boolean(quote?.isTrialPass || isTrialPlanTier(planType));
  const durationMonths = wholeNumber(quote?.durationMonths) ?? (planType === "SIX_MONTH" ? 6 : planType === "THREE_MONTH" ? 3 : planType === "MONTHLY" ? 1 : 0);
  const validityDays = wholeNumber(quote?.validityDays) ?? (planType === "DAY" ? 1 : planType === "WEEKLY" ? 7 : durationMonths * 30);
  const totalVisits = wholeNumber(quote?.totalVisits) ?? mandatoryVisits;
  const flexibleVisits = wholeNumber(quote?.flexibleVisits) ?? Math.max(0, totalVisits - mandatoryVisits);
  const flexiblePaise = wholeNumber(quote?.flexiblePaise) ?? Math.max(0, billPaise - visitAllocationPaise);
  const availableWalletCredits = wholeNumber(quote?.availableWalletCredits) ?? 0;
  const inGracePeriod = Boolean(quote?.inGracePeriod);
  const useCreditsApplied = Boolean(quote?.useCreditsApplied);

  return {
    planType,
    planName: typeof quote?.planName === "string" && quote.planName.trim() ? quote.planName : planDisplayTitle(planType),
    durationMonths,
    validityDays,
    isTrialPass,
    startDate: typeof quote?.startDate === "string" ? quote.startDate : null,
    endDate: typeof quote?.endDate === "string" ? quote.endDate : null,
    billPaise,
    launchCode: quote?.launchCode ? String(quote.launchCode) : null,
    launchPercent: Number(quote?.launchPercent || 0),
    launchDiscountPaise,
    creatorName: quote?.creatorName ? String(quote.creatorName) : null,
    code: quote?.code ? String(quote.code) : null,
    discountPaise,
    discountPercent: Number(quote?.discountPercent || 0),
    waiverPaise,
    chargePaise,
    friendNote: quote?.friendNote ? String(quote.friendNote) : null,
    totalVisits,
    mandatoryVisits,
    flexibleVisits,
    perVisitRupees,
    visitAllocationPaise,
    flexiblePaise,
    creditsToGrant,
    availableWalletCredits,
    inGracePeriod,
    useCreditsApplied,
    redeemCredits,
    creditDiscountPaise,
    remainingCredits,
    netPayablePaise,
  };
}

function rupeesLabel(amount: number): string {
  const rounded = Math.round(amount * 100) / 100;
  const whole = Math.abs(rounded - Math.round(rounded)) < 0.001;
  return rounded.toLocaleString("en-IN", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

function rupeesFromPaise(paise: number): string {
  const whole = paise % 100 === 0;
  return (paise / 100).toLocaleString("en-IN", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (err && typeof err === "object" && "message" in err && typeof err.message === "string") return err.message;
  return fallback;
}

export default function OrderSummaryScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ 
    mode?: string; 
    isFirstTime?: string;
    gymName?: string;
    gymId?: string;
    price?: string;
    mandatoryVisits?: string;
    city?: string;
    address?: string;
    planType?: string;
    eligibility?: string;
    previousGym?: string;
    previousPlatform?: string;
  }>();

  const { completeOnboarding, loading, token, user, isOnboarded } = useAuthStore();
  const { selectedGymName, selectedGymId } = useGuestStore();
  const { primaryGymName, primaryGymId, fetchProfile } = useUserStore();
  const { membershipInfo, fetchWallet } = useCreditsStore();
  const selectedAddress = useAddressStore((state) => {
    if (state.selectedAddressId) {
      const found = state.addresses.find((a) => a.id === state.selectedAddressId);
      if (found) return found;
    }
    return state.addresses.find((a) => a.isDefault) || state.addresses[0] || null;
  });

  const [isAddressModalOpen, setIsAddressModalOpen] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [codeDraft, setCodeDraft] = useState("");
  const [offer, setOffer] = useState<MembershipOffer | null>(null);
  const offerSeq = useRef(0);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [repricing, setRepricing] = useState(false);
  const [applyingCode, setApplyingCode] = useState(false);
  const [showPlansModal, setShowPlansModal] = useState(false);
  const [activePlanType, setActivePlanType] = useState<PlanTierKey>(() => normalizePlanTier(params.planType));
  const [useCreditsOptIn, setUseCreditsOptIn] = useState(false);
  const [liveGym, setLiveGym] = useState<{
    name?: string;
    address?: string;
    city?: string;
    landmark?: string;
    image?: string | null;
    monthlyPrice?: number | null;
  } | null>(null);
  const patient = usePatientHint(isProcessing);

  useEffect(() => {
    if (params.planType) {
      setActivePlanType(normalizePlanTier(params.planType));
    }
  }, [params.planType]);

  const isSelectedTrial = isTrialPlanTier(activePlanType);

  useEffect(() => {
    if (token) {
      fetchWallet(token);
      fetchProfile(token);
    }
  }, [token]);

  // Determine if the user is purchasing for the first time or repurchasing a full membership.
  const enteredFromRepurchase = params.mode === "repurchase";
  const existingIsTrial = Boolean(
    membershipInfo?.isTrialPass ||
      (membershipInfo?.planType && isTrialPlanTier(membershipInfo.planType))
  );
  const isExplicitRepurchase = enteredFromRepurchase && !existingIsTrial;
  const isExplicitPurchase = params.mode === "purchase" || params.isFirstTime === "true";
  const isRepurchaseMode =
    !isSelectedTrial &&
    (isExplicitRepurchase || (!isExplicitPurchase && !existingIsTrial && Boolean(isOnboarded && user?.primaryGym)));
  const isFirstTime = !isRepurchaseMode;

  // Gym display details — in repurchase mode, prefer user's actual primary gym over stale guest selection
  const draftGymId = getOnboardingDraft()?.gymId || "";
  const currentGymId = isRepurchaseMode
    ? (params.gymId || membershipInfo?.primaryGymId || primaryGymId || selectedGymId || "")
    : (params.gymId || selectedGymId || draftGymId || primaryGymId || membershipInfo?.primaryGymId || "");

  const handleLeaveOrderSummary = useCallback(() => {
    if (showPlansModal) {
      setShowPlansModal(false);
      return;
    }
    if (isAddressModalOpen) {
      setIsAddressModalOpen(false);
      return;
    }
    if (isProcessing) return;
    if (enteredFromRepurchase || !isFirstTime || !currentGymId) {
      ackBack(router, enteredFromRepurchase || !isFirstTime ? "/(tabs)" : "/onboarding/choose-gym");
      return;
    }
    const backParams = {
      gymId: currentGymId,
      gymName: params.gymName || selectedGymName || primaryGymName || "",
      city: params.city || "",
      address: params.address || "",
      price: params.price || "",
      planType: activePlanType,
    };
    saveOnboardingDraft({ step: "experience", ...backParams }).catch(() => {});
    ackBack(router, { pathname: "/onboarding/eligibility", params: backParams } as any);
  }, [
    showPlansModal,
    isAddressModalOpen,
    isProcessing,
    enteredFromRepurchase,
    isFirstTime,
    currentGymId,
    router,
    params.gymName,
    params.city,
    params.address,
    params.price,
    selectedGymName,
    primaryGymName,
    activePlanType,
  ]);

  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        handleLeaveOrderSummary();
        return true;
      });
      return () => sub.remove();
    }, [handleLeaveOrderSummary])
  );

  useFocusEffect(useCallback(() => {
    if (!isFirstTime || !currentGymId) return;
    saveOnboardingDraft({
      step: "payment",
      gymId: currentGymId,
      gymName: params.gymName || selectedGymName || primaryGymName || undefined,
      city: params.city,
      address: params.address,
      price: params.price,
      planType: activePlanType,
    }).catch(() => {});
  }, [isFirstTime, currentGymId, params.gymName, params.city, params.address, params.price, selectedGymName, primaryGymName, activePlanType]));
  useEffect(() => {
    if (!currentGymId) {
      setLiveGym(null);
      return;
    }
    let cancelled = false;
    apiFetch(`/api/gyms/${encodeURIComponent(currentGymId)}`, { silent: true })
      .then((data) => {
        if (cancelled || !data?.id) return;
        const imgList = Array.isArray(data.imageUrls) ? data.imageUrls : [];
        const resolvedImg =
          (typeof data.exteriorImageUrl === "string" && data.exteriorImageUrl) ||
          (typeof imgList[0] === "string" && imgList[0]) ||
          (typeof data.logoUrl === "string" && data.logoUrl) ||
          null;
        setLiveGym({
          name: typeof data.name === "string" ? data.name : undefined,
          address: typeof data.address === "string" ? data.address : undefined,
          city: typeof data.city === "string" ? data.city : undefined,
          landmark: typeof data.landmark === "string" ? data.landmark : undefined,
          image: resolvedImg,
          monthlyPrice: typeof data.monthlyPrice === "number" && data.monthlyPrice > 0 ? data.monthlyPrice : null,
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [currentGymId]);

  const displayGymName =
    liveGym?.name ||
    params.gymName ||
    membershipInfo?.gymName ||
    primaryGymName ||
    user?.primaryGym ||
    selectedGymName ||
    "Your Primary Gym";
  const gymInitial = displayGymName.trim().charAt(0).toUpperCase() || "Z";
  const liveLocationText = [liveGym?.landmark, liveGym?.address, liveGym?.city].filter(Boolean).join(", ");
  const storeLocationText = [
    membershipInfo?.gymLandmark,
    membershipInfo?.gymAddress,
    membershipInfo?.gymCity,
  ].filter(Boolean).join(", ");
  const gymLocation =
    liveLocationText ||
    storeLocationText ||
    params.address ||
    params.city ||
    selectedAddress?.city ||
    "Partner Gym";
  const gymImage = liveGym?.image || null;

  const quotedGymName =
    liveGym?.name ||
    (typeof params.gymName === "string" ? params.gymName : "") ||
    membershipInfo?.gymName ||
    primaryGymName ||
    selectedGymName ||
    "";
  const showMoney = Boolean(offer) && !repricing;

  const loadOffer = async (creatorCode?: string) => {
    if (!token || token.startsWith("mock_")) {
      setOffer(null);
      setQuoteError("Sign in with your phone number before paying.");
      return;
    }
    const gymId = params.gymId || currentGymId;
    if (!gymId) {
      setOffer(null);
      setQuoteError("Choose a gym before paying.");
      return;
    }
    const seq = ++offerSeq.current;
    try {
      const quote = await apiFetch("/api/membership/quote", {
        method: "POST",
        token,
        body: JSON.stringify({
          primaryGymId: gymId,
          planType: activePlanType,
          useCredits: useCreditsOptIn,
          ...(quotedGymName ? { gymName: quotedGymName } : {}),
          ...(creatorCode ? { creatorCode } : {}),
        }),
      });
      if (seq !== offerSeq.current) return;
      const next = readOffer(quote);
      setOffer(next);
      setQuoteError(null);
      return next;
    } catch (err: unknown) {
      if (seq !== offerSeq.current) return;
      if (!creatorCode) {
        setOffer(null);
        setQuoteError(errorMessage(err, "Could not load the membership price."));
      }
      throw err;
    } finally {
      if (seq === offerSeq.current) setRepricing(false);
    }
  };

  useEffect(() => {
    if (!token || token.startsWith("mock_") || !currentGymId) {
      setOffer(null);
      return;
    }
    setOffer(null);
    setQuoteError(null);
    loadOffer().catch(() => {});
    // The saved launch discount should appear before a code is typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, currentGymId, activePlanType, useCreditsOptIn]);

  const applyOfferCode = () => {
    const typed = codeDraft.trim();
    if (!typed || applyingCode) return;
    if (!token || token.startsWith("mock_")) {
      setCodeError("Sign in with your phone number before using a code.");
      return;
    }
    const gymId = params.gymId || currentGymId;
    if (!gymId) {
      setCodeError("Choose a gym before using a code.");
      return;
    }
    setApplyingCode(true);
    setCodeError(null);
    void (async () => {
      try {
        const next = await loadOffer(typed);
        if (!next) return;
        setCodeDraft("");
      } catch (err: unknown) {
        setCodeError(errorMessage(err, "Could not apply that code."));
      } finally {
        setApplyingCode(false);
      }
    })();
  };

  const handleProceed = () => {
    if (isProcessing || applyingCode || repricing || !offer) return;
    if (codeDraft.trim()) {
      Alert.alert("Offer code", "Apply the code, or clear it, before you pay.");
      return;
    }
    if (!selectedAddress) {
      Alert.alert(
        "Delivery Address Required",
        "Please provide a delivery address to complete your order.",
        [
          { text: "Add Address", onPress: () => setIsAddressModalOpen(true) },
          { text: "Cancel", style: "cancel" }
        ]
      );
      return;
    }

    const shown = offer;
    setIsProcessing(true);
    afterPaint(() => {
      void (async () => {
        try {
          const fresh = await loadOffer(shown.code || undefined);
          if (!fresh) {
            Alert.alert("Price unavailable", "Could not load the membership price.");
            return;
          }
          const priceMoved =
            fresh.planType !== shown.planType ||
            fresh.totalVisits !== shown.totalVisits ||
            fresh.validityDays !== shown.validityDays ||
            fresh.netPayablePaise !== shown.netPayablePaise ||
            fresh.billPaise !== shown.billPaise ||
            fresh.mandatoryVisits !== shown.mandatoryVisits ||
            fresh.creditsToGrant !== shown.creditsToGrant ||
            fresh.creditDiscountPaise !== shown.creditDiscountPaise ||
            fresh.launchDiscountPaise !== shown.launchDiscountPaise ||
            fresh.discountPaise !== shown.discountPaise ||
            fresh.waiverPaise !== shown.waiverPaise;
          if (priceMoved) {
            Alert.alert("Price updated", "The membership amount changed. Review it, then continue.");
            return;
          }

          const city =
            liveGym?.city ||
            membershipInfo?.gymCity ||
            selectedAddress?.city ||
            (typeof params.city === "string" ? params.city : "") ||
            user?.city ||
            "";
          const targetGymId = params.gymId || currentGymId;
          if (!targetGymId) {
            Alert.alert("Select a gym", "Please choose your primary gym before checking out.");
            return;
          }

          const paid = await completeOnboarding(city, targetGymId, activePlanType, {
            planType: activePlanType,
            useCredits: useCreditsOptIn,
            ...(params.eligibility ? { eligibility: String(params.eligibility) } : {}),
            ...(params.previousGym ? { previousGym: String(params.previousGym) } : {}),
            ...(params.previousPlatform ? { previousPlatform: String(params.previousPlatform) } : {}),
            ...(quotedGymName ? { gymName: quotedGymName } : {}),
            address: selectedAddress ? `${selectedAddress.flatHouse}, ${selectedAddress.areaStreet}` : undefined,
            ...(selectedAddress?.city || city ? { city: selectedAddress?.city || city } : {}),
            state: selectedAddress?.state,
            pincode: selectedAddress?.pincode,
            ...(fresh.code ? { creatorCode: fresh.code } : {}),
          });
          if (token) {
            await fetchWallet(token, { force: true });
          }

          const grantedVisits = paid?.nextVisits ?? fresh.mandatoryVisits;
          router.replace({
            pathname: "/onboarding/welcome",
            params: {
              credits: typeof paid?.newCreditBalance === "number" ? String(paid.newCreditBalance) : "",
              gymName: displayGymName,
              visits: String(grantedVisits),
              price: String(fresh.netPayablePaise / 100),
              orderId: paid?.orderId || "",
              scheduledStartDate: paid?.scheduledStartDate || "",
              nextVisits: String(grantedVisits),
              redeemedCredits: String(fresh.redeemCredits || 0),
              planType: paid?.planType || fresh.planType,
              planName: paid?.planName || fresh.planName,
            },
          } as any);
        } catch (e: any) {
          Alert.alert("Payment Error", e?.message || "Could not complete payment. Please try again.");
        } finally {
          setIsProcessing(false);
        }
      })();
    });
  };

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <StatusBar barStyle="dark-content" />

      {/* Header with Dynamic Title based on First-Time Purchase vs Repurchase */}
      <View style={styles.header}>
        <Pressable 
          onPress={handleLeaveOrderSummary}
          style={styles.backButton}
          hitSlop={10}
        >
          <Ionicons name="arrow-back" size={22} color="#111827" />
        </Pressable>
        <View style={styles.headerTextContainer}>
          <Text style={styles.headerTitle}>
            {isSelectedTrial
              ? `Buy ${planDisplayTitle(activePlanType)}`
              : isFirstTime
                ? "Purchase Membership"
                : "Repurchase Membership"}
          </Text>
          <Text style={styles.headerSubtitle}>
            {isSelectedTrial
              ? "Try this gym first. No lock-in, Month stays 0 / 12."
              : isFirstTime
                ? "Your gym. Your routine. Start your journey."
                : "Your gym. Your routine. Keep going."}
          </Text>
        </View>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView 
        showsVerticalScrollIndicator={false} 
        contentContainerStyle={styles.scrollContent}
      >
        {/* Gym Card (Clean Card with Primary Gym Name - No Image Banner) */}
        <View style={styles.gymCard}>
          <View style={styles.gymInfoRow}>
            {gymImage ? (
              <Image source={{ uri: gymImage }} style={styles.gymImageThumb} resizeMode="cover" />
            ) : (
              <View style={styles.gymMonogram}>
                <Text style={styles.gymMonogramText}>{gymInitial}</Text>
              </View>
            )}

            <View style={styles.gymTextDetails}>
              <View style={styles.gymNameRow}>
                <Text style={styles.gymNameText} numberOfLines={1}>
                  {displayGymName}
                </Text>
                <Ionicons 
                  name="checkmark-circle" 
                  size={16} 
                  color="#16A34A" 
                  style={{ marginLeft: 4 }} 
                />
              </View>
              <Text style={styles.gymLocationText}>
                {gymLocation}
              </Text>
            </View>

            <View style={styles.primaryBadge}>
              <Text style={styles.primaryBadgeText}>
                {isSelectedTrial ? "Pass Gym" : isFirstTime ? "Selected Gym" : "Your Primary Gym"}
              </Text>
            </View>
          </View>
        </View>

        {/* Plan Header Card */}
        <View style={styles.planCard}>
          <View style={styles.planHeaderRow}>
            <View>
              <Text style={styles.planTitle}>{planDisplayTitle(activePlanType)}</Text>
              <Text style={styles.planPrice}>
                {showMoney && offer ? `₹${rupeesFromPaise(offer.billPaise)}` : "…"}
              </Text>
              {quoteError ? <Text style={styles.creatorError}>{quoteError}</Text> : null}
            </View>
            <View style={styles.durationBadge}>
              <Text style={styles.durationBadgeText}>{planDurationBadge(activePlanType)}</Text>
            </View>
          </View>
          <Text style={styles.planSubtitle}>
            {showMoney && offer?.startDate && offer?.endDate
              ? (() => {
                  const fmt = (iso: string) =>
                    new Date(iso).toLocaleDateString("en-IN", {
                      timeZone: "Asia/Kolkata",
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                    });
                  const s = fmt(offer.startDate);
                  const e = fmt(offer.endDate);
                  return offer.validityDays <= 1
                    ? `Valid on ${s} · ${offer.totalVisits} visit at ${displayGymName}`
                    : `Valid ${s} to ${e} · ${offer.totalVisits} total visits`;
                })()
              : isSelectedTrial
                ? "Single-gym trial pass. Does not count toward 12-month journey."
                : isFirstTime
                  ? "Your gym. Your progress. Start your fitness experience."
                  : "Your gym. Your progress. Same great experience."}
          </Text>
          <Pressable
            onPress={() => {
              const basePrice =
                liveGym?.monthlyPrice && liveGym.monthlyPrice > 0
                  ? liveGym.monthlyPrice
                  : Number(params.price) > 0
                    ? Number(params.price)
                    : 0;
              if (basePrice <= 0) {
                Alert.alert("Price unavailable", "This gym's base price is still loading. Please try again in a moment.");
                return;
              }
              setShowPlansModal(true);
            }}
            style={{
              marginTop: 10,
              alignSelf: "flex-start",
              backgroundColor: "#F0FDF4",
              borderWidth: 1,
              borderColor: "#BBF7D0",
              borderRadius: 10,
              paddingHorizontal: 12,
              paddingVertical: 7,
            }}
          >
            <Text style={{ fontSize: 12, fontWeight: "700", color: "#1F7A3F" }}>
              View other plans (Day, Weekly, 3-Month, 6-Month) ›
            </Text>
          </Pressable>
        </View>

        {/* Breakdown Section: Trial summary for Day/Weekly, Calculator Split for Monthly/3M/6M */}
        {isSelectedTrial ? (
          <View style={styles.breakdownSection}>
            <Text style={styles.sectionTitle}>What's included</Text>
            <View style={styles.breakdownCard}>
              <View style={styles.breakdownRow}>
                <View style={styles.iconBox}>
                  <Ionicons name="ticket-outline" size={20} color="#166534" />
                </View>
                <View style={styles.breakdownDetails}>
                  <Text style={styles.breakdownItemTitle}>
                    {activePlanType === "WEEKLY" ? "3 Visits · 7 Days" : "1 Visit · 1 Day"}
                  </Text>
                  <Text style={styles.breakdownItemSub}>
                    Valid only at {displayGymName} · No credits included · Month stays 0 / 12
                  </Text>
                </View>
                <View style={styles.breakdownPriceCol}>
                  <Text style={styles.breakdownItemPrice}>
                    {showMoney && offer ? `₹${rupeesFromPaise(offer.billPaise)}` : "…"}
                  </Text>
                  <Text style={styles.breakdownPriceSub}>
                    {showMoney && offer ? `(₹${rupeesLabel(offer.perVisitRupees)}/visit)` : "(loading…)"}
                  </Text>
                </View>
              </View>
            </View>
          </View>
        ) : (
        <View style={styles.breakdownSection}>
          <Text style={styles.sectionTitle}>How your membership breaks down</Text>

          <View style={styles.breakdownCard}>
            {showMoney && offer && offer.totalVisits > 0 ? (
              <View style={{ flexDirection: "row", gap: 1, height: 14, marginBottom: 14, borderRadius: 4, overflow: "hidden" }}>
                {Array.from({ length: offer.totalVisits }, (_, i) => (
                  <View
                    key={i}
                    style={{
                      flex: 1,
                      backgroundColor: i < offer.mandatoryVisits ? "#35782B" : "#90BA2A",
                      opacity: i < offer.mandatoryVisits ? 1 : 0.65,
                    }}
                  />
                ))}
              </View>
            ) : null}

            {/* Mandatory Visits Row */}
            <View style={styles.breakdownRow}>
              <View style={styles.iconBox}>
                <Ionicons name="calendar-outline" size={20} color="#166534" />
              </View>
              <View style={styles.breakdownDetails}>
                <Text style={styles.breakdownItemTitle}>Mandatory Visits</Text>
                <Text style={styles.breakdownItemSub}>
                  {showMoney && offer
                    ? offer.durationMonths > 1
                      ? `${offer.mandatoryVisits} visits (${offer.durationMonths} months · 10/mo, primary gym only)`
                      : `${offer.mandatoryVisits} visits (primary gym only)`
                    : "…"}
                </Text>
              </View>
              <View style={styles.breakdownPriceCol}>
                <Text style={styles.breakdownItemPrice}>
                  {showMoney && offer ? `₹${rupeesFromPaise(offer.visitAllocationPaise)}` : "…"}
                </Text>
                <Text style={styles.breakdownPriceSub}>
                  {showMoney && offer ? `(₹${rupeesLabel(offer.perVisitRupees)} per visit)` : "(loading…)"}
                </Text>
              </View>
            </View>

            <View style={styles.divider} />

            {/* Flexible Credits Row */}
            <View style={styles.breakdownRow}>
              <View style={styles.iconBox}>
                <Ionicons name="wallet-outline" size={20} color="#166534" />
              </View>
              <View style={styles.breakdownDetails}>
                <Text style={styles.breakdownItemTitle}>Flexible Credits</Text>
                <Text style={styles.breakdownItemSub}>
                  {showMoney && offer
                    ? `${offer.creditsToGrant} credits (${offer.flexibleVisits} flexible visits · use anywhere)`
                    : "Calculating credits…"}
                </Text>
              </View>
              <View style={styles.breakdownPriceCol}>
                <Text style={styles.breakdownItemPrice}>
                  {showMoney && offer ? `₹${rupeesFromPaise(offer.flexiblePaise)}` : "…"}
                </Text>
                <Text style={styles.breakdownPriceSub}>(₹{CREDIT_FITNESS_VALUE} per credit)</Text>
              </View>
            </View>

            <View style={styles.divider} />

            {/* Total Value Row */}
            <View style={styles.totalValueRow}>
              <Text style={styles.totalValueLabel}>Total Membership Value</Text>
              <Text style={styles.totalValueAmount}>
                {showMoney && offer ? `₹${rupeesFromPaise(offer.billPaise)}` : "…"}
              </Text>
            </View>
          </View>
        </View>
        )}

        {showMoney && offer && !offer.inGracePeriod && offer.availableWalletCredits > 0 ? (
          <Pressable
            onPress={() => setUseCreditsOptIn((prev) => !prev)}
            style={{
              backgroundColor: useCreditsOptIn ? "#ECFDF5" : "#FFFFFF",
              borderWidth: 1,
              borderColor: useCreditsOptIn ? "#1F7A3F" : "#E5E7EB",
              borderRadius: 16,
              padding: 14,
              marginBottom: 14,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text style={{ fontSize: 14, fontWeight: "700", color: "#111827" }}>
                Use ZonoFit Credits
              </Text>
              <Text style={{ fontSize: 12, color: "#4B5563", marginTop: 2 }}>
                {offer.availableWalletCredits} credits available (₹{CREDIT_CASH_VALUE}/credit, 20% transfer cut)
              </Text>
            </View>
            <View
              style={{
                width: 24,
                height: 24,
                borderRadius: 7,
                borderWidth: 2,
                borderColor: useCreditsOptIn ? "#1F7A3F" : "#9CA3AF",
                backgroundColor: useCreditsOptIn ? "#1F7A3F" : "#FFFFFF",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {useCreditsOptIn ? <Ionicons name="checkmark" size={14} color="#FFFFFF" /> : null}
            </View>
          </Pressable>
        ) : null}

        <View style={styles.creatorCard}>
          <Text style={styles.sectionTitle}>Offer &amp; referral code</Text>
          {activePlanType === "MONTHLY" ? (
            <>
              <Text style={styles.creatorHint}>
                Monthly memberships only. Use a creator code, launch code, or friend&apos;s referral code (friend invite rewards them after your first visit).
              </Text>
              <View style={styles.creatorRow}>
                <TextInput
                  value={codeDraft}
                  onChangeText={(value) => {
                    setCodeDraft(value.toUpperCase());
                    setCodeError(null);
                    if (offer?.code) {
                      setRepricing(true);
                      void loadOffer().catch(() => {});
                    }
                  }}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  placeholder="Enter creator or offer code"
                  placeholderTextColor="#9CA3AF"
                  style={{
                    flex: 1,
                    height: 48,
                    borderRadius: 14,
                    borderWidth: 1,
                    borderColor: "#E5E7EB",
                    backgroundColor: "#F9FAFB",
                    paddingHorizontal: 14,
                    fontSize: 15,
                    fontWeight: "700",
                    color: "#111827",
                    letterSpacing: 0.4,
                  }}
                />
                <Pressable
                  onPress={applyOfferCode}
                  disabled={applyingCode || !codeDraft.trim()}
                  style={[styles.applyButton, (applyingCode || !codeDraft.trim()) && styles.applyButtonDisabled]}
                >
                  {applyingCode ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.applyButtonText}>Apply</Text>
                  )}
                </Pressable>
              </View>
              {offer?.code && !repricing ? (
                <Text style={styles.creatorApplied}>
                  {offer.creatorName ? `${offer.creatorName} · ` : ""}{offer.code} · {offer.discountPercent}% off
                </Text>
              ) : null}
              {offer?.launchCode && offer.launchDiscountPaise > 0 ? (
                <Text style={styles.creatorApplied}>
                  {offer.launchCode} · {offer.launchPercent}% off your membership
                </Text>
              ) : null}
              {offer?.friendNote ? <Text style={styles.creatorApplied}>{offer.friendNote}</Text> : null}
              {codeError ? <Text style={styles.creatorError}>{codeError}</Text> : null}
            </>
          ) : (
            <Text style={styles.creatorHint}>
              Referral and creator codes apply to Monthly memberships only.
            </Text>
          )}
        </View>

        {/* Pricing Summary Calculation */}
        <View style={styles.pricingSummaryCard}>
          <View style={styles.priceRow}>
            <Text style={styles.priceRowLabel}>Membership Total</Text>
            <Text style={styles.priceRowValue}>
              {showMoney && offer ? `₹${rupeesFromPaise(offer.billPaise)}` : "…"}
            </Text>
          </View>
          {showMoney && offer && offer.launchDiscountPaise > 0 ? (
            <View style={styles.priceRow}>
              <Text style={styles.creditDeductionLabel}>
                Launch offer{offer.launchCode ? ` · ${offer.launchCode}` : ""}{offer.launchPercent ? ` · ${offer.launchPercent}%` : ""}
              </Text>
              <Text style={styles.creditDeductionValue}>-₹{rupeesFromPaise(offer.launchDiscountPaise)}</Text>
            </View>
          ) : null}
          {showMoney && offer && offer.discountPaise > 0 ? (
            <View style={styles.priceRow}>
              <Text style={styles.creditDeductionLabel}>
                Creator discount{offer.code ? ` · ${offer.code}` : ""}
              </Text>
              <Text style={styles.creditDeductionValue}>-₹{rupeesFromPaise(offer.discountPaise)}</Text>
            </View>
          ) : null}
          {showMoney && offer && offer.waiverPaise > 0 ? (
            <View style={styles.priceRow}>
              <Text style={styles.creditDeductionLabel}>Referral month</Text>
              <Text style={styles.creditDeductionValue}>-₹{rupeesFromPaise(offer.waiverPaise)}</Text>
            </View>
          ) : null}
          {showMoney && offer && offer.creditDiscountPaise > 0 ? (
            <>
              <View style={styles.priceRow}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={styles.creditDeductionLabel}>ZonoFit Credits Applied</Text>
                  <Text style={styles.breakdownPriceSub}>
                    {offer.redeemCredits} credits × ₹{CREDIT_CASH_VALUE}/credit
                  </Text>
                </View>
                <Text style={styles.creditDeductionValue}>
                  -₹{rupeesFromPaise(offer.creditDiscountPaise)}
                </Text>
              </View>
              {offer.remainingCredits > 0 ? (
                <Text style={[styles.breakdownPriceSub, { marginTop: -4, marginBottom: 6 }]}>
                  {offer.remainingCredits} extra credits will remain in your wallet
                </Text>
              ) : null}
            </>
          ) : null}

          <View style={styles.divider} />

          <View style={styles.payNowRow}>
            <Text style={styles.payNowLabel}>Net Payable Now</Text>
            <Text style={styles.payNowAmount}>
              {showMoney && offer ? `₹${rupeesFromPaise(offer.netPayablePaise)}` : "…"}
            </Text>
          </View>
        </View>

        {/* Info Note Callout */}
        <View style={styles.infoCallout}>
          <Ionicons 
            name="information-circle-outline" 
            size={18} 
            color="#6B7280" 
            style={{ marginRight: 8, marginTop: 1 }} 
          />
          <Text style={styles.infoCalloutText}>
            {!showMoney || !offer
              ? quoteError || "The membership price, visits, and credits load from your gym before you can pay."
              : offer.isTrialPass
                ? `This ${offer.planName} includes ${offer.totalVisits} visit${offer.totalVisits === 1 ? "" : "s"} at ${displayGymName} with 0 wallet credits. Valid for ${offer.validityDays} day${offer.validityDays === 1 ? "" : "s"} and does not count toward your 12-month journey.`
                : isFirstTime
                  ? `Mandatory visits and wallet credits are separate benefits. ${offer.mandatoryVisits} mandatory visits and ${offer.creditsToGrant} wallet credits are added when this membership starts.`
                  : offer.creditDiscountPaise > 0
                    ? `${offer.redeemCredits} wallet credits are converted at ₹${CREDIT_CASH_VALUE}/credit (-₹${rupeesFromPaise(offer.creditDiscountPaise)}). If your current plan is still active, your next ${offer.mandatoryVisits} visits begin when it expires.`
                    : `Your next ${offer.mandatoryVisits} mandatory visits and ${offer.creditsToGrant} wallet credits begin when your current membership period ends.`}
          </Text>
        </View>

        {/* Delivery & Billing Address Card */}
        <View style={styles.addressCard}>
          <View style={styles.addressHeaderRow}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Ionicons name="location-sharp" size={17} color="#1F7A3E" style={{ marginRight: 6 }} />
              <Text style={styles.addressSectionTitle}>Delivery & Billing Address</Text>
            </View>
            <Pressable onPress={() => setIsAddressModalOpen(true)} hitSlop={8}>
              <Text style={styles.addressActionText}>
                {selectedAddress ? "Change" : "+ Add"}
              </Text>
            </Pressable>
          </View>

          {selectedAddress ? (
            <View style={styles.selectedAddressContainer}>
              <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 3 }}>
                <Text style={styles.addressNameText}>{selectedAddress.fullName}</Text>
                <View style={styles.defaultBadge}>
                  <Text style={styles.defaultBadgeText}>Default</Text>
                </View>
              </View>
              <Text style={styles.addressPhoneText}>+91 {selectedAddress.phoneNumber}</Text>
              <Text style={styles.addressBodyText}>
                {selectedAddress.flatHouse}, {selectedAddress.areaStreet}
              </Text>
              {selectedAddress.landmark ? (
                <Text style={styles.addressLandmarkText}>
                  Landmark: {selectedAddress.landmark}
                </Text>
              ) : null}
              <Text style={styles.addressCityText}>
                {selectedAddress.city}, {selectedAddress.state} - {selectedAddress.pincode}
              </Text>
            </View>
          ) : (
            <Pressable
              style={styles.addAddressBox}
              onPress={() => setIsAddressModalOpen(true)}
            >
              <Ionicons name="add-circle-outline" size={20} color="#1F7A3E" />
              <Text style={styles.addAddressPromptText}>Add your delivery address</Text>
            </Pressable>
          )}
        </View>
      </ScrollView>

      {/* Bottom Sticky Action Footer */}
      <View style={styles.bottomFooter}>
        <Pressable 
          style={[styles.proceedButton, (!showMoney || loading || isProcessing || applyingCode) && styles.proceedButtonDisabled]} 
          onPress={handleProceed}
          disabled={!showMoney || loading || isProcessing || applyingCode}
        >
          {loading || isProcessing ? (
            patient ? <Text style={styles.proceedButtonText}>Thank you for being patient.</Text> : <ActivityIndicator color="#FFFFFF" />
          ) : (
            <View style={styles.proceedButtonContent}>
              <Text style={styles.proceedButtonText}>Proceed to Pay</Text>
              <Ionicons name="arrow-forward" size={18} color="#FFFFFF" style={{ marginLeft: 6 }} />
            </View>
          )}
        </Pressable>

        <View style={styles.securityRow}>
          <Ionicons name="lock-closed" size={12} color="#6B7280" />
          <Text style={styles.securityText}>Secure payment. You pay the amount shown above.</Text>
        </View>
      </View>

      {/* Delivery Address Modal */}
      <DeliveryAddressModal
        visible={isAddressModalOpen}
        onClose={() => setIsAddressModalOpen(false)}
        initialAddress={selectedAddress}
      />
      <GymPlansModal
        visible={showPlansModal}
        gymName={liveGym?.name || params.gymName || "Selected Gym"}
        monthlyPrice={
          liveGym?.monthlyPrice && liveGym.monthlyPrice > 0
            ? liveGym.monthlyPrice
            : Number(params.price) > 0
              ? Number(params.price)
              : 0
        }
        onClose={() => setShowPlansModal(false)}
        onSelectPlan={(plan) => {
          setShowPlansModal(false);
          setCodeError(null);
          if (plan.tier !== "MONTHLY") setCodeDraft("");
          setQuoteError(null);
          setRepricing(true);
          setActivePlanType(plan.tier);
          router.setParams({ planType: plan.tier } as any);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F8FAF8",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 12,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderColor: "#F3F4F6",
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: "center",
    alignItems: "center",
  },
  headerTextContainer: {
    alignItems: "center",
    flex: 1,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: "#111827",
    letterSpacing: -0.3,
  },
  headerSubtitle: {
    fontSize: 12,
    color: "#6B7280",
    marginTop: 2,
    fontWeight: "500",
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 32,
  },
  gymCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
    padding: 16,
  },
  primaryBadge: {
    backgroundColor: "#ECFDF5",
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  primaryBadgeText: {
    fontSize: 10.5,
    fontWeight: "700",
    color: "#166534",
  },
  gymInfoRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  gymImageThumb: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "#F3F4F6",
    marginRight: 12,
  },
  gymMonogram: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#1F7A3E",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  gymMonogramText: {
    color: "#FFFFFF",
    fontSize: 20,
    fontWeight: "900",
  },
  gymTextDetails: {
    flex: 1,
  },
  gymNameRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  gymNameText: {
    fontSize: 16,
    fontWeight: "800",
    color: "#111827",
  },
  gymLocationText: {
    fontSize: 12.5,
    color: "#6B7280",
    marginTop: 2,
    fontWeight: "500",
  },
  planCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },
  planHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  planTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#111827",
  },
  planPrice: {
    fontSize: 28,
    fontWeight: "900",
    color: "#111827",
    letterSpacing: -0.5,
    marginTop: 2,
  },
  durationBadge: {
    backgroundColor: "#F0FDF4",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#DCFCE7",
  },
  durationBadgeText: {
    fontSize: 11.5,
    fontWeight: "800",
    color: "#166534",
  },
  planSubtitle: {
    fontSize: 12,
    color: "#6B7280",
    marginTop: 8,
    fontWeight: "500",
  },
  breakdownSection: {
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: "#111827",
    marginBottom: 10,
    letterSpacing: -0.2,
  },
  breakdownCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },
  breakdownRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 4,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: "#F0FDF4",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
    borderWidth: 1,
    borderColor: "#DCFCE7",
  },
  breakdownDetails: {
    flex: 1,
  },
  breakdownItemTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#111827",
  },
  breakdownItemSub: {
    fontSize: 11.5,
    color: "#6B7280",
    marginTop: 2,
    fontWeight: "500",
  },
  breakdownPriceCol: {
    alignItems: "flex-end",
  },
  breakdownItemPrice: {
    fontSize: 15,
    fontWeight: "800",
    color: "#111827",
  },
  breakdownPriceSub: {
    fontSize: 11,
    color: "#6B7280",
    marginTop: 2,
    fontWeight: "500",
  },
  divider: {
    height: 1,
    backgroundColor: "#F3F4F6",
    marginVertical: 12,
  },
  totalValueRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 2,
  },
  totalValueLabel: {
    fontSize: 14,
    fontWeight: "700",
    color: "#111827",
  },
  totalValueAmount: {
    fontSize: 16,
    fontWeight: "800",
    color: "#111827",
  },
  previousCreditsCard: {
    backgroundColor: "#F0FDF4",
    borderRadius: 20,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1.5,
    borderColor: "#22C55E",
  },
  previousCreditsHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  creditsIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: "#DCFCE7",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },
  previousCreditsTextCol: {
    flex: 1,
    paddingRight: 8,
  },
  previousCreditsTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: "#111827",
  },
  previousCreditsSub: {
    fontSize: 11,
    color: "#4B5563",
    marginTop: 2,
    lineHeight: 15,
  },
  creditsSubCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 12,
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#DCFCE7",
  },
  creditsSubCol: {
    flex: 1,
  },
  creditsSubLabel: {
    fontSize: 11,
    color: "#6B7280",
    fontWeight: "600",
  },
  creditsSubValue: {
    fontSize: 15,
    fontWeight: "900",
    color: "#111827",
    marginTop: 3,
  },
  creditsFormulaText: {
    fontSize: 10,
    color: "#9CA3AF",
    marginTop: 2,
  },
  creditsVerticalDivider: {
    width: 1,
    height: 36,
    backgroundColor: "#E5E7EB",
    marginHorizontal: 10,
  },
  creatorCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },
  creatorHint: {
    fontSize: 12.5,
    color: "#6B7280",
    fontWeight: "500",
    marginTop: -4,
    marginBottom: 12,
  },
  creatorRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  applyButton: {
    marginLeft: 10,
    height: 48,
    paddingHorizontal: 16,
    borderRadius: 14,
    backgroundColor: "#166534",
    alignItems: "center",
    justifyContent: "center",
  },
  applyButtonDisabled: {
    opacity: 0.45,
  },
  applyButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
  },
  creatorApplied: {
    marginTop: 10,
    fontSize: 13,
    fontWeight: "700",
    color: "#166534",
  },
  creatorError: {
    marginTop: 10,
    fontSize: 13,
    fontWeight: "600",
    color: "#B91C1C",
  },
  pricingSummaryCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },
  priceRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  priceRowLabel: {
    fontSize: 14,
    color: "#6B7280",
    fontWeight: "600",
  },
  priceRowValue: {
    fontSize: 14,
    color: "#111827",
    fontWeight: "700",
  },
  creditDeductionLabel: {
    fontSize: 14,
    color: "#374151",
    fontWeight: "600",
  },
  creditDeductionValue: {
    fontSize: 14,
    color: "#16A34A",
    fontWeight: "800",
  },
  payNowRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 4,
  },
  payNowLabel: {
    fontSize: 16,
    fontWeight: "900",
    color: "#111827",
  },
  payNowAmount: {
    fontSize: 24,
    fontWeight: "900",
    color: "#166534",
    letterSpacing: -0.3,
  },
  infoCallout: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: "#F3F4F6",
    borderRadius: 14,
    padding: 12,
    marginBottom: 16,
  },
  infoCalloutText: {
    flex: 1,
    fontSize: 11.5,
    color: "#4B5563",
    lineHeight: 16,
    fontWeight: "500",
  },
  addressCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },
  addressHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  addressSectionTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: "#111827",
  },
  addressActionText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#1F7A3E",
  },
  selectedAddressContainer: {
    paddingTop: 4,
  },
  addressNameText: {
    fontSize: 14,
    fontWeight: "800",
    color: "#111827",
    marginRight: 8,
  },
  defaultBadge: {
    backgroundColor: "#F0FDF4",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: "#DCFCE7",
  },
  defaultBadgeText: {
    fontSize: 10,
    fontWeight: "800",
    color: "#16A34A",
  },
  addressPhoneText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#4B5563",
    marginTop: 2,
    marginBottom: 3,
  },
  addressBodyText: {
    fontSize: 13,
    color: "#374151",
    lineHeight: 18,
  },
  addressLandmarkText: {
    fontSize: 12,
    color: "#6B7280",
    marginTop: 2,
  },
  addressCityText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#1F2937",
    marginTop: 3,
  },
  addAddressBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: "#D1D5DB",
    borderStyle: "dashed",
    borderRadius: 12,
    backgroundColor: "#F9FAFB",
  },
  addAddressPromptText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#1F7A3E",
    marginLeft: 6,
  },
  bottomFooter: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderColor: "#F3F4F6",
  },
  proceedButton: {
    height: 52,
    backgroundColor: "#166534",
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#166534",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 3,
  },
  proceedButtonDisabled: {
    opacity: 0.6,
  },
  proceedButtonContent: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  proceedButtonText: {
    fontSize: 16,
    fontWeight: "800",
    color: "#FFFFFF",
    letterSpacing: -0.2,
  },
  securityRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
    gap: 4,
  },
  securityText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#6B7280",
  },
});
