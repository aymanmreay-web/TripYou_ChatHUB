/**
 * @task نافذة جدولة مكالمة واتساب أو اجتماع خارجي بتاريخ ووقت عربيين (الحزمة 12)
 */
'use client';

import React, { useState } from 'react';
import { Calendar, X } from 'lucide-react';
import { MEETING_PROVIDERS_LIST } from '../../lib/inbox/callMenuSpec';
import { notify } from '../overlay/notify';

interface Props {
  mode: 'schedule_whatsapp' | 'schedule_meeting';
  convTitle: string;
  onClose: () => void;
  onConfirm: (summaryText: string) => Promise<void>;
}

export function V2ScheduleCallModal({ mode, convTitle, onClose, onConfirm }: Props) {
  const [provider, setProvider] = useState('google_meet');
  const [title, setTitle] = useState(mode === 'schedule_whatsapp' ? `مكالمة واتساب — ${convTitle}` : `اجتماع — ${convTitle}`);
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [time, setTime] = useState('16:00');
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      // لا رابط مخترع أبداً: مكالمة واتساب المجدولة بطاقة موعد،
      // والاجتماع الخارجي رابطه من عقد المزودين وحده وخطؤه يظهر كما هو.
      let url = '';
      if (mode === 'schedule_meeting') {
        const r = await fetch('/api/meetings/instant-link', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ provider_key: provider, title }),
        });
        const j = await r.json().catch(() => ({}));
        if (!j.url) {
          notify({ kind: 'error', title: j.error || 'تعذّر إنشاء رابط الاجتماع المجدول.' });
          return;
        }
        url = j.url;
      }
      const label = mode === 'schedule_whatsapp' ? 'دعوة مكالمة واتساب مجدولة' : `دعوة اجتماع مجدول (${provider})`;
      await onConfirm(`${label}\nالعنوان: ${title}\nالموعد: ${date} الساعة ${time}${url ? `\nالرابط: ${url}` : ''}`);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 grid place-items-center p-4"
      style={{ background: 'color-mix(in srgb, var(--ds-bg) 78%, transparent)' }}
      onClick={onClose}
    >
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md space-y-3 rounded-2xl border p-4 text-right shadow-2xl"
        style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)' }}
      >
        <div className="flex items-center justify-between gap-2 border-b pb-2" style={{ borderColor: 'var(--ds-border)' }}>
          <h3 className="flex items-center gap-2 text-sm font-extrabold">
            <Calendar className="h-4 w-4" style={{ color: 'var(--ds-accent)' }} />
            <span>{mode === 'schedule_whatsapp' ? 'جدولة مكالمة واتساب' : 'جدولة اجتماع خارجي'}</span>
          </h3>
          <button type="button" onClick={onClose} aria-label="إغلاق" className="p-1" style={{ color: 'var(--ds-text-muted)' }}>
            <X className="h-4 w-4" />
          </button>
        </div>

        {mode === 'schedule_meeting' && (
          <select
            dir="rtl"
            value={provider}
            onChange={(e) => setProvider(e.target.value)}
            className="w-full rounded-xl border px-3 py-2 text-sm text-right"
            style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)' }}
          >
            {MEETING_PROVIDERS_LIST.map((p) => (
              <option key={p.key} value={p.key}>{p.label}</option>
            ))}
          </select>
        )}

        <input
          dir="rtl"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          className="w-full rounded-xl border px-3 py-2 text-sm text-right"
          style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)' }}
        />

        <div className="grid grid-cols-2 gap-2">
          <input
            dir="ltr"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
            className="rounded-xl border px-3 py-2 text-sm"
            style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)' }}
          />
          <input
            dir="ltr"
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            required
            className="rounded-xl border px-3 py-2 text-sm"
            style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)' }}
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full rounded-xl py-2 text-sm font-bold"
          style={{ background: 'var(--ds-accent)', color: 'var(--ds-on-accent)' }}
        >
          {saving ? 'جارٍ الإنشاء...' : 'إنشاء وإرسال الدعوة'}
        </button>
      </form>
    </div>
  );
}
