import staticCatalogJson from "../../web/data/gyms.json";

export interface PublicGymHours {
  d: string;
  t: string;
}

export interface PublicGymTags {
  h24: boolean;
  sunday: boolean;
  hiranMagri: boolean;
}

export interface PublicGym {
  id: string;
  name: string;
  area: string;
  address: string;
  hours: PublicGymHours[];
  link: string;
  city: string;
  img: number;
  imgPath?: string;
  tags: PublicGymTags;
}

export interface PublicCity {
  label: string;
  aliases: string[];
  localities: string[];
}

export interface PublicGymsPayload {
  updated: string;
  source: "live" | "fallback";
  cities: Record<string, PublicCity>;
  gyms: PublicGym[];
}

export interface UpstreamGym {
  id: string;
  customGymId?: string | null;
  name: string;
  address: string;
  city?: string | null;
  googleMapsUrl?: string | null;
  landmark?: string | null;
  weekdayHours?: string | null;
  weekendHours?: string | null;
  openingTime?: string | null;
  closingTime?: string | null;
  exteriorImageUrl?: string | null;
  imageUrls?: string[] | null;
}

const staticCatalog = staticCatalogJson as {
  updated: string;
  cities: Record<string, PublicCity>;
  gyms: PublicGym[];
};

const API_BASE = (
  process.env.ZONOFIT_API_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  "https://api.zonofit.com"
).replace(/\/+$/, "");

const SAFE_LINK =
  /^https:\/\/(maps\.google\.com\/\?cid=\d{5,25}|www\.google\.com\/maps\/[\w\-./?=&%+,:@]*|maps\.app\.goo\.gl\/[\w-]+|goo\.gl\/maps\/[\w-]+)$/;

const TEST_GYM_RE = /\btest\s*arena\b|^zonofit\s+test/i;
const SAFE_IMAGE_ID_RE = /^[A-Za-z0-9_-]{4,80}$/;

