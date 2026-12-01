"use client";

import { useEffect, useState } from "react";
import { Tag, Plus, Trash2, Power } from "lucide-react";

export default function AdminMarketingPage() {
  const [coupons, setCoupons] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // New Coupon Form State
  const [showForm, setShowForm] = useState(false);
  const [newCoupon, setNewCoupon] = useState({
    code: "",
    discountType: "PERCENTAGE",
    discountValue: 10,
    usageLimit: ""
  });

  const fetchCoupons = async () => {
    try {
      const token = localStorage.getItem("zonofit_portal_token");
      const res = await fetch("/api/admin/marketing/coupons", {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      setCoupons(data.coupons || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCoupons();
  }, []);

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const token = localStorage.getItem("zonofit_portal_token");
      await fetch("/api/admin/marketing/coupons", {
        method: "POST",
        headers: { 
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(newCoupon)
      });
      alert("Coupon created!");
      setShowForm(false);
      fetchCoupons();
    } catch (err) {
      console.error(err);
      alert("Failed to create coupon.");
    }
  };

  const handleDeleteCoupon = async (id: string) => {
    if (!confirm("Are you sure you want to delete this coupon?")) return;
    try {
      const token = localStorage.getItem("zonofit_portal_token");
      await fetch(`/api/admin/marketing/coupons/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` }
      });
      fetchCoupons();
    } catch (err) {
      console.error(err);
      alert("Failed to delete coupon.");
    }
  };

  const handleToggleCoupon = async (id: string, currentStatus: boolean) => {
    if (!confirm(`Are you sure you want to ${currentStatus ? "disable" : "enable"} this coupon?`)) return;
    try {
      const token = localStorage.getItem("zonofit_portal_token");
      await fetch(`/api/admin/marketing/coupons/${id}`, {
        method: "PUT",
        headers: { 
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ isActive: !currentStatus })
      });
      fetchCoupons();
    } catch (err) {
      console.error(err);
      alert("Failed to update coupon.");
    }
  };

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-8">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-black mb-2">Marketing & Coupons</h1>
          <p className="text-gray-600">Create promotional codes and manage platform-wide discounts.</p>
        </div>
        <button 
          onClick={() => setShowForm(!showForm)}
          className="bg-black hover:bg-gray-800 text-white px-5 py-2.5 rounded-xl font-bold flex items-center gap-2 transition-colors shadow-md"
        >
          <Plus size={18} /> New Coupon
        </button>
      </div>

      {showForm && (
        <div className="bg-white p-6 rounded-3xl border border-gray-200 shadow-lg mb-8">
          <h2 className="text-lg font-bold text-black mb-4">Create New Promo Code</h2>
          <form onSubmit={handleCreateCoupon} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-2">Coupon Code</label>
              <input 
                type="text" 
                required
                placeholder="e.g. SUMMER50"
                value={newCoupon.code}
                onChange={e => setNewCoupon({...newCoupon, code: e.target.value.toUpperCase()})}
                className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-black uppercase"
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-2">Discount Type</label>
              <select 
                value={newCoupon.discountType}
                onChange={e => setNewCoupon({...newCoupon, discountType: e.target.value})}
                className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-black"
              >
                <option value="PERCENTAGE">Percentage (%)</option>
                <option value="RUPEES">Fixed Amount (Rupees)</option>
                <option value="CREDITS">Fixed Amount (Credits)</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-2">Discount Value</label>
              <input 
                type="number" 
                required
                min={1}
                value={newCoupon.discountValue}
                onChange={e => setNewCoupon({...newCoupon, discountValue: parseInt(e.target.value)})}
                className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-black"
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-2">Usage Limit (Optional)</label>
              <input 
                type="number" 
                placeholder="e.g. 100"
                value={newCoupon.usageLimit}
                onChange={e => setNewCoupon({...newCoupon, usageLimit: e.target.value})}
                className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-black"
              />
            </div>
            <div className="md:col-span-2 flex justify-end gap-2 mt-4">
              <button type="button" onClick={() => setShowForm(false)} className="px-6 py-3 rounded-xl font-bold text-gray-600 hover:bg-gray-100 transition-colors">
                Cancel
              </button>
              <button type="submit" className="px-6 py-3 rounded-xl font-bold text-white bg-emerald-600 hover:bg-emerald-700 transition-colors shadow-md">
                Publish Coupon
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="bg-white p-6 rounded-3xl border border-gray-100 shadow-sm">
        {loading ? (
          <div className="text-center py-12 text-gray-500">Loading Coupons...</div>
        ) : (
          <>
            <div className="md:hidden space-y-3">
              {coupons.map((c) => (
                <div key={c.id} className="rounded-2xl border border-gray-100 bg-gray-50/70 p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Tag size={15} className="text-emerald-600 shrink-0" />
                      <span className="font-black text-black truncate">{c.code}</span>
                    </div>
                    {c.isActive ? (
                      <span className="px-2.5 py-0.5 bg-emerald-50 text-emerald-700 rounded-lg text-xs font-bold shrink-0">ACTIVE</span>
                    ) : (
                      <span className="px-2.5 py-0.5 bg-gray-100 text-gray-600 rounded-lg text-xs font-bold shrink-0">DISABLED</span>
                    )}
                  </div>
                  <div className="flex items-center justify-between text-xs text-gray-600">
                    <span className="font-bold text-gray-800">
                      {c.discountType === "PERCENTAGE" ? `${c.discountValue}% OFF` : (c.discountType === "RUPEES" ? `₹${c.discountValue} OFF` : `${c.discountValue} Credits OFF`)}
                    </span>
                    <span>{c.usageCount} {c.usageLimit ? `/ ${c.usageLimit}` : "uses"}</span>
                  </div>
                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      onClick={() => handleToggleCoupon(c.id, c.isActive)}
                      className="p-2 bg-white border border-gray-200 rounded-lg"
                      title={c.isActive ? "Disable" : "Enable"}
                    >
                      <Power size={16} className={c.isActive ? "text-emerald-600" : "text-gray-400"} />
                    </button>
                    <button
                      onClick={() => handleDeleteCoupon(c.id)}
                      className="p-2 text-red-600 bg-red-50 rounded-lg"
                      title="Delete"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              ))}
              {coupons.length === 0 && (
                <div className="py-10 text-center text-gray-500 text-sm font-medium">No coupons active.</div>
              )}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[640px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-gray-100 text-xs text-gray-500 uppercase tracking-wider">
                    <th className="pb-4 pr-4 font-bold whitespace-nowrap">Code</th>
                    <th className="pb-4 px-3 font-bold whitespace-nowrap">Discount</th>
                    <th className="pb-4 px-3 font-bold whitespace-nowrap">Usage</th>
                    <th className="pb-4 px-3 font-bold whitespace-nowrap">Status</th>
                    <th className="pb-4 pl-3 font-bold text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {coupons.map((c) => (
                    <tr key={c.id} className="hover:bg-gray-50 transition-colors">
                      <td className="py-4 pr-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <Tag size={16} className="text-emerald-600" />
                          <span className="font-black text-black">{c.code}</span>
                        </div>
                      </td>
                      <td className="py-4 px-3 font-bold text-gray-700 whitespace-nowrap">
                        {c.discountType === "PERCENTAGE" ? `${c.discountValue}% OFF` : (c.discountType === "RUPEES" ? `₹${c.discountValue} OFF` : `${c.discountValue} Credits OFF`)}
                      </td>
                      <td className="py-4 px-3 whitespace-nowrap">
                        <span className="text-sm font-medium text-black">
                          {c.usageCount} {c.usageLimit ? `/ ${c.usageLimit}` : 'uses'}
                        </span>
                      </td>
                      <td className="py-4 px-3 whitespace-nowrap">
                        {c.isActive ? (
                          <span className="px-3 py-1 bg-emerald-50 text-emerald-700 rounded-lg text-xs font-bold">ACTIVE</span>
                        ) : (
                          <span className="px-3 py-1 bg-gray-100 text-gray-600 rounded-lg text-xs font-bold">DISABLED</span>
                        )}
                      </td>
                      <td className="py-4 pl-3 text-right whitespace-nowrap">
                        <div className="flex justify-end gap-2">
                          <button 
                            onClick={() => handleToggleCoupon(c.id, c.isActive)}
                            className="p-2 text-gray-400 hover:text-black hover:bg-gray-100 rounded-lg transition-colors"
                            title={c.isActive ? "Disable" : "Enable"}
                          >
                            <Power size={18} className={c.isActive ? "text-emerald-600" : "text-gray-400"} />
                          </button>
                          <button 
                            onClick={() => handleDeleteCoupon(c.id)}
                            className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                            title="Delete"
                          >
                            <Trash2 size={18} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {coupons.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-gray-500 font-medium">No coupons active.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
