import Link from "next/link";
import { ArrowLeft, Mail, MapPin, MessageCircle } from "lucide-react";

export const metadata = {
  title: "Support | ZonoFit",
  description: "Contact ZonoFit support for membership, billing, partner gym, or account questions.",
};

export default function SupportPage() {
  return (
    <div className="min-h-screen bg-[#F3F7F4] text-slate-900 font-sans">
      <header className="border-b border-slate-200 bg-white/80 backdrop-blur sticky top-0 z-50">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 hover:text-slate-950 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Home
          </Link>
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-emerald-600 flex items-center justify-center text-white font-black text-xs">
              Z
            </div>
            <span className="font-bold text-slate-900">ZonoFit</span>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-12">
        <div className="bg-white rounded-3xl p-6 sm:p-12 shadow-sm border border-slate-200">
          <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-950 tracking-tight">
            ZonoFit Support
          </h1>
          <p className="mt-3 text-slate-600 leading-relaxed">
            ZonoFit is operated by <strong>FLEX LIFESTYLE VENTURES</strong>. Reach out for help with memberships,
            GST invoices, partner gyms, or your account.
          </p>

          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            <a
              href="https://wa.me/919694979694?text=Hi%20ZonoFit%2C%20I%20need%20help."
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-start gap-3 p-5 rounded-2xl border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-50 transition-colors"
            >
              <MessageCircle className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-slate-900">WhatsApp Support</div>
                <div className="text-sm text-emerald-800 mt-0.5">+91 96949 79694</div>
              </div>
            </a>

            <a
              href="mailto:zonofitofficial@gmail.com"
              className="flex items-start gap-3 p-5 rounded-2xl border border-slate-200 bg-slate-50 hover:bg-slate-100/70 transition-colors"
            >
              <Mail className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-slate-900">Email</div>
                <div className="text-sm text-slate-700 mt-0.5">zonofitofficial@gmail.com</div>
              </div>
            </a>
          </div>

          <div className="mt-6 flex items-start gap-3 p-5 rounded-2xl border border-slate-200 bg-white">
            <MapPin className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            <div className="text-sm text-slate-700">
              <strong className="text-slate-900">FLEX LIFESTYLE VENTURES</strong> — Udaipur &amp; Banswara, Rajasthan, India
            </div>
          </div>

          <div className="mt-8 pt-6 border-t border-slate-100 flex flex-wrap gap-4 text-sm font-semibold text-emerald-700">
            <Link href="/find-gym" className="hover:underline">Find a gym</Link>
            <Link href="/privacy-policy" className="hover:underline">Privacy Policy</Link>
            <Link href="/terms-and-conditions" className="hover:underline">Terms &amp; Conditions</Link>
            <Link href="/refund-policy" className="hover:underline">Refund Policy</Link>
            <Link href="/delete-account" className="hover:underline">Delete Account</Link>
          </div>
        </div>
      </main>
    </div>
  );
}
