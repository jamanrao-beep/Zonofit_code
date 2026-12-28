import React, { useEffect } from "react";
import { View, ActivityIndicator } from "react-native";
import { useRouter } from "expo-router";
import { useCreditsStore } from "@/store/useCreditsStore";
import { useUserStore } from "@/store/useUserStore";
import { isTrialPlanTier } from "@/lib/pricingEngine";

export default function MembershipScreen() {
  const router = useRouter();

  useEffect(() => {
    const info = useCreditsStore.getState().membershipInfo;
    const isTrial = Boolean(
      info?.isTrialPass || (info?.planType && isTrialPlanTier(info.planType))
    );
    const hasPrimary = !isTrial && Boolean(info?.primaryGymId || useUserStore.getState().primaryGymId);
    router.replace((hasPrimary ? "/onboarding/order-summary?mode=repurchase" : "/partner-gyms") as any);
  }, [router]);

  return (
    <View style={{ flex: 1, backgroundColor: "#FFFFFF", justifyContent: "center", alignItems: "center" }}>
      <ActivityIndicator size="small" color="#1F7A3E" />
    </View>
  );
}
