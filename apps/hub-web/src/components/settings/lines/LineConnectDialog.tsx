'use client';
/**
 * @task نافذة ربط خط واتس جديد فور إنشائه (طارئ 2026-12-22): رمز QR
 * ورمز إقران من مسار connect القائم، تجديد دوري للرمز، ومتابعة دورية
 * لحالة الاتصال من قائمة الجلسات حتى يتصل الخط أو تنتهي مهلة معلنة
 * (5 دقائق). نافذة موحدة من نظام التصميم، أيقونات Lucide وحدها،
 * أرقام غربية معزولة بـ bdi، وأخطاء صادقة دون ادعاء نجاح.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2, QrCode, RefreshCw, WifiOff } from 'lucide-react';
import { Dialog } from '../../../design-system/windows';
import { Button } from '../../../design-system/shared';
import { apiFetch } from '../../../lib/apiFetch';
import { notify } from '../../overlay/notify';

const TIMEOUT_S = 300;
const STATUS_POLL_MS = 3000;
const QR_REFRESH_MS = 25000;

export interface ConnectTarget {
  instanceName: string;
  titleAr: string;
  qrBase64: string | null;
  pairingCode: string | null;
}

type Phase = 'waiting' | 'connected' | 'timeout';

export function LineConnectDialog({
  target,
  onClose,
  onConnected,
}: {
  target: ConnectTarget | null;
  onClose: () => void;
  onConnected?: () => void;
}) {
  const [qr, setQr] = useState<string | null>(null);
  const [pairing, setPairing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [phase, setPhase] = useState<Phase>('waiting');
  const [left, setLeft] = useState(TIMEOUT_S);
  const doneRef = useRef(false);

  const fetchQr = useCallback(async (name: string) => {
    setLoading(true);
    try {
      const res = await apiFetch(`/api/evolution/instances/${encodeURIComponent(name)}/connect`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `تعذر جلب رمز الربط (${res.status})`);
      const b64 =
        data.base64 ||
        data.qrcode?.base64 ||
        (typeof data.code === 'string' && data.code.startsWith('data:') ? data.code : null);
      if (b64) setQr(b64);
      const code = data.pairingCode || data.qrcode?.pairingCode || null;
      if (code) setPairing(code);
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'تعذر جلب رمز الربط');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!target) return;
    doneRef.current = false;
    setPhase('waiting');
    setLeft(TIMEOUT_S);
    setQr(target.qrBase64);
    setPairing(target.pairingCode);
    setError(null);
    void fetchQr(target.instanceName);

    const tick = setInterval(() => {
      setLeft((s) => {
        if (s <= 1) {
          clearInterval(tick);
          if (!doneRef.current) setPhase('timeout');
          return 0;
        }
        return s - 1;
      });
    }, 1000);

    const poll = setInterval(async () => {
      if (doneRef.current) return;
      try {
        const res = await apiFetch('/api/evolution/instances');
        if (!res.ok) return;
        const data = await res.json().catch(() => []);
        const list = Array.isArray(data) ? data : [];
        const mine = list.find(
          (i: any) => (i?.name ?? i?.instance?.instanceName) === target.instanceName,
        );
        const status = mine?.connectionStatus ?? mine?.instance?.status ?? mine?.status;
        if (status === 'open') {
          doneRef.current = true;
          setPhase('connected');
          notify({ title: `اتصل الخط «${target.titleAr}» بنجاح`, kind: 'success' });
          onConnected?.();
        }
      } catch {
        /* المتابعة التالية تحاول مجدداً */
      }
    }, STATUS_POLL_MS);

    const refresh = setInterval(() => {
      if (!doneRef.current) void fetchQr(target.instanceName);
    }, QR_REFRESH_MS);

    return () => {
      clearInterval(tick);
      clearInterval(poll);
      clearInterval(refresh);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target?.instanceName]);

  if (!target) return null;
  const mm = Math.floor(left / 60);
  const ss = String(left % 60).padStart(2, '0');

  return (
    <Dialog
      open
      onClose={onClose}
      title={`ربط الخط «${target.titleAr}»`}
      size="sm"
      footer={
        <>
          {phase === 'waiting' && (
            <Button
              variant="secondary"
              icon={RefreshCw}
              disabled={loading}
              onClick={() => void fetchQr(target.instanceName)}
            >
              تجديد الرمز
            </Button>
          )}
          <Button variant={phase === 'connected' ? 'primary' : 'ghost'} onClick={onClose}>
            {phase === 'connected' ? 'تم' : 'إغلاق'}
          </Button>
        </>
      }
    >
      <div dir="rtl" className="flex flex-col items-center gap-3 text-center">
        <p className="text-sm" style={{ color: 'var(--ds-text-muted)' }}>
          <bdi dir="ltr">{target.instanceName}</bdi>
        </p>
        {phase === 'connected' ? (
          <>
            <CheckCircle2 className="h-14 w-14" style={{ color: 'var(--ds-accent)' }} aria-hidden />
            <p className="font-semibold">الخط متصل الآن</p>
          </>
        ) : phase === 'timeout' ? (
          <>
            <WifiOff className="h-14 w-14" style={{ color: 'var(--ds-text-muted)' }} aria-hidden />
            <p className="font-semibold">انتهت مهلة الربط دون اتصال</p>
            <p className="text-sm" style={{ color: 'var(--ds-text-muted)' }}>
              الخط مسجل في المنصة بحالة غير متصل؛ أعد فتح ربطه من قائمة الخطوط في أي وقت.
            </p>
          </>
        ) : (
          <>
            {qr ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={qr.startsWith('data:') ? qr : `data:image/png;base64,${qr}`}
                alt="رمز ربط واتساب"
                className="h-56 w-56 rounded-xl border"
                style={{ borderColor: 'var(--ds-border)' }}
              />
            ) : (
              <div
                className="flex h-56 w-56 items-center justify-center rounded-xl border"
                style={{ borderColor: 'var(--ds-border)', color: 'var(--ds-text-muted)' }}
              >
                {loading ? (
                  <Loader2 className="h-8 w-8 animate-spin" aria-hidden />
                ) : (
                  <QrCode className="h-10 w-10" aria-hidden />
                )}
              </div>
            )}
            <p className="text-sm">
              امسح الرمز من واتساب: الأجهزة المرتبطة ثم ربط جهاز
            </p>
            {pairing && (
              <p className="text-sm">
                أو رمز الإقران:{' '}
                <bdi dir="ltr" className="font-mono text-lg font-bold tracking-widest">
                  {pairing}
                </bdi>
              </p>
            )}
            {error && (
              <p className="text-sm font-medium" style={{ color: 'var(--ds-danger)' }} role="alert">
                {error}
              </p>
            )}
            <p className="text-xs" style={{ color: 'var(--ds-text-muted)' }} aria-live="polite">
              بانتظار الاتصال — تنتهي المهلة بعد{' '}
              <bdi dir="ltr">
                {mm}:{ss}
              </bdi>
            </p>
          </>
        )}
      </div>
    </Dialog>
  );
}
