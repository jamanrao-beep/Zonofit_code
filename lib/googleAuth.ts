import { Platform, TurboModuleRegistry } from "react-native";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import type {
  CancelledResponse,
  GoogleSignin as GoogleSigninType,
  SignInResponse,
  SignInSuccessResponse,
  statusCodes as StatusCodesType,
  isErrorWithCode as isErrorWithCodeFn,
  isSuccessResponse as isSuccessResponseFn,
} from "@react-native-google-signin/google-signin";

WebBrowser.maybeCompleteAuthSession();

type GoogleSignInPackage = {
  GoogleSignin: typeof GoogleSigninType;
  statusCodes: typeof StatusCodesType;
  isErrorWithCode: typeof isErrorWithCodeFn;
  isSuccessResponse: typeof isSuccessResponseFn;
};

let configuredClientId: string | null = null;

function getNativeGoogleSignIn(): GoogleSignInPackage | null {
  if (Platform.OS === "web") return null;
  // Guard with TurboModuleRegistry.get so Expo Go never crashes on getEnforcing('RNGoogleSignin').
  if (!TurboModuleRegistry.get("RNGoogleSignin")) return null;
  try {
    return require("@react-native-google-signin/google-signin") as GoogleSignInPackage;
  } catch {
    return null;
  }
}

function makeNonce(): string {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj?.getRandomValues) {
    const bytes = new Uint8Array(16);
    cryptoObj.getRandomValues(bytes);
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  }
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`;
}

async function requestIdTokenViaBrowser(clientId: string): Promise<string> {
  const redirectUri = "https://api.zonofit.com/oauth/google";
  const appReturnUri = Linking.createURL("oauth/google");
  const authUrl =
    "https://accounts.google.com/o/oauth2/v2/auth?" +
    `client_id=${encodeURIComponent(clientId)}` +
    `&redirect_uri=${encodeURIComponent(redirectUri)}` +
    "&response_type=id_token" +
    `&scope=${encodeURIComponent("openid email profile")}` +
    `&nonce=${encodeURIComponent(makeNonce())}` +
    "&prompt=select_account";

  const result = await WebBrowser.openAuthSessionAsync(authUrl, appReturnUri);
  if (result.type !== "success" || !result.url) {
    throw new Error("Google sign-in was closed before an account was chosen.");
  }

  const hashIndex = result.url.indexOf("#");
  const paramsString = hashIndex !== -1 ? result.url.slice(hashIndex + 1) : result.url.split("?")[1] || "";
  const params = new URLSearchParams(paramsString);
  const idToken = params.get("id_token");
  if (!idToken) {
    throw new Error("Google did not return a verified account.");
  }
  return idToken;
}

/**
 * Signs out the cached native Google session (if present) so the next prompt
 * opens the in-app Gmail chooser instead of silently reusing an old account.
 */
export async function signOutGoogleSession(): Promise<void> {
  const native = getNativeGoogleSignIn();
  if (!native) return;
  try {
    await native.GoogleSignin.signOut();
  } catch {
    // Ignore if not previously signed in.
  }
}

/**
 * Opens Google's native in-app account chooser (showing device Gmail accounts
 * plus "Use another account"), or falls back to WebBrowser auth in Expo Go/web.
 * Selecting an account returns a verified Google ID token for /api/auth/google.
 */
export async function requestGoogleIdToken(): Promise<string> {
  const clientId = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID?.trim();
  if (!clientId) {
    throw new Error("Google sign-in is not set up yet. Use your mobile number.");
  }

  const native = getNativeGoogleSignIn();
  if (!native) {
    return requestIdTokenViaBrowser(clientId);
  }

  const { GoogleSignin, statusCodes, isErrorWithCode, isSuccessResponse } = native;
  if (configuredClientId !== clientId) {
    GoogleSignin.configure({
      webClientId: clientId,
      scopes: ["openid", "email", "profile"],
    });
    configuredClientId = clientId;
  }

  try {
    if (Platform.OS === "android") {
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    }

    // Clear prior cached selection so the user always sees their device Gmails + "Use another account".
    try {
      await GoogleSignin.signOut();
    } catch {
      // No active Google session yet.
    }

    const response: SignInResponse = await GoogleSignin.signIn();
    if (!isSuccessResponse(response)) {
      const _cancelled: CancelledResponse = response;
      void _cancelled;
      throw new Error("Google sign-in was closed before an account was chosen.");
    }

    const success: SignInSuccessResponse = response;
    let idToken = success.data.idToken;
    if (!idToken) {
      try {
        const tokens = await GoogleSignin.getTokens();
        idToken = tokens.idToken;
      } catch {
        // Fall through to missing-token error below.
      }
    }
    if (!idToken) {
      throw new Error("Google did not return a verified account.");
    }
    return idToken;
  } catch (error: any) {
    if (isErrorWithCode(error)) {
      if (error.code === statusCodes.SIGN_IN_CANCELLED) {
        throw new Error("Google sign-in was closed before an account was chosen.");
      }
      if (error.code === statusCodes.IN_PROGRESS) {
        throw new Error("Google sign-in is already open. Please finish or cancel it first.");
      }
      if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        throw new Error("Google Play Services is unavailable on this device. Use your mobile number.");
      }
      if (String(error.code) === "10" || /DEVELOPER_ERROR/i.test(String(error.message || ""))) {
        throw new Error(
          "Google sign-in is waiting on Android app fingerprint setup. Please use your mobile number for now."
        );
      }
    }
    throw error;
  }
}
