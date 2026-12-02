import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { WebView, type WebViewNavigation } from "react-native-webview";
import {
  finishInAppCheckout,
  readCheckoutDetails,
  readCheckoutOrderId,
  readCheckoutUrl,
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

type PayTab = "gateway" | "upi";

const UPI_APPS: { id: UpiAppId; label: string; hint: string; badge: string; accent: string }[] = [
  { id: "gpay", label: "Google Pay", hint: "GPay UPI", badge: "G", accent: "#1A73E8" },
  { id: "phonepe", label: "PhonePe", hint: "PhonePe UPI", badge: "Pe", accent: "#5F259F" },
  { id: "paytm", label: "Paytm", hint: "Paytm UPI", badge: "Pt", accent: "#00BAF2" },
  { id: "other", label: "Any UPI App", hint: "BHIM, CRED, Bank", badge: "UPI", accent: "#14582D" },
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
  const fallback = intentPart.match(/(?:^|;)S\.browser_fallback_url=([^;]+)/)?.[1];
  if (scheme && body) return `${scheme}://${body}`;
  if (fallback) return decodeURIComponent(fallback);
  return url;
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

  const [activeTab, setActiveTab] = useState<PayTab>("gateway");
  const [loading, setLoading] = useState(true);
  const [upiBusy, setUpiBusy] = useState(false);
  const [upiNote, setUpiNote] = useState("");
  const [upiError, setUpiError] = useState("");
  const [qrUpiUrl, setQrUpiUrl] = useState("");
  const [qrExpiresAt, setQrExpiresAt] = useState<number | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(QR_TTL_SECONDS);
  const [checkingNow, setCheckingNow] = useState(false);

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
    return navigation.addListener("beforeRemove", () => {
      finishInAppCheckout();
    });
  }, [navigation]);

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
            : "Direct UPI QR / App link is unavailable for this order. Use the Pine Labs tab instead."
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
            : "Could not load UPI QR / App options. Please use the Pine Labs tab.")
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

  const selectTab = useCallback(
    (tab: PayTab) => {
      setActiveTab(tab);
      if (tab === "upi" && orderId) {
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
        setUpiError("UPI app deep-link is unavailable. Scan the QR code or use the Pine Labs tab.");
        return;
      }

      const urls = upiAppUrls(app, query);
      let opened = false;
      for (const url of urls) {
        try {
          const can = await Linking.canOpenURL(url);
          if (!can) continue;
          waitingForUpi.current = true;
          await Linking.openURL(url);
          opened = true;
          break;
        } catch {
          continue;
        }
      }
      if (!opened) {
        try {
          waitingForUpi.current = true;
          await Linking.openURL(urls[0]);
          opened = true;
        } catch {
          waitingForUpi.current = false;
        }
      }
      if (!opened) {
        setUpiError("That UPI app isn't installed on this device. Try another app or scan the QR.");
        return;
      }
      setUpiNote("Approve the payment in your UPI app. This screen will confirm automatically.");
      void pollPaid();
    },
    [fetchUpiIntent, isQrExpired, orderId, pollPaid, upiBusy]
  );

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
          <Pressable onPress={() => router.back()} style={styles.emptyButton}>
            <Text style={styles.emptyButtonText}>Go Back</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      {/* Clean Top Header */}
      <View style={styles.header}>
        <Pressable
          onPress={close}
          hitSlop={10}
          accessibilityLabel="Close payment"
          style={styles.iconCircle}
        >
          <Ionicons name="arrow-back" size={20} color="#111827" />
        </Pressable>

        <View style={styles.headerCenter}>
          <Text style={styles.title}>Complete Payment</Text>
          <View style={styles.trustRow}>
            <Ionicons name="shield-checkmark" size={12} color="#15803D" />
            <Text style={styles.trustText}>Secured by Pine Labs</Text>
          </View>
        </View>

        <View style={styles.headerRight}>
          {formattedAmount ? (
            <View style={styles.amountPill}>
              <Text style={styles.amountPillText}>{formattedAmount}</Text>
            </View>
          ) : null}
          {activeTab === "gateway" ? (
            <Pressable
              onPress={() => {
                setLoading(true);
                webRef.current?.reload();
              }}
              hitSlop={8}
              accessibilityLabel="Reload payment page"
              style={styles.reloadBtn}
            >
              <Ionicons name="refresh" size={18} color="#4B5563" />
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Order Summary Context Line */}
      {description ? (
        <View style={styles.contextStrip}>
          <Ionicons name="receipt-outline" size={13} color="#4B5563" />
          <Text style={styles.contextText} numberOfLines={1}>
            {description}
          </Text>
        </View>
      ) : null}

      {/* Clear 2-Tab Payment Method Switcher */}
      {orderId ? (
        <View style={styles.tabTrackWrap}>
          <View style={styles.tabTrack}>
            <Pressable
              onPress={() => selectTab("gateway")}
              style={[styles.tabBtn, activeTab === "gateway" && styles.tabBtnActive]}
              accessibilityLabel="Card, Net Banking, and UPI via Pine Labs"
            >
              <Ionicons
                name="card-outline"
                size={15}
                color={activeTab === "gateway" ? "#14582D" : "#6B7280"}
              />
              <Text style={[styles.tabText, activeTab === "gateway" && styles.tabTextActive]}>
                Card / NetBanking / UPI
              </Text>
            </Pressable>

            <Pressable
              onPress={() => selectTab("upi")}
              style={[styles.tabBtn, activeTab === "upi" && styles.tabBtnActive]}
              accessibilityLabel="Scan QR or open UPI App"
            >
              <Ionicons
                name="qr-code-outline"
                size={15}
                color={activeTab === "upi" ? "#14582D" : "#6B7280"}
              />
              <Text style={[styles.tabText, activeTab === "upi" && styles.tabTextActive]}>
                Scan QR / UPI Apps
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* Main Content Stage */}
      <KeyboardAvoidingView
        style={styles.stage}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        {/* Tab 1: Pine Labs Hosted Checkout (Kept mounted for instant tab switching) */}
        <View style={styles.web}>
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
                  <Ionicons name="lock-closed" size={22} color="#14582D" />
                </View>
                <ActivityIndicator size="small" color="#14582D" style={{ marginTop: 12 }} />
                <Text style={styles.loaderTitle}>Connecting to Pine Labs</Text>
                <Text style={styles.loaderSubtitle}>
                  Loading Cards, Net Banking, UPI & Wallet options…
                </Text>
              </View>
            </View>
          ) : null}
        </View>

        {/* Tab 2: Clean Native QR & UPI Apps Experience */}
        {activeTab === "upi" ? (
          <View style={styles.upiOverlay}>
            <ScrollView
              contentContainerStyle={styles.upiScroll}
              showsVerticalScrollIndicator={false}
            >
              {/* Scan QR Card */}
              <View style={styles.qrCard}>
                <View style={styles.qrCardHeader}>
                  <View style={styles.qrBadge}>
                    <Ionicons name="qr-code" size={13} color="#14582D" />
                    <Text style={styles.qrBadgeText}>INSTANT UPI QR</Text>
                  </View>
                  <View style={styles.qrHeaderRight}>
                    {qrUpiUrl ? (
                      <View
                        style={[
                          styles.timerPill,
                          isQrExpired
                            ? styles.timerPillExpired
                            : remainingSeconds <= 60
                              ? styles.timerPillSoon
                              : null,
                        ]}
                      >
                        <Ionicons
                          name="time-outline"
                          size={12}
                          color={
                            isQrExpired
                              ? "#991B1B"
                              : remainingSeconds <= 60
                                ? "#92400E"
                                : "#14582D"
                          }
                        />
                        <Text
                          style={[
                            styles.timerPillText,
                            isQrExpired
                              ? styles.timerPillTextExpired
                              : remainingSeconds <= 60
                                ? styles.timerPillTextSoon
                                : null,
                          ]}
                        >
                          {isQrExpired ? "Expired" : formatCountdown(remainingSeconds)}
                        </Text>
                      </View>
                    ) : null}
                    {formattedAmount ? (
                      <Text style={styles.qrAmount}>{formattedAmount}</Text>
                    ) : null}
                  </View>
                </View>

                {upiBusy && !qrUpiUrl ? (
                  <View style={styles.qrLoadingBox}>
                    <ActivityIndicator size="large" color="#14582D" />
                    <Text style={styles.qrLoadingText}>Generating secure UPI QR…</Text>
                  </View>
                ) : qrUpiUrl ? (
                  <View style={styles.qrContent}>
                    <View style={[styles.qrFrame, isQrExpired && styles.qrFrameExpired]}>
                      <Image
                        source={{
                          uri: `https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=6&data=${encodeURIComponent(
                            qrUpiUrl
                          )}`,
                        }}
                        style={[styles.qrImage, isQrExpired && styles.qrImageExpired]}
                        resizeMode="contain"
                      />
                      {isQrExpired ? (
                        <View style={styles.qrExpiredMask}>
                          <Ionicons name="time" size={24} color="#991B1B" />
                          <Text style={styles.qrExpiredMaskText}>QR Expired</Text>
                        </View>
                      ) : null}
                    </View>

                    {isQrExpired ? (
                      <>
                        <Text style={styles.qrScanTitle}>This QR code expired after 5 minutes</Text>
                        <Text style={styles.qrScanSub}>
                          Generate a fresh QR code to pay securely.
                        </Text>
                        <Pressable
                          onPress={() => {
                            void regenerateQr();
                          }}
                          disabled={upiBusy}
                          style={styles.regenerateBtn}
                          accessibilityLabel="Regenerate QR code"
                        >
                          {upiBusy ? (
                            <ActivityIndicator size="small" color="#FFFFFF" />
                          ) : (
                            <>
                              <Ionicons name="refresh" size={16} color="#FFFFFF" />
                              <Text style={styles.regenerateBtnText}>Regenerate QR</Text>
                            </>
                          )}
                        </Pressable>
                      </>
                    ) : (
                      <>
                        <Text style={styles.qrScanTitle}>Scan with any UPI App</Text>
                        <Text style={styles.qrScanSub}>
                          GPay, PhonePe, Paytm, BHIM, or any bank app
                        </Text>
                        <View style={styles.liveRow}>
                          <ActivityIndicator size="small" color="#15803D" />
                          <Text style={styles.liveText}>
                            Auto-confirms on pay • Valid for {formatCountdown(remainingSeconds)}
                          </Text>
                        </View>
                      </>
                    )}
                  </View>
                ) : (
                  <View style={styles.qrFallbackBox}>
                    <Ionicons name="information-circle-outline" size={26} color="#B45309" />
                    <Text style={styles.qrFallbackText}>
                      {upiError || "Direct QR code is unavailable for this order."}
                    </Text>
                    <Pressable
                      onPress={() => selectTab("gateway")}
                      style={styles.switchGatewayBtn}
                    >
                      <Text style={styles.switchGatewayBtnText}>
                        Use Card / NetBanking / UPI Page
                      </Text>
                    </Pressable>
                  </View>
                )}
              </View>

              {/* 2x2 UPI Apps Grid */}
              <Text style={styles.sectionLabel}>OR PAY DIRECTLY WITH A UPI APP</Text>
              <View style={styles.appGrid}>
                {UPI_APPS.map((app) => (
                  <Pressable
                    key={app.id}
                    onPress={() => {
                      void openUpi(app.id);
                    }}
                    disabled={upiBusy}
                    style={({ pressed }) => [
                      styles.appTile,
                      pressed && styles.appTilePressed,
                      upiBusy && styles.appTileDisabled,
                    ]}
                    accessibilityLabel={`Pay with ${app.label}`}
                  >
                    <View style={[styles.appBadge, { backgroundColor: `${app.accent}15` }]}>
                      <Text style={[styles.appBadgeText, { color: app.accent }]}>
                        {app.badge}
                      </Text>
                    </View>
                    <View style={styles.appMeta}>
                      <Text style={styles.appTitle}>{app.label}</Text>
                      <Text style={styles.appHint}>{app.hint}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color="#9CA3AF" />
                  </Pressable>
                ))}
              </View>

              {upiNote ? (
                <View style={styles.statusNotice}>
                  <ActivityIndicator size="small" color="#14582D" />
                  <Text style={styles.statusNoticeText}>{upiNote}</Text>
                </View>
              ) : null}

              {upiError && qrUpiUrl ? (
                <View style={styles.errorNotice}>
                  <Ionicons name="alert-circle" size={16} color="#B45309" />
                  <Text style={styles.errorNoticeText}>{upiError}</Text>
                </View>
              ) : null}

              {/* Check Payment Status & Switch Actions */}
              <View style={styles.upiFooterActions}>
                <Pressable
                  onPress={() => {
                    void checkStatusOnce();
                  }}
                  disabled={checkingNow}
                  style={styles.checkBtn}
                >
                  {checkingNow ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Ionicons name="checkmark-circle-outline" size={17} color="#FFFFFF" />
                      <Text style={styles.checkBtnText}>I&apos;ve Paid — Verify Now</Text>
                    </>
                  )}
                </Pressable>

                <Pressable
                  onPress={() => selectTab("gateway")}
                  style={styles.secondaryLinkBtn}
                >
                  <Text style={styles.secondaryLinkText}>
                    Pay using Card or Net Banking instead →
                  </Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        ) : null}
      </KeyboardAvoidingView>

      {/* Bottom Live Status / Instant UPI Switcher */}
      {activeTab === "gateway" && upiNote ? (
        <View style={styles.bottomBanner}>
          <ActivityIndicator size="small" color="#FFFFFF" />
          <Text style={styles.bottomBannerText} numberOfLines={2}>
            {upiNote}
          </Text>
          <Pressable onPress={() => void checkStatusOnce()} style={styles.bottomBannerBtn}>
            <Text style={styles.bottomBannerBtnText}>Verify</Text>
          </Pressable>
        </View>
      ) : activeTab === "gateway" && orderId ? (
        <Pressable
          onPress={() => selectTab("upi")}
          style={styles.quickUpiStrip}
          accessibilityLabel="Switch to instant UPI QR and apps"
        >
          <Ionicons name="qr-code-outline" size={15} color="#14582D" />
          <Text style={styles.quickUpiStripText}>
            Prefer 1-tap GPay / PhonePe / UPI QR?
          </Text>
          <Text style={styles.quickUpiStripAction}>Pay with UPI →</Text>
        </Pressable>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#FFFFFF" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E5E7EB",
    gap: 10,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#F3F4F6",
    alignItems: "center",
    justifyContent: "center",
  },
  headerCenter: {
    flex: 1,
  },
  title: {
    fontSize: 16,
    fontWeight: "800",
    color: "#111827",
    letterSpacing: -0.2,
  },
  trustRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 2,
  },
  trustText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#15803D",
  },
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  amountPill: {
    backgroundColor: "#ECFDF5",
    borderWidth: 1,
    borderColor: "#BBF7D0",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  amountPillText: {
    fontSize: 14,
    fontWeight: "800",
    color: "#14582D",
  },
  reloadBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#F9FAFB",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#E5E7EB",
  },
  contextStrip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 7,
    backgroundColor: "#F9FAFB",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E5E7EB",
  },
  contextText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "600",
    color: "#374151",
  },
  tabTrackWrap: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E5E7EB",
  },
  tabTrack: {
    flexDirection: "row",
    backgroundColor: "#F3F4F6",
    borderRadius: 14,
    padding: 4,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 9,
    borderRadius: 11,
  },
  tabBtnActive: {
    backgroundColor: "#FFFFFF",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  tabText: {
    fontSize: 12.5,
    fontWeight: "600",
    color: "#6B7280",
  },
  tabTextActive: {
    color: "#14582D",
    fontWeight: "700",
  },
  stage: {
    flex: 1,
    position: "relative",
    backgroundColor: "#F9FAFB",
  },
  web: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  loaderOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "#F8FAF9",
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
    borderColor: "#E5E7EB",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
    maxWidth: 300,
    width: "100%",
  },
  loaderIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#ECFDF5",
    alignItems: "center",
    justifyContent: "center",
  },
  loaderTitle: {
    marginTop: 12,
    fontSize: 15,
    fontWeight: "800",
    color: "#111827",
  },
  loaderSubtitle: {
    marginTop: 4,
    fontSize: 12,
    color: "#6B7280",
    textAlign: "center",
    lineHeight: 17,
  },
  upiOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: "#F8FAF9",
    zIndex: 10,
  },
  upiScroll: {
    padding: 16,
    paddingBottom: 36,
  },
  qrCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 22,
    padding: 18,
    borderWidth: 1,
    borderColor: "#DCFCE7",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  qrCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  qrBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#ECFDF5",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  qrBadgeText: {
    fontSize: 11,
    fontWeight: "800",
    color: "#14582D",
    letterSpacing: 0.4,
  },
  qrAmount: {
    fontSize: 17,
    fontWeight: "800",
    color: "#111827",
  },
  qrHeaderRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  timerPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#F0FDF4",
    borderWidth: 1,
    borderColor: "#BBF7D0",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  timerPillSoon: {
    backgroundColor: "#FFFBEB",
    borderColor: "#FDE68A",
  },
  timerPillExpired: {
    backgroundColor: "#FEF2F2",
    borderColor: "#FECACA",
  },
  timerPillText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#14582D",
  },
  timerPillTextSoon: {
    color: "#92400E",
  },
  timerPillTextExpired: {
    color: "#991B1B",
  },
  qrLoadingBox: {
    paddingVertical: 44,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  qrLoadingText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#4B5563",
  },
  qrContent: {
    alignItems: "center",
  },
  qrFrame: {
    padding: 12,
    borderRadius: 18,
    backgroundColor: "#FFFFFF",
    borderWidth: 2,
    borderColor: "#BBF7D0",
    position: "relative",
    overflow: "hidden",
  },
  qrFrameExpired: {
    borderColor: "#FECACA",
    backgroundColor: "#FEF2F2",
  },
  qrImage: {
    width: 148,
    height: 148,
  },
  qrImageExpired: {
    opacity: 0.16,
  },
  qrExpiredMask: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  qrExpiredMaskText: {
    fontSize: 13,
    fontWeight: "800",
    color: "#991B1B",
  },
  regenerateBtn: {
    marginTop: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    backgroundColor: "#14582D",
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 14,
  },
  regenerateBtnText: {
    fontSize: 13.5,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  qrScanTitle: {
    marginTop: 12,
    fontSize: 15,
    fontWeight: "800",
    color: "#111827",
  },
  qrScanSub: {
    marginTop: 3,
    fontSize: 12,
    color: "#6B7280",
    textAlign: "center",
  },
  liveRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginTop: 12,
    backgroundColor: "#F0FDF4",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  liveText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#166534",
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
    backgroundColor: "#14582D",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  switchGatewayBtnText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  sectionLabel: {
    marginTop: 20,
    marginBottom: 10,
    fontSize: 11,
    fontWeight: "800",
    color: "#6B7280",
    letterSpacing: 0.6,
    paddingHorizontal: 2,
  },
  appGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  appTile: {
    width: "48.4%",
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    gap: 10,
  },
  appTilePressed: {
    backgroundColor: "#F9FAFB",
    borderColor: "#BBF7D0",
  },
  appTileDisabled: {
    opacity: 0.55,
  },
  appBadge: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  appBadgeText: {
    fontSize: 12,
    fontWeight: "900",
  },
  appMeta: {
    flex: 1,
  },
  appTitle: {
    fontSize: 13.5,
    fontWeight: "700",
    color: "#111827",
  },
  appHint: {
    fontSize: 11,
    color: "#6B7280",
    marginTop: 1,
  },
  statusNotice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 16,
    padding: 12,
    borderRadius: 14,
    backgroundColor: "#ECFDF5",
    borderWidth: 1,
    borderColor: "#BBF7D0",
  },
  statusNoticeText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: "600",
    color: "#14582D",
    lineHeight: 17,
  },
  errorNotice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 12,
    padding: 12,
    borderRadius: 14,
    backgroundColor: "#FFFBEB",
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
  upiFooterActions: {
    marginTop: 20,
    gap: 10,
    alignItems: "center",
  },
  checkBtn: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#14582D",
    paddingVertical: 14,
    borderRadius: 16,
  },
  checkBtnText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
  secondaryLinkBtn: {
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  secondaryLinkText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#14582D",
  },
  bottomBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#14582D",
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  bottomBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "600",
    color: "#FFFFFF",
  },
  bottomBannerBtn: {
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  bottomBannerBtnText: {
    fontSize: 12,
    fontWeight: "800",
    color: "#14582D",
  },
  quickUpiStrip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#ECFDF5",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#BBF7D0",
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  quickUpiStripText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "600",
    color: "#14582D",
  },
  quickUpiStripAction: {
    fontSize: 12,
    fontWeight: "800",
    color: "#14582D",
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
    backgroundColor: "#ECFDF5",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#111827",
  },
  emptyText: {
    marginTop: 6,
    fontSize: 14,
    color: "#6B7280",
    textAlign: "center",
    lineHeight: 20,
  },
  emptyButton: {
    marginTop: 20,
    backgroundColor: "#14582D",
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
