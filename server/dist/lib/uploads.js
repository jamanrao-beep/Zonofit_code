"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getUploadsDir = getUploadsDir;
exports.getAllCandidateUploadDirs = getAllCandidateUploadDirs;
exports.publicUploadUrl = publicUploadUrl;
exports.normalizeMediaUrl = normalizeMediaUrl;
exports.normalizeMediaList = normalizeMediaList;
exports.withHdGymMedia = withHdGymMedia;
const path_1 = __importDefault(require("path"));
const fs_1 = __importDefault(require("fs"));
/**
 * Returns the primary directory used for saving file uploads.
 * If UPLOADS_DIR env var is set, uses that.
 * Otherwise resolves to server/uploads or uploads directory.
 */
function getUploadsDir() {
    if (process.env.UPLOADS_DIR) {
        const custom = path_1.default.resolve(process.env.UPLOADS_DIR);
        if (!fs_1.default.existsSync(custom)) {
            fs_1.default.mkdirSync(custom, { recursive: true });
        }
        return custom;
    }
    const candidates = [
        path_1.default.resolve(process.cwd(), "server/uploads"),
        path_1.default.resolve(process.cwd(), "uploads"),
        path_1.default.resolve(__dirname, "../../uploads"),
        path_1.default.resolve(__dirname, "../uploads"),
    ];
    for (const dir of candidates) {
        if (fs_1.default.existsSync(dir)) {
            return dir;
        }
    }
    // Fallback to first existing candidate or create server/uploads
    const fallback = candidates[0];
    try {
        fs_1.default.mkdirSync(fallback, { recursive: true });
        return fallback;
    }
    catch {
        const secondary = path_1.default.resolve(__dirname, "../uploads");
        fs_1.default.mkdirSync(secondary, { recursive: true });
        return secondary;
    }
}
/**
 * Returns all potential candidate upload directories so Express static
 * file serving can find files regardless of whether the app was launched
 * from root, from server/, or via PM2 in production.
 */
function getAllCandidateUploadDirs() {
    const dirs = new Set();
    if (process.env.UPLOADS_DIR) {
        dirs.add(path_1.default.resolve(process.env.UPLOADS_DIR));
    }
    dirs.add(path_1.default.resolve(process.cwd(), "server/uploads"));
    dirs.add(path_1.default.resolve(process.cwd(), "uploads"));
    dirs.add(path_1.default.resolve(__dirname, "../../uploads"));
    dirs.add(path_1.default.resolve(__dirname, "../uploads"));
    dirs.add(path_1.default.resolve(__dirname, "../../../uploads"));
    return Array.from(dirs);
}
/** Absolute public URL for a file under /uploads, even if it was saved with a local host. */
function publicUploadUrl(stored) {
    const trimmed = stored.trim();
    if (!trimmed)
        return "";
    const base = (process.env.PUBLIC_API_URL || "https://api.zonofit.com").replace(/\/$/, "");
    if (trimmed.startsWith("/uploads/"))
        return `${base}${trimmed}`;
    try {
        const parsed = new URL(trimmed);
        if (parsed.pathname.startsWith("/uploads/"))
            return `${base}${parsed.pathname}`;
    }
    catch {
        return "";
    }
    return /^https?:\/\//i.test(trimmed) ? trimmed : "";
}
const GOOGLE_PHOTO_SIZE_RE = /(https?:\/\/[^/\s]*(?:googleusercontent\.com|ggpht\.com)\/[^\s?#=]+)=[whs]\d+[^\s/?#]*$/i;
/**
 * Rewrites low-res Google Maps/Photos thumbnail URLs (=w141-h118-..., =s128)
 * to crisp 1200px HD originals and normalizes /uploads URLs.
 */
function normalizeMediaUrl(value) {
    if (typeof value !== "string")
        return null;
    const trimmed = value.trim();
    if (!trimmed)
        return null;
    if (trimmed.startsWith("data:image/"))
        return trimmed;
    const googleMatch = trimmed.match(GOOGLE_PHOTO_SIZE_RE);
    if (googleMatch) {
        return `${googleMatch[1]}=w1200`;
    }
    const uploaded = publicUploadUrl(trimmed);
    if (uploaded)
        return uploaded;
    return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}
function normalizeMediaList(value) {
    let raw = [];
    if (Array.isArray(value)) {
        raw = value;
    }
    else if (typeof value === "string" && value.trim()) {
        try {
            const parsed = JSON.parse(value);
            raw = Array.isArray(parsed) ? parsed : [value];
        }
        catch {
            raw = [value];
        }
    }
    const seen = new Set();
    const out = [];
    for (const item of raw) {
        const clean = normalizeMediaUrl(item);
        if (clean && !seen.has(clean)) {
            seen.add(clean);
            out.push(clean);
        }
    }
    return out;
}
function withHdGymMedia(gym) {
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
//# sourceMappingURL=uploads.js.map