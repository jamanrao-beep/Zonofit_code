import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, Pressable, ScrollView, Share, ActivityIndicator, Animated } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import * as Clipboard from "expo-clipboard";
import { CREDIT_CASH_VALUE, CREDIT_FITNESS_VALUE } from "@/constants/credits";
import { useAuthStore } from "@/store/useAuthStore";
import { useGuestStore } from "@/store/useGuestStore";
import { apiFetch } from "@/lib/api";
import { promptGuestAccount } from "@/lib/guestAccount";
import { ackBack } from "@/lib/tapAck";

const INK = "#101c14";
const MUTE = "#7a8a7f";
const LINE = "#e3e9e4";
const GREEN = "#58c878";
const GREEN_DARK = "#2a9d4d";
const TINT = "#eaf6ed";
const BG = "#f6f8f5";
const CARD = "#ffffff";

interface ReferralData {
  referralCode: string;
  friendsJoined: number;
  totalReferrals: number;
  creditsEarned: number;
  earningsINR: number;
  rewardAmount: number;
}

function formatInr(value: number): string {
  const amount = Math.max(0, Math.round(value));
  const text = String(amount);
  if (text.length <= 3) return text;
  const tail = text.slice(-3);
  const head = text.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${head},${tail}`;
}

function headline(totalReferrals: number): { first: string; second: string } {
  if (totalReferrals === 0) return { first: "Invite friends.", second: "Earn 5 credits each." };
  return {
    first: `${totalReferrals} ${totalReferrals === 1 ? "friend" : "friends"} referred.`,
    second: "Keep it going.",
  };
}

function ReferralBadge({ count, rewardAmount }: { count: number; rewardAmount: number }) {
  return (
    <View
      style={{
        width: 212,
        height: 212,
        borderRadius: 106,
        backgroundColor: CARD,
        borderWidth: 10,
        borderColor: count > 0 ? GREEN : TINT,
        alignItems: "center",
        justifyContent: "center",
        shadowColor: "#101c14",
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.06,
        shadowRadius: 18,
        elevation: 3,
      }}
    >
      <Text style={{ fontSize: 11, letterSpacing: 1.6, textTransform: "uppercase", color: MUTE, fontWeight: "700" }}>
        Referrals
      </Text>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        style={{
          fontSize: 62,
          fontWeight: "800",
          letterSpacing: -2,
          lineHeight: 68,
          color: INK,
          marginVertical: 2,
          paddingHorizontal: 18,
        }}
      >
        {count}
      </Text>
      <View style={{ backgroundColor: TINT, borderRadius: 99, paddingVertical: 4, paddingHorizontal: 10, marginTop: 2 }}>
        <Text style={{ fontSize: 10.5, letterSpacing: 0.8, textTransform: "uppercase", color: GREEN_DARK, fontWeight: "700" }}>
          +{rewardAmount} credits / friend
        </Text>
      </View>
    </View>
  );
}

export default function InviteScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const token = useAuthStore((state) => state.token);
  const isGuest = useGuestStore((state) => state.isGuest);
  const endGuestSession = useGuestStore((state) => state.endGuestSession);

  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState("");
  const [termsOpen, setTermsOpen] = useState(false);
  const [info, setInfo] = useState<ReferralData>({
    referralCode: "",
    friendsJoined: 0,
    totalReferrals: 0,
    creditsEarned: 0,
    earningsINR: 0,
    rewardAmount: 5,
  });
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const badgeScale = useRef(new Animated.Value(1)).current;
  const painted = useRef(false);

  useFocusEffect(
    useCallback(() => {
      let alive = true;

      async function load() {
        if (!token) {
          if (alive) setLoading(false);
          return;
        }
        try {
          const data = await apiFetch("/api/users/referral", { token, silent: true });
          if (!alive || !data?.referralCode) return;
          const totalReferrals = Math.max(
            0,
            Math.round(Number(data.totalReferrals ?? data.joined) || 0)
          );
          const friendsJoined = Math.max(
            totalReferrals,
            Math.round(Number(data.friendsJoined) || 0)
          );
          const creditsEarned = Math.max(0, Math.round(Number(data.creditsEarned) || 0));
          const earningsINR = Math.max(
            0,
            Math.round(
              typeof data.earningsINR === "number"
                ? data.earningsINR
                : creditsEarned * CREDIT_FITNESS_VALUE
            )
          );
          const rewardAmount = Math.max(1, Math.round(Number(data.rewardAmount) || 5));
          setInfo({
            referralCode: String(data.referralCode),
            friendsJoined,
            totalReferrals,
            creditsEarned,
            earningsINR,
            rewardAmount,
          });
        } catch (err) {
          console.log("[Referral] Could not load referral progress:", err);
        } finally {
          if (alive) setLoading(false);
        }
      }

      load();
      return () => {
        alive = false;
      };
    }, [token])
  );

  useEffect(() => {
    if (loading) return;
    if (!painted.current) {
      painted.current = true;
      return;
    }
    badgeScale.setValue(0.92);
    Animated.spring(badgeScale, { toValue: 1, friction: 6, tension: 120, useNativeDriver: true }).start();
  }, [info.totalReferrals, loading, badgeScale]);

  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  const showToast = (message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 2000);
  };

  const needsAccount = !token || isGuest;
  const pendingFirstVisit = Math.max(0, info.friendsJoined - info.totalReferrals);
  const title = headline(info.totalReferrals);

  const goBack = () => {
    ackBack(router, "/(tabs)/explore");
  };

  const askForAccount = () => {
    promptGuestAccount(
      router,
      endGuestSession,
      "Create an account to get your own referral code. A shared stand-in code is not issued.",
    );
  };

  const copyCode = async () => {
    if (needsAccount) {
      askForAccount();
      return;
    }
    if (!info.referralCode) return;
    await Clipboard.setStringAsync(info.referralCode);
    showToast("Code copied");
  };

  const invite = async () => {
    if (needsAccount) {
      askForAccount();
      return;
    }
    if (loading || !info.referralCode) return;
    const link = `https://zonofit.com/?ref=${info.referralCode}`;
    const message = `Stop paying for a gym you don't use. On ZonoFit you pay per visit. Join with my code ${info.referralCode}: ${link}`;
    try {
      const result = await Share.share({ message });
      if (result.action === Share.dismissedAction) return;
    } catch {
      await Clipboard.setStringAsync(message);
      showToast("Invite copied");
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: BG }} edges={["top"]}>
      <View className="flex-row items-center justify-between" style={{ height: 48, paddingHorizontal: 22 }}>
        <Pressable
          onPress={goBack}
          accessibilityLabel="Back"
          className="items-center justify-center rounded-full"
          style={{ width: 40, height: 40, borderWidth: 1, borderColor: LINE, backgroundColor: CARD }}
        >
          <Ionicons name="chevron-back" size={18} color={INK} />
        </Pressable>
        <Text style={{ fontSize: 15, fontWeight: "600", color: INK, letterSpacing: 0.2 }}>Refer & Earn</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 22, paddingBottom: 130 + insets.bottom }}
        showsVerticalScrollIndicator={false}
      >
        <View className="items-center" style={{ marginTop: 18 }}>
          <Animated.View style={{ transform: [{ scale: badgeScale }] }}>
            <ReferralBadge count={info.totalReferrals} rewardAmount={info.rewardAmount} />
          </Animated.View>

          <Text style={{ fontSize: 26, fontWeight: "700", letterSpacing: -0.7, lineHeight: 30, color: INK, textAlign: "center", marginTop: 24 }}>
            {title.first}
            {"\n"}
            {title.second}
          </Text>
          <Text style={{ marginTop: 10, color: MUTE, fontSize: 14.5, textAlign: "center", lineHeight: 20 }}>
            No limit on invites. Every friend who completes their first visit adds {info.rewardAmount} credits to your wallet.
          </Text>
          <View style={{ marginTop: 16, backgroundColor: TINT, borderRadius: 99, paddingVertical: 8, paddingHorizontal: 14 }}>
            <Text style={{ color: GREEN_DARK, fontWeight: "700", fontSize: 13 }}>
              {info.creditsEarned > 0
                ? `${info.creditsEarned} credits earned · ₹${formatInr(info.earningsINR)} value`
                : `Share your code to earn ${info.rewardAmount} credits per friend`}
            </Text>
          </View>
        </View>

        <View style={{ backgroundColor: CARD, borderWidth: 1, borderColor: LINE, borderRadius: 24, padding: 18, marginTop: 24 }}>
          <Text style={{ fontSize: 11, letterSpacing: 1.6, textTransform: "uppercase", color: MUTE, fontWeight: "600" }}>
            Your code
          </Text>
          <Pressable
            onPress={copyCode}
            className="flex-row items-center justify-between"
            style={{
              marginTop: 10,
              paddingVertical: 14,
              paddingHorizontal: 16,
              borderRadius: 16,
              backgroundColor: BG,
              borderWidth: 1,
              borderStyle: "dashed",
              borderColor: MUTE,
              minHeight: 56,
            }}
          >
            {loading ? (
              <ActivityIndicator color={GREEN} />
            ) : info.referralCode ? (
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                style={{ flex: 1, fontSize: 19, letterSpacing: 2, fontWeight: "700", color: INK }}
              >
                {info.referralCode}
              </Text>
            ) : (
              <Text style={{ flex: 1, fontSize: 13, color: MUTE }}>
                {needsAccount ? "Your code appears after you create an account." : "Your code could not be loaded. Try again in a moment."}
              </Text>
            )}
            <Text style={{ fontSize: 13, color: GREEN_DARK, fontWeight: "600", marginLeft: 12 }}>Copy</Text>
          </Pressable>

          <View className="flex-row" style={{ marginTop: 16 }}>
            {[
              [loading ? "–" : String(info.totalReferrals), "Completed"],
              [loading ? "–" : String(info.friendsJoined), "Signed up"],
              [loading ? "–" : String(info.creditsEarned), "Credits"],
            ].map(([value, label], index) => (
              <View
                key={label}
                className="flex-1 items-center"
                style={index > 0 ? { borderLeftWidth: 1, borderLeftColor: LINE } : undefined}
              >
                <Text style={{ fontSize: 22, fontWeight: "800", color: INK }}>{value}</Text>
                <Text style={{ fontSize: 12, color: MUTE, marginTop: 2 }}>{label}</Text>
              </View>
            ))}
          </View>

          <View
            style={{
              marginTop: 16,
              paddingVertical: 12,
              paddingHorizontal: 14,
              borderRadius: 14,
              backgroundColor: TINT,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Ionicons name="wallet-outline" size={18} color={GREEN_DARK} />
              <Text style={{ fontSize: 13, fontWeight: "600", color: INK }}>Referral earnings</Text>
            </View>
            <Text style={{ fontSize: 15, fontWeight: "800", color: GREEN_DARK }}>
              {loading ? "–" : `₹${formatInr(info.earningsINR)}`}
            </Text>
          </View>

          {!loading && pendingFirstVisit > 0 ? (
            <Text style={{ marginTop: 10, fontSize: 12.5, color: MUTE, textAlign: "center" }}>
              {pendingFirstVisit} {pendingFirstVisit === 1 ? "friend has" : "friends have"} signed up and{" "}
              {pendingFirstVisit === 1 ? "is" : "are"} waiting to complete their first visit.
            </Text>
          ) : null}
        </View>

        <View style={{ backgroundColor: CARD, borderWidth: 1, borderColor: LINE, borderRadius: 24, padding: 18, marginTop: 14 }}>
          <Text style={{ fontSize: 11, letterSpacing: 1.6, textTransform: "uppercase", color: MUTE, fontWeight: "600" }}>
            How it works
          </Text>
          {[
            "Share your code with a friend",
            "They join and complete their first gym visit",
            `You earn ${info.rewardAmount} credits every time — no limit`,
          ].map((step, index) => (
            <View
              key={step}
              className="flex-row items-center"
              style={{
                gap: 14,
                paddingVertical: 12,
                borderBottomWidth: index === 2 ? 0 : 1,
                borderBottomColor: LINE,
              }}
            >
              <View
                className="items-center justify-center"
                style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: TINT }}
              >
                <Text style={{ color: GREEN_DARK, fontWeight: "700", fontSize: 13 }}>{index + 1}</Text>
              </View>
              <Text style={{ flex: 1, fontSize: 15, color: INK }}>{step}</Text>
            </View>
          ))}

          {termsOpen ? (
            <View style={{ marginTop: 14 }}>
              <Text style={{ fontSize: 12.5, color: MUTE, marginBottom: 5 }}>
                • You earn {info.rewardAmount} credits once each referred friend joins a Monthly membership and completes their first verified gym visit.
              </Text>
              <Text style={{ fontSize: 12.5, color: MUTE, marginBottom: 5 }}>
                • There is no cap on how many friends you can refer.
              </Text>
              <Text style={{ fontSize: 12.5, color: MUTE }}>
                • 1 credit = ₹{CREDIT_FITNESS_VALUE} fitness value inside ZonoFit (₹{CREDIT_CASH_VALUE} if converted).
              </Text>
            </View>
          ) : (
            <Pressable onPress={() => setTermsOpen(true)} className="self-center" style={{ marginTop: 14 }}>
              <Text style={{ fontSize: 13, color: MUTE, textDecorationLine: "underline" }}>Terms</Text>
            </Pressable>
          )}
        </View>
      </ScrollView>

      <View
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          paddingHorizontal: 22,
          paddingTop: 16,
          paddingBottom: 16 + insets.bottom,
          backgroundColor: BG,
        }}
      >
        <Pressable
          onPress={invite}
          style={({ pressed }) => ({
            height: 56,
            borderRadius: 18,
            backgroundColor: INK,
            alignItems: "center",
            justifyContent: "center",
            transform: [{ scale: pressed ? 0.97 : 1 }],
          })}
        >
          <Text style={{ color: BG, fontWeight: "600", fontSize: 16, letterSpacing: 0.2 }}>
            {needsAccount ? "Create an account" : "Invite a friend  "}
            {needsAccount ? null : <Text style={{ color: GREEN }}>earn {info.rewardAmount} credits</Text>}
          </Text>
        </Pressable>
      </View>

      {toast ? (
        <View
          style={{
            position: "absolute",
            alignSelf: "center",
            top: insets.top + 8,
            backgroundColor: INK,
            paddingVertical: 10,
            paddingHorizontal: 18,
            borderRadius: 99,
            zIndex: 9,
          }}
        >
          <Text style={{ color: BG, fontSize: 13, fontWeight: "600" }}>{toast}</Text>
        </View>
      ) : null}
    </SafeAreaView>
  );
}
