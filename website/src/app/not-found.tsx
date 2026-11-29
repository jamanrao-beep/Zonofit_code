import React from "react";
import Link from "next/link";
import { ArrowLeft, Home, Compass, HelpCircle, Dumbbell } from "lucide-react";

export const metadata = {
  title: "404 - Page Not Found | ZonoFit",
  description: "The page you are looking for does not exist on ZonoFit.",
};

export default function NotFound() {
  return (
    <div className="min-h-screen bg-[#F3F7F4] flex flex-col items-center justify-center px-4 sm:px-6 py-16 text-slate-900 font-sans relative overflow-hidden">
      {/* Background Decorative Circles */}
      <div className="absolute -top-32 -left-32 w-96 h-96 bg-emerald-200/40 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-emerald-300/30 rounded-full blur-3xl pointer-events-none" />

      {/* Main Card */}
      <div className="max-w-lg w-full bg-white rounded-3xl p-8 sm:p-12 shadow-sm border border-slate-200 text-center relative z-10">
        {/* Brand Icon Header */}
        <div className="w-16 h-16 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center mx-auto mb-6 text-emerald-700 shadow-sm">
          <Dumbbell className="w-8 h-8 -rotate-45" />
        </div>

        {/* 404 Badge */}
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-100/60 text-emerald-800 text-xs font-bold tracking-wider uppercase mb-3">
          Error 404
        </div>

        <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-950 tracking-tight">
          Lost your rep?
        </h1>

        <p className="mt-3 text-sm sm:text-base text-slate-600 leading-relaxed max-w-sm mx-auto">
          The page you are looking for was moved, renamed, or skipped its workout. Let&apos;s get you back on track!
        </p>

        {/* Action Buttons */}
        <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center">
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-emerald-700 text-white font-bold text-sm hover:bg-emerald-800 transition-all shadow-sm hover:shadow"
          >
            <Home className="w-4 h-4" />
            Back to Home
          </Link>
          <Link
            href="/plans"
            className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-slate-100 text-slate-800 font-bold text-sm hover:bg-slate-200 transition-all border border-slate-200"
          >
            <Compass className="w-4 h-4 text-emerald-700" />
            Explore Plans
          </Link>
        </div>

        {/* Helpful Links */}
        <div className="mt-10 pt-6 border-t border-slate-100 flex flex-wrap justify-center gap-x-6 gap-y-2 text-xs font-semibold text-slate-500">
          <Link href="/how-it-works" className="hover:text-emerald-700 transition-colors">
            How ZonoFit Works
          </Link>
          <Link href="/privacy-policy" className="hover:text-emerald-700 transition-colors">
            Privacy Policy
          </Link>
          <Link href="/terms-and-conditions" className="hover:text-emerald-700 transition-colors">
            Terms & Conditions
          </Link>
          <Link href="/delete-account" className="hover:text-emerald-700 transition-colors">
            Delete Account
          </Link>
          <a
            href="mailto:zonofitofficial@gmail.com"
            className="inline-flex items-center gap-1 hover:text-emerald-700 transition-colors"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            Support
          </a>
        </div>
      </div>

      {/* Footer Branding */}
      <div className="mt-8 text-center text-xs text-slate-400 font-medium">
        ZonoFit · Flexible Gym Access Network
      </div>
    </div>
  );
}
