"use client";

import GymGuard from "@/components/GymGuard";
import { useAuthStore } from "@/store/useAuthStore";
import { KeyRound } from "lucide-react";
import { useState } from "react";

export default function GymPasswordPage() {
  const username = useAuthStore((state) => state.user?.username);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const handleSave = async () => {
    setNotice(null);
    if (!currentPassword) {
      setNotice({ type: "error", text: "Enter your current password." });
      return;
    }
    if (newPassword.length < 8 || newPassword.length > 72) {
      setNotice({ type: "error", text: "New password must be 8 to 72 characters." });
      return;
    }
    if (newPassword !== confirmPassword) {
      setNotice({ type: "error", text: "New password and confirmation do not match." });
      return;
    }
    if (newPassword === currentPassword) {
      setNotice({ type: "error", text: "Choose a password that is different from the current one." });
      return;
    }

    setSaving(true);
    try {
      const token = localStorage.getItem("zonofit_portal_token");
      const res = await fetch("/api/gyms/password", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.message || "Could not update the password.");
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setNotice({ type: "success", text: data?.message || "Password updated. Use it the next time you sign in." });
    } catch (err: unknown) {
      const text = err instanceof Error ? err.message : "Could not update the password.";
      setNotice({ type: "error", text });
    } finally {
      setSaving(false);
    }
  };

  return (
    <GymGuard>
      <div className="max-w-xl mx-auto w-full px-6 py-10 space-y-6">
        <div>
          <h1 className="text-3xl font-bold text-black mb-1">Password</h1>
          <p className="text-gray-600">
            Change the password for this gym login{username ? ` (${username})` : ""}. The desk PIN stays the same.
          </p>
        </div>

        <div className="bg-white rounded-3xl border border-gray-100 shadow-sm p-6 space-y-5">
          <label className="block space-y-2">
            <span className="text-sm font-semibold text-gray-700">Current password</span>
            <input
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              className="w-full bg-white border border-gray-200 rounded-xl py-3 px-4 text-black focus:outline-none focus:border-black"
            />
          </label>
          <label className="block space-y-2">
            <span className="text-sm font-semibold text-gray-700">New password</span>
            <input
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              placeholder="8 to 72 characters"
              className="w-full bg-white border border-gray-200 rounded-xl py-3 px-4 text-black focus:outline-none focus:border-black"
            />
          </label>
          <label className="block space-y-2">
            <span className="text-sm font-semibold text-gray-700">Confirm new password</span>
            <input
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              className="w-full bg-white border border-gray-200 rounded-xl py-3 px-4 text-black focus:outline-none focus:border-black"
            />
          </label>

          {notice && (
            <p className={`text-sm font-medium ${notice.type === "success" ? "text-emerald-700" : "text-red-600"}`}>
              {notice.text}
            </p>
          )}

          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="bg-black hover:bg-gray-800 text-white px-5 py-2.5 rounded-xl font-semibold transition-all flex items-center gap-2 disabled:opacity-50"
          >
            <KeyRound size={18} /> {saving ? "Saving..." : "Change password"}
          </button>
        </div>
      </div>
    </GymGuard>
  );
}
