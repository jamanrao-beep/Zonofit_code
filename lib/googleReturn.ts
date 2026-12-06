let pendingGoogleIdToken: string | null = null;
let googleAuthSessionOpen = false;

export function markGoogleAuthSession(open: boolean): void {
  googleAuthSessionOpen = open;
}

export function isGoogleAuthSessionOpen(): boolean {
  return googleAuthSessionOpen;
}

export function isGoogleOAuthReturn(url: string | null | undefined): boolean {
  if (!url) return false;
  return url.includes("oauth/google") || url.includes("oauth2redirect");
}

export function readGoogleIdToken(url: string | null | undefined): string | null {
  if (!url) return null;
  const hashIndex = url.indexOf("#");
  const source = hashIndex >= 0 ? url.slice(hashIndex + 1) : url.split("?")[1] || "";
  if (!source.includes("id_token=")) return null;
  try {
    const token = new URLSearchParams(source).get("id_token")?.trim() || "";
    return token.length > 20 ? token : null;
  } catch {
    return null;
  }
}

export function stashGoogleIdToken(token: string): void {
  pendingGoogleIdToken = token;
}

export function takePendingGoogleIdToken(): string | null {
  const token = pendingGoogleIdToken;
  pendingGoogleIdToken = null;
  return token;
}

/**
 * Warm returns stay on the join screen while the browser session is still
 * waiting, so that session can finish sign-in once. A return that arrives
 * after the session already closed, or a cold start, keeps the token and
 * opens the return screen instead of Expo Router's unmatched route.
 */
export function resolveGoogleSystemPath(path: string, initial: boolean): string | null {
  const value = String(path || "");
  if (!isGoogleOAuthReturn(value)) return value;

  const idToken = readGoogleIdToken(value);
  if (idToken) stashGoogleIdToken(idToken);

  if (!initial && isGoogleAuthSessionOpen()) return null;
  if (!initial && !idToken) return null;

  return "/oauth/google";
}
