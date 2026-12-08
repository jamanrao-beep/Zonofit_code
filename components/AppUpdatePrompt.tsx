import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import * as SecureStore from "expo-secure-store";
import { Ionicons } from "@expo/vector-icons";
import { apiFetch } from "@/lib/api";
import {
  evaluateUpdateState,
  getInstalledAndroidVersionCode,
  type AndroidUpdatePolicy,
  type UpdateDecision,
} from "@/lib/appUpdate";

const DISMISS_KEY = "zonofit_update_dismissed_v1";
const CHECK_COOLDOWN_MS = 30 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

async function isDismissedRecently(versionCode: number): Promise<boolean> {
  try {
    const raw = await SecureStore.getItemAsync(DISMISS_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { versionCode?: number; at?: number };
    if (parsed.versionCode !== versionCode) return false;
    return typeof parsed.at === "number" && Date.now() - parsed.at < DAY_MS;
  } catch {
    return false;
  }
}

async function saveDismissed(versionCode: number): Promise<void> {
  try {
    await SecureStore.setItemAsync(
      DISMISS_KEY,
      JSON.stringify({ versionCode, at: Date.now() }),
    );
  } catch {}
}

export function AppUpdatePrompt() {
  const [decision, setDecision] = useState<Exclude<UpdateDecision, { kind: "none" }> | null>(null);
  const lastCheckAt = useRef(0);

  const checkForUpdate = useCallback(async (force = false) => {
    const installedCode = getInstalledAndroidVersionCode();
    if (!installedCode) return;

    const now = Date.now();
    if (!force && now - lastCheckAt.current < CHECK_COOLDOWN_MS) {
      return;
    }
    lastCheckAt.current = now;

    try {
      const data = await apiFetch("/api/content/app-version", { silent: true });
      const policy = data?.android as AndroidUpdatePolicy | undefined;
      const next = evaluateUpdateState(installedCode, policy);
      if (next.kind === "none") {
        setDecision(null);
        return;
      }
      if (next.kind === "optional") {
        const suppressed = await isDismissedRecently(next.policy.latestVersionCode);
        if (suppressed) return;
      }
      setDecision(next);
    } catch {
      // Never block app usage if version check fails offline
    }
  }, []);

  useEffect(() => {
    void checkForUpdate(true);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void checkForUpdate(false);
      }
    });
    return () => sub.remove();
  }, [checkForUpdate]);

  const handleUpdateNow = async () => {
    if (!decision) return;
    const { marketUrl, storeUrl } = decision.policy;
    try {
      const canMarket = await Linking.canOpenURL(marketUrl);
      await Linking.openURL(canMarket ? marketUrl : storeUrl);
    } catch {
      await Linking.openURL(storeUrl).catch(() => {});
    }
  };

  const handleDismiss = async () => {
    if (!decision || decision.kind === "required") return;
    await saveDismissed(decision.policy.latestVersionCode);
    setDecision(null);
  };

  if (!decision) return null;
  const isRequired = decision.kind === "required";

  return (
    <Modal
      visible={true}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!isRequired) void handleDismiss();
      }}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.iconWrap}>
            <Ionicons name="sparkles" size={26} color="#1F7A3F" />
          </View>

          <Text style={styles.eyebrow}>
            {isRequired ? "UPDATE REQUIRED" : "UPDATE AVAILABLE"}
          </Text>
          <Text style={styles.title}>
            {isRequired ? "Please update ZonoFit" : `ZonoFit v${decision.policy.latestVersionName} is here`}
          </Text>
          <Text style={styles.body}>
            {decision.policy.updateNotes}
          </Text>

          <Pressable style={styles.primaryBtn} onPress={() => void handleUpdateNow()}>
            <Ionicons name="logo-google-playstore" size={18} color="#FFFFFF" />
            <Text style={styles.primaryBtnText}>Update on Play Store</Text>
          </Pressable>

          {!isRequired && (
            <Pressable style={styles.secondaryBtn} onPress={() => void handleDismiss()}>
              <Text style={styles.secondaryBtnText}>Later</Text>
            </Pressable>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(10, 25, 15, 0.62)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  card: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: "#FFFFFF",
    borderRadius: 28,
    padding: 24,
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.2,
    shadowRadius: 24,
    elevation: 10,
  },
  iconWrap: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: "#E9F6EC",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1.4,
    color: "#1F7A3F",
  },
  title: {
    fontSize: 21,
    fontWeight: "700",
    color: "#0F2417",
    textAlign: "center",
    marginTop: 6,
    letterSpacing: -0.4,
  },
  body: {
    fontSize: 14,
    color: "#66756B",
    textAlign: "center",
    lineHeight: 20,
    marginTop: 8,
    marginBottom: 20,
  },
  primaryBtn: {
    width: "100%",
    height: 52,
    borderRadius: 16,
    backgroundColor: "#1F7A3F",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  primaryBtnText: {
    color: "#FFFFFF",
    fontSize: 15.5,
    fontWeight: "700",
  },
  secondaryBtn: {
    width: "100%",
    height: 46,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
  },
  secondaryBtnText: {
    color: "#66756B",
    fontSize: 14.5,
    fontWeight: "600",
  },
});
