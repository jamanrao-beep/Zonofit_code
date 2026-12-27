import React, { useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CREDIT_CASH_VALUE, CREDIT_FITNESS_VALUE } from "../constants/credits";
import { computeDisplayPlans, type DisplayPlan } from "../lib/pricingEngine";

interface GymPlansModalProps {
  visible: boolean;
  gymName: string;
  gymArea?: string;
  monthlyPrice: number;
  onClose: () => void;
  onSelectPlan?: (plan: DisplayPlan) => void;
}

export function GymPlansModal({
  visible,
  gymName,
  gymArea,
  monthlyPrice,
  onClose,
  onSelectPlan,
}: GymPlansModalProps) {
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const [tab, setTab] = useState<"trial" | "membership">("membership");
  const [pickedTier, setPickedTier] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const plans = useMemo(() => computeDisplayPlans(monthlyPrice), [monthlyPrice]);
  const visiblePlans = tab === "trial" ? plans.slice(0, 2) : plans.slice(2);
  const cardWidth = Math.min(Math.round(screenWidth * 0.72), 292);

  return (
    <Modal visible={visible} transparent animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 12 }]}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.eyebrow}>PLANS AT THIS GYM</Text>
              <Text style={styles.title} numberOfLines={1}>{gymName}</Text>
              <Text style={styles.sub} numberOfLines={1}>
                {gymArea ? `${gymArea} · ` : ""}
                {tab === "trial" ? "GST included · This gym only" : "GST included · 10 mandatory visits/mo"}
              </Text>
            </View>
            <Pressable style={styles.closeBtn} onPress={onClose} hitSlop={8} accessibilityLabel="Close plans">
              <Ionicons name="close" size={18} color="#142219" />
            </Pressable>
          </View>

          <View style={styles.toggle}>
            <Pressable
              style={[styles.tab, tab === "trial" && styles.tabActive]}
              onPress={() => setTab("trial")}
            >
              <Text style={[styles.tabText, tab === "trial" && styles.tabTextActive]}>
                Try First
              </Text>
            </Pressable>
            <Pressable
              style={[styles.tab, tab === "membership" && styles.tabActive]}
              onPress={() => setTab("membership")}
            >
              <Text style={[styles.tabText, tab === "membership" && styles.tabTextActive]}>
                Memberships
              </Text>
            </Pressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            bounces={false}
            contentContainerStyle={{ paddingBottom: 4 }}
          >
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              decelerationRate="fast"
              contentContainerStyle={styles.row}
            >
              {visiblePlans.map((plan) => {
                const isPicked = pickedTier === plan.tier;
                const isPopular = plan.tier === "MONTHLY";
                const isTrial = plan.tier === "DAY" || plan.tier === "WEEKLY";
                const badgeText = isTrial
                  ? "Trial pass"
                  : isPopular
                    ? `Most popular · ${plan.creditsToGrant} credits`
                    : `${plan.durationMonths} months · ${plan.creditsToGrant} credits`;
                return (
                  <View
                    key={plan.tier}
                    style={[
                      styles.card,
                      { width: cardWidth },
                      isPopular && styles.cardPopular,
                      isPicked && styles.cardPicked,
                    ]}
                  >
                    <Text style={[styles.cardName, isPopular && styles.textLight]}>
                      {plan.name}
                    </Text>
                    <Text style={[styles.cardPrice, isPopular && styles.textLight]}>
                      ₹{plan.userPrice.toLocaleString("en-IN", {
                        minimumFractionDigits: plan.userPricePaise % 100 === 0 ? 0 : 2,
                        maximumFractionDigits: 2,
                      })}
                    </Text>
                    <Text style={[styles.cardSub, isPopular && styles.subLight]} numberOfLines={2}>
                      {plan.tier === "DAY"
                        ? "1 visit · single-day access"
                        : plan.tier === "WEEKLY"
                          ? "3 visits · valid for 7 days"
                          : `${plan.visits} visits · ${plan.mandatory} fixed + ${plan.creditsToGrant} credits`}
                    </Text>
                    <View
                      style={[
                        styles.pillTag,
                        isPopular && styles.pillTagPopular,
                      ]}
                    >
                      <Text
                        style={[
                          styles.pillTagText,
                          isPopular && styles.pillTagTextPopular,
                        ]}
                      >
                        {badgeText}
                      </Text>
                    </View>
                    <Pressable
                      style={[
                        styles.chooseBtn,
                        isPopular && styles.chooseBtnPopular,
                        isPicked && styles.chooseBtnPicked,
                      ]}
                      onPress={() => {
                        setPickedTier(plan.tier);
                        onSelectPlan?.(plan);
                      }}
                    >
                      <Text
                        style={[
                          styles.chooseText,
                          isPicked && styles.chooseTextPicked,
                        ]}
                      >
                        {isPicked ? "Selected ✓" : "Choose Plan"}
                      </Text>
                    </Pressable>
                  </View>
                );
              })}
            </ScrollView>

            <View style={styles.infoDivider} />
            <Pressable
              style={styles.infoToggle}
              onPress={() => setInfoOpen((open) => !open)}
              accessibilityRole="button"
            >
              <Text style={styles.infoToggleText}>How ZonoFit Credits & trial limits work</Text>
              <Ionicons
                name={infoOpen ? "chevron-up" : "chevron-down"}
                size={18}
                color="#142219"
              />
            </Pressable>
            {infoOpen ? (
              <View style={styles.infoBody}>
                <Text style={styles.infoLine}>
                  • Day Pass (1 visit, 1 day) and Weekly Pass (3 visits, 7 days) are single-gym trials with 0 credits and keep your journey at Month 0.
                </Text>
                <Text style={styles.infoLine}>
                  • Monthly, 3-Month, and 6-Month plans include 10 mandatory visits per month at your primary gym plus flexible wallet credits.
                </Text>
                <Text style={styles.infoLine}>
                  • 1 Credit = ₹{CREDIT_FITNESS_VALUE} fitness value inside ZonoFit (₹{CREDIT_CASH_VALUE} if converted). Leftover credits stay valid for 15 days after expiry.
                </Text>
              </View>
            ) : null}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 28, 20, 0.42)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: "#ffffff",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 18,
    paddingTop: 12,
    maxHeight: "68%",
    width: "100%",
  },
  handle: {
    width: 48,
    height: 5,
    borderRadius: 99,
    backgroundColor: "#e3dfd1",
    alignSelf: "center",
    marginBottom: 14,
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    marginBottom: 18,
  },
  eyebrow: {
    fontSize: 11.5,
    fontWeight: "700",
    letterSpacing: 1.15,
    color: "#5a6b60",
    marginBottom: 3,
  },
  title: {
    fontSize: 22,
    fontWeight: "800",
    color: "#142219",
    letterSpacing: -0.3,
  },
  sub: {
    fontSize: 13.5,
    color: "#5a6b60",
    marginTop: 3,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#f5f3ea",
    borderWidth: 1,
    borderColor: "#e6e2d3",
    alignItems: "center",
    justifyContent: "center",
  },
  toggle: {
    flexDirection: "row",
    width: "100%",
    backgroundColor: "#f3efe2",
    borderRadius: 999,
    padding: 4,
    marginBottom: 18,
    gap: 4,
  },
  tab: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  tabActive: {
    backgroundColor: "#111915",
  },
  tabText: {
    fontSize: 14.5,
    fontWeight: "600",
    color: "#2c3830",
  },
  tabTextActive: {
    color: "#ffffff",
    fontWeight: "700",
  },
  row: {
    gap: 14,
    paddingRight: 10,
  },
  card: {
    borderRadius: 22,
    borderWidth: 1.2,
    borderColor: "#e2e6de",
    backgroundColor: "#ffffff",
    padding: 20,
  },
  cardPopular: {
    backgroundColor: "#0a3d25",
    borderColor: "#0a3d25",
  },
  cardPicked: {
    borderWidth: 2,
    borderColor: "#0a3d25",
  },
  cardName: {
    fontSize: 17,
    fontWeight: "800",
    color: "#142219",
    marginBottom: 10,
  },
  cardPrice: {
    fontSize: 34,
    fontWeight: "800",
    letterSpacing: -0.6,
    color: "#142219",
    marginBottom: 6,
  },
  cardSub: {
    fontSize: 13.5,
    color: "#5a6b60",
    marginBottom: 16,
  },
  pillTag: {
    alignSelf: "flex-start",
    backgroundColor: "#f3efe2",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginBottom: 18,
  },
  pillTagPopular: {
    backgroundColor: "rgba(140, 233, 108, 0.2)",
  },
  pillTagText: {
    fontSize: 12.5,
    fontWeight: "600",
    color: "#5a6b60",
  },
  pillTagTextPopular: {
    color: "#c8f7b5",
  },
  textLight: {
    color: "#ffffff",
  },
  subLight: {
    color: "#c8e6d5",
  },
  chooseBtn: {
    paddingVertical: 14,
    borderRadius: 999,
    borderWidth: 1.2,
    borderColor: "#142219",
    alignItems: "center",
    backgroundColor: "#ffffff",
  },
  chooseBtnPopular: {
    backgroundColor: "#8ce96c",
    borderColor: "#8ce96c",
  },
  chooseBtnPicked: {
    backgroundColor: "#0a3d25",
    borderColor: "#0a3d25",
  },
  chooseText: {
    fontSize: 15,
    fontWeight: "700",
    color: "#142219",
  },
  chooseTextPicked: {
    color: "#ffffff",
  },
  infoDivider: {
    height: 1,
    backgroundColor: "#eceae0",
    marginTop: 18,
  },
  infoToggle: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 14,
  },
  infoToggleText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#142219",
    flex: 1,
    paddingRight: 10,
  },
  infoBody: {
    gap: 6,
    paddingBottom: 6,
  },
  infoLine: {
    fontSize: 12.5,
    lineHeight: 18,
    color: "#5a6b60",
  },
});
