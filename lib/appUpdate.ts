import Constants from "expo-constants";
import { isRunningInExpoGo } from "expo";
import { Platform } from "react-native";

export interface AndroidUpdatePolicy {
  latestVersionCode: number;
  minVersionCode: number;
  latestVersionName: string;
  updateNotes: string;
  storeUrl: string;
  marketUrl: string;
}

export type UpdateDecision =
  | { kind: "none" }
  | { kind: "optional"; policy: AndroidUpdatePolicy; installedCode: number }
  | { kind: "required"; policy: AndroidUpdatePolicy; installedCode: number };

/**
 * Returns the numeric Android versionCode baked into the installed binary.
 * In Expo Go or non-Android runtimes, returns null so we never compare against Expo Go's host build.
 */
export function getInstalledAndroidVersionCode(): number | null {
  if (Platform.OS !== "android" || isRunningInExpoGo()) {
    return null;
  }
  const nativeRaw = Constants.nativeBuildVersion;
  if (nativeRaw && /^\d+$/.test(String(nativeRaw).trim())) {
    const parsed = Number(nativeRaw);
    if (Number.isInteger(parsed) && parsed > 0) return parsed;
  }
  const configCode = Constants.expoConfig?.android?.versionCode;
  if (typeof configCode === "number" && Number.isInteger(configCode) && configCode > 0) {
    return configCode;
  }
  return null;
}

export function evaluateUpdateState(
  installedCode: number | null,
  policy: AndroidUpdatePolicy | null | undefined,
): UpdateDecision {
  if (!installedCode || installedCode <= 0 || !policy) {
    return { kind: "none" };
  }
  const latest = Number(policy.latestVersionCode);
  const minRequired = Number(policy.minVersionCode);
  if (!Number.isFinite(latest) || latest <= installedCode) {
    return { kind: "none" };
  }
  if (Number.isFinite(minRequired) && installedCode < minRequired) {
    return { kind: "required", policy, installedCode };
  }
  return { kind: "optional", policy, installedCode };
}
