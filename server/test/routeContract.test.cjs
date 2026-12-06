const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const REPO_ROOT = path.resolve(__dirname, "../..");
const SERVER_INDEX_PATH = path.join(REPO_ROOT, "server/src/index.ts");

function walkTsFiles(dirPath, out = []) {
  if (!fs.existsSync(dirPath)) return out;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".next" || entry.name === "dist") {
      continue;
    }
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      walkTsFiles(full, out);
    } else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith(".d.ts")) {
      out.push(full);
    }
  }
  return out;
}

function joinExpressPaths(mountPath, subPath) {
  const cleanMount = mountPath === "/" ? "" : mountPath.replace(/\/+$/, "");
  const cleanSub = subPath === "/" ? "" : `/${subPath.replace(/^\/+/, "")}`;
  const combined = `${cleanMount}${cleanSub}`.replace(/\/+$/, "");
  return combined || "/";
}

function patternToRegex(expressPath) {
  const segments = expressPath.split("/").filter(Boolean);
  const regexParts = segments.map((seg) => {
    if (seg.startsWith(":")) return "[^/]+";
    if (seg === "*") return ".*";
    return seg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  });
  return new RegExp(`^/${regexParts.join("/")}$`);
}

function loadServerRoutes() {
  const indexSrc = fs.readFileSync(SERVER_INDEX_PATH, "utf8");
  const imports = new Map();
  for (const match of indexSrc.matchAll(/import\s+(\w+)\s+from\s+["'](\.\/routes\/[^"']+)["']/g)) {
    imports.set(match[1], path.join(REPO_ROOT, "server/src", `${match[2]}.ts`));
  }

  const routes = [];
  // Direct app.get / app.post / etc. on index.ts
  for (const match of indexSrc.matchAll(/app\.(get|post|put|patch|delete)\(\s*["']([^"']+)["']/g)) {
    routes.push({
      method: match[1].toUpperCase(),
      path: match[2],
      regex: patternToRegex(match[2]),
      source: "server/src/index.ts",
    });
  }

  // Mounted routers: app.use("/api/...", routerVar)
  for (const match of indexSrc.matchAll(/app\.use\(\s*["']([^"']+)["']\s*,\s*(\w+)\s*\)/g)) {
    const mountPath = match[1];
    const routerVar = match[2];
    const filePath = imports.get(routerVar);
    if (!filePath || !fs.existsSync(filePath)) continue;

    const routerSrc = fs.readFileSync(filePath, "utf8");
    for (const rMatch of routerSrc.matchAll(/router\.(get|post|put|patch|delete|all)\(\s*["']([^"']+)["']/g)) {
      const fullPath = joinExpressPaths(mountPath, rMatch[2]);
      routes.push({
        method: rMatch[1].toUpperCase(),
        path: fullPath,
        regex: patternToRegex(fullPath),
        source: path.relative(REPO_ROOT, filePath).replace(/\\/g, "/"),
      });
    }
  }

  return routes;
}

function normalizeCalledPath(rawTemplate) {
  const withoutOrigin = rawTemplate.replace(/^\$\{[^}]+\}/, "");
  // Strip trailing query-string template variables appended right onto a segment (e.g. `/dashboard${qs}`)
  const withoutTrailingQs = withoutOrigin.replace(/([^/])\$\{[^}]+\}(?=[?#]|$)/g, "$1");
  const clean = withoutTrailingQs.replace(/\$\{[^}]+\}/g, "PARAM");
  const qIdx = clean.search(/[?#]/);
  const pathname = (qIdx >= 0 ? clean.slice(0, qIdx) : clean).replace(/\/{2,}/g, "/").replace(/\/+$/, "");
  return pathname || "/";
}

function inferMethodFromCallContext(snippet, defaultMethod = "GET") {
  const explicit = snippet.match(/(?:\bmethod|\bhttpMethod)\s*:\s*["'](GET|POST|PUT|PATCH|DELETE)["']/i);
  if (explicit) return explicit[1].toUpperCase();
  if (/(?:\bmethod|\bhttpMethod)\s*:/.test(snippet)) return null; // dynamic method (e.g. ternary)
  return defaultMethod;
}

function extractNextLocalApiRoutes() {
  const localRoutes = new Set();
  for (const root of ["website/src/app/api", "admin-portal/src/app/api", "gym-portal/src/app/api"]) {
    const absRoot = path.join(REPO_ROOT, root);
    for (const file of walkTsFiles(absRoot)) {
      if (path.basename(file) === "route.ts" || path.basename(file) === "route.tsx") {
        const relDir = path.relative(absRoot, path.dirname(file)).replace(/\\/g, "/");
        const nextPath = `/api/${relDir}`.replace(/\[([^\]]+)\]/g, "PARAM").replace(/\/+$/, "");
        localRoutes.add(nextPath);
      }
    }
  }
  return localRoutes;
}

function collectMobileApiCalls() {
  const dirs = ["app", "components", "hooks", "lib", "store"].map((d) => path.join(REPO_ROOT, d));
  const files = dirs.flatMap((d) => walkTsFiles(d));
  const calls = [];

  for (const file of files) {
    const src = fs.readFileSync(file, "utf8");
    const rel = path.relative(REPO_ROOT, file).replace(/\\/g, "/");

    for (const match of src.matchAll(/\b(apiFetch|apiPost)\(\s*(["'`])([^"'`]+)\2/g)) {
      const fnName = match[1];
      const raw = match[3];
      const snippet = src.slice(match.index, match.index + 320);
      const line = src.slice(0, match.index).split("\n").length;
      calls.push({
        file: rel,
        line,
        fn: fnName,
        raw,
        pathname: normalizeCalledPath(raw),
        method: inferMethodFromCallContext(snippet, fnName === "apiPost" ? "POST" : "GET"),
      });
    }

    // Also inspect direct `${API_URL}/...` template references (e.g. FileSystem downloads, uploads)
    for (const match of src.matchAll(/`\$\{API_URL\}(\/[^`]+)`/g)) {
      const raw = match[1];
      if (raw.includes("${normalizedPath}")) continue;
      const snippet = src.slice(match.index, match.index + 320);
      const line = src.slice(0, match.index).split("\n").length;
      calls.push({
        file: rel,
        line,
        fn: "API_URL",
        raw,
        pathname: normalizeCalledPath(raw),
        method: inferMethodFromCallContext(snippet, "GET"),
      });
    }
  }
  return calls;
}

function collectWebFetchCalls() {
  const dirs = ["admin-portal/src", "gym-portal/src", "website/src"].map((d) => path.join(REPO_ROOT, d));
  const files = dirs.flatMap((d) => walkTsFiles(d));
  const calls = [];

  for (const file of files) {
    const src = fs.readFileSync(file, "utf8");
    const rel = path.relative(REPO_ROOT, file).replace(/\\/g, "/");

    for (const match of src.matchAll(/\bfetch\(\s*(["'`])((?:\$\{[^}]+\})?\/api\/[^"'`]+)\1/g)) {
      const raw = match[2];
      if (raw.startsWith("${endpointPath}")) continue;
      const snippet = src.slice(match.index, match.index + 320);
      const line = src.slice(0, match.index).split("\n").length;
      calls.push({
        file: rel,
        line,
        fn: "fetch",
        raw,
        pathname: normalizeCalledPath(raw),
        method: inferMethodFromCallContext(snippet, "GET"),
      });
    }
  }
  return calls;
}

test("all mobile apiFetch/apiPost calls include explicit /api prefix", () => {
  const mobileCalls = collectMobileApiCalls();
  assert.ok(mobileCalls.length > 30, "expected to find mobile API calls");

  const allowedRoot = ["/health", "/oauth", "/uploads"];
  const missingPrefix = mobileCalls.filter((call) => {
    const p = call.pathname;
    if (p === "/api" || p.startsWith("/api/")) return false;
    return !allowedRoot.some((root) => p === root || p.startsWith(`${root}/`));
  });

  assert.deepEqual(
    missingPrefix,
    [],
    `Found mobile API calls missing /api prefix:\n${missingPrefix
      .map((c) => `  ${c.file}:${c.line} -> ${c.raw}`)
      .join("\n")}`
  );
});

test("every mobile and portal/website API call matches a registered Express route", () => {
  const serverRoutes = loadServerRoutes();
  const nextLocalRoutes = extractNextLocalApiRoutes();
  assert.ok(serverRoutes.length > 50, "expected to discover registered Express routes");

  const allCalls = [...collectMobileApiCalls(), ...collectWebFetchCalls()];
  const unmatched = [];

  for (const call of allCalls) {
    if (call.raw.includes("${endpointPath}")) continue;
    if (nextLocalRoutes.has(call.pathname)) continue;
    if (call.pathname.startsWith("/api/payments/plural/callback")) continue;

    const matchingPathRoutes = serverRoutes.filter((r) => r.regex.test(call.pathname));
    if (matchingPathRoutes.length === 0) {
      unmatched.push(`${call.file}:${call.line} [${call.method || "*"}] ${call.pathname} (raw: ${call.raw}) -> NO matching server route`);
      continue;
    }

    if (call.method) {
      const methodOk = matchingPathRoutes.some((r) => r.method === call.method || r.method === "ALL");
      if (!methodOk) {
        unmatched.push(
          `${call.file}:${call.line} [${call.method}] ${call.pathname} -> route exists only for [${matchingPathRoutes
            .map((r) => r.method)
            .join(", ")}]`
        );
      }
    }
  }

  assert.deepEqual(unmatched, [], `Unmatched client -> server API calls:\n${unmatched.join("\n")}`);
});

test("mobile apiFetch normalizes missing /api prefixes and server preserves legacy proximity-ping compatibility", () => {
  const apiTs = fs.readFileSync(path.join(REPO_ROOT, "lib/api.ts"), "utf8");
  assert.match(apiTs, /export function normalizeApiPath\(/);
  assert.match(apiTs, /const normalizedPath = normalizeApiPath\(path\);/);

  const serverIndexTs = fs.readFileSync(SERVER_INDEX_PATH, "utf8");
  assert.match(serverIndexTs, /req\.path === "\/checkin\/proximity-ping"/);
  assert.match(serverIndexTs, /req\.url = `\/api\/checkin\/proximity-ping/);
});

test("bookings never fall back to an arbitrary gym and mobile does not send hardcoded test/placeholder gym IDs", () => {
  const bookingsTs = fs.readFileSync(path.join(REPO_ROOT, "server/src/routes/bookings.ts"), "utf8");
  assert.doesNotMatch(bookingsTs, /tx\.gym\.findFirst\(\s*\{\s*where:\s*\{\s*isActive:\s*true\s*\}/);

  const homeTsx = fs.readFileSync(path.join(REPO_ROOT, "app/(tabs)/index.tsx"), "utf8");
  assert.doesNotMatch(homeTsx, /primary_gym_default/);

  const shopTsx = fs.readFileSync(path.join(REPO_ROOT, "app/shop/index.tsx"), "utf8");
  assert.doesNotMatch(shopTsx, /ZonoFit Test Arena/);

  const userStoreTs = fs.readFileSync(path.join(REPO_ROOT, "store/useUserStore.ts"), "utf8");
  assert.doesNotMatch(userStoreTs, /primaryGymId:\s*"gym-being-fit"/);
});

test("Google OAuth deep-link return route and native-intent handler exist", () => {
  assert.ok(fs.existsSync(path.join(REPO_ROOT, "app/+native-intent.ts")));
  assert.ok(fs.existsSync(path.join(REPO_ROOT, "app/oauth/google.tsx")));
  assert.ok(fs.existsSync(path.join(REPO_ROOT, "lib/googleReturn.ts")));
  const appJson = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "app.json"), "utf8"));
  assert.equal(appJson.expo?.scheme, "zonofit");
});
