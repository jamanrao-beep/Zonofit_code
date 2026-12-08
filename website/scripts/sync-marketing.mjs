import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { execSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const WEBSITE_DIR = resolve(HERE, "..");
const WEB_DIR = join(WEBSITE_DIR, "web");
const SITE_DIR = join(WEB_DIR, "site");
const PUBLIC_DIR = join(WEBSITE_DIR, "public");
const MARKETING_DIR = join(PUBLIC_DIR, "_marketing");

if (!existsSync(WEB_DIR)) {
  throw new Error(`Missing website/web directory at ${WEB_DIR}`);
}

const cleanEnv = { ...process.env };
delete cleanEnv.NODE_ENV;
delete cleanEnv.NPM_CONFIG_PRODUCTION;
delete cleanEnv.npm_config_production;
delete cleanEnv.NPM_CONFIG_OMIT;
delete cleanEnv.npm_config_omit;

const tsxCli = join(WEB_DIR, "node_modules", "tsx", "dist", "cli.mjs");
const hasTools =
  existsSync(join(WEB_DIR, "node_modules", "esbuild")) &&
  existsSync(tsxCli);

if (!hasTools) {
  console.log("[sync-marketing] Installing website/web build dependencies...");
  execSync("npm install --include=dev --no-audit --no-fund", {
    cwd: WEB_DIR,
    stdio: "inherit",
    env: { ...cleanEnv, NODE_ENV: "development" },
  });
}

console.log("[sync-marketing] Building static site from website/web...");
execSync(`"${process.execPath}" "${tsxCli}" scripts/build.ts`, {
  cwd: WEB_DIR,
  stdio: "inherit",
  env: cleanEnv,
});

for (const folder of ["assets", "css", "js", "data"]) {
  const src = join(SITE_DIR, folder);
  const dst = join(PUBLIC_DIR, folder);
  rmSync(dst, { recursive: true, force: true });
  cpSync(src, dst, { recursive: true });
}

for (const file of ["robots.txt", "sitemap.xml", "site.webmanifest"]) {
  const src = join(SITE_DIR, file);
  if (existsSync(src)) {
    cpSync(src, join(PUBLIC_DIR, file));
  }
}

rmSync(MARKETING_DIR, { recursive: true, force: true });
mkdirSync(MARKETING_DIR, { recursive: true });
cpSync(join(SITE_DIR, "index.html"), join(MARKETING_DIR, "index.html"));
cpSync(join(SITE_DIR, "find-gym.html"), join(MARKETING_DIR, "find-gym.html"));

console.log("[sync-marketing] Synced website/web/site -> website/public.");
