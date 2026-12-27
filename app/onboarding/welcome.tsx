import React, { useCallback } from "react";
import { View, Text, StyleSheet, Pressable, StatusBar, BackHandler } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuthStore } from "@/store/useAuthStore";
import { useGuestStore } from "@/store/useGuestStore";
import { useCreditsStore } from "@/store/useCreditsStore";
import { useUserStore } from "@/store/useUserStore";
import { ackRoute } from "@/lib/tapAck";
import InvoiceActions from "@/components/InvoiceActions";

export default function WelcomeScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    credits?: string;
    gymName?: string;
    visits?: string;
    price?: string;
    orderId?: string;
    scheduledStartDate?: string;
    nextVisits?: string;
    redeemedCredits?: string;
    planType?: string;
    planName?: string;
  }>();
  const { selectedGymName } = useGuestStore();
  const { credits } = useCreditsStore();
  const { primaryGymName, planName } = useUserStore();

  const paramPlanType = String(params.planType || "").toUpperCase();
  const isTrialPass = paramPlanType === "DAY" || paramPlanType === "WEEKLY" || paramPlanType === "DAY_PASS" || paramPlanType === "WEEKLY_PASS";
  const gymName = params.gymName || selectedGymName || primaryGymName || "Your Gym";
  const displayPlan = params.planName || (planName && planName !== "None" ? planName : "Monthly Plan");

  const isScheduledRenewal = Boolean(params.scheduledStartDate);
  const scheduledDateLabel = (() => {
    if (!params.scheduledStartDate) return "";
    const d = new Date(params.scheduledStartDate);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleDateString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  })();
  const nextVisitsCount = params.nextVisits || params.visits || "";

  // Dynamic variable credits: strictly reflect the exact credits allocated/remaining
  const resolvedCredits = params.credits !== undefined && params.credits !== ""
    ? Number(params.credits)
    : credits;
  const displayCredits = `${resolvedCredits} Credits in wallet`;
  
  const leaveWelcome = (title: string) => {
    ackRoute(title, () => {
      if (router.canGoBack()) router.dismissAll();
      router.replace("/(tabs)");
    });
  };

  const handleGoHome = () => leaveWelcome("Taking you home…");
  const handleBookVisit = () => leaveWelcome("Opening…");

  useFocusEffect(
    useCallback(() => {
      const backAction = () => {
        handleGoHome();
        return true;
      };
      const backHandler = BackHandler.addEventListener("hardwareBackPress", backAction);
      return () => backHandler.remove();
    }, [])
  );

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <StatusBar barStyle="dark-content" />
      
      <View style={styles.content}>
        <View style={styles.topSection}>
          <View style={styles.successIconContainer}>
            <Ionicons name="checkmark" size={48} color="#1F7A3E" />
          </View>
          
          <Text style={styles.title}>
            {isScheduledRenewal ? "Renewal Scheduled!" : isTrialPass ? `${displayPlan} Active!` : "Welcome to ZonoFit!"}
          </Text>
          <Text style={styles.subtitle}>
            {isScheduledRenewal
              ? `Your current visits stay active until expiry. Next ${nextVisitsCount ? `${nextVisitsCount} visits` : "visits"} start on ${scheduledDateLabel || "your renewal date"}.`
              : isTrialPass
                ? `Your ${displayPlan} at ${gymName} is active. Booking is open right away.`
                : "Your membership is now active."}
          </Text>
          
          <View style={styles.card}>
            <View style={styles.cardRow}>
              <View style={styles.checkCircle}>
                <Ionicons name="checkmark" size={14} color="#FFFFFF" />
              </View>
              <View style={styles.cardTextContainer}>
                <Text style={styles.cardTitle}>
                  {isScheduledRenewal ? "Next Cycle Queued" : isTrialPass ? "Pass Gym Ready" : "Primary Gym Ready"}
                </Text>
                <Text style={styles.cardDetail}>
                  {isScheduledRenewal
                    ? `${gymName} · Starts ${scheduledDateLabel || "after expiry"}`
                    : `${gymName} - Active`}
                </Text>
              </View>
            </View>
            
            <View style={styles.divider} />
            
            <View style={styles.cardRow}>
              <View style={styles.checkCircle}>
                <Ionicons name="checkmark" size={14} color="#FFFFFF" />
              </View>
              <View style={styles.cardTextContainer}>
                <Text style={styles.cardTitle}>
                  {isScheduledRenewal ? "Visits Reset on Expiry" : isTrialPass ? "Pass Active" : "Membership Active"}
                </Text>
                <Text style={styles.cardDetail}>
                  {isScheduledRenewal
                    ? nextVisitsCount
                      ? `0 / ${nextVisitsCount} completed · ${nextVisitsCount} visits left`
                      : "Visits reset when this cycle starts"
                    : displayPlan}
                </Text>
              </View>
            </View>
            
            <View style={styles.divider} />
            
            <View style={styles.cardRow}>
              <View style={styles.checkCircle}>
                <Ionicons name="checkmark" size={14} color="#FFFFFF" />
              </View>
              <View style={styles.cardTextContainer}>
                <Text style={styles.cardTitle}>Credits Available</Text>
                <Text style={styles.cardDetail}>{displayCredits}</Text>
              </View>
            </View>
          </View>
          {params.orderId ? (
            <View style={{ width: "100%", marginTop: 18 }}>
              <InvoiceActions kind="payment" id={params.orderId} />
            </View>
          ) : null}
        </View>

        <View style={styles.buttonContainer}>
          <Pressable style={styles.primaryButton} onPress={handleBookVisit}>
            <Text style={styles.primaryButtonText}>
              {isScheduledRenewal ? "Back to Home" : "Book First Visit"}
            </Text>
          </Pressable>
          
          {!isScheduledRenewal ? (
            <Pressable style={styles.secondaryButton} onPress={handleGoHome}>
              <Text style={styles.secondaryButtonText}>Go to Home</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  content: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 64,
    paddingBottom: 40,
    justifyContent: "space-between",
  },
  topSection: {
    alignItems: "center",
  },
  successIconContainer: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: "#F3FAF4",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 32,
    borderWidth: 8,
    borderColor: "#E6F4EA",
  },
  title: {
    fontSize: 28,
    fontWeight: "800",
    color: "#111827",
    marginBottom: 12,
    textAlign: "center",
  },
  subtitle: {
    fontSize: 16,
    color: "#6B7280",
    marginBottom: 40,
    textAlign: "center",
  },
  card: {
    width: "100%",
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
  },
  cardRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  checkCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "#1F7A3E",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 16,
  },
  cardTextContainer: {
    flex: 1,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#111827",
    marginBottom: 4,
  },
  cardDetail: {
    fontSize: 13,
    color: "#6B7280",
    fontWeight: "500",
  },
  divider: {
    height: 1,
    backgroundColor: "#F3F4F6",
    marginVertical: 16,
    marginLeft: 40, // aligns with text
  },
  buttonContainer: {
    width: "100%",
    gap: 16,
  },
  primaryButton: {
    width: "100%",
    height: 56,
    backgroundColor: "#1F7A3E",
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  primaryButtonText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  secondaryButton: {
    width: "100%",
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  secondaryButtonText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#6B7280",
  },
});
