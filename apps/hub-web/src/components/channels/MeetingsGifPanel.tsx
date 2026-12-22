/**
 * @task إدارة مزوّدي الاجتماعات السبعة ومصدري الصور المتحركة Giphy و Tenor (الحزمة 7)
 */
'use client';

import React, { useEffect, useState } from 'react';
import { Image, Plus, RefreshCw, Trash2, Video } from 'lucide-react';

const MEETING_PROVIDERS = [
  { key: 'google_meet', label: 'Google Meet' },
  { key: 'microsoft_teams', label: 'Microsoft Teams' },
  { key: 'zoom', label: 'Zoom' },
  { key: 'livekit', label: 'LiveKit (ذاتي الاستضافة)' },
  { key: 'jitsi', label: 'Jitsi (ذاتي الاستضافة)' },
  { key: 'webex', label: 'Webex' },
  { key: 'goto', label: 'GoTo' },
];

const GIF_PROVIDERS = [
  { key: 'giphy', label: 'Giphy' },
  { key: 'tenor', label: 'Tenor' },
];

export function MeetingsGifPanel({ mode }: { mode: 'meeting' | 'gif' }) {
  const [rows, setRows] = useState<any[]>([]);
  const [providerKey, setProviderKey] = useState(mode === 'meeting' ? 'google_meet' : 'giphy');
  const [name, setName] = useState('');
  const [secret, setSecret] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const list = mode === 'meeting' ? MEETING_PROVIDERS : GIF_PROVIDERS;

  const load = async () => {
    const r = await fetch(`/api/channels/accounts?kind=${mode}`, { cache: 'no-store' });
    const j = await r.json().catch(() => ({}));
    setRows(Array.isArray(j.data) ? j.data : []);
  };
  useEffect(() => { load(); }, [mode]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg('');
    const label = list.find((x) => x.key === providerKey)?.label || providerKey;
    const r = await fetch('/api/channels/accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        channel_kind: mode,
        provider_key: providerKey,
        display_name: name || label,
        secret,
      }),
    });
    if (r.ok) {
      setName(''); setSecret('');
      setStatusMsg('تم الحفظ والتشفير بنجاح');
      load();
    } else {
      const j = await r.json().catch(() => ({}));
      setStatusMsg(j.error || 'تعذّر الحفظ');
    }
  };

  const test = async (id: string) => {
    const r = await fetch('/api/channels/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
    const j = await r.json().catch(() => ({}));
    setStatusMsg(j.detail || '');
    load();
  };

  const del = async (id: string) => {
    await fetch(`/api/channels/accounts?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    load();
  };

  return (
    <section dir="rtl" className="space-y-4 rounded-3xl bg-[var(--card-bg)] p-4 text-right shadow-sm">
      <h2 className="flex items-center gap-2 font-bold text-base">
        {mode === 'meeting' ? <Video className="h-5 w-5 text-[var(--accent)]" strokeWidth={1.75} /> : <Image className="h-5 w-5 text-[var(--accent)]" strokeWidth={1.75} />}
        <span>{mode === 'meeting' ? 'مزوّدو الاجتماعات الخارجية والذاتية' : 'مصادر الصور المتحركة (Giphy و Tenor)'}</span>
      </h2>

      <form onSubmit={save} className="grid gap-2.5 sm:grid-cols-2">
        <select dir="rtl" value={providerKey} onChange={(e) => setProviderKey(e.target.value)} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-right">
          {list.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
        </select>
        <input dir="rtl" value={name} onChange={(e) => setName(e.target.value)} placeholder="الاسم التعريفي" className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-right" />
        <input dir="ltr" type="password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="مفتاح API / بيانات OAuth المضيف" className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-left sm:col-span-2" />
        <button type="submit" className="flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)] sm:col-span-2">
          <Plus className="h-4 w-4" />
          <span>إضافة وتفعيل</span>
        </button>
      </form>

      {statusMsg && <p className="text-xs text-[var(--accent)]">{statusMsg}</p>}

      <div className="space-y-2">
        {rows.map((r) => (
          <div key={r.id} className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] p-3">
            <div>
              <div className="font-semibold text-sm">{r.display_name}</div>
              <div className="text-xs text-[var(--text-muted)]">
                <bdi dir="ltr">{r.provider_key}</bdi> • الحالة: {r.health_status} {r.masked_secret ? `• ${r.masked_secret}` : ''}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => test(r.id)} className="rounded-lg border border-[var(--border-subtle)] p-1.5" aria-label="اختبار"><RefreshCw className="h-4 w-4" /></button>
              <button type="button" onClick={() => del(r.id)} className="rounded-lg border border-[var(--border-subtle)] p-1.5 text-[var(--ds-danger)]" aria-label="حذف"><Trash2 className="h-4 w-4" /></button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
