"use client";

import { useEffect, useState } from "react";
import { Dumbbell, MapPin, Activity, Plus, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { GYM_URL } from "@/lib/urls";

type NetworkGym = {
  id: string;
  name: string;
  address: string;
  city: string;
  landmark?: string | null;
  category?: string;
  facilities?: string[];
  imageUrls?: string[];
  exteriorImageUrl?: string | null;
  logoUrl?: string | null;
  creditCost?: number;
};

const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? "https://api.zonofit.com").replace(/\/$/, "");
const GOOGLE_PHOTO_SIZE_RE = /(https?:\/\/[^/\s]*(?:googleusercontent\.com|ggpht\.com)\/[^\s?#=]+)=[whs]\d+[^\s/?#]*$/i;

function hdImageUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("data:image/")) return trimmed;
  if (trimmed.startsWith("/uploads/")) return `${API_BASE}${trimmed}`;
  if (!/^https?:\/\//i.test(trimmed)) return null;
  const match = trimmed.match(GOOGLE_PHOTO_SIZE_RE);
  return match ? `${match[1]}=w1200` : trimmed;
}

function primaryGymPhoto(gym: NetworkGym): string | null {
  const candidates: unknown[] = [
    gym.exteriorImageUrl,
    ...(Array.isArray(gym.imageUrls) ? gym.imageUrls : []),
    gym.logoUrl,
  ];
  for (const item of candidates) {
    const clean = hdImageUrl(item);
    if (clean) return clean;
  }
  return null;
}

export default function PartnersPage() {
  const [gyms, setGyms] = useState<NetworkGym[]>([]);
  const [loading, setLoading] = useState(true);
  const [brokenIds, setBrokenIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let active = true;
    fetch(`${API_BASE}/api/gyms?city=Udaipur&limit=50`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("HTTP " + res.status))))
      .then((data) => {
        if (!active) return;
        const list = Array.isArray(data?.gyms) ? data.gyms : [];
        setGyms(list.filter((g: NetworkGym) => !/test arena/i.test(g.name)));
      })
      .catch(() => {
        if (active) setGyms([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="relative min-h-[calc(100vh-80px)] overflow-hidden flex flex-col pt-24 pb-20">
      {/* Background gradients */}
      <div className="absolute top-0 right-[-10%] w-[50%] h-[50%] rounded-full bg-emerald-100/60 blur-[120px] pointer-events-none" />
      <div className="absolute bottom-[-20%] left-[-10%] w-[50%] h-[50%] rounded-full bg-blue-100/40 blur-[120px] pointer-events-none" />

      <div className="max-w-7xl mx-auto w-full px-6 relative z-10">

        {/* Header */}
        <div className="text-center max-w-3xl mx-auto mb-16">
          <h1 className="text-4xl md:text-6xl font-bold text-black mb-6 tracking-tight">
            Partner gyms in Udaipur, <br />
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary to-emerald-400">
              all in one network.
            </span>
          </h1>
          <p className="text-lg text-gray-600">
            Discover verified partner gyms added to ZonoFit with real photos, facilities, and digital check-in access.
          </p>
        </div>

        {/* Network Grid */}
        {loading ? (
          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6 mb-20">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="glass rounded-3xl overflow-hidden border border-black/5 animate-pulse">
                <div className="h-48 bg-emerald-100/60" />
                <div className="p-5 space-y-2.5">
                  <div className="h-5 w-3/4 bg-gray-200 rounded" />
                  <div className="h-4 w-1/2 bg-gray-100 rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6 mb-20">
            {gyms.map((gym) => {
              const photo = brokenIds[gym.id] ? null : primaryGymPhoto(gym);
              const area = gym.landmark?.trim() || gym.address?.split(",").slice(0, 2).join(", ") || gym.city;
              const tags = Array.isArray(gym.facilities) ? gym.facilities.slice(0, 3) : [];
              return (
                <div key={gym.id} className="glass rounded-3xl overflow-hidden border border-black/5 hover:-translate-y-1.5 transition-transform duration-300 flex flex-col">
                  <div className="h-52 relative bg-gradient-to-br from-emerald-800 to-emerald-950 flex items-center justify-center overflow-hidden">
                    {photo ? (
                      <img
                        src={photo}
                        alt={gym.name}
                        loading="lazy"
                        onError={() => setBrokenIds((prev) => ({ ...prev, [gym.id]: true }))}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Dumbbell size={44} className="text-emerald-300/80" />
                    )}
                    <div className="absolute top-3 left-3 z-20 bg-white/95 backdrop-blur-md px-2.5 py-1 rounded-full flex items-center gap-1 text-xs font-bold text-emerald-800 shadow-sm">
                      <ShieldCheck size={13} className="text-emerald-700" />
                      Partner Gym
                    </div>
                  </div>
                  <div className="p-5 flex-1 flex flex-col justify-between">
                    <div>
                      <h3 className="text-lg font-bold text-black mb-1 line-clamp-1">{gym.name}</h3>
                      <div className="flex items-start gap-1 text-xs text-gray-500 mb-3">
                        <MapPin size={13} className="shrink-0 mt-0.5 text-emerald-700" />
                        <span className="line-clamp-2">{area}</span>
                      </div>
                    </div>
                    {tags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {tags.map((tag) => (
                          <span key={tag} className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-100">
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Call to Action for Gym Owners */}
        <div className="glass rounded-3xl p-10 border border-emerald-500/20 bg-emerald-50/50 flex flex-col md:flex-row items-center justify-between gap-8">
          <div className="flex-1">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-primary/20 bg-white mb-4">
              <Activity size={14} className="text-primary" />
              <span className="text-xs font-bold text-primary uppercase tracking-wider">For Gym Owners</span>
            </div>
            <h2 className="text-3xl font-bold text-black mb-4">Become a ZonoFit Partner</h2>
            <p className="text-gray-600 mb-6 max-w-xl">
              Fill your empty slots, acquire new members, and generate additional revenue. Join the ZonoFit network today and get access to our partner dashboard.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <a
                href="https://wa.me/919694979694?text=Hello%20ZonoFit%2C%20I%20am%20a%20gym%20owner%20and%20I%20want%20to%20partner%20with%20ZonoFit."
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex bg-primary hover:bg-primary-dark text-white px-8 py-4 rounded-full font-semibold transition-all shadow-[0_4px_20px_rgba(16,185,129,0.3)] items-center gap-2"
              >
                Join as Partner on WhatsApp <Plus size={20} />
              </a>
              <Link
                href={`${GYM_URL}/auth/signup`}
                className="inline-flex bg-white hover:bg-gray-100 text-gray-900 border border-gray-200 px-6 py-4 rounded-full font-semibold transition-all items-center gap-2"
              >
                Register via Portal
              </Link>
            </div>
          </div>
          
          <div className="flex-1 w-full flex justify-center">
             <div className="relative w-full max-w-sm aspect-square bg-white rounded-full p-8 shadow-2xl border border-gray-100 flex items-center justify-center">
                <div className="absolute inset-4 border-2 border-dashed border-emerald-200 rounded-full animate-[spin_20s_linear_infinite]" />
                <Dumbbell size={80} className="text-primary relative z-10" strokeWidth={1} />
             </div>
          </div>
        </div>

      </div>
    </div>
  );
}
