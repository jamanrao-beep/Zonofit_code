import { isLoaded, loadAsync } from "expo-font";
import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";

const FAMILIES = ["material", "ionicons", "feather", "PoppinsMedium"] as const;

type FontPayload = { payload?: Record<string, string> };
type FontGlobal = typeof globalThis & { __zonofitIconFonts?: Promise<void> };

function readDevPayload(): Record<string, string> {
  if (!__DEV__) return {};
  try {
    const loaded = require("./iconFontPayload") as FontPayload;
    return loaded.payload ?? {};
  } catch {
    return {};
  }
}

function alreadyLoaded(name: string): boolean {
  try {
    return isLoaded(name);
  } catch {
    return false;
  }
}

async function loadFamily(name: string, base64: string | undefined): Promise<void> {
  if (alreadyLoaded(name) || !base64) return;
  const directory = FileSystem.cacheDirectory;
  if (!directory) return;
  const uri = `${directory}zonofit-font-${name}-${base64.length}.ttf`;
  try {
    const info = await FileSystem.getInfoAsync(uri);
    if (!info.exists) {
      await FileSystem.writeAsStringAsync(uri, base64, {
        encoding: FileSystem.EncodingType.Base64,
      });
    }
    await loadAsync({ [name]: uri });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "unknown error";
    console.warn(`Icon font ${name} could not be prepared on this device. ${message}`);
  }
}

async function loadIconFonts(): Promise<void> {
  if (Platform.OS === "web") return;
  if (FAMILIES.every((name) => alreadyLoaded(name))) return;
  const payload = readDevPayload();
  await Promise.all(FAMILIES.map((name) => loadFamily(name, payload[name])));
}

export function ensureIconFonts(): Promise<void> {
  const scope = globalThis as FontGlobal;
  if (scope.__zonofitIconFonts) return scope.__zonofitIconFonts;
  let finish = () => {};
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  scope.__zonofitIconFonts = pending;
  loadIconFonts().then(finish, finish);
  return pending;
}
