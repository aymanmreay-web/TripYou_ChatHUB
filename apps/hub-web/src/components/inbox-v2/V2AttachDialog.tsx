/**
 * @task نافذة إرفاق استطلاع أو جهة اتصال أو موقع فوق عقودها الخادمية
 * الموقع من موقع الجهاز بإذن المتصفح، ولا إرسال بلا تأكيد صريح هنا.
 */
'use client';

import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { V2ConvItem } from './types';
import type { AttachKind } from './V2Composer';
import { createPollApi, sendRichApi } from '../../lib/inbox-v2/actions';
import { notify } from '../overlay/notify';

export function V2AttachDialog({ kind, conv, line, onClose, onSent }: {
  kind: Extract<AttachKind, 'contact' | 'poll' | 'location'>;
  conv: V2ConvItem;
  line: string;
  onClose: () => void;
  onSent: () => void;
}) {
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState('نعم\nلا');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const title = kind === 'poll' ? 'استطلاع رأي' : kind === 'contact' ? 'إرسال جهة اتصال' : 'مشاركة موقعي';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    let ok = false;
    let error = '';
    if (kind === 'poll') {
      const opts = options.split('\n').map((o) => o.trim()).filter(Boolean);
      if (opts.length < 2) { setBusy(false); notify({ kind: 'error', title: 'الاستطلاع يحتاج خيارين على الأقل.' }); return; }
      const r = await createPollApi(conv, line, question.trim(), opts);
      ok = r.ok; error = r.json?.error || '';
    } else if (kind === 'contact') {
      const r = await sendRichApi(conv, line, { kind: 'contact', fullName: fullName.trim(), phoneNumber: phone.trim() });
      ok = r.ok; error = r.json?.error || '';
    } else {
      const pos = await new Promise<GeolocationPosition | null>((resolve) => {
        if (!navigator.geolocation) { resolve(null); return; }
        navigator.geolocation.getCurrentPosition(resolve, () => resolve(null), { timeout: 10000 });
      });
      if (!pos) { setBusy(false); notify({ kind: 'error', title: 'تعذّر الحصول على موقع الجهاز — تحقق من إذن الموقع.' }); return; }
      const r = await sendRichApi(conv, line, {
        kind: 'location', latitude: pos.coords.latitude, longitude: pos.coords.longitude, name: 'موقعي',
      });
      ok = r.ok; error = r.json?.error || '';
    }
    setBusy(false);
    if (ok) { notify({ kind: 'success', title: 'أُرسل.' }); onSent(); onClose(); }
    else notify({ kind: 'error', title: error || 'تعذّر الإرسال.' });
  };

  const field = 'min-h-[48px] w-full rounded-2xl border px-4 text-sm';
  const style = { background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)' };
  return (
    <div dir="rtl" className="fixed inset-0 z-50 grid place-items-center p-4"
      style={{ background: 'color-mix(in srgb, var(--ds-bg) 78%, transparent)' }} onClick={onClose} role="presentation">
      <form onSubmit={submit} onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md space-y-3 rounded-3xl border p-5 shadow-2xl"
        style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)' }}>
        <div className="flex items-center justify-between">
          <h3 className="text-base font-extrabold">{title}</h3>
          <button type="button" onClick={onClose} aria-label="إغلاق" className="grid h-9 w-9 place-items-center rounded-lg border"
            style={{ borderColor: 'var(--ds-border)' }}><X className="h-4 w-4" strokeWidth={1.75} /></button>
        </div>
        {kind === 'poll' && (
          <>
            <input dir="rtl" required value={question} onChange={(e) => setQuestion(e.target.value)}
              placeholder="سؤال الاستطلاع" className={`${field} text-right`} style={style} />
            <textarea dir="rtl" required value={options} onChange={(e) => setOptions(e.target.value)} rows={4}
              placeholder={'خيار في كل سطر'} className="w-full rounded-2xl border px-4 py-3 text-right text-sm" style={style} />
          </>
        )}
        {kind === 'contact' && (
          <>
            <input dir="rtl" required value={fullName} onChange={(e) => setFullName(e.target.value)}
              placeholder="اسم جهة الاتصال" className={`${field} text-right`} style={style} />
            <input dir="ltr" required value={phone} onChange={(e) => setPhone(e.target.value)}
              placeholder="+9639xxxxxxxx" className={`${field} text-left tabular-nums`} style={style} />
          </>
        )}
        {kind === 'location' && (
          <p className="text-sm" style={{ color: 'var(--ds-text-muted)' }}>
            سيُطلب إذن موقع الجهاز ثم يُرسل موقعك الحالي إلى هذه المحادثة.
          </p>
        )}
        <button type="submit" disabled={busy}
          className="min-h-[48px] w-full rounded-2xl text-sm font-bold disabled:opacity-50"
          style={{ background: 'var(--ds-accent)', color: 'var(--ds-on-accent)' }}>
          {busy ? 'جارٍ الإرسال...' : 'إرسال'}
        </button>
      </form>
    </div>
  );
}
