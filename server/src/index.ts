import cors from "cors";
import "dotenv/config";
import express from "express";
import helmet from "helmet";
import morgan from "morgan";
import path from "path";
import fs from "fs";

import { errorHandler, notFoundHandler } from "./middleware/errorHandler";

// Routes
import authRoutes from "./routes/auth";
import authPortalRoutes from "./routes/auth-portal";
import bookingsRouter from "./routes/bookings";
import chatRouter from "./routes/chat"; // Chat route
import checkinRouter from "./routes/checkin";
import creditRoutes from "./routes/credits";
import gymRoutes from "./routes/gyms";
import journeyRouter from "./routes/journey";
import marketplaceRouter from "./routes/marketplace";
import membershipRoutes from "./routes/membership";
import quotesRouter from "./routes/quotes";
import rolesRouter from "./routes/roles";
import userRoutes from "./routes/users";
import feedbackRoutes from "./routes/feedback";
import launchOfferRoutes from "./routes/launchOffer";
import launchGameRoutes from "./routes/launchGame";
import challengesRoutes from "./routes/challenges";
import adminRoutes from "./routes/admin";
import trialGymsRouter from "./routes/trial-gyms";
import couponsRouter from "./routes/coupons";
import contentRouter from "./routes/content";
import googleOAuthReturnRoutes from "./routes/googleOAuthReturn";
import pluralPaymentsRouter from "./routes/pluralPayments";
import invoiceRoutes from "./routes/invoices";

import prisma from "./lib/prisma";

// Process level safety guards
process.on("unhandledRejection", (reason) => {
    console.error("[UnhandledRejection]", reason);
});
process.on("uncaughtException", (error) => {
    console.error("[UncaughtException]", error);
});

const app = express();
const PORT = parseInt(process.env.PORT ?? "3000", 10);

import { getUploadsDir, getAllCandidateUploadDirs } from "./lib/uploads";

// ─── Security & Logging ────────────────────────────────────────────────────────
app.use(
    helmet({
        crossOriginResourcePolicy: { policy: "cross-origin" },
    })
);
app.use(morgan(process.env.NODE_ENV === "development" ? "dev" : "combined"));

// ─── CORS ──────────────────────────────────────────────────────────────────────
const defaultOrigins = [
    "https://zonofit.com",
    "https://gym.zonofit.com",
    "https://admin.zonofit.com",
    "https://api.zonofit.com",
    "http://localhost:3000",
    "http://localhost:3001",
    "http://localhost:3002",
];

const envOrigins = (process.env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);

const allowedOrigins = Array.from(new Set([...defaultOrigins, ...envOrigins]));

app.use(
    cors({
        origin: (origin, callback) => {
            // Allow requests with no origin (mobile apps, Postman, server-to-server) or matching origins
            if (!origin || allowedOrigins.includes(origin) || origin.endsWith(".zonofit.com")) {
                callback(null, true);
            } else {
                callback(null, false);
            }
        },
        credentials: true,
    })
);

