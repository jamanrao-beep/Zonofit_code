export type AdminRole =
  | "FOUNDER"
  | "OPS_MANAGER"
  | "SALES_REP"
  | "SUPPORT_AGENT"
  | "FINANCE_ADMIN"
  | "MARKETING_MANAGER";

const ACCESS: Record<AdminRole, Set<string> | "*"> = {
  FOUNDER: "*",
  OPS_MANAGER: new Set([
    "dashboard",
    "users",
    "users-write",
    "gyms",
    "gyms-delete",
    "economy",
    "memberships",
    "memberships-write",
    "content",
    "notifications",
    "plans",
    "marketplace",
    "trial",
    "applications",
    "support",
    "early-access",
    "creators",
    "finance",
  ]),
  SALES_REP: new Set(["dashboard", "gyms", "trial", "applications", "marketing", "creators"]),
  SUPPORT_AGENT: new Set(["dashboard", "users", "support", "memberships", "early-access"]),
  FINANCE_ADMIN: new Set(["dashboard", "finance", "payouts", "economy", "memberships", "memberships-write", "plans", "creators"]),
  MARKETING_MANAGER: new Set(["dashboard", "marketing", "content", "notifications", "marketplace", "early-access", "creators"]),
};

/** Maps an admin URL to a permission area. Unknown paths stay founder-only. */
export function adminArea(path: string, method = "GET"): string {
  const value = path.split("?")[0];
  if (value.includes("/payouts")) return "payouts";
  if (value.includes("/finance")) return "finance";
  if (value.includes("/economy")) return "economy";
  if (value.includes("/audit-logs") || value.includes("/settings") || value.includes("/admins")) return "founder-only";
  if (value.includes("/users/") && value.endsWith("/action")) return "users-write";
  if (/\/users\/[^/]+$/.test(value) && method === "DELETE") return "users-write";
  if (value.includes("/feature-feedback")) return "early-access";
  if (value.includes("/support")) return "support";
  if (value.includes("/marketing")) return "marketing";
  if (value.includes("/creators")) return "creators";
  if (value.includes("/notifications")) return "notifications";
  if (value.includes("/content")) return "content";
  if (value.includes("/marketplace")) return "marketplace";
  if (value.includes("/location-alerts") || value.includes("/geofence") || value.includes("/verification")) return "gyms";
  if (value.includes("/invoices")) return "finance";
  if (value.includes("/memberships/") && method !== "GET" && method !== "HEAD") return "memberships-write";
  if (value.includes("/memberships")) return "memberships";
  if (/\/trial-gyms(\/|$)/.test(value)) return "trial";
  if (value.includes("/gym-applications")) return "applications";
  if (/\/gyms\/[^/]+$/.test(value) && method === "DELETE") return "gyms-delete";
  if (/\/gyms(\/|$)/.test(value)) return "gyms";
  if (/\/plans(\/|$)/.test(value)) return "plans";
  if (/\/users(\/|$)/.test(value)) return "users";
  if (value.includes("/dashboard")) return "dashboard";
  return "founder-only";
}

export function roleCanAccess(role: string, path: string, method = "GET"): boolean {
  const area = adminArea(path, method);
  if (area === "founder-only") return role === "FOUNDER";
  const allowed = ACCESS[role as AdminRole];
  if (!allowed) return false;
  if (allowed === "*") return true;
  return allowed.has(area);
}
