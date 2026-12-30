'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, Save, Sliders } from 'lucide-react';
import { showAppToast } from '@/components/ui/toast-confirm-provider';

export default function AdminStoreSettingsPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [form, setForm] = useState({
    announcement_text: '',
    free_shipping_threshold: 999,
    shipping_charge: 99,
    cod_enabled: true,
    support_whatsapp: '918797186001',
    show_discount_badge: true,
  });

  useEffect(() => {
    fetch('/api/admin/settings', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (d?.settings) setForm(d.settings);
      })
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save settings');
      setSaved(true);
      showAppToast('Storefront settings saved!');
      setTimeout(() => setSaved(false), 2000);
    } catch (err: any) {
      showAppToast(err?.message || 'Error saving settings');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-[#F0F7F2] text-[#14532D] border border-[#CFE0D5] flex items-center justify-center">
          <Sliders className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            Storefront Settings
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Control top announcement bar, shipping rules, COD, and support number directly from Admin.
          </p>
        </div>
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-[#DCE7E0] p-10 text-center text-xs text-slate-500">
          Loading store settings...
        </div>
      ) : (
        <form
          onSubmit={handleSave}
          className="bg-white rounded-2xl border border-[#DCE7E0] p-5 sm:p-6 shadow-sm space-y-5"
        >
          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1.5">
              Top Announcement Bar Text
            </label>
            <input
              type="text"
              value={form.announcement_text}
              onChange={(e) => setForm((p) => ({ ...p, announcement_text: e.target.value }))}
              placeholder="FREE EXPRESS SHIPPING OVER ₹999 • CASH ON DELIVERY AVAILABLE"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-[#14532D]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1.5">
                Free Shipping Threshold (₹)
              </label>
              <input
                type="number"
                min={0}
                value={form.free_shipping_threshold}
                onChange={(e) =>
                  setForm((p) => ({ ...p, free_shipping_threshold: Number(e.target.value) }))
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-mono focus:outline-none focus:border-[#14532D]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1.5">
                Standard Shipping Charge (₹)
              </label>
              <input
                type="number"
                min={0}
                value={form.shipping_charge}
                onChange={(e) =>
                  setForm((p) => ({ ...p, shipping_charge: Number(e.target.value) }))
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-mono focus:outline-none focus:border-[#14532D]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1.5">
              Store Support WhatsApp Number (with 91)
            </label>
            <input
              type="text"
              value={form.support_whatsapp}
              onChange={(e) => setForm((p) => ({ ...p, support_whatsapp: e.target.value }))}
              placeholder="918797186001"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-mono focus:outline-none focus:border-[#14532D]"
            />
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-100">
            <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80 cursor-pointer">
              <div>
                <p className="text-xs font-bold text-slate-900">Enable Cash on Delivery (COD)</p>
                <p className="text-[11px] text-slate-500">Allow customers to choose COD at checkout</p>
              </div>
              <input
                type="checkbox"
                checked={form.cod_enabled}
                onChange={(e) => setForm((p) => ({ ...p, cod_enabled: e.target.checked }))}
                className="w-4 h-4 rounded text-[#14532D]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80 cursor-pointer">
              <div>
                <p className="text-xs font-bold text-slate-900">Show % OFF Discount Badge</p>
                <p className="text-[11px] text-slate-500">
                  Show calculated discount pill on product cards when MRP is higher than price
                </p>
              </div>
              <input
                type="checkbox"
                checked={form.show_discount_badge}
                onChange={(e) => setForm((p) => ({ ...p, show_discount_badge: e.target.checked }))}
                className="w-4 h-4 rounded text-[#14532D]"
              />
            </label>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#14532D] hover:bg-[#0F3F22] text-white text-xs font-bold transition disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : saved ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>{saved ? 'Saved!' : 'Save Settings'}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
