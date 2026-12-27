import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Clipboard from "expo-clipboard";
import { File, Paths } from "expo-file-system";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { WebView, type WebViewNavigation } from "react-native-webview";
import {
  finishInAppCheckout,
  readCheckoutDetails,
  readCheckoutOrderId,
  readCheckoutUrl,
  registerCheckoutCloser,
} from "@/lib/inAppCheckout";
import { apiFetch } from "@/lib/api";
import { upiAppUrls, upiPayQuery, type UpiAppId } from "@/lib/upiApps";
import { useAuthStore } from "@/store/useAuthStore";

const MOBILE_BROWSER =
  "Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

const KEEP_IN_APP_JS = `
(function() {
  if (window.__zonofitPay) return;
  window.__zonofitPay = true;

  function injectPayStyles() {
    try {
      var target = document.head || document.documentElement;
      if (!target || document.getElementById('__zfPayStyle')) return;
      var style = document.createElement('style');
      style.id = '__zfPayStyle';
      style.innerHTML = 'body { padding-bottom: 90px !important; } html { scroll-behavior: smooth; }';
      target.appendChild(style);
    } catch(e) {}
  }
  injectPayStyles();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectPayStyles);
  }

  window.open = function(url) {
    if (typeof url === "string" && /^https?:/i.test(url)) {
      window.location.href = url;
    }
    return null;
  };
  document.addEventListener("click", function(event) {
    var node = event.target;
    while (node && node.tagName !== "A") node = node.parentElement;
    if (!node || node.target !== "_blank" || !node.href) return;
    if (!/^https?:/i.test(node.href)) return;
    event.preventDefault();
    window.location.href = node.href;
  }, true);
})();
true;
`;

type PayView = "upi" | "gateway";

const UPI_APPS: {
  id: UpiAppId;
  label: string;
  badge: string;
  bg: string;
  textColor: string;
  bordered?: boolean;
  logo?: number;
}[] = [
  { id: "gpay", label: "Google Pay", badge: "G", bg: "#FFFFFF", textColor: "#1A73E8", bordered: true, logo: require("@/assets/images/upi/gpay.png") },
  { id: "phonepe", label: "PhonePe", badge: "Pe", bg: "#FFFFFF", textColor: "#5F259F", bordered: true, logo: require("@/assets/images/upi/phonepe.png") },
  { id: "paytm", label: "Paytm", badge: "Pt", bg: "#FFFFFF", textColor: "#0EA5E9", bordered: true, logo: require("@/assets/images/upi/paytm.png") },
  { id: "other", label: "More", badge: ">>", bg: "#14582D", textColor: "#FFFFFF" },
];

function formatRupees(amountPaise?: number | null): string | null {
  if (typeof amountPaise !== "number" || !Number.isFinite(amountPaise) || amountPaise <= 0) {
    return null;
  }
  const rupees = amountPaise / 100;
  const hasFraction = amountPaise % 100 !== 0;
  return `₹${rupees.toLocaleString("en-IN", {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  })}`;
}

function isReturnUrl(url: string): boolean {
  return url.includes("/api/payments/plural/callback") || url.startsWith("zonofit://payment");
}

