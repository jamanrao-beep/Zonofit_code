"use client";

import { KeyRound, X } from "lucide-react";
import { useState } from "react";

type GymPasswordTarget = {
  id: string;
  name: string;
  owner?: { portalUsername?: string | null } | null;
};

export default function GymPasswordModal({
  gym,
  onClose,
}: {
  gym: GymPasswordTarget | null;
  onClose: () => void;
}) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  if (!gym) return null;

  const username = gym.owner?.portalUsername?.trim() || "";

  const handleSave = async () => {
    setError("");
    if (!username) {
      setError("This gym has no partner username yet. Edit the gym and set a username first.");
      return;
    }
    if (password.length < 8 || password.length > 72) {
      setError("Password must be 8 to 72 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Password and confirmation do not match.");
      return;
    }

    setSaving(true);
    try {
      const token = localStorage.getItem("zonofit_portal_token");
      const res = await fetch(`/api/admin/gyms/${gym.id}/password`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.message || "Could not update the password.");
      }
      setPassword("");
      setConfirmPassword("");
      setDone(data?.message || "Gym password updated. Tell the gym the new password.");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not update the password.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl border border-gray-100 p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <h2 className="text-lg font-bold text-gray-900">Change gym password</h2>
            <p className="text-sm text-gray-500 mt-1">
              {gym.name}
              {username ? ` · ${username}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-gray-500 hover:bg-gray-100 rounded-lg"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <p className="text-sm text-gray-600 mb-4">
          This replaces the partner login password. Every branch on this username uses it. The desk PIN stays the same. Tell the gym the new password. The old one stops working.
        </p>

        <div className="space-y-4">
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold text-gray-700">New password</span>
            <input
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="8 to 72 characters"
              className="w-full border border-gray-200 rounded-xl py-3 px-4 text-sm focus:outline-none focus:ring-2 focus:ring-black"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold text-gray-700">Confirm password</span>
            <input
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              className="w-full border border-gray-200 rounded-xl py-3 px-4 text-sm focus:outline-none focus:ring-2 focus:ring-black"
            />
          </label>
        </div>

        {error && <p className="text-sm font-medium text-red-600 mt-4">{error}</p>}
        {done && <p className="text-sm font-medium text-emerald-700 mt-4">{done}</p>}

        <div className="flex gap-2 mt-5">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-3 rounded-xl border border-gray-200 font-semibold text-gray-700"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || Boolean(done)}
            className="flex-1 py-3 rounded-xl bg-black text-white font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <KeyRound size={16} /> {saving ? "Saving..." : "Save password"}
          </button>
        </div>
      </div>
    </div>
  );
}
