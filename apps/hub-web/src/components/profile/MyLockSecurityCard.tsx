'use client';

/**
 * بطاقة «قفل المحادثات والبصمة» في «ملفي» (LOCK-DB، Q-029):
 * هوية فكّ القفل الشخصية للموظف — رمز قفل واحد (يُخزَّن مشفّراً على
 * الخادم فقط) وأجهزة البصمة المسجّلة (مفاتيح عمومية فقط؛ البصمة لا
 * تغادر الجهاز). تسجيل/إزالة جهاز يتطلب إثباتاً متصاعداً خادمياً:
 * الرمز إن وُجد، وإلا بصمة جهاز مسجّل. الألوان من متغيرات الثيم فقط.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Fingerprint, KeyRound, Lock, ShieldCheck, Smartphone, Trash2 } from 'lucide-react';
import { Button } from '../ui';
import { notify } from '../overlay/notify';
import { useOverlay } from '../overlay/OverlayProvider';
import {
  lockApi,
  type LockCredential,
  type LockSnapshot,
} from '../../lib/profile/lockSecurityClient';

const inputCls =
  'min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--bg-main)] px-3 py-2 text-sm text-[var(--text-main)]';
const pinInputCls = `${inputCls} text-center font-mono tracking-[0.5em]`;

type PendingProof = { kind: 'register' } | { kind: 'remove'; rowId: string } | null;

export function MyLockSecurityCard() {
  const { ask } = useOverlay();
  const [snapshot, setSnapshot] = useState<LockSnapshot | null>(null);
  const [fpAvailable, setFpAvailable] = useState(false);
  const [busy, setBusy] = useState(false);

  // حقول الرمز
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');

  // حقول البصمة
  const [deviceLabel, setDeviceLabel] = useState('');
  const [pendingProof, setPendingProof] = useState<PendingProof>(null);
  const [proofPin, setProofPin] = useState('');

  const load = useCallback(async () => {
    try {
      setSnapshot(await lockApi.snapshot());
    } catch {
      setSnapshot(null);
    }
  }, []);

  useEffect(() => {
    load();
    lockApi.fingerprintAvailable().then(setFpAvailable).catch(() => setFpAvailable(false));
  }, [load]);

  if (!snapshot) return null;

  const hasIdentity = snapshot.pin_set || snapshot.credentials.length > 0;

  const savePin = async () => {
    if (!/^\d{4,6}$/.test(newPin)) {
      notify({ kind: 'error', title: 'يجب أن يتكوّن الرمز من 4 إلى 6 أرقام' });
      return;
    }
    if (newPin !== confirmPin) {
      notify({ kind: 'error', title: 'تأكيد الرمز لا يطابق الرمز الجديد' });
      return;
    }
    if (snapshot.pin_set && !currentPin) {
      notify({ kind: 'error', title: 'أدخل رمزك الحالي أولاً لتغييره' });
      return;
    }
    setBusy(true);
    try {
      await lockApi.setPin(newPin, snapshot.pin_set ? currentPin : undefined);
      notify({
        kind: 'success',
        title: snapshot.pin_set ? 'تم تغيير رمز القفل' : 'تم تعيين رمز القفل',
      });
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      await load();
    } catch (e: any) {
      notify({ kind: 'error', title: e?.message || 'تعذّر حفظ رمز القفل' });
    } finally {
      setBusy(false);
    }
  };

  /** تنفيذ إجراء إدارة بعد الإثبات المناسب لحالة الهوية الحالية */
  const withProof = async (action: PendingProof): Promise<{ pin?: string; stepup_token?: string } | null> => {
    if (!action) return null;
    if (!hasIdentity) return {};
    if (snapshot.pin_set) {
      // يُطلب الرمز عبر حقل الإثبات الظاهر في البطاقة
      setPendingProof(action);
      return null;
    }
    // لا رمز لكن توجد بصمة: تصعيد بالبصمة مباشرة
    try {
      const token = await lockApi.stepUpWithFingerprint();
      return { stepup_token: token };
    } catch (e: any) {
      notify({ kind: 'error', title: e?.message || 'تعذّر التحقق بالبصمة' });
      return null;
    }
  };

  const runRegister = async (proof?: { pin?: string; stepup_token?: string }) => {
    setBusy(true);
    try {
      await lockApi.registerFingerprint(deviceLabel.trim(), proof || {});
      notify({ kind: 'success', title: 'تم تسجيل بصمة هذا الجهاز' });
      setDeviceLabel('');
      setPendingProof(null);
      setProofPin('');
      await load();
    } catch (e: any) {
      notify({ kind: 'error', title: e?.message || 'تعذّر تسجيل البصمة' });
    } finally {
      setBusy(false);
    }
  };

  const runRemove = async (rowId: string, proof?: { pin?: string; stepup_token?: string }) => {
    setBusy(true);
    try {
      await lockApi.removeFingerprint(rowId, proof || {});
      notify({ kind: 'success', title: 'تمت إزالة الجهاز' });
      setPendingProof(null);
      setProofPin('');
      await load();
    } catch (e: any) {
      notify({ kind: 'error', title: e?.message || 'تعذّرت إزالة الجهاز' });
    } finally {
      setBusy(false);
    }
  };

  const startRegister = async () => {
    const proof = await withProof({ kind: 'register' });
    if (proof) await runRegister(proof);
  };

  const startRemove = async (cred: LockCredential) => {
    const res = await ask({
      title: 'إزالة جهاز البصمة',
      body: `ستُزال بصمة «${cred.device_label || 'جهاز بلا اسم'}» من حسابك ولن تتمكن من فكّ القفل بها بعد الآن.`,
      confirmLabel: 'إزالة الجهاز',
      danger: true,
    });
    if (!res.confirmed) return;
    const proof = await withProof({ kind: 'remove', rowId: cred.id });
    if (proof) await runRemove(cred.id, proof);
  };

  const confirmProofPin = async () => {
    if (!pendingProof || !proofPin) return;
    if (pendingProof.kind === 'register') await runRegister({ pin: proofPin });
    else await runRemove(pendingProof.rowId, { pin: proofPin });
  };

  const fmtDate = (iso: string | null) =>
    iso ? new Date(iso).toLocaleDateString('ar-SY-u-nu-latn', { year: 'numeric', month: 'short', day: 'numeric' }) : '—';

  return (
    <section
      aria-label="قفل المحادثات والبصمة"
      className="rounded-3xl bg-[var(--card-bg)] p-4 shadow-sm space-y-5"
    >
      <h2 className="flex items-center gap-2 text-base font-bold text-[var(--text-main)]">
        <Lock className="h-5 w-5 text-[var(--accent)]" aria-hidden />
        قفل المحادثات والبصمة
      </h2>
      <p className="text-xs leading-relaxed text-[var(--text-muted)]">
        قفلُك شخصي: المحادثة التي تقفلها تُحجب عنك وحدك على كل أجهزتك حتى تفكّها برمزك أو
        ببصمتك. لديك الآن {snapshot.locks.length} محادثة مقفلة. بصمتك لا تغادر جهازك أبداً —
        الخادم يحفظ مفتاحاً عمومياً للتحقق فقط.
      </p>

      {/* ─── رمز القفل ─── */}
      <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-surface)] p-4">
        <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--text-main)]">
          <KeyRound className="h-4 w-4 text-[var(--accent)]" aria-hidden />
          {snapshot.pin_set ? 'تغيير رمز القفل' : 'تعيين رمز قفل'}
        </h3>
        {snapshot.pin_set && (
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            value={currentPin}
            onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, ''))}
            placeholder="الرمز الحالي"
            aria-label="الرمز الحالي"
            className={pinInputCls}
          />
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            value={newPin}
            onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
            placeholder="رمز جديد (4–6 أرقام)"
            aria-label="رمز قفل جديد"
            className={pinInputCls}
          />
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            value={confirmPin}
            onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
            placeholder="تأكيد الرمز الجديد"
            aria-label="تأكيد رمز القفل الجديد"
            className={pinInputCls}
          />
        </div>
        <Button variant="primary" onClick={savePin} disabled={busy} className="min-h-[44px] px-5 text-xs font-bold">
          {snapshot.pin_set ? 'حفظ الرمز الجديد' : 'تعيين الرمز'}
        </Button>
      </div>

      {/* ─── البصمة ─── */}
      <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-surface)] p-4">
        <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--text-main)]">
          <Fingerprint className="h-4 w-4 text-[var(--accent)]" aria-hidden />
          أجهزة البصمة المسجّلة
        </h3>

        {snapshot.credentials.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">لا توجد أجهزة مسجّلة بعد.</p>
        ) : (
          <ul className="space-y-2">
            {snapshot.credentials.map((cred) => (
              <li
                key={cred.id}
                className="flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] px-3 py-2"
              >
                <Smartphone className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden />
                <div className="min-w-0 flex-1 text-xs">
                  <b className="block truncate text-[var(--text-main)]">
                    {cred.device_label || 'جهاز بلا اسم'}
                  </b>
                  <span className="text-[var(--text-muted)]">
                    سُجّل {fmtDate(cred.created_at)} · آخر استخدام {fmtDate(cred.last_used_at)}
                  </span>
                </div>
                <Button
                  variant="ghost"
                  onClick={() => startRemove(cred)}
                  disabled={busy}
                  className="min-h-[44px] px-3 text-xs text-rose-400"
                  aria-label={`إزالة ${cred.device_label || 'الجهاز'}`}
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                  إزالة
                </Button>
              </li>
            ))}
          </ul>
        )}

        {fpAvailable ? (
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              value={deviceLabel}
              onChange={(e) => setDeviceLabel(e.target.value)}
              placeholder="اسم هذا الجهاز (مثال: هاتفي الشخصي)"
              aria-label="اسم الجهاز"
              className={inputCls}
            />
            <Button
              variant="secondary"
              onClick={startRegister}
              disabled={busy}
              className="min-h-[44px] shrink-0 px-4 text-xs font-bold"
            >
              <Fingerprint className="h-4 w-4" aria-hidden />
              تسجيل بصمة هذا الجهاز
            </Button>
          </div>
        ) : (
          <p className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
            <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden />
            هذا الجهاز أو المتصفح لا يدعم بصمة المنصّة — يبقى رمز القفل متاحاً دائماً.
          </p>
        )}

        {/* إثبات بالرمز لإجراء إدارة معلّق */}
        {pendingProof && (
          <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--bg-main)] p-3">
            <p className="text-xs text-[var(--text-main)]">
              أكّد برمز القفل لإتمام {pendingProof.kind === 'register' ? 'تسجيل الجهاز' : 'إزالة الجهاز'}:
            </p>
            <div className="flex gap-2">
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={proofPin}
                onChange={(e) => setProofPin(e.target.value.replace(/\D/g, ''))}
                placeholder="رمز القفل"
                aria-label="رمز القفل للتأكيد"
                className={pinInputCls}
                autoFocus
              />
              <Button variant="primary" onClick={confirmProofPin} disabled={busy || !proofPin} className="min-h-[44px] shrink-0 px-4 text-xs font-bold">
                تأكيد
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setPendingProof(null);
                  setProofPin('');
                }}
                className="min-h-[44px] shrink-0 px-3 text-xs"
              >
                إلغاء
              </Button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