function normalizeName(value: string): string {
  return value
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function normalizeExactName(value: string): string {
  return value
    .toLowerCase()
    .replace(/\bbranch\b(?!\s*[-–]?\s*\d)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function buildStaticLookups() {
  const byId = new Map<string, PublicGym>();
  const byExactName = new Map<string, PublicGym>();
  const byFuzzyName = new Map<string, PublicGym>();

  for (const gym of staticCatalog.gyms) {
    byId.set(gym.id.trim().toUpperCase(), gym);
    byExactName.set(normalizeExactName(gym.name), gym);
    const fuzzy = normalizeName(gym.name);
    if (!byFuzzyName.has(fuzzy)) {
      byFuzzyName.set(fuzzy, gym);
    }
  }

  return { byId, byExactName, byFuzzyName };
}

function matchCuratedGym(
  upstream: UpstreamGym,
  lookups: ReturnType<typeof buildStaticLookups>
): PublicGym | undefined {
  if (upstream.customGymId) {
    const byId = lookups.byId.get(upstream.customGymId.trim().toUpperCase());
    if (byId) return byId;
  }

  const exact = lookups.byExactName.get(normalizeExactName(upstream.name));
  if (exact) return exact;

  // Handle "Mrinaal Fitness Empire (Branch-1)" vs "Mrinaal Fitness Empire"
  const norm = normalizeExactName(upstream.name);
  if (norm.includes("mrinaal fitness empire") && (norm.includes("branch 1") || norm.includes("1 d 8"))) {
    return lookups.byId.get("ZF-002");
  }
  if (norm.includes("mrinaal fitness empire") && norm.includes("branch 2")) {
    return lookups.byId.get("ZF-003");
  }
  if (norm.includes("the gym zone") && (norm.includes("ashirwad") || norm.includes("aashirwad"))) {
    return lookups.byId.get("ZF-010");
  }
  if (norm.includes("the gym zone") && norm.includes("university")) {
    return lookups.byId.get("ZF-011");
  }

  // Only match parenthesis-stripped fuzzy name when neither has distinct branch info
  const fuzzy = normalizeName(upstream.name);
  if (!/branch/i.test(upstream.name)) {
    return lookups.byFuzzyName.get(fuzzy);
  }

  return undefined;
}

function is24Hours(value: string | null | undefined): boolean {
  if (!value) return false;
  return /24\s*[*x×/]\s*7|24\s*hours?|open\s*24/i.test(value);
}

function cleanHourText(value: string): string {
  return value
    .replace(/\band\b/gi, ",")
    .replace(/\s*,\s*/g, ", ")
    .replace(/\s*[-–—]\s*/g, " – ")
    .replace(/(\d)(AM|PM)\b/gi, "$1 $2")
    .replace(/:00\s+(AM|PM)\b/gi, " $1")
    .replace(/\s+/g, " ")
    .trim();
}

function formatHours(upstream: UpstreamGym, fallback?: PublicGym): PublicGymHours[] {
  const wd = upstream.weekdayHours?.trim();
  const we = upstream.weekendHours?.trim();

  if (wd) {
    if (is24Hours(wd) && (!we || is24Hours(we))) {
      return [{ d: "Every day", t: "Open 24 hours" }];
    }

    const formattedWd = is24Hours(wd) ? "Open 24 hours" : cleanHourText(wd);
    if (!we) {
      return [{ d: "Mon–Sat", t: formattedWd }];
    }

    if (/closed|off/i.test(we)) {
      return [
        { d: "Mon–Sat", t: formattedWd },
        { d: "Sun", t: "Closed" },
      ];
    }

    const formattedWe = is24Hours(we) ? "Open 24 hours" : cleanHourText(we);
    if (formattedWd === formattedWe) {
      return [{ d: "Every day", t: formattedWd }];
    }

    return [
      { d: "Mon–Sat", t: formattedWd },
      { d: "Sun", t: formattedWe },
    ];
  }

  if (fallback?.hours?.length) return fallback.hours;

  if (upstream.openingTime && upstream.closingTime) {
    return [{ d: "Every day", t: `${upstream.openingTime} – ${upstream.closingTime}` }];
  }

  return [{ d: "Every day", t: "Open daily" }];
}

function inferTags(address: string, landmark: string, hours: PublicGymHours[]): PublicGymTags {
  const combinedHours = hours.map((h) => `${h.d} ${h.t}`).join(" ").toLowerCase();
  const h24 = combinedHours.includes("24 hours") || combinedHours.includes("24*7");
  const hasClosedSun = hours.some((h) => /sun/i.test(h.d) && /closed/i.test(h.t));
  const sunday =
    h24 ||
    hours.some((h) => /every day/i.test(h.d)) ||
    (!hasClosedSun && hours.some((h) => /sun/i.test(h.d)));
  const hiranMagri = /hiran\s*magri|sector\s*(?:3|4|5|6|11|13|14)/i.test(`${address} ${landmark}`);
  return { h24, sunday, hiranMagri };
}

function buildSafeMapLink(upstream: UpstreamGym, fallback?: PublicGym): string {
  const candidate = upstream.googleMapsUrl?.trim();
  if (candidate && SAFE_LINK.test(candidate)) return candidate;
  if (fallback?.link && SAFE_LINK.test(fallback.link)) return fallback.link;
  const query = encodeURIComponent(`${upstream.name} ${upstream.address || upstream.city || ""}`.trim()).replace(
    /[()!'*]/g,
    ""
  );
  return `https://www.google.com/maps/search/?api=1&query=${query}`;
}

function deriveArea(upstream: UpstreamGym, fallback?: PublicGym): string {
  if (fallback?.area) return fallback.area;
  if (upstream.landmark) {
    const clean = upstream.landmark
      .replace(/^(near|opposite|opp\.?|behind|above|next to)\s+/i, "")
      .trim();
    if (clean.length >= 3 && clean.length <= 48) return clean;
  }
  const parts = (upstream.address || "")
    .split(",")
    .map((p) => p.trim())
    .filter((p) => p.length > 2 && !/rajasthan|\d{6}/i.test(p));
  if (parts.length >= 2) return parts[parts.length - 2].slice(0, 48);
  return (upstream.city || "Udaipur").trim();
}

export async function fetchUpstreamGyms(): Promise<UpstreamGym[]> {
  const collected: UpstreamGym[] = [];
  let page = 1;
  const limit = 50;

  while (page <= 10) {
    const url = `${API_BASE}/api/gyms?page=${page}&limit=${limit}`;
    const res = await fetch(url, {
      cache: "no-store",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      throw new Error(`Upstream gyms API returned ${res.status}`);
    }
    const json = (await res.json()) as {
      gyms?: UpstreamGym[];
      pagination?: { totalPages?: number; total?: number };
    };
    const batch = Array.isArray(json.gyms) ? json.gyms : [];
    collected.push(...batch);

    const totalPages = json.pagination?.totalPages ?? 1;
    if (page >= totalPages || batch.length === 0) break;
    page += 1;
  }

  return collected;
}

export function getStaticGymsPayload(): PublicGymsPayload {
  return {
    updated: staticCatalog.updated,
    source: "fallback",
    cities: staticCatalog.cities,
    gyms: staticCatalog.gyms,
  };
}

export async function getLiveGymsPayload(): Promise<PublicGymsPayload> {
  try {
    const upstream = await fetchUpstreamGyms();
    const lookups = buildStaticLookups();
    const orderIndex = new Map(staticCatalog.gyms.map((g, idx) => [g.id, idx]));

    const cities: Record<string, PublicCity> = { ...staticCatalog.cities };
    let syntheticIdx = staticCatalog.gyms.length + 1;

    const mapped: Array<{ gym: PublicGym; rank: number }> = [];

    for (const raw of upstream) {
      if (!raw || !raw.id || !raw.name || TEST_GYM_RE.test(raw.name)) continue;

      const curated = matchCuratedGym(raw, lookups);
      const cityLabel = (raw.city || "Udaipur").trim();
      const cityKey = (curated?.city || cityLabel.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "udaipur");

      if (!cities[cityKey]) {
        cities[cityKey] = {
          label: cityLabel,
          aliases: [cityLabel.toLowerCase()],
          localities: [],
        };
      }

      const id = curated?.id || raw.customGymId?.slice(0, 20) || `ZF-${String(syntheticIdx++).padStart(3, "0")}`;
      const hours = formatHours(raw, curated);
      const address = raw.address?.trim() || curated?.address || cityLabel;
      const landmark = raw.landmark?.trim() || "";
      const hasRemoteImage = Boolean(
        (raw.exteriorImageUrl && raw.exteriorImageUrl.trim()) ||
          (Array.isArray(raw.imageUrls) && raw.imageUrls[0]?.trim())
      );

      const tags = inferTags(address, landmark, hours);
      if (curated?.tags.hiranMagri) {
        tags.hiranMagri = true;
      }

      const gym: PublicGym = {
        id,
        name: raw.name.trim().slice(0, 120),
        area: deriveArea(raw, curated),
        address: address.slice(0, 300),
        hours,
        link: buildSafeMapLink(raw, curated),
        city: cityKey,
        img: curated?.img ?? ((mapped.length % 6) + 1),
        tags,
      };

      if (!curated && hasRemoteImage && SAFE_IMAGE_ID_RE.test(raw.id)) {
        gym.imgPath = `/api/gyms/image?id=${encodeURIComponent(raw.id)}`;
      }

      mapped.push({
        gym,
        rank: curated ? (orderIndex.get(curated.id) ?? 900) : 1000 + mapped.length,
      });
    }

    if (mapped.length === 0) {
      return getStaticGymsPayload();
    }

    mapped.sort((a, b) => a.rank - b.rank);

    return {
      updated: new Date().toISOString().slice(0, 10),
      source: "live",
      cities,
      gyms: mapped.map((item) => item.gym),
    };
  } catch (err) {
    console.warn("[liveGyms] Falling back to static gyms.json:", err instanceof Error ? err.message : err);
    return getStaticGymsPayload();
  }
}

export function resolveUpstreamImageSource(gym: UpstreamGym): string | null {
  const candidates = [
    gym.exteriorImageUrl,
    ...(Array.isArray(gym.imageUrls) ? gym.imageUrls : []),
  ];
  for (const item of candidates) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith("data:image/") || /^https:\/\//i.test(trimmed)) {
      return trimmed;
    }
    if (trimmed.startsWith("/")) {
      return `${API_BASE}${trimmed}`;
    }
  }
  return null;
}
