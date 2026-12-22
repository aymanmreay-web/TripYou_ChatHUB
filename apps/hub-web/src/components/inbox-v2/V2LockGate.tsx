/**
 * @task بوابة فك قفل المحادثة داخلها: رمز رقمي أو بصمة الجهاز
 * فوق عقود الأقفال الخادمية القائمة (منحة فك مؤقتة لكل موظف)؛
 * بلا هوية قفل تظهر حالة إعداد صريحة وطريقها من «ملفي».
 */
'use client';

import React, { useEffect, useState } from 'react';
import { Fingerprint, Lock } from 'lucide-react';
import type { V2ConvItem } from './types';
import { lockApi } from '../../lib/profile/lockSecurityClient';
import { notify } from '../overlay/notify';

export function V2LockGate({ conv, onUnlocked }: { conv: V2ConvItem; onUnlocked: () => void }) {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [fingerOk, setFingerOk] = useState(false);

  useEffect(() => {
    let alive = true;
    if (conv.lockHasFingerprint) {
      lockApi.fingerprintAvailable().then((ok) => { if (alive) setFingerOk(ok); }).catch(() => {});
    }
    return () => { alive = false; };
  }, [conv.lockHasFingerprint]);

  const unlockPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin || !conv.lineId || busy) return;
    setBusy(true);
    try {
      await lockApi.unlockWithPin(conv.chatJid, conv.lineId, pin);
      setPin('');
      notify({ kind: 'success', title: 'فُكّ قفل المحادثة مؤقتاً.' });
      onUnlocked();
    } catch (err: any) {
      notify({ kind: 'error', title: err?.message || 'تعذّر فك القفل بالرمز.' });
    } finally { setBusy(false); }
  };

  const unlockFinger = async () => {
    if (!conv.lineId || busy) return;
    setBusy(true);
    try {
      await lockApi.unlockWithFingerprint(conv.chatJid, conv.lineId);
      notify({ kind: 'success', title: 'فُكّ قفل المحادثة مؤقتاً.' });
      onUnlocked();
    } catch (err: any) {
      notify({ kind: 'error', title: err?.message || 'تعذّر فك القفل بالبصمة.' });
    } finally { setBusy(false); }
  };

  const noIdentity = !conv.lockPinSet && !conv.lockHasFingerprint;
  return (
    <div dir="rtl" className="grid flex-1 place-items-center p-6 text-center">
      <div className="w-full max-w-sm space-y-4 rounded-3xl border p-6 shadow-lg"
        style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)' }}>
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-full"
          style={{ background: 'var(--ds-accent-soft)', color: 'var(--ds-accent)' }}>
          <Lock className="h-6 w-6" strokeWidth={1.75} />
        </span>
        <div>
          <h3 className="text-base font-extrabold">محادثة مقفلة</h3>
          <p className="mt-1 text-xs" style={{ color: 'var(--ds-text-muted)' }}>{conv.title}</p>
        </div>
        {noIdentity ? (
          <p className="text-sm" style={{ color: 'var(--ds-text-muted)' }}>
            لا رمز ولا بصمة معيّنة لحسابك بعد. عيّن رمز القفل أو بصمة هذا الجهاز من «ملفي» ثم عد لفك القفل.
          </p>
        ) : (
          <>
            {conv.lockPinSet && (
              <form onSubmit={unlockPin} className="space-y-2">
                <input dir="ltr" type="password" inputMode="numeric" autoComplete="off" value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 12))}
                  placeholder="رمز القفل" aria-label="رمز القفل"
                  className="min-h-[48px] w-full rounded-2xl border px-4 text-center text-lg tracking-[0.4em]"
                  style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)' }} />
                <button type="submit" disabled={busy || !pin}
                  className="min-h-[48px] w-full rounded-2xl text-sm font-bold disabled:opacity-50"
                  style={{ background: 'var(--ds-accent)', color: 'var(--ds-on-accent)' }}>
                  فك القفل بالرمز
                </button>
              </form>
            )}
            {conv.lockHasFingerprint && (
              <button type="button" onClick={unlockFinger} disabled={busy || !fingerOk}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border text-sm font-bold disabled:opacity-50"
                style={{ borderColor: 'var(--ds-border)', color: 'var(--ds-text)' }}>
                <Fingerprint className="h-5 w-5" strokeWidth={1.75} style={{ color: 'var(--ds-accent)' }} />
                {fingerOk ? 'فك القفل بالبصمة' : 'البصمة غير متاحة على هذا الجهاز'}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
