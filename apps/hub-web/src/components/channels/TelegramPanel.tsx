/**
 * @task لوحة ربط قناة Telegram عبر TDLib/MTProto (معلّق التفعيل على رقم المالك وغرضه) (الحزمة 7)
 */
'use client';

import React, { useState } from 'react';
import { Lock, Send } from 'lucide-react';

export function TelegramPanel() {
  const [phone, setPhone] = useState('');
  const [purpose, setPurpose] = useState('');
  const [saved, setSaved] = useState('');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await fetch('/api/channels/accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        channel_kind: 'telegram',
        provider_key: 'tdlib_mtproto',
        display_name: phone || 'حساب تيليجرام',
        identifier: phone,
        settings_json: { purpose },
      }),
    });
    setSaved(r.ok ? 'تم تسجيل رقم وغرض تيليجرام بانتظار إكمال التحقق الثنائي' : 'تعذّر الحفظ');
  };

  return (
    <section dir="rtl" className="space-y-3 rounded-3xl bg-[var(--card-bg)] p-4 text-right shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-bold text-base">
          <Send className="h-5 w-5 text-[var(--accent)]" strokeWidth={1.75} />
          <span>ربط <bdi>Telegram</bdi> (<bdi>TDLib / MTProto</bdi>)</span>
        </h2>
        <span className="flex items-center gap-1 text-xs text-[var(--text-muted)]">
          <Lock className="h-3.5 w-3.5" /> معزول ومشفّر
        </span>
      </div>
      <form onSubmit={handleSave} className="grid gap-2.5 sm:grid-cols-2">
        <input dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+966500000000" required className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-left" />
        <input dir="rtl" value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="الغرض (مبيعات / دعم / حجوزات)" className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-right" />
        <button type="submit" className="rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)] sm:col-span-2">
          تجهيز جلسة تيليجرام
        </button>
      </form>
      {saved && <p className="text-xs text-[var(--accent)]">{saved}</p>}
    </section>
  );
}
