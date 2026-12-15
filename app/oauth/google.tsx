import { useEffect, useRef } from "react";
import { ActivityIndicator, View } from "react-native";
import * as Linking from "expo-linking";
import { useRouter } from "expo-router";
import { readGoogleIdToken, takePendingGoogleIdToken } from "@/lib/googleReturn";
import { openSignedInEntry } from "@/lib/onboardingDraft";
import { useAuthStore } from "@/store/useAuthStore";

export default function GoogleOAuthReturn() {
  const router = useRouter();
  const googleSignIn = useAuthStore((state) => state.googleSignIn);
  const incomingUrl = Linking.useURL();
  const handledTokenRef = useRef<string | null>(null);
  const inFlightRef = useRef(false);

  useEffect(() => {
    let live = true;

    (async () => {
      if (inFlightRef.current) return;
      const stashed = takePendingGoogleIdToken();
      const initialUrl = await Linking.getInitialURL();
      const idToken = stashed || readGoogleIdToken(incomingUrl) || readGoogleIdToken(initialUrl);
      if (!live) return;

      if (!idToken) {
        router.replace("/(auth)/create-account");
        return;
      }

      if (handledTokenRef.current === idToken) return;
      handledTokenRef.current = idToken;
      inFlightRef.current = true;

      try {
        const result = await googleSignIn(idToken);
        if (!live) return;
        if (result?.isOnboarded) router.replace("/(tabs)");
        else openSignedInEntry(router);
        return;
      } catch {
        // The join screen can try Google again.
      } finally {
        inFlightRef.current = false;
      }

      if (live) router.replace("/(auth)/create-account");
    })();

    return () => {
      live = false;
    };
  }, [googleSignIn, incomingUrl, router]);

  return (
    <View className="flex-1 items-center justify-center bg-white">
      <ActivityIndicator color="#166534" />
    </View>
  );
}
