'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LogIn, LogOut, Mic, Radio } from 'lucide-react';
import { useVoiceOffice } from './VoiceOfficeContext';
import { apiFetch } from '../../lib/apiFetch';
import { AR } from '../../lib/i18n/ar';
import { Button } from '../ui/Button';
import { Segmented } from '../ui/Segmented';

const T = AR.voice;

interface OnlineStaff {
  id: string;
  fullName: string;
  presence: string;
  online: boolean;
  isSelf: boolean;
}

interface PageLogEntry {
  id: string;
  actorName: string;
  mode: 'broadcast' | 'direct';
  targetName: string | null;
  at: string;
}

function fmtTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

/**
 * بطاقة المكتب الصوتي (VO-1) — كما في معاينة الاجتماعات المعتمدة:
 * نمطا نداء فقط (للكل / لشخص)، زر «اضغط وتكلّم» بالضغط المطوّل، قائمة
 * من في التطبيق الآن من طبقة الحضور، وسجلّ آخر النداءات من التدقيق.
 */
export function VoiceOfficePanel() {
  const v = useVoiceOffice();
  const [mode, setMode] = useState<'all' | 'one'>('all');
  const [targetId, setTargetId] = useState<string>('');
  const [staff, setStaff] = useState<OnlineStaff[]>([]);
  const [pages, setPages] = useState<PageLogEntry[]>([]);
  const [coarsePointer, setCoarsePointer] = useState(false);
  const holdingRef = useRef(false);

  const loadStaff = useCallback(async () => {
    try {
      const res = await apiFetch('/api/voice/online');
      if (res.ok) {
        const data = await res.json();
        setStaff(Array.isArray(data?.staff) ? data.staff : []);
      }
    } catch { /* صامت — تُعاد المحاولة دورياً */ }
  }, []);

  const loadPages = useCallback(async () => {
    try {
      const res = await apiFetch('/api/voice/pages');
      if (res.ok) {
        const data = await res.json();
        setPages(Array.isArray(data?.pages) ? data.pages : []);
      }
    } catch { /* صامت */ }
  }, []);

  useEffect(() => {
    void loadStaff();
    void loadPages();
    const a = setInterval(loadStaff, 20_000);
    const b = setInterval(loadPages, 30_000);
    setCoarsePointer(window.matchMedia('(pointer: coarse)').matches);
    return () => {
      clearInterval(a);
      clearInterval(b);
    };
  }, [loadStaff, loadPages]);

  // تحديث السجلّ بعد انتهاء أي إرسال مني
  const wasTransmitting = useRef(false);
  useEffect(() => {
    if (wasTransmitting.current && !v.transmitting) {
      const t = setTimeout(loadPages, 600);
      return () => clearTimeout(t);
    }
    wasTransmitting.current = !!v.transmitting;
  }, [v.transmitting, loadPages]);

  const others = useMemo(() => staff.filter((s) => !s.isSelf), [staff]);
  const onlineCount = useMemo(() => staff.filter((s) => s.online).length, [staff]);
  const officeSet = useMemo(() => new Set(v.officePeerIds), [v.officePeerIds]);
  const speakerSet = useMemo(() => new Set(v.speakers.map((s) => s.id)), [v.speakers]);
  const target = useMemo(() => others.find((s) => s.id === targetId) || null, [others, targetId]);

  const canTransmit =
    v.serverReady !== false &&
    (mode === 'all' ? v.status === 'in' : !!targetId) &&
    !v.transmitting;

  const beginHold = useCallback(() => {
    if (!canTransmit || holdingRef.current) return;
    holdingRef.current = true;
    if (mode === 'all') void v.startBroadcast();
    else if (targetId) void v.startDirect(targetId);
  }, [canTransmit, mode, targetId, v]);

  const endHold = useCallback(() => {
    if (!holdingRef.current) return;
    holdingRef.current = false;
    v.stopTransmit();
  }, [v]);

  // ترك المؤشر في أي مكان أثناء الضغط ينهي الإرسال حتماً
  useEffect(() => {
    if (!v.transmitting) return;
    const up = () => endHold();
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [v.transmitting, endHold]);

  const statusText = v.transmitting
    ? v.transmitting.kind === 'all'
      ? T.transmittingAll
      : T.transmittingOne
    : v.status === 'in'
      ? T.inOffice
      : v.status === 'connecting'
        ? T.connecting
        : T.outOffice;

  const targetText =
    mode === 'all' ? (
      <>{T.targetAll}</>
    ) : target ? (
      <>
        {T.targetOnePrefix} <b className="text-[var(--text-main)]">{target.fullName}</b>
      </>
    ) : (
      <>{T.targetNone}</>
    );

  return (
    <section className="rounded-2xl border border-n-800 bg-[var(--card-bg)] p-5">
      <div className="mb-1 flex flex-wrap items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-400">
          <Radio className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-bold text-[var(--text-main)]">{T.title}</h2>
          <p className="text-xs text-n-400">{T.subtitle}</p>
        </div>
        {v.status === 'in' ? (
          <Button variant="secondary" size="sm" onClick={v.leaveOffice}>
            <LogOut className="h-4 w-4" />
            {T.leaveOffice}
          </Button>
        ) : (
          <Button
            variant="primary"
            size="sm"
            onClick={() => void v.enterOffice()}
            disabled={v.status === 'connecting' || v.serverReady === false}
          >
            <LogIn className="h-4 w-4" />
            {v.status === 'connecting' ? T.connecting : T.enterOffice}
          </Button>
        )}
      </div>

      {v.serverReady === false && (
        <p className="mt-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-amber-300">
          {T.serverNotReady} — تُفعّل الأزرار فور تهيئة خادم LiveKit وربط العنوان الآمن (خطوات التهيئة في تسليم VO-1).
        </p>
      )}

      <div className="mt-4 grid gap-6 lg:grid-cols-[1fr_320px]">
        {/* مسرح النداء */}
        <div className="flex flex-col items-center gap-4 py-2">
          <Segmented
            ariaLabel="نمط النداء"
            value={mode}
            onChange={(m) => setMode(m)}
            options={[
              { value: 'all' as const, label: T.modeAll },
              { value: 'one' as const, label: T.modeOne },
            ]}
          />
          {mode === 'one' && (
            <select
              aria-label={T.choosePerson}
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              className="min-h-[44px] w-full max-w-xs rounded-lg border border-n-700 bg-[var(--card-surface)] px-3 text-sm text-[var(--text-main)]"
            >
              <option value="">{T.choosePerson}</option>
              {others.map((s) => (
                <option key={s.id} value={s.id} disabled={!s.online}>
                  {s.fullName}
                  {s.online ? '' : ' — غير متصل'}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            aria-label={T.pttHold}
            aria-pressed={!!v.transmitting}
            disabled={!canTransmit && !v.transmitting}
            onPointerDown={(e) => {
              e.preventDefault();
              beginHold();
            }}
            onPointerUp={endHold}
            onPointerLeave={endHold}
            onPointerCancel={endHold}
            onContextMenu={(e) => e.preventDefault()}
            onKeyDown={(e) => {
              if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault();
                beginHold();
              }
            }}
            onKeyUp={(e) => {
              if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault();
                endHold();
              }
            }}
            className={`flex h-36 w-36 touch-none select-none flex-col items-center justify-center gap-1 rounded-full border text-center transition ${
              v.transmitting
                ? 'border-rose-400 bg-rose-500/20 text-rose-300 shadow-[0_0_0_10px] shadow-rose-500/10'
                : canTransmit
                  ? 'border-emerald-400/60 bg-emerald-500/12 text-emerald-300 hover:bg-emerald-500/20 active:scale-[0.98]'
                  : 'cursor-not-allowed border-n-700 bg-n-800/50 text-n-500'
            }`}
          >
            <Mic className="h-8 w-8" />
            <span className="text-sm font-bold">{T.pttHold}</span>
            <span className="text-[11px] opacity-80">{T.pttHoldHint}</span>
          </button>

          <div className="flex items-center gap-2 text-sm" aria-live="polite">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                v.transmitting ? 'animate-pulse bg-rose-400' : v.status === 'in' ? 'bg-emerald-400' : 'bg-n-600'
              }`}
            />
            <span className="text-n-300">{v.transmitting ? statusText : v.status === 'in' ? T.ready : statusText}</span>
          </div>

          {/* مؤشر تحدّث حي */}
          <div className="flex h-5 items-end gap-1" aria-hidden="true">
            {(v.transmitting || v.speakers.length > 0) &&
              [0.5, 0.9, 0.35, 0.75, 0.55].map((d, i) => (
                <span
                  key={i}
                  className="w-1 animate-pulse rounded bg-emerald-400"
                  style={{ height: `${8 + d * 12}px`, animationDelay: `${i * 120}ms` }}
                />
              ))}
          </div>

          <p className="text-center text-xs text-n-400">
            {mode === 'all' && v.status !== 'in' ? T.mustEnter : targetText}
          </p>
        </div>

        {/* الحضور + آخر النداءات */}
        <div className="flex flex-col gap-5">
          <div>
            <h3 className="mb-2 text-xs font-bold text-n-300">
              {T.onlineNow} — {onlineCount}/{staff.length}
            </h3>
            <ul className="flex flex-col divide-y divide-n-800 rounded-xl border border-n-800">
              {staff.map((s) => (
                <li key={s.id} className="flex items-center gap-2.5 px-3 py-2">
                  <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-n-700 text-xs font-bold text-[var(--text-main)]">
                    {(s.fullName || '؟').slice(0, 1)}
                    <span
                      className={`absolute -bottom-0.5 -end-0.5 h-2.5 w-2.5 rounded-full border border-[var(--card-bg)] ${
                        s.online ? (s.presence === 'idle' ? 'bg-amber-400' : 'bg-emerald-400') : 'bg-n-500'
                      }`}
                    />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm text-[var(--text-main)]">
                    {s.fullName}
                    {s.isSelf && <span className="text-n-400"> (أنت)</span>}
                  </span>
                  {speakerSet.has(s.id) && (
                    <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[11px] font-medium text-rose-300">
                      {T.speakingNow}
                    </span>
                  )}
                  {officeSet.has(s.id) && (
                    <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                      {T.inOfficeBadge}
                    </span>
                  )}
                </li>
              ))}
              {staff.length === 0 && <li className="px-3 py-3 text-xs text-n-400">…</li>}
            </ul>
          </div>

          <div>
            <h3 className="mb-2 text-xs font-bold text-n-300">{T.recentPages}</h3>
            {pages.length === 0 ? (
              <p className="text-xs text-n-400">{T.recentEmpty}</p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {pages.map((p) => (
                  <li key={p.id} className="flex items-baseline gap-2 text-xs">
                    <span className="shrink-0 font-mono text-n-500">{fmtTime(p.at)}</span>
                    <span className="min-w-0 truncate text-n-300">
                      <b className="text-[var(--text-main)]">{p.actorName}</b>{' '}
                      {p.mode === 'broadcast' ? T.pageBroadcast : `${T.pageDirectPrefix} ${p.targetName || ''}`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-[12px] leading-relaxed text-n-500">{T.noRecordingNote}</p>
            {coarsePointer && <p className="mt-2 text-[12px] leading-relaxed text-amber-300/90">{T.mobileNote}</p>}
          </div>
        </div>
      </div>
    </section>
  );
}
