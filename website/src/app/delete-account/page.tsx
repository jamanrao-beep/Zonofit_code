"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Trash2, Mail, MapPin, CheckCircle, AlertTriangle, Send, ShieldCheck, Clock } from "lucide-react";

const REASONS = [
  "Relocating to another city without partner gyms",
  "Not enough time for gym workouts",
  "Prefer committing to a single gym",
  "Temporary break from fitness",
  "Account created by mistake / testing",
  "Other reason",
];

export default function DeleteAccountPage() {
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [reason, setReason] = useState(REASONS[0]);
  const [comments, setComments] = useState("");
  const [confirmed, setConfirmed] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [ticketId, setTicketId] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !phone.trim()) {
      setErrorMessage("Please enter your full name and registered phone number.");
      return;
    }
    if (!confirmed) {
      setErrorMessage("Please confirm that you understand the data deletion implications.");
      return;
    }

    setIsSubmitting(true);
    setErrorMessage("");

    const generatedTicket = `ZONO-DEL-${Date.now().toString().slice(-6)}`;
    setTicketId(generatedTicket);

    // Prepare mailto link for direct mail fallback
    const emailSubject = encodeURIComponent(`Account Deletion Request - ${fullName} (${phone}) [${generatedTicket}]`);
    const emailBody = encodeURIComponent(
`Hello ZonoFit Privacy & Grievance Team,

I am officially requesting the deletion of my ZonoFit user account and associated personal data.

Account Verification Details:
- Ticket ID: ${generatedTicket}
- Full Name: ${fullName.trim()}
- Registered Phone: ${phone.trim()}
- Registered Email: ${email.trim() || "Not provided"}
- Reason for Deletion: ${reason}
- Additional Notes: ${comments.trim() || "None"}

Confirmation:
I confirm that I understand this will permanently delete my profile, login credentials, saved addresses, active gym credits, and booking records.

Thank you,
${fullName.trim()}`
    );

    const mailtoUrl = `mailto:zonofitofficial@gmail.com?subject=${emailSubject}&body=${emailBody}`;

    try {
      // 1. Submit to API endpoint
      await fetch("/api/delete-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          phone,
          email,
          reason,
          comments,
          ticketId: generatedTicket,
        }),
      }).catch(() => {});

      // 2. Open email client prefilled so user can send direct confirmation
      if (typeof window !== "undefined") {
        window.location.href = mailtoUrl;
      }

      setSubmitted(true);
    } catch {
      setSubmitted(true);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F3F7F4] text-slate-900 font-sans">
      {/* Top Navbar */}
      <header className="border-b border-slate-200 bg-white/80 backdrop-blur sticky top-0 z-50">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 hover:text-slate-950 transition-colors">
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

      {/* Main Content */}
      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-10">
        <div className="legal-shell bg-white rounded-3xl p-6 sm:p-12 shadow-sm border border-slate-200">
          <div className="border-b border-slate-100 pb-6 mb-8">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold mb-3">
              <Trash2 className="w-3.5 h-3.5" />
              Official Compliance Portal
            </div>
            <h1 className="text-2xl sm:text-4xl font-extrabold text-slate-950 tracking-tight">
              ZONOFIT ACCOUNT & DATA DELETION
            </h1>
            <p className="mt-3 text-sm text-slate-600 leading-relaxed">
              Operated by <strong>FLEX LIFESTYLE VENTURES</strong>, Banswara, Rajasthan, India. In accordance with Google Play Developer Policies, you have the right to request permanent deletion of your account and personal data.
            </p>
          </div>

          {/* Interactive Form Section */}
          <div className="mb-10">
            {submitted ? (
              <div className="p-8 rounded-2xl bg-emerald-50 border border-emerald-200 text-center">
                <div className="w-14 h-14 bg-emerald-600 text-white rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-sm">
                  <CheckCircle className="w-8 h-8" />
                </div>
                <h2 className="text-xl sm:text-2xl font-bold text-emerald-950">
                  Deletion Request Submitted
                </h2>
                <div className="inline-block px-3 py-1 bg-white rounded-lg border border-emerald-300 font-mono text-xs font-bold text-emerald-800 mt-2">
                  Reference ID: {ticketId}
                </div>
                <p className="mt-4 text-sm text-emerald-800 max-w-md mx-auto leading-relaxed">
                  Your request has been logged. Our privacy and grievance desk will verify your registered phone number (<strong>{phone}</strong>) and permanently purge your account and associated records within <strong>7 business days</strong>.
                </p>
                <div className="mt-6 flex flex-col sm:flex-row gap-3 justify-center">
                  <a
                    href={`mailto:zonofitofficial@gmail.com?subject=Account%20Deletion%20Verification%20[${ticketId}]&body=Ticket%20ID:%20${ticketId}%0AName:%20${encodeURIComponent(fullName)}%0APhone:%20${encodeURIComponent(phone)}`}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-700 text-white font-bold text-sm hover:bg-emerald-800 transition-colors shadow-sm"
                  >
                    <Mail className="w-4 h-4" />
                    Send Confirmation Email
                  </a>
                  <button
                    onClick={() => {
                      setSubmitted(false);
                      setFullName("");
                      setPhone("");
                      setEmail("");
                      setConfirmed(false);
                    }}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-700 font-semibold text-sm hover:bg-slate-50 transition-colors"
                  >
                    Submit Another Request
                  </button>
                </div>
              </div>
            ) : (
              <div className="bg-[#FAFDFB] rounded-2xl p-6 sm:p-8 border border-emerald-100 shadow-sm">
                <div className="flex items-center gap-2 mb-4">
                  <ShieldCheck className="w-5 h-5 text-emerald-700" />
                  <h2 className="text-lg font-bold text-slate-900">
                    Online Account Deletion Request Form
                  </h2>
                </div>
                <p className="text-xs sm:text-sm text-slate-600 mb-6">
                  Fill in your registered details below. Submitting this form will automatically register your request and connect you directly with our grievance team.
                </p>

                {errorMessage ? (
                  <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs sm:text-sm font-medium flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    {errorMessage}
                  </div>
                ) : null}

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                        Full Name <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Aman Sharma"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                        Registered Mobile Number <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="e.g. +91 9876543210"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                        Registered Email (Optional)
                      </label>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="e.g. aman@example.com"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                        Reason for Deletion
                      </label>
                      <select
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      >
                        {REASONS.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                      Additional Comments (Optional)
                    </label>
                    <textarea
                      rows={2}
                      value={comments}
                      onChange={(e) => setComments(e.target.value)}
                      placeholder="Any specific feedback or data you would like clarified?"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  {/* Checkbox */}
                  <div className="pt-2">
                    <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={confirmed}
                        onChange={(e) => setConfirmed(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                      />
                      <span>
                        I understand that permanently deleting my ZonoFit account will erase my user profile, login credentials, booking history, and active wallet credits.
                      </span>
                    </label>
                  </div>

                  <div className="pt-3">
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3 rounded-xl bg-emerald-700 text-white font-bold text-sm hover:bg-emerald-800 disabled:opacity-50 transition-colors shadow-sm"
                    >
                      <Send className="w-4 h-4" />
                      {isSubmitting ? "Submitting..." : "Submit Deletion Request & Send Mail"}
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>

          {/* Details / Transparency Cards */}
          <div className="space-y-6 text-slate-700 text-sm sm:text-base leading-relaxed">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-5 rounded-2xl border border-emerald-100 bg-emerald-50/50">
                <h3 className="font-bold text-slate-900 mb-2 flex items-center gap-2 text-sm sm:text-base">
                  <Trash2 className="w-4 h-4 text-emerald-600" />
                  Data That Is Permanently Purged
                </h3>
                <ul className="list-disc list-inside space-y-1 text-xs sm:text-sm text-slate-600">
                  <li>Profile identity (Name, phone, email, avatar)</li>
                  <li>Authentication credentials and auth sessions</li>
                  <li>Saved delivery & billing addresses</li>
                  <li>Active wallet credit balances</li>
                  <li>Gym check-in passes and historical bookings</li>
                  <li>Workout momentum, streaks, and milestones</li>
                </ul>
              </div>

              <div className="p-5 rounded-2xl border border-amber-100 bg-amber-50/50">
                <h3 className="font-bold text-slate-900 mb-2 flex items-center gap-2 text-sm sm:text-base">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  Statutory Records Retained
                </h3>
                <ul className="list-disc list-inside space-y-1 text-xs sm:text-sm text-slate-600">
                  <li>Tax invoices (mandatory GST compliance under Indian law)</li>
                  <li>Pine Labs payment transaction reference IDs</li>
                </ul>
                <p className="text-xs text-slate-500 mt-2">
                  *Statutory financial records are kept strictly for statutory tax audits and are not used for marketing or service access.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-600">
              <Clock className="w-5 h-5 text-emerald-700 shrink-0" />
              <span>
                <strong>Processing Timeline:</strong> Requests are processed within <strong>7 business days</strong>. You will receive an email or SMS notification once completed.
              </span>
            </div>

            {/* Entity Info */}
            <div className="bg-slate-50 rounded-2xl p-6 border border-slate-200 mt-6">
              <h2 className="text-sm sm:text-base font-bold text-slate-950 mb-2">Developer Entity & Grievance Contact</h2>
              <p className="font-bold text-slate-900 text-sm">FLEX LIFESTYLE VENTURES</p>
              <div className="flex items-center gap-2 text-xs sm:text-sm text-slate-600 mt-1.5">
                <MapPin className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Shastri Colony, Partapur, Banswara, Rajasthan, India</span>
              </div>
              <div className="flex items-center gap-2 text-xs sm:text-sm text-slate-600 mt-1.5">
                <Mail className="w-4 h-4 text-emerald-600 shrink-0" />
                <a href="mailto:zonofitofficial@gmail.com" className="text-emerald-700 font-semibold hover:underline">
                  zonofitofficial@gmail.com
                </a>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
