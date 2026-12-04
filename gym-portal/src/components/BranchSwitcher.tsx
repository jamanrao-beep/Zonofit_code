"use client";

export interface BranchItem {
  id: string;
  name: string;
}

export const ACTIVE_BRANCH_STORAGE_KEY = "zonofit_active_branch";

export function readSavedBranch(): string {
  if (typeof window === "undefined") return "all";
  return localStorage.getItem(ACTIVE_BRANCH_STORAGE_KEY) || "all";
}

export function saveActiveBranch(branchId: string): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(ACTIVE_BRANCH_STORAGE_KEY, branchId);
}

export default function BranchSwitcher({
  branches,
  selectedBranchId,
  onSelect,
}: {
  branches: BranchItem[];
  selectedBranchId: string;
  onSelect: (branchId: string) => void;
}) {
  if (!Array.isArray(branches) || branches.length <= 1) return null;

  return (
    <div className="flex flex-wrap items-center gap-2 bg-white border border-gray-100 rounded-2xl p-2 shadow-xs">
      <button
        type="button"
        onClick={() => onSelect("all")}
        className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
          selectedBranchId === "all"
            ? "bg-black text-white"
            : "bg-gray-50 text-gray-600 hover:bg-gray-100"
        }`}
      >
        All Branches ({branches.length})
      </button>
      {branches.map((branch) => {
        const active = selectedBranchId === branch.id;
        return (
          <button
            key={branch.id}
            type="button"
            onClick={() => onSelect(branch.id)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              active
                ? "bg-emerald-700 text-white"
                : "bg-gray-50 text-gray-600 hover:bg-gray-100"
            }`}
          >
            {branch.name}
          </button>
        );
      })}
    </div>
  );
}