// ─── Body Parsing ──────────────────────────────────────────────────────────────
app.use(express.json({
  limit: "1mb",
  verify: (req, _res, buf) => {
    const url = (req as { originalUrl?: string; url?: string }).originalUrl || req.url || "";
    if (url.includes("/webhook")) {
      (req as express.Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
    }
  },
}));
app.use(express.urlencoded({ extended: true }));

// ─── Static File Serving (Uploads) ─────────────────────────────────────────────
const primaryUploadsDir = getUploadsDir();
const candidateDirs = getAllCandidateUploadDirs();

// Ensure cross-origin headers are set on all upload responses so browsers on
// admin.zonofit.com, gym.zonofit.com or localhost never block image previews
app.use("/uploads", (_req, res, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    if (_req.method === "OPTIONS") {
        res.sendStatus(204);
        return;
    }
    next();
});

// Serve from all candidate directories where files may reside
for (const dir of candidateDirs) {
    if (fs.existsSync(dir)) {
        app.use("/uploads", express.static(dir));
    }
}

// ─── Health Check ──────────────────────────────────────────────────────────────
app.get("/health", async (_req, res) => {
    let dbStatus = "unknown";
    let dbError: string | null = null;
    try {
        await Promise.race([
            prisma.$queryRaw`SELECT 1`,
            new Promise((_, reject) => setTimeout(() => reject(new Error("Database query timed out after 2.5s")), 2500)),
        ]);
        dbStatus = "connected";
    } catch (err: any) {
        dbStatus = "disconnected";
        dbError = err?.message || String(err);
        console.error("[health] database check failed", err);
    }

    const uploadDirsInfo = candidateDirs.map((dir) => ({
        dir,
        exists: fs.existsSync(dir),
        count: fs.existsSync(dir) ? fs.readdirSync(dir).length : 0,
    }));

    res.json({
        status: dbStatus === "connected" ? "ok" : "degraded",
        service: "zonofit-server",
        version: "2.1.1",
        uptime: process.uptime(),
        db: dbStatus,
        dbError,
        cwd: process.cwd(),
        primaryUploadsDir,
        uploads: uploadDirsInfo,
        timestamp: new Date().toISOString(),
    });
});

// Google's web client only accepts an https redirect. This page hands the
// chosen account back to the app. The token stays in the browser hash.
app.use("/oauth", googleOAuthReturnRoutes);

// Compatibility alias for older mobile builds that called /checkin/proximity-ping without /api
app.use((req, _res, next) => {
    if (req.method === "POST" && req.path === "/checkin/proximity-ping") {
        const queryIdx = req.url.indexOf("?");
        req.url = `/api/checkin/proximity-ping${queryIdx >= 0 ? req.url.slice(queryIdx) : ""}`;
    }
    next();
});

// ─── API Routes ────────────────────────────────────────────────────────────────
// Auth routes (public)
app.use("/api/auth/portal", authPortalRoutes);
app.use("/api/auth", authRoutes);

// Authenticated routes
app.use("/api/users", userRoutes);
app.use("/api/membership", membershipRoutes);
app.use("/api/credits", creditRoutes);
app.use("/api/gyms", gymRoutes);
app.use("/api/bookings", bookingsRouter);
app.use("/api/checkin", checkinRouter);
app.use("/api/marketplace", marketplaceRouter);
app.use("/api/chat", chatRouter);
app.use("/api/quotes", quotesRouter);
app.use("/api/journey", journeyRouter);
app.use("/api/roles", rolesRouter);
app.use("/api/challenges", challengesRoutes);
app.use("/api/trial-gyms", trialGymsRouter);
app.use("/api/coupons", couponsRouter);
app.use("/api/content", contentRouter);

app.use("/api/feedback", feedbackRoutes);
app.use("/api/launch-offer", launchOfferRoutes);
app.use("/api/launch-game", launchGameRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/payments/plural", pluralPaymentsRouter);
app.use("/api/invoices", invoiceRoutes);

// ─── 404 & Error Handling ──────────────────────────────────────────────────────
app.use(notFoundHandler);
app.use(errorHandler);

import { initCronJobs } from "./services/cron";
import { ensureSchema } from "./lib/ensureSchema";
import { normalizeAppPassword } from "./lib/mail";

function assertBootSecrets(): void {
    const secret = process.env.JWT_SECRET?.trim() ?? "";
    if (secret.length < 32 || secret === "zonofit_super_secret_key_1234567890") {
        console.warn("[Security] Warning: JWT_SECRET should be a unique string of at least 32 characters in production.");
        if (!process.env.JWT_SECRET) {
            process.env.JWT_SECRET = "zonofit_super_secret_key_default_production_secure_token_32chars_long";
        }
    }
}

function warnMissingProviderKeys(): void {
    const hasPlural = (process.env.PLURAL_CLIENT_ID?.trim()?.length ?? 0) >= 5 && (process.env.PLURAL_CLIENT_SECRET?.trim()?.length ?? 0) >= 5;

    const missing: string[] = [];
    if (!hasPlural) {
        missing.push("PLURAL_CLIENT_ID & PLURAL_CLIENT_SECRET");
    }
    const apiTxt = process.env.APITXT_AUTH_KEY?.trim() ?? "";
    if (apiTxt.length < 8 || /placeholder/i.test(apiTxt)) missing.push("APITXT_AUTH_KEY");
    if (!normalizeAppPassword(process.env.GMAIL_APP_PASSWORD)) missing.push("GMAIL_APP_PASSWORD");
    if (missing.length > 0) {
        console.warn(`[Startup] Payments or SMS stay unavailable until these are set: ${missing.join(", ")}`);
    }
}

// ─── Start ─────────────────────────────────────────────────────────────────────
async function start(): Promise<void> {
    assertBootSecrets();
    warnMissingProviderKeys();
    try {
        await ensureSchema();
    } catch (err) {
        console.error("[Startup] schema check failed", err);
    }
    initCronJobs();
    app.listen(PORT, "0.0.0.0", () => {
        console.log(`
╔══════════════════════════════════════╗
║  ZonoFit Server                      ║
║  Running on http://localhost:${PORT}    ║
║  Environment: ${(process.env.NODE_ENV ?? "development").padEnd(20)}║
╚══════════════════════════════════════╝
  `);
    });
}

void start();

export default app;
