"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Check, ShieldCheck, Sparkles, Zap } from "lucide-react";

type LiveGym = {
  id: string;
  name: string;
  area?: string;
  monthlyPrice?: number | null;
};

type PlanCard = {
  id: "day" | "weekly" | "monthly" | "three_month" | "six_month";
  name: string;
  tagline: string;
  visits: number;
  mandatory: number;
  flexible: number;
  scope: "Primary gym only" | "Multi-gym access";
  userPrice: number;
  perVisit: number;
  badge?: string;
  popular?: boolean;
  features: string[];
};

const MIN_MARGIN_PER_VISIT = 5;

function roundTo(x: number, step: number): number {
  return step * Math.floor(x / step + 0.5);
}

function roundUpTo7Or9(x: number): number {
  let n = Math.ceil(Math.round(x * 100) / 100);
  if (n < 7) n = 7;
  while (true) {
    const d = ((n % 10) + 10) % 10;
    if (d === 7 || d === 9) return n;
    n += 1;
  }
}

function formatINR(amount: number): string {
  const isWhole = Math.abs(amount - Math.round(amount)) < 0.005;
  return `₹${amount.toLocaleString("en-IN", {
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function computeDisplayPlans(monthlyFee: number): PlanCard[] {
  const M = Math.max(500, monthlyFee);
  const P = (M / 30) * 0.8;
  const floorPerVisit = P + MIN_MARGIN_PER_VISIT;

  const finalize = (
    visits: number,
    baseUserPrice: number,
    gymPayout: number,
    apply79: boolean
  ): { userPrice: number; perVisit: number } => {
    let userPrice = baseUserPrice;
    if (apply79) {
      const marginRaw = Math.max(0, baseUserPrice - gymPayout);
      const marginFinal = roundUpTo7Or9(marginRaw);
      userPrice = gymPayout + marginFinal;
    }
    const minTotal = visits * floorPerVisit;
    if (userPrice < minTotal) {
      userPrice = apply79 ? roundUpTo7Or9(minTotal) : Math.ceil(minTotal);
    }
    const roundedUser = Math.round(userPrice * 100) / 100;
    return {
      userPrice: roundedUser,
      perVisit: Math.round((roundedUser / visits) * 100) / 100,
    };
  };

  const day = finalize(1, roundTo(P / (1 - 0.33), 10), P, true);
  const weekly = finalize(3, roundTo((3 * P) / (1 - 0.15), 10), 3 * P, true);
  const monthly = finalize(25, M, 25 * P, false);
  const m3Month = roundTo((18 * P) / (1 - 0.125), 10);
  const threeMo = finalize(54, m3Month * 3, 54 * P, true);
  const m6Month = roundTo((15 * P) / (1 - 0.1), 10);
  const sixMo = finalize(90, m6Month * 6, 90 * P, true);

  return [
    {
      id: "day",
      name: "Day Pass",
      tagline: "1 workout · Try your primary gym",
      visits: 1,
      mandatory: 0,
      flexible: 0,
      scope: "Primary gym only",
      userPrice: day.userPrice,
      perVisit: day.perVisit,
      badge: "Trial",
      features: [
        "1 visit at your selected primary gym",
        "Up to 2 lifetime Day Passes for new members",
        "No long-term commitment",
      ],
    },
    {
      id: "weekly",
      name: "Weekly Pass",
      tagline: "3 visits · Valid for 7 days",
      visits: 3,
      mandatory: 0,
      flexible: 0,
      scope: "Primary gym only",
      userPrice: weekly.userPrice,
      perVisit: weekly.perVisit,
      badge: "Trial",
      features: [
        "3 visits within 7 days at your primary gym",
        "1 lifetime Weekly Pass for new members",
        "Great way to test timings and equipment",
      ],
    },
    {
      id: "monthly",
      name: "Monthly",
      tagline: `25 visits · 10 mandatory + ${formatINR(15 * monthly.perVisit)} flexible`,
      visits: 25,
      mandatory: 10,
      flexible: 15,
      scope: "Multi-gym access",
      userPrice: monthly.userPrice,
      perVisit: monthly.perVisit,
      popular: true,
      features: [
        "Exact gym monthly price — zero markup",
        "10 mandatory visits/month (deducted first at primary gym)",
        `${formatINR(15 * monthly.perVisit)} flexible credits usable across partner gyms, sports & wellness`,
      ],
    },
    {
      id: "three_month",
      name: "3-Month",
      tagline: `54 visits (18/mo) · 30 mandatory + ${formatINR(24 * threeMo.perVisit)} flexible`,
      visits: 54,
      mandatory: 30,
      flexible: 24,
      scope: "Multi-gym access",
      userPrice: threeMo.userPrice,
      perVisit: threeMo.perVisit,
      badge: "Lower per-visit",
      features: [
        "30 mandatory visits (10/mo) usable anytime during the 3 months",
        `${formatINR(24 * threeMo.perVisit)} flexible credits usable at your gym or anywhere on ZonoFit`,
        "Lower per-visit rate than Monthly",
      ],
    },
    {
      id: "six_month",
      name: "6-Month",
      tagline: `90 visits (15/mo) · 60 mandatory + ${formatINR(30 * sixMo.perVisit)} flexible`,
      visits: 90,
      mandatory: 60,
      flexible: 30,
      scope: "Multi-gym access",
      userPrice: sixMo.userPrice,
      perVisit: sixMo.perVisit,
      badge: "Best value",
      features: [
        "60 mandatory visits (10/mo) usable anytime during the 6 months",
        `${formatINR(30 * sixMo.perVisit)} flexible credits usable at your gym or anywhere on ZonoFit`,
        "Lowest per-visit rate across all ZonoFit plans",
      ],
    },
  ];
}

export default function PlansPage() {
  const [monthlyFee, setMonthlyFee] = useState<number>(3000);
  const [liveGyms, setLiveGyms] = useState<LiveGym[]>([]);
  const [selectedGymId, setSelectedGymId] = useState<string>("");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/gyms", { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((payload: { gyms?: LiveGym[] } | null) => {
        if (cancelled || !payload || !Array.isArray(payload.gyms)) return;
        const withPrice = payload.gyms.filter(
          (g) => typeof g.monthlyPrice === "number" && g.monthlyPrice > 0
        );
        if (withPrice.length > 0) {
          setLiveGyms(withPrice);
          const requestedGym =
            typeof window !== "undefined"
              ? new URLSearchParams(window.location.search).get("gym")
              : null;
          const matched = requestedGym
            ? withPrice.find(
                (g) =>
                  g.id === requestedGym ||
                  g.name.toLowerCase() === requestedGym.toLowerCase()
              )
            : null;
          const initial = matched ?? withPrice[0];
          setSelectedGymId(initial.id);
          setMonthlyFee(initial.monthlyPrice as number);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const plans = useMemo(() => computeDisplayPlans(monthlyFee), [monthlyFee]);

  return (
    <div className="relative min-h-[calc(100vh-80px)] overflow-hidden flex flex-col pt-24 pb-20">
      <div className="absolute top-0 right-[-10%] w-[50%] h-[50%] rounded-full bg-emerald-100/60 blur-[120px] pointer-events-none" />
      <div className="absolute bottom-[-20%] left-[-10%] w-[50%] h-[50%] rounded-full bg-blue-100/40 blur-[120px] pointer-events-none" />

      <div className="max-w-6xl mx-auto w-full px-6 relative z-10">
        {/* Header */}
        <div className="text-center max-w-3xl mx-auto mb-12">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-black/5 glass mb-6">
            <ShieldCheck size={16} className="text-primary" />
            <span className="text-sm font-medium text-gray-600">
              10 mandatory visits/month · Max 12 cumulative months
            </span>
          </div>
          <h1 className="text-4xl md:text-6xl font-bold text-black mb-5 tracking-tight">
            Pay for what you use. <br />
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary to-emerald-400">
              Save on what you don&apos;t.
            </span>
          </h1>
          <p className="text-base md:text-lg text-gray-600">
            Every plan price adapts to your chosen gym&apos;s monthly fee.
            Flexible credits stay valid for your plan duration + 15 days
            (non-gym-visit use only during those final 15 days).
          </p>
        </div>

        {/* Interactive M Preview */}
        <div className="glass rounded-3xl p-6 md:p-8 border border-black/5 mb-10 max-w-3xl mx-auto">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-primary mb-1">
                Indicative Price Preview
              </p>
              <h2 className="text-xl font-bold text-black">
                Gym&apos;s Monthly Fee: {formatINR(monthlyFee)}
              </h2>
            </div>
            <div className="flex flex-wrap gap-2">
              {liveGyms.length > 0 ? (
                <select
                  aria-label="Select partner gym"
                  value={selectedGymId}
                  onChange={(e) => {
                    const gym = liveGyms.find((g) => g.id === e.target.value);
                    setSelectedGymId(e.target.value);
                    if (gym?.monthlyPrice) setMonthlyFee(gym.monthlyPrice);
                  }}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-white border border-gray-200 text-gray-800"
                >
                  {liveGyms.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({formatINR(g.monthlyPrice || 3000)}/mo)
                    </option>
                  ))}
                </select>
              ) : (
                [2200, 3000, 4000].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setMonthlyFee(preset)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
                      monthlyFee === preset
                        ? "bg-primary text-white shadow-sm"
                        : "bg-white/80 text-gray-700 border border-gray-200 hover:bg-white"
                    }`}
                  >
                    {formatINR(preset)}/mo
                  </button>
                ))
              )}
            </div>
          </div>
          <input
            type="range"
            min={1000}
            max={6000}
            step={100}
            value={monthlyFee}
            onChange={(e) => setMonthlyFee(Number(e.target.value))}
            aria-label="Gym monthly fee preview"
            className="w-full accent-emerald-600 cursor-pointer"
          />
          <p className="text-xs text-gray-500 mt-2">
            Preview only — final payable price is always calculated by the
            ZonoFit server for your selected partner gym at checkout.
          </p>
        </div>

        {/* Trial Plans */}
        <div className="grid md:grid-cols-2 gap-6 mb-8">
          {plans.slice(0, 2).map((plan) => (
            <div
              key={plan.id}
              className="glass rounded-3xl p-7 border border-black/5 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-4">
                  <span className="px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800">
                    {plan.name}
                  </span>
                  <span className="text-xs font-semibold text-gray-500">
                    {plan.scope}
                  </span>
                </div>
                <div className="flex items-baseline gap-2 mb-1">
                  <span className="text-3xl font-bold text-black">
                    {formatINR(plan.userPrice)}
                  </span>
                  <span className="text-sm text-gray-500">
                    ({formatINR(plan.perVisit)} / visit)
                  </span>
                </div>
                <p className="text-sm text-gray-600 mb-5">{plan.tagline}</p>
                <div className="space-y-2.5">
                  {plan.features.map((feat, i) => (
                    <div key={i} className="flex items-start gap-2.5">
                      <div className="bg-emerald-100 text-emerald-600 rounded-full p-1 mt-0.5">
                        <Check size={12} strokeWidth={3} />
                      </div>
                      <span className="text-gray-600 text-sm">{feat}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Membership Plans */}
        <div className="grid md:grid-cols-3 gap-7 mb-14">
          {plans.slice(2).map((plan) => (
            <div
              key={plan.id}
              className={`glass relative rounded-3xl p-7 border flex flex-col justify-between ${
                plan.popular
                  ? "border-primary shadow-xl md:scale-[1.03] z-10"
                  : "border-black/5"
              }`}
            >
              {plan.popular ? (
                <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-primary text-white px-4 py-1 rounded-full text-xs font-bold flex items-center gap-1 shadow-md">
                  <Zap size={13} /> MOST POPULAR
                </div>
              ) : plan.badge ? (
                <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-emerald-900 text-white px-3.5 py-1 rounded-full text-xs font-bold flex items-center gap-1 shadow-sm">
                  <Sparkles size={12} /> {plan.badge}
                </div>
              ) : null}

              <div>
                <div className="flex items-center justify-between gap-2 mb-4">
                  <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
                    {plan.name}
                  </span>
                  <span className="text-xs font-semibold text-gray-500">
                    {plan.scope}
                  </span>
                </div>

                <div className="flex items-baseline gap-2 mb-1">
                  <span className="text-4xl font-bold text-black">
                    {formatINR(plan.userPrice)}
                  </span>
                  <span className="text-xs text-gray-500 font-medium">
                    ({formatINR(plan.perVisit)} / visit)
                  </span>
                </div>
                <p className="text-sm text-gray-600 mb-6">{plan.tagline}</p>

                <div className="space-y-3 mb-7">
                  {plan.features.map((feat, i) => (
                    <div key={i} className="flex items-start gap-2.5">
                      <div className="bg-emerald-100 text-emerald-600 rounded-full p-1 mt-0.5">
                        <Check size={12} strokeWidth={3} />
                      </div>
                      <span className="text-gray-600 text-sm">{feat}</span>
                    </div>
                  ))}
                </div>
              </div>

              <a
                href="/find-gym"
                className={`w-full py-3.5 rounded-xl font-semibold transition-all text-center block ${
                  plan.popular
                    ? "bg-primary hover:bg-primary-dark text-white"
                    : "glass border border-gray-200 hover:bg-white text-black"
                }`}
              >
                Explore Partner Gyms
              </a>
            </div>
          ))}
        </div>

        {/* Contact */}
        <div className="max-w-3xl mx-auto glass rounded-3xl p-8 border border-black/5 text-center">
          <h3 className="text-xl font-bold text-black mb-2">
            Questions about ZonoFit plans?
          </h3>
          <p className="text-gray-600 mb-5">
            Reach out to our team if you need help picking a partner gym or
            understanding how mandatory visits and flexible credits work.
          </p>
          <a
            href="mailto:zonofitofficial@gmail.com"
            className="text-primary hover:text-primary-dark font-semibold inline-flex items-center justify-center gap-1"
          >
            Contact Support <ArrowRight size={16} />
          </a>
        </div>
      </div>
    </div>
  );
}
