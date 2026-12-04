import path from "path";
import fs from "fs";

/**
 * Returns the primary directory used for saving file uploads.
 * If UPLOADS_DIR env var is set, uses that.
 * Otherwise resolves to server/uploads or uploads directory.
 */
export function getUploadsDir(): string {
  if (process.env.UPLOADS_DIR) {
    const custom = path.resolve(process.env.UPLOADS_DIR);
    if (!fs.existsSync(custom)) {
      fs.mkdirSync(custom, { recursive: true });
    }
    return custom;
  }

  const candidates = [
    path.resolve(process.cwd(), "server/uploads"),
    path.resolve(process.cwd(), "uploads"),
    path.resolve(__dirname, "../../uploads"),
    path.resolve(__dirname, "../uploads"),
  ];

  for (const dir of candidates) {
    if (fs.existsSync(dir)) {
      return dir;
    }
  }

  // Fallback to first existing candidate or create server/uploads
  const fallback = candidates[0];
  try {
    fs.mkdirSync(fallback, { recursive: true });
    return fallback;
  } catch {
    const secondary = path.resolve(__dirname, "../uploads");
    fs.mkdirSync(secondary, { recursive: true });
    return secondary;
  }
}

/**
 * Returns all potential candidate upload directories so Express static
 * file serving can find files regardless of whether the app was launched
 * from root, from server/, or via PM2 in production.
 */
export function getAllCandidateUploadDirs(): string[] {
  const dirs = new Set<string>();
  if (process.env.UPLOADS_DIR) {
    dirs.add(path.resolve(process.env.UPLOADS_DIR));
  }
  dirs.add(path.resolve(process.cwd(), "server/uploads"));
  dirs.add(path.resolve(process.cwd(), "uploads"));
  dirs.add(path.resolve(__dirname, "../../uploads"));
  dirs.add(path.resolve(__dirname, "../uploads"));
  dirs.add(path.resolve(__dirname, "../../../uploads"));

  return Array.from(dirs);
}

/** Absolute public URL for a file under /uploads, even if it was saved with a local host. */
export function publicUploadUrl(stored: string): string {
  const trimmed = stored.trim();
  if (!trimmed) return "";
  const base = (process.env.PUBLIC_API_URL || "https://api.zonofit.com").replace(/\/$/, "");
  if (trimmed.startsWith("/uploads/")) return `${base}${trimmed}`;
  try {
    const parsed = new URL(trimmed);
    if (parsed.pathname.startsWith("/uploads/")) return `${base}${parsed.pathname}`;
  } catch {
    return "";
  }
  return /^https?:\/\//i.test(trimmed) ? trimmed : "";
}

const GOOGLE_PHOTO_SIZE_RE = /(https?:\/\/[^/\s]*(?:googleusercontent\.com|ggpht\.com)\/[^\s?#=]+)=[whs]\d+[^\s/?#]*$/i;

/**
 * Rewrites low-res Google Maps/Photos thumbnail URLs (=w141-h118-..., =s128)
 * to crisp 1200px HD originals and normalizes /uploads URLs.
 */
export function normalizeMediaUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("data:image/")) return trimmed;

  const googleMatch = trimmed.match(GOOGLE_PHOTO_SIZE_RE);
  if (googleMatch) {
    return `${googleMatch[1]}=w1200`;
  }

  const uploaded = publicUploadUrl(trimmed);
  if (uploaded) return uploaded;
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

export function normalizeMediaList(value: unknown): string[] {
  let raw: unknown[] = [];
  if (Array.isArray(value)) {
    raw = value;
  } else if (typeof value === "string" && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      raw = Array.isArray(parsed) ? parsed : [value];
    } catch {
      raw = [value];
    }
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const clean = normalizeMediaUrl(item);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

export function withHdGymMedia<T extends {
  logoUrl?: string | null;
  exteriorImageUrl?: string | null;
  interiorImageUrls?: unknown;
  imageUrls?: unknown;
}>(gym: T): T {
  const logoUrl = gym.logoUrl !== undefined ? normalizeMediaUrl(gym.logoUrl) : undefined;
  const exteriorImageUrl = gym.exteriorImageUrl !== undefined ? normalizeMediaUrl(gym.exteriorImageUrl) : undefined;
  const interiorImageUrls = gym.interiorImageUrls !== undefined ? normalizeMediaList(gym.interiorImageUrls) : undefined;
  const imageUrls = gym.imageUrls !== undefined ? normalizeMediaList(gym.imageUrls) : undefined;
  return {
    ...gym,
    ...(logoUrl !== undefined ? { logoUrl } : {}),
    ...(exteriorImageUrl !== undefined ? { exteriorImageUrl } : {}),
    ...(interiorImageUrls !== undefined ? { interiorImageUrls } : {}),
    ...(imageUrls !== undefined ? { imageUrls } : {}),
  };
}