function externalPaymentUrl(url: string): string {
  if (!url.startsWith("intent://")) return url;
  const withoutIntent = url.replace(/^intent:\/\//, "");
  const [body, intentPart = ""] = withoutIntent.split("#Intent");
  const scheme = intentPart.match(/(?:^|;)scheme=([^;]+)/)?.[1];
  const pkg = intentPart.match(/(?:^|;)package=([^;]+)/)?.[1];
  const fallback = intentPart.match(/(?:^|;)S\.browser_fallback_url=([^;]+)/)?.[1];
  if (scheme && body) {
    if (scheme === "tez" && body.startsWith("pay?")) {
      return `tez://upi/${body}`;
    }
    if (scheme === "upi" && body.startsWith("upi/")) {
      return `upi://${body.slice(4)}`;
    }
    return `${scheme}://${body}`;
  }
  if (pkg === "com.google.android.apps.nbu.paisa.user" && body.startsWith("pay?")) {
    return `tez://upi/${body}`;
  }
  if (fallback) return decodeURIComponent(fallback);
  return url;
}

function extractUpiVpa(upiUrl: string): string | null {
  try {
    const idx = upiUrl.indexOf("?");
    if (idx < 0) return null;
    const params = new URLSearchParams(upiUrl.slice(idx + 1));
    return params.get("pa");
  } catch {
    return null;
  }
}

const QR_TTL_SECONDS = 5 * 60;

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export default function PaymentCheckoutScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const redirectUrl = readCheckoutUrl();
  const orderId = readCheckoutOrderId();
  const { amountPaise, description } = readCheckoutDetails();
  const formattedAmount = formatRupees(amountPaise);

  const closed = useRef(false);
  const lastExternal = useRef("");
  const waitingForUpi = useRef(false);
  const upiPrewarmed = useRef(false);
  const pollGen = useRef(0);
  const webRef = useRef<WebView>(null);

  const [payView, setPayView] = useState<PayView>(orderId ? "upi" : "gateway");
  const [loading, setLoading] = useState(true);
  const [upiBusy, setUpiBusy] = useState(false);
  const [upiNote, setUpiNote] = useState("");
  const [upiError, setUpiError] = useState("");
  const [qrUpiUrl, setQrUpiUrl] = useState("");
  const [qrExpiresAt, setQrExpiresAt] = useState<number | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(QR_TTL_SECONDS);
  const [checkingNow, setCheckingNow] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 2000);
  }, []);

  const isQrExpired = Boolean(qrUpiUrl && qrExpiresAt !== null && remainingSeconds <= 0);

  const close = useCallback(() => {
    if (closed.current) return;
    closed.current = true;
    finishInAppCheckout();
    if (router.canGoBack()) router.back();
  }, [router]);

  const pollPaid = useCallback(async () => {
    if (!orderId) return;
    const gen = ++pollGen.current;
    setUpiNote("Confirming your payment with Pine Labs…");
    for (let attempt = 0; attempt < 15; attempt += 1) {
      if (gen !== pollGen.current || closed.current) return;
      const token = useAuthStore.getState().token;
      if (!token) return;
      try {
        const verifyRes = await apiFetch("/api/payments/plural/verify", {
          method: "POST",
          token,
          silent: true,
          body: JSON.stringify({ orderId }),
        });
        if (verifyRes?.success || verifyRes?.status === "FULFILLED") {
          close();
          return;
        }
      } catch {
        // Pending payments respond with 400 until Pine Labs marks PROCESSED.
      }
      await sleep(2000);
    }
    if (gen === pollGen.current && !closed.current) {
      setUpiNote("Waiting for confirmation. If you already paid, tap 'Check Payment Status' below.");
    }
  }, [close, orderId]);

  const checkStatusOnce = useCallback(async () => {
    if (!orderId || checkingNow) return;
    setCheckingNow(true);
    setUpiError("");
    try {
      const token = useAuthStore.getState().token;
      if (!token) {
        setUpiError("Please sign in again before verifying payment.");
        return;
      }
      const verifyRes = await apiFetch("/api/payments/plural/verify", {
        method: "POST",
        token,
        silent: true,
        body: JSON.stringify({ orderId }),
      });
      if (verifyRes?.success || verifyRes?.status === "FULFILLED") {
        close();
        return;
      }
      setUpiNote("Payment is still pending. Complete it in your UPI app or use Pine Labs Checkout.");
    } catch {
      setUpiNote("Payment is not confirmed yet. Complete payment or try Card / Net Banking.");
    } finally {
      setCheckingNow(false);
    }
  }, [checkingNow, close, orderId]);

  useEffect(() => {
    registerCheckoutCloser(close);
    const unsub = navigation.addListener("beforeRemove", () => {
      finishInAppCheckout();
    });
    return () => {
      registerCheckoutCloser(null);
      unsub();
    };
  }, [close, navigation]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active" && waitingForUpi.current) {
        void pollPaid();
      }
    });
    return () => sub.remove();
  }, [pollPaid]);

  useEffect(() => {
    if (!qrExpiresAt) return;
    const syncRemaining = () => {
      const left = Math.max(0, Math.ceil((qrExpiresAt - Date.now()) / 1000));
      setRemainingSeconds(left);
      if (left <= 0) {
        pollGen.current += 1;
        waitingForUpi.current = false;
        setUpiNote("");
      }
    };
    syncRemaining();
    const id = setInterval(syncRemaining, 1000);
    return () => clearInterval(id);
  }, [qrExpiresAt]);

  const fetchUpiIntent = useCallback(async (forceRefresh = false): Promise<string | null> => {
    if (!orderId) return null;
    if (!forceRefresh && qrUpiUrl && qrExpiresAt && qrExpiresAt > Date.now()) {
      return qrUpiUrl;
    }

    setUpiBusy(true);
    setUpiError("");
    try {
      const token = useAuthStore.getState().token;
      if (!token) {
        setUpiError("Sign in again before paying.");
        return null;
      }
      const data = await apiFetch("/api/payments/plural/upi-intent", {
        method: "POST",
        token,
        body: JSON.stringify({ orderId, ...(forceRefresh ? { forceRefresh: true } : {}) }),
      });
      if (data?.status === "FULFILLED") {
        close();
        return null;
      }
      const rawUrl = typeof data?.upiUrl === "string" ? data.upiUrl : "";
      if (!rawUrl) {
        setUpiError(
          forceRefresh
            ? "Could not regenerate QR for this order. Reload checkout or use Card / NetBanking."
            : "Direct UPI QR / App link is unavailable for this order. Pay using Card or Net Banking instead."
        );
        return null;
      }
      const serverExpiresAt = typeof data?.expiresAt === "number" && data.expiresAt > Date.now()
        ? data.expiresAt
        : Date.now() + QR_TTL_SECONDS * 1000;
      setQrUpiUrl(rawUrl);
      setQrExpiresAt(serverExpiresAt);
      setRemainingSeconds(Math.max(1, Math.ceil((serverExpiresAt - Date.now()) / 1000)));
      return rawUrl;
    } catch (err: any) {
      setUpiError(
        err?.message ||
          (forceRefresh
            ? "Could not regenerate QR for this order. Please reload checkout or pay via Card / NetBanking."
            : "Could not load UPI QR / App options. Please pay via Card / NetBanking.")
      );
      return null;
    } finally {
      setUpiBusy(false);
    }
  }, [close, orderId, qrExpiresAt, qrUpiUrl]);

  useEffect(() => {
    if (orderId && !upiPrewarmed.current && !qrUpiUrl && !upiBusy) {
      upiPrewarmed.current = true;
      void fetchUpiIntent(false);
    }
  }, [fetchUpiIntent, orderId, qrUpiUrl, upiBusy]);

  const switchView = useCallback(
    (view: PayView) => {
      setPayView(view);
      if (view === "upi" && orderId) {
        if (qrUpiUrl) {
          waitingForUpi.current = true;
          void pollPaid();
        } else if (!upiBusy) {
          void fetchUpiIntent(false).then((url) => {
            if (url) {
              waitingForUpi.current = true;
              void pollPaid();
            }
          });
        }
      }
    },
    [fetchUpiIntent, orderId, pollPaid, qrUpiUrl, upiBusy]
  );

  const regenerateQr = useCallback(async () => {
    if (!orderId || upiBusy) return;
    const url = await fetchUpiIntent(true);
    if (url) {
      waitingForUpi.current = true;
      void pollPaid();
    }
  }, [fetchUpiIntent, orderId, pollPaid, upiBusy]);

  const openUpi = useCallback(
    async (app: UpiAppId) => {
      if (!orderId || upiBusy) return;
      setUpiError("");
      const rawUrl = await fetchUpiIntent(isQrExpired);
      if (!rawUrl) return;

      const query = upiPayQuery(rawUrl);
      if (!query) {
        setUpiError("UPI app deep-link is unavailable. Scan the QR code or pay via Card / NetBanking.");
        return;
      }

      const urls = upiAppUrls(app, query);
      let opened = false;
      for (const url of urls) {
        try {
          if (url.startsWith("upi://")) {
            waitingForUpi.current = true;
            await Linking.openURL(url);
            opened = true;
            break;
          }
          const can = await Linking.canOpenURL(url);
          if (!can) continue;
          waitingForUpi.current = true;
          await Linking.openURL(url);
          opened = true;
          break;
        } catch {
          waitingForUpi.current = false;
          continue;
        }
      }
      if (!opened) {
        setUpiError("No UPI app could open on this device. Scan the QR code or use Card / NetBanking.");
        return;
      }
      setUpiNote("Approve the payment in your UPI app. This screen will confirm automatically.");
      void pollPaid();
    },
    [fetchUpiIntent, isQrExpired, orderId, pollPaid, upiBusy]
  );

  const handleCopyUpi = useCallback(async () => {
    if (!qrUpiUrl) return;
    const vpa = extractUpiVpa(qrUpiUrl) || qrUpiUrl;
    await Clipboard.setStringAsync(vpa);
    showToast("UPI ID copied");
  }, [qrUpiUrl, showToast]);

  const handleSaveQr = useCallback(async () => {
    if (!qrUpiUrl) return;
    try {
      const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=520x520&margin=12&data=${encodeURIComponent(qrUpiUrl)}`;
      const target = new File(Paths.cache, "zonofit-upi-qr.png");
      const downloaded = await File.downloadFileAsync(qrImageUrl, target, { idempotent: true });
      await Share.share({
        url: downloaded.uri,
        message: `ZonoFit UPI Payment QR${formattedAmount ? ` (${formattedAmount})` : ""}`,
      });
    } catch {
      showToast("Could not export QR");
    }
  }, [formattedAmount, qrUpiUrl, showToast]);

  const handleShareUpi = useCallback(async () => {
    if (!qrUpiUrl) return;
    try {
      await Share.share({
        message: `Pay ${formattedAmount || ""} to ZonoFit via UPI:\n${qrUpiUrl}`,
      });
    } catch {}
  }, [formattedAmount, qrUpiUrl]);

  const loadInPage = useCallback((url: string) => {
    webRef.current?.injectJavaScript(`window.location.href = ${JSON.stringify(url)}; true;`);
  }, []);

  const handleUrl = useCallback(
    (url: string): boolean => {
      if (!url || url === "about:blank") return true;
      if (isReturnUrl(url)) {
        close();
        return false;
      }
      if (/^https?:/i.test(url)) return true;

      const next = externalPaymentUrl(url);
      if (/^https?:/i.test(next)) {
        loadInPage(next);
        return false;
      }
      if (/^(googlechrome|chrome|googlechromes):/i.test(next)) return false;
      if (!/^(upi|tez|gpay|phonepe|paytm|paytmmp|credpay):/i.test(next)) return false;
      if (lastExternal.current !== next) {
        lastExternal.current = next;
        waitingForUpi.current = true;
        Linking.openURL(next).catch(() => {});
        void pollPaid();
      }
      return false;
    },
    [close, loadInPage, pollPaid]
  );

  const onShouldStart = useCallback(
    (request: { url: string }) => {
      return handleUrl(request.url);
    },
    [handleUrl]
  );

  const onNavigation = useCallback(
    (nav: WebViewNavigation) => {
      handleUrl(nav.url);
    },
    [handleUrl]
  );

  if (!redirectUrl) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.empty}>
          <View style={styles.emptyIconWrap}>
            <Ionicons name="card-outline" size={28} color="#14582D" />
          </View>
          <Text style={styles.emptyTitle}>Checkout session closed</Text>
          <Text style={styles.emptyText}>This payment link has expired or was already completed.</Text>
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/(tabs)");
            }}
            style={styles.emptyButton}
          >
            <Text style={styles.emptyButtonText}>Go Back</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const qrProgressRatio = Math.max(0, Math.min(1, remainingSeconds / QR_TTL_SECONDS));
  const showUpiScreen = Boolean(orderId && payView === "upi");

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      {/* Top Header */}
      <View style={styles.header}>
        <Pressable
          onPress={close}
          hitSlop={10}
          accessibilityLabel="Back"
          style={styles.iconCircle}
        >
          <Ionicons name="chevron-back" size={20} color="#0F1C14" />
        </Pressable>

        <View style={styles.headerCenter}>
          <Text style={styles.title}>Complete payment</Text>
          <View style={styles.trustRow}>
            <Ionicons name="shield-checkmark-outline" size={13} color="#1F7A3A" />
            <Text style={styles.trustText}>Secured by Pine Labs</Text>
          </View>
        </View>

        <Pressable
          onPress={() =>
            Alert.alert(
              "Payment Help",
              "Scan the QR code or tap any UPI app below — the exact payable amount is entered automatically.\n\nIf you already completed the payment, tap \"I've paid. Verify now\" below."
            )
          }
          style={styles.helpPill}
          accessibilityLabel="Payment help"
        >
          <Ionicons name="help-circle-outline" size={16} color="#0F1C14" />
          <Text style={styles.helpPillText}>Help</Text>
        </Pressable>
      </View>

      {/* Main Content Stage */}
      <KeyboardAvoidingView
        style={styles.stage}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        {showUpiScreen ? (
          <View style={{ flex: 1 }}>
            <ScrollView
              contentContainerStyle={[styles.upiScroll, { paddingBottom: 145 + insets.bottom }]}
              showsVerticalScrollIndicator={false}
            >
              {/* Deep Green Summary Hero Card */}
              <View style={styles.summaryHero}>
                <Text style={styles.summaryEyebrow}>YOU&apos;RE PAYING</Text>
                <Text style={styles.summaryAmount}>{formattedAmount || "Checkout"}</Text>
                {description ? (
                  <Text style={styles.summaryDesc} numberOfLines={2}>
                    {description}
                  </Text>
                ) : null}

                <View style={styles.stepsRow}>
                  <View style={styles.stepItem}>
                    <View style={[styles.stepDot, styles.stepDotDone]}>
                      <Ionicons name="checkmark" size={11} color="#0A3D25" />
                    </View>
                    <Text style={[styles.stepLabel, { opacity: 1 }]}>Choose</Text>
                  </View>
                  <View style={styles.stepItem}>
                    <View style={[styles.stepDot, styles.stepDotActive]}>
                      <Text style={styles.stepDotActiveText}>2</Text>
                    </View>
                    <Text style={[styles.stepLabel, { opacity: 1, fontWeight: "700" }]}>Pay</Text>
                  </View>
                  <View style={styles.stepItem}>
                    <View style={styles.stepDot}>
                      <Text style={styles.stepDotText}>3</Text>
                    </View>
                    <Text style={styles.stepLabel}>Done</Text>
                  </View>
                </View>
              </View>

              {/* QR CARD ON TOP */}
              <View style={styles.qrCard}>
                <View style={styles.qrCardHeader}>
                  <View style={styles.qrTitleRow}>
                    <Ionicons name="qr-code-outline" size={19} color="#1F7A3A" />
                    <Text style={styles.qrHeaderTitle}>Scan &amp; pay with UPI</Text>
                  </View>
                  {qrUpiUrl ? (
                    <View
                      style={[
                        styles.timerPill,
                        isQrExpired
                          ? styles.timerPillExpired
                          : remainingSeconds <= 30
                            ? styles.timerPillSoon
                            : null,
                      ]}
                    >
                      <Ionicons
                        name="time-outline"
                        size={13}
                        color={
                          isQrExpired
                            ? "#991B1B"
                            : remainingSeconds <= 30
                              ? "#B7791F"
                              : "#1F7A3A"
                        }
                      />
                      <Text
                        style={[
                          styles.timerPillText,
                          isQrExpired
                            ? styles.timerPillTextExpired
                            : remainingSeconds <= 30
                              ? styles.timerPillTextSoon
                              : null,
                        ]}
                      >
                        {isQrExpired ? "Expired" : formatCountdown(remainingSeconds)}
                      </Text>
                    </View>
                  ) : null}
                </View>

                {qrUpiUrl ? (
                  <View style={styles.timerProgressTrack}>
                    <View
                      style={[
                        styles.timerProgressFill,
                        {
                          width: `${Math.round(qrProgressRatio * 100)}%`,
                          backgroundColor: isQrExpired
                            ? "#C0382B"
                            : remainingSeconds <= 30
                              ? "#E6B53C"
                              : "#6BCB77",
                        },
                      ]}
                    />
                  </View>
                ) : null}

                {upiBusy && !qrUpiUrl ? (
                  <View style={styles.qrLoadingBox}>
                    <ActivityIndicator size="large" color="#1F7A3A" />
                    <Text style={styles.qrLoadingText}>Generating secure UPI QR…</Text>
                  </View>
                ) : qrUpiUrl ? (
                  <View style={styles.qrContent}>
                    <View style={[styles.qrRingWrap, isQrExpired && styles.qrRingWrapExpired]}>
                      <View style={styles.qrFrame}>
                        <Image
                          source={{
                            uri: `https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=6&data=${encodeURIComponent(
                              qrUpiUrl
                            )}`,
                          }}
                          style={[
                            styles.qrImage,
                            (isQrExpired || checkingNow) && styles.qrImageDimmed,
                          ]}
                          resizeMode="contain"
                        />
                        {!isQrExpired && !checkingNow ? (
                          <View style={styles.qrCenterEmblem}>
                            <Image
                              source={require("@/assets/images/icon.png")}
                              style={styles.qrCenterLogo}
                              resizeMode="cover"
                            />
                          </View>
                        ) : null}

                        {checkingNow ? (
                          <View style={styles.qrOverlay}>
                            <ActivityIndicator size="large" color="#1F7A3A" />
                            <Text style={styles.qrOverlayTitle}>Confirming with Pine Labs</Text>
                          </View>
                        ) : isQrExpired ? (
                          <View style={styles.qrOverlay}>
                            <Text style={styles.qrOverlayTitle}>This QR has expired</Text>
                            <Pressable
                              onPress={() => {
                                void regenerateQr();
                              }}
                              disabled={upiBusy}
                              style={styles.regenerateBtn}
                            >
                              <Text style={styles.regenerateBtnText}>Generate new QR</Text>
                            </Pressable>
                          </View>
                        ) : null}
                      </View>
                    </View>

                    <View style={styles.qrStatusLine}>
                      {!isQrExpired && !checkingNow ? (
                        <View style={styles.greenPulseDot} />
                      ) : null}
                      <Text style={styles.qrStatusText}>
                        {checkingNow
                          ? "This usually takes a few seconds"
                          : isQrExpired
                            ? "Nothing was charged"
                            : upiNote || "Waiting for your payment"}
                      </Text>
                    </View>

                    <View style={styles.quickActionRow}>
                      <Pressable onPress={() => void handleCopyUpi()} style={styles.quickActionBtn}>
                        <Ionicons name="copy-outline" size={18} color="#1F7A3A" />
                        <Text style={styles.quickActionText}>Copy UPI ID</Text>
                      </Pressable>
                      <Pressable onPress={() => void handleSaveQr()} style={styles.quickActionBtn}>
                        <Ionicons name="download-outline" size={18} color="#1F7A3A" />
                        <Text style={styles.quickActionText}>Save QR</Text>
                      </Pressable>
                      <Pressable onPress={() => void handleShareUpi()} style={styles.quickActionBtn}>
                        <Ionicons name="share-outline" size={18} color="#1F7A3A" />
                        <Text style={styles.quickActionText}>Share</Text>
                      </Pressable>
                    </View>
                  </View>
                ) : (
                  <View style={styles.qrFallbackBox}>
                    <Ionicons name="information-circle-outline" size={26} color="#B45309" />
                    <Text style={styles.qrFallbackText}>
                      {upiError || "Direct QR code is unavailable for this order."}
                    </Text>
                    <Pressable
                      onPress={() => switchView("gateway")}
                      style={styles.switchGatewayBtn}
                    >
                      <Text style={styles.switchGatewayBtnText}>
                        Use Card / NetBanking instead →
                      </Text>
                    </Pressable>
                  </View>
                )}
              </View>

              {/* BELOW QR: PAY WITH A UPI APP ON THIS PHONE */}
              <Text style={styles.sectionLabel}>PAY WITH A UPI APP ON THIS PHONE</Text>
              <View style={styles.appsRow}>
                {UPI_APPS.map((app) => (
                  <Pressable
                    key={app.id}
                    onPress={() => {
                      void openUpi(app.id);
                    }}
                    disabled={upiBusy}
                    style={({ pressed }) => [
                      styles.appCol,
                      pressed && { opacity: 0.78, transform: [{ scale: 0.95 }] },
                      upiBusy && { opacity: 0.55 },
                    ]}
                    accessibilityLabel={`Pay with ${app.label}`}
                  >
                    <View
                      style={[
                        styles.appIconBox,
                        { backgroundColor: app.bg, overflow: "hidden" },
                        app.bordered && styles.appIconBoxBordered,
                      ]}
                    >
                      {app.logo ? (
                        <Image
                          source={app.logo}
                          style={app.id === "paytm" ? styles.appLogoFull : styles.appLogoImg}
                          resizeMode={app.id === "paytm" ? "cover" : "contain"}
                        />
                      ) : (
                        <Text style={[styles.appIconBadgeText, { color: app.textColor }]}>
                          {app.badge}
                        </Text>
                      )}
                    </View>
                    <Text style={styles.appColLabel} numberOfLines={1}>
                      {app.label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {upiError && qrUpiUrl ? (
                <View style={styles.errorNotice}>
                  <Ionicons name="alert-circle" size={16} color="#B45309" />
                  <Text style={styles.errorNoticeText}>{upiError}</Text>
                </View>
              ) : null}

              {/* Trust Strip */}
              <View style={styles.trustCard}>
                <View style={styles.trustCol}>
                  <View style={[styles.trustIconWrap, { backgroundColor: "#E9F6EC" }]}>
                    <Ionicons name="lock-closed-outline" size={19} color="#1F7A3A" />
                  </View>
                  <Text style={styles.trustTitle}>Encrypted</Text>
                  <Text style={styles.trustSub}>Secure checkout</Text>
                </View>
                <View style={[styles.trustCol, styles.trustColDivided]}>
                  <View style={[styles.trustIconWrap, { backgroundColor: "#FFF3D9" }]}>
                    <Ionicons name="flash-outline" size={19} color="#B7791F" />
                  </View>
                  <Text style={styles.trustTitle}>Auto-confirms</Text>
                  <Text style={styles.trustSub}>The moment you pay</Text>
                </View>
                <View style={[styles.trustCol, styles.trustColDivided]}>
                  <View style={[styles.trustIconWrap, { backgroundColor: "#E8F0FF" }]}>
                    <Ionicons name="return-down-back-outline" size={19} color="#2F6FED" />
                  </View>
                  <Text style={styles.trustTitle}>Auto-refund</Text>
                  <Text style={styles.trustSub}>If it doesn&apos;t confirm</Text>
                </View>
              </View>

              {/* Card / Net Banking Alternative Link */}
              <Pressable
                onPress={() => switchView("gateway")}
                style={styles.secondaryLinkBtn}
              >
                <Text style={styles.secondaryLinkText}>
                  Pay using Card or Net Banking instead →
                </Text>
              </Pressable>
            </ScrollView>

            {/* Sticky Bottom Verify CTA */}
            <View style={[styles.stickyFooter, { paddingBottom: Math.max(insets.bottom, 14) }]}>
              <Pressable
                onPress={() => {
                  void checkStatusOnce();
                }}
                disabled={checkingNow || isQrExpired}
                style={[styles.checkBtn, (checkingNow || isQrExpired) && { opacity: 0.6 }]}
              >
                {checkingNow ? (
                  <>
                    <ActivityIndicator size="small" color="#FFFFFF" />
                    <Text style={styles.checkBtnText}>Verifying…</Text>
                  </>
                ) : isQrExpired ? (
                  <Text style={styles.checkBtnText}>Generate a new QR to continue</Text>
                ) : (
                  <>
                    <Ionicons name="checkmark-circle-outline" size={20} color="#FFFFFF" />
                    <Text style={styles.checkBtnText}>I&apos;ve paid. Verify now</Text>
                  </>
                )}
              </Pressable>
              <Text style={styles.footerDisclaimer}>
                Please don&apos;t close this screen until payment is confirmed.
              </Text>
            </View>
          </View>
        ) : (
          /* Pine Labs WebView ONLY for Card / Net Banking (or legacy URL without orderId) */
          <View style={styles.web}>
            {orderId ? (
              <View style={styles.gatewayBackBar}>
                <Pressable onPress={() => switchView("upi")} style={styles.gatewayBackBtn}>
                  <Ionicons name="arrow-back" size={16} color="#1F7A3A" />
                  <Text style={styles.gatewayBackText}>Back to UPI QR &amp; Apps</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setLoading(true);
                    webRef.current?.reload();
                  }}
                  hitSlop={8}
                  style={styles.reloadBtn}
                  accessibilityLabel="Reload payment page"
                >
                  <Ionicons name="refresh" size={16} color="#4B5563" />
                </Pressable>
              </View>
            ) : null}

            <WebView
              ref={webRef}
              source={{ uri: redirectUrl }}
              userAgent={MOBILE_BROWSER}
              originWhitelist={["*"]}
              javaScriptEnabled
              domStorageEnabled
              thirdPartyCookiesEnabled
              sharedCookiesEnabled
              nestedScrollEnabled
              overScrollMode="always"
              showsVerticalScrollIndicator
              setSupportMultipleWindows={false}
              mixedContentMode="always"
              allowsInlineMediaPlayback
              keyboardDisplayRequiresUserAction={false}
              automaticallyAdjustContentInsets={false}
              injectedJavaScriptBeforeContentLoaded={KEEP_IN_APP_JS}
              onShouldStartLoadWithRequest={onShouldStart}
              onNavigationStateChange={onNavigation}
              onOpenWindow={(event) => {
                const url = event.nativeEvent.targetUrl;
                if (url && /^https?:/i.test(url)) loadInPage(url);
              }}
              onLoadEnd={() => setLoading(false)}
              onError={() => setLoading(false)}
              onMessage={(event) => {
                if (event.nativeEvent.data === "checkout:done") {
                  close();
                }
              }}
              startInLoadingState
            />
            {loading ? (
              <View style={styles.loaderOverlay} pointerEvents="none">
                <View style={styles.loaderCard}>
                  <View style={styles.loaderIconCircle}>
                    <Ionicons name="lock-closed" size={22} color="#1F7A3A" />
                  </View>
                  <ActivityIndicator size="small" color="#1F7A3A" style={{ marginTop: 12 }} />
                  <Text style={styles.loaderTitle}>Connecting to Pine Labs</Text>
                  <Text style={styles.loaderSubtitle}>
                    Loading Card &amp; Net Banking checkout…
                  </Text>
                </View>
              </View>
            ) : null}
          </View>
        )}
      </KeyboardAvoidingView>

      {toastMsg ? (
        <View style={styles.toastPill} pointerEvents="none">
          <Text style={styles.toastText}>{toastMsg}</Text>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#F5F8F4" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: "#F5F8F4",
    gap: 12,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E9E3",
    alignItems: "center",
    justifyContent: "center",
  },
  headerCenter: {
    flex: 1,
  },
  title: {
    fontSize: 17,
    fontWeight: "700",
    color: "#0F1C14",
    letterSpacing: -0.3,
  },
  trustRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 1,
  },
  trustText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#1F7A3A",
  },
  helpPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E9E3",
  },
  helpPillText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#0F1C14",
  },
  stage: {
    flex: 1,
    backgroundColor: "#F5F8F4",
  },
  upiScroll: {
    paddingHorizontal: 18,
    paddingTop: 6,
  },
  summaryHero: {
    borderRadius: 28,
    backgroundColor: "#0A3D25",
    paddingHorizontal: 22,
    paddingTop: 20,
    paddingBottom: 18,
  },
  summaryEyebrow: {
    fontSize: 11,
    letterSpacing: 1.5,
    color: "rgba(255,255,255,0.68)",
    fontWeight: "700",
  },
  summaryAmount: {
    fontSize: 42,
    fontWeight: "700",
    color: "#FFFFFF",
    letterSpacing: -1.5,
    marginTop: 2,
  },
  summaryDesc: {
    fontSize: 13.5,
    color: "rgba(255,255,255,0.82)",
    marginTop: 2,
  },
  stepsRow: {
    flexDirection: "row",
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.14)",
  },
  stepItem: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  stepDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  stepDotDone: {
    backgroundColor: "#6BCB77",
  },
  stepDotActive: {
    backgroundColor: "#FFFFFF",
  },
  stepDotText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  stepDotActiveText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#0A3D25",
  },
  stepLabel: {
    fontSize: 12,
    color: "#FFFFFF",
    opacity: 0.58,
  },
  qrCard: {
    marginTop: 16,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E9E3",
    borderRadius: 28,
    padding: 18,
    shadowColor: "#0A3D25",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.06,
    shadowRadius: 20,
    elevation: 3,
  },
  qrCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  qrTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  qrHeaderTitle: {
    fontSize: 15.5,
    fontWeight: "700",
    color: "#0F1C14",
    letterSpacing: -0.3,
  },
  timerPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#E9F6EC",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  timerPillSoon: {
    backgroundColor: "#FFF3D9",
  },
  timerPillExpired: {
    backgroundColor: "#FEE2E2",
  },
  timerPillText: {
    fontSize: 13.5,
    fontWeight: "700",
    color: "#1F7A3A",
    fontVariant: ["tabular-nums"],
  },
  timerPillTextSoon: {
    color: "#B7791F",
  },
  timerPillTextExpired: {
    color: "#991B1B",
  },
  timerProgressTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: "#E9F6EC",
    marginTop: 12,
    overflow: "hidden",
  },
  timerProgressFill: {
    height: "100%",
    borderRadius: 2,
  },
  qrLoadingBox: {
    paddingVertical: 48,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  qrLoadingText: {
    fontSize: 13.5,
    fontWeight: "600",
    color: "#76867B",
  },
  qrContent: {
    alignItems: "center",
    marginTop: 16,
  },
  qrRingWrap: {
    width: 208,
    height: 208,
    borderRadius: 26,
    padding: 8,
    borderWidth: 3,
    borderColor: "#6BCB77",
    backgroundColor: "#E9F6EC",
    alignItems: "center",
    justifyContent: "center",
  },
  qrRingWrapExpired: {
    borderColor: "#FCA5A5",
    backgroundColor: "#FEF2F2",
  },
  qrFrame: {
    width: "100%",
    height: "100%",
    borderRadius: 18,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
    overflow: "hidden",
  },
  qrImage: {
    width: 170,
    height: 170,
  },
  qrImageDimmed: {
    opacity: 0.14,
  },
  qrCenterEmblem: {
    position: "absolute",
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: "#FFFFFF",
    borderWidth: 3,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  qrCenterLogo: {
    width: 32,
    height: 32,
    borderRadius: 8,
  },
  qrOverlay: {
    position: "absolute",
    inset: 0,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    padding: 12,
  },
  qrOverlayTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#0F1C14",
    textAlign: "center",
  },
  regenerateBtn: {
    backgroundColor: "#1F7A3A",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 14,
  },
  regenerateBtnText: {
    fontSize: 13.5,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  qrStatusLine: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 14,
  },
  greenPulseDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#1F7A3A",
  },
  qrStatusText: {
    fontSize: 12.5,
    fontWeight: "600",
    color: "#1F7A3A",
    textAlign: "center",
  },
  quickActionRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 14,
    width: "100%",
  },
  quickActionBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: "#F5F8F4",
  },
  quickActionText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#0F1C14",
  },
  qrFallbackBox: {
    paddingVertical: 20,
    alignItems: "center",
    gap: 10,
  },
  qrFallbackText: {
    fontSize: 13,
    color: "#4B5563",
    textAlign: "center",
    lineHeight: 19,
  },
  switchGatewayBtn: {
    marginTop: 4,
    backgroundColor: "#1F7A3A",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 14,
  },
  switchGatewayBtnText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  sectionLabel: {
    marginTop: 22,
    marginBottom: 12,
    fontSize: 11,
    fontWeight: "700",
    color: "#76867B",
    letterSpacing: 1.4,
  },
  appsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  appCol: {
    flex: 1,
    alignItems: "center",
  },
  appIconBox: {
    width: 60,
    height: 60,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 3,
  },
  appIconBoxBordered: {
    borderWidth: 1,
    borderColor: "#E2E9E3",
  },
  appIconBadgeText: {
    fontSize: 18,
    fontWeight: "800",
  },
  appLogoImg: {
    width: 38,
    height: 38,
  },
  appLogoFull: {
    width: 60,
    height: 60,
  },
  appColLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: "#0F1C14",
    textAlign: "center",
  },
  errorNotice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 14,
    padding: 12,
    borderRadius: 14,
    backgroundColor: "#FFF3D9",
    borderWidth: 1,
    borderColor: "#FDE68A",
  },
  errorNoticeText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: "600",
    color: "#92400E",
    lineHeight: 17,
  },
  trustCard: {
    marginTop: 22,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E9E3",
    borderRadius: 24,
    paddingVertical: 16,
    paddingHorizontal: 8,
    flexDirection: "row",
  },
  trustCol: {
    flex: 1,
    alignItems: "center",
    paddingHorizontal: 6,
  },
  trustColDivided: {
    borderLeftWidth: 1,
    borderLeftColor: "#E2E9E3",
  },
  trustIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  trustTitle: {
    fontSize: 12.5,
    fontWeight: "700",
    color: "#0F1C14",
    marginBottom: 1,
  },
  trustSub: {
    fontSize: 11,
    color: "#76867B",
    textAlign: "center",
    lineHeight: 14,
  },
  secondaryLinkBtn: {
    marginTop: 18,
    alignItems: "center",
    paddingVertical: 8,
  },
  secondaryLinkText: {
    fontSize: 14.5,
    fontWeight: "600",
    color: "#1F7A3A",
  },
  stickyFooter: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 18,
    paddingTop: 14,
    backgroundColor: "#F5F8F4",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#E2E9E3",
  },
  checkBtn: {
    height: 56,
    borderRadius: 18,
    backgroundColor: "#1F7A3A",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    shadowColor: "#1F7A3A",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 5,
  },
  checkBtnText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700",
  },
  footerDisclaimer: {
    textAlign: "center",
    fontSize: 12,
    color: "#76867B",
    marginTop: 8,
  },
  web: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  gatewayBackBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: "#E9F6EC",
    borderBottomWidth: 1,
    borderBottomColor: "#C7E8CE",
  },
  gatewayBackBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  gatewayBackText: {
    fontSize: 13.5,
    fontWeight: "700",
    color: "#1F7A3A",
  },
  reloadBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#E2E9E3",
  },
  loaderOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "#F5F8F4",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  loaderCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 22,
    paddingVertical: 26,
    paddingHorizontal: 28,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#E2E9E3",
    maxWidth: 300,
    width: "100%",
  },
  loaderIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#E9F6EC",
    alignItems: "center",
    justifyContent: "center",
  },
  loaderTitle: {
    marginTop: 12,
    fontSize: 15,
    fontWeight: "700",
    color: "#0F1C14",
  },
  loaderSubtitle: {
    marginTop: 4,
    fontSize: 12.5,
    color: "#76867B",
    textAlign: "center",
    lineHeight: 17,
  },
  toastPill: {
    position: "absolute",
    top: 66,
    alignSelf: "center",
    backgroundColor: "#0F1C14",
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 99,
  },
  toastText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 28,
  },
  emptyIconWrap: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "#E9F6EC",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#0F1C14",
  },
  emptyText: {
    marginTop: 6,
    fontSize: 14,
    color: "#76867B",
    textAlign: "center",
    lineHeight: 20,
  },
  emptyButton: {
    marginTop: 20,
    backgroundColor: "#1F7A3A",
    borderRadius: 14,
    paddingHorizontal: 22,
    paddingVertical: 12,
  },
  emptyButtonText: {
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 14,
  },
});
