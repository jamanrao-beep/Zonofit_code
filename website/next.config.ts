import type { NextConfig } from "next";
import { SECURITY_HEADERS, CACHE_RULES } from "./web/src/config/headers";

const securityHeaderList = Object.entries(SECURITY_HEADERS).map(([key, value]) => ({
  key,
  value,
}));

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [{ protocol: "https", hostname: "images.unsplash.com", pathname: "/**" }],
  },
  async redirects() {
    return [
      { source: "/find", destination: "/find-gym", permanent: true },
    ];
  },
  async rewrites() {
    return {
      beforeFiles: [
        { source: "/", destination: "/_marketing/index.html" },
        { source: "/find-gym", destination: "/_marketing/find-gym.html" },
        { source: "/find-gym.html", destination: "/_marketing/find-gym.html" },
      ],
    };
  },
  async headers() {
    return [
      { source: "/", headers: securityHeaderList },
      { source: "/find-gym", headers: securityHeaderList },
      { source: "/_marketing/:path*", headers: securityHeaderList },
      ...CACHE_RULES.map((rule) => ({
        source: rule.vercel.replace("(.*)", ":path*"),
        headers: [{ key: "Cache-Control", value: rule.value }],
      })),
      {
        source: "/api/suggest",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
    ];
  },
};

export default nextConfig;
