/**
 * @task لوحة ربط وإدارة البريد الإلكتروني بأنواعه الثلاثة: شخصي ومشترك وحملات (الحزمة 7)
 */
'use client';

import React, { useEffect, useState } from 'react';
import { Lock, Mail, Plus, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';

interface AccountRow {
  id: string;
  channel_kind: string;
  provider_key: string;
  display_name: string;
  identifier?: string;
  masked_secret?: string;
  health_status: string;
}

const KIND_LABELS: Record<string, string> = {
  email_personal: 'صندوق شخصي (خاص بالموظف)',
  email_shared: 'صندوق مشترك للشركة',
  email_campaign: 'صندوق حملات (منفصل بنطاق فرعي)',
};

export function EmailChannelsPanel() {
  const [rows, setRows] = useState<AccountRow[]>([]);
  const [kind, setKind] = useState<'email_personal' | 'email_shared' | 'email_campaign'>('email_shared');
  const [provider, setProvider] = useState('smtp_imap');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [secret, setSecret] = useState('');
  const [msg, setMsg] = useState('');

  const load = async () => {
    const r = await fetch('/api/channels/accounts', { cache: 'no-store' });
    const j = await r.json().catch(() => ({}));
    const list = Array.isArray(j.data) ? j.data : [];
    setRows(list.filter((x: AccountRow) => x.channel_kind.startsWith('email_')));
  };
  useEffect(() => { load(); }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    const r = await fetch('/api/channels/accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        channel_kind: kind,
        provider_key: provider,
        display_name: name || email,
        identifier: email,
        secret,
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok) {
      setName(''); setEmail(''); setSecret('');
      setMsg('تم ربط صندوق البريد وتشفير بيانات الاعتماد بنجاح');
      load();
    } else {
      setMsg(j.error || 'تعذّر حفظ صندوق البريد');
    }
  };

  const testAcc = async (id: string) => {
    const r = await fetch('/api/channels/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
    const j = await r.json().catch(() => ({}));
    setMsg(j.detail || '');
    load();
  };

  const removeAcc = async (id: string) => {
    await fetch(`/api/channels/accounts?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    load();
  };

  return (
    <section dir="rtl" className="space-y-4 rounded-3xl bg-[var(--card-bg)] p-4 text-right shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-bold text-base">
          <Mail className="h-5 w-5 text-[var(--accent)]" strokeWidth={1.75} />
          <span>ربط البريد الإلكتروني محايد المزوّد</span>
        </h2>
        <span className="flex items-center gap-1 text-xs text-[var(--text-muted)]">
          <Lock className="h-3.5 w-3.5" /> اعتماديات مشفرة ومعزولة
        </span>
      </div>

      <form onSubmit={save} className="grid gap-2.5 sm:grid-cols-2">
        <select dir="rtl" value={kind} onChange={(e) => setKind(e.target.value as any)} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-right">
          <option value="email_personal">{KIND_LABELS.email_personal}</option>
          <option value="email_shared">{KIND_LABELS.email_shared}</option>
          <option value="email_campaign">{KIND_LABELS.email_campaign}</option>
        </select>
        <select dir="rtl" value={provider} onChange={(e) => setProvider(e.target.value)} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-right">
          <option value="smtp_imap">SMTP / IMAP قياسي</option>
          <option value="google_workspace">Google Workspace</option>
          <option value="microsoft_365">Microsoft 365</option>
          <option value="ses_resend">Amazon SES / Resend (للحملات)</option>
        </select>
        <input dir="rtl" value={name} onChange={(e) => setName(e.target.value)} placeholder="اسم الصندوق (مثل: المبيعات)" className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-right" />
        <input dir="ltr" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="sales@company.com" required className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-left" />
        <input dir="ltr" type="password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="كلمة مرور التطبيق / مفتاح API" className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-left sm:col-span-2" />
        <button type="submit" className="flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)] sm:col-span-2">
          <Plus className="h-4 w-4" />
          <span>حفظ وربط الصندوق</span>
        </button>
      </form>

      {msg && <p className="text-xs text-[var(--accent)]">{msg}</p>}

      <div className="space-y-2">
        {rows.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] p-3">
            <div>
              <div className="flex items-center gap-2 font-semibold text-sm">
                <span>{r.display_name}</span>
                {r.channel_kind === 'email_personal' && <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px]"><ShieldCheck className="h-3 w-3" /> شخصي</span>}
              </div>
              <div className="text-xs text-[var(--text-muted)]">
                {KIND_LABELS[r.channel_kind]} • <bdi dir="ltr">{r.identifier || r.provider_key}</bdi>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => testAcc(r.id)} className="rounded-lg border border-[var(--border-subtle)] p-1.5" aria-label="اختبار"><RefreshCw className="h-4 w-4" /></button>
              <button type="button" onClick={() => removeAcc(r.id)} className="rounded-lg border border-[var(--border-subtle)] p-1.5 text-[var(--ds-danger)]" aria-label="حذف"><Trash2 className="h-4 w-4" /></button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
