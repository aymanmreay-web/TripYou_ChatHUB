/**
 * @task محادثة جديدة من القائمة: رقم وخط مؤهل واسم اختياري
 * فوق عقد البدء الخادمي (فحص واتساب وصلاحية chat.start وتصريح الخط)؛
 * لا محادثة مختلقة لرقم غير مسجل، ورد الخادم يظهر كما هو.
 */
'use client';

import React, { useState } from 'react';
import { MessageSquarePlus, X } from 'lucide-react';
import type { V2LineOption } from './types';
import { startConversationApi } from '../../lib/inbox-v2/actions';
import { notify } from '../overlay/notify';

export function V2NewChatDialog({ lines, onClose, onStarted }: {
  lines: V2LineOption[];
  onClose: () => void;
  onStarted: (chatJid: string) => void;
}) {
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [line, setLine] = useState(lines[0]?.instanceName || '');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!line) { notify({ kind: 'error', title: 'اختر خط الإرسال أولاً.' }); return; }
    setBusy(true);
    const { ok, json } = await startConversationApi(phone.trim(), line, name.trim() || undefined);
    setBusy(false);
    if (ok && json?.conversation?.chat_jid) {
      notify({ kind: 'success', title: json.existed ? 'المحادثة موجودة، فُتحت لك.' : 'بدأت المحادثة.' });
      onStarted(String(json.conversation.chat_jid));
      onClose();
    } else {
      notify({ kind: 'error', title: json?.error || 'تعذّر بدء المحادثة.' });
    }
  };

  const field = 'min-h-[48px] w-full rounded-2xl border px-4 text-sm';
  const fieldStyle = { background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)' };
  return (
    <div dir="rtl" className="fixed inset-0 z-50 grid place-items-center p-4"
      style={{ background: 'color-mix(in srgb, var(--ds-bg) 78%, transparent)' }} onClick={onClose} role="presentation">
      <form onSubmit={submit} onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md space-y-3 rounded-3xl border p-5 shadow-2xl"
        style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)' }}>
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-base font-extrabold">
            <MessageSquarePlus className="h-5 w-5" strokeWidth={1.75} style={{ color: 'var(--ds-accent)' }} />
            محادثة جديدة
          </h3>
          <button type="button" onClick={onClose} aria-label="إغلاق" className="grid h-9 w-9 place-items-center rounded-lg border"
            style={{ borderColor: 'var(--ds-border)' }}>
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
        <label className="block text-xs font-extrabold">رقم الهاتف بالمفتاح الدولي
          <input dir="ltr" required value={phone} onChange={(e) => setPhone(e.target.value)}
            placeholder="+9639xxxxxxxx" className={`${field} mt-1 text-left tabular-nums`} style={fieldStyle} />
        </label>
        <label className="block text-xs font-extrabold">الاسم (اختياري)
          <input dir="rtl" value={name} onChange={(e) => setName(e.target.value)}
            placeholder="اسم جهة الاتصال" className={`${field} mt-1 text-right`} style={fieldStyle} />
        </label>
        <label className="block text-xs font-extrabold">خط الإرسال
          <select dir="rtl" required value={line} onChange={(e) => setLine(e.target.value)}
            className={`${field} mt-1 text-right`} style={fieldStyle}>
            {lines.length === 0 && <option value="">لا خط متصل مؤهل</option>}
            {lines.map((l) => <option key={l.instanceName} value={l.instanceName}>{l.title}</option>)}
          </select>
        </label>
        <button type="submit" disabled={busy || !phone.trim() || !line}
          className="min-h-[48px] w-full rounded-2xl text-sm font-bold disabled:opacity-50"
          style={{ background: 'var(--ds-accent)', color: 'var(--ds-on-accent)' }}>
          {busy ? 'جارٍ فحص الرقم...' : 'بدء المحادثة'}
        </button>
      </form>
    </div>
  );
}
