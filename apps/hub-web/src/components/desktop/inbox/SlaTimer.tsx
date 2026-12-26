'use client';

/**
 * عدّاد الاستجابة الحي — نمط v1 المعتمد: ينبض كل ثانية mm:ss،
 * أخضر تحت 5 دقائق · كهرماني حتى 10 · أحمر نابض بعدها · أخضر ثابت للمحلولة.
 * عدّاد مستقل لكل موضع (ترويسة المحادثة وصفوف القائمة) يتوقف تلقائياً عندما لا يلزم.
 * compact=true: أيقونة مؤقّت نابضة مختصر في الترويسة بلا نص إضافي.
 */
import React, { useEffect, useState } from 'react';
import { OctagonAlert, Timer } from 'lucide-react';
import { slaAppliesTo, slaLevelFor, SLA_PILL_CLASS, SLA_CRITICAL_MIN, SlaLevel } from '../../../lib/inbox/uiMaps';
import { ConversationStatus } from '../../../types';

// ─── نبضة واحدة مشتركة لكل العدّادات (بدل setInterval لكل صف) ───
// تعمل فقط ما دام هناك عدّاد حي واحد على الأقل، وتتوقف والتبويب مخفي، وتُحدّث فوراً عند العودة له.
const tickListeners = new Set<() => void>();
let tickTimer: ReturnType<typeof setInterval> | null = null;
const fireTick = () => tickListeners.forEach((l) => l());
const onVisibleTick = () => { if (!document.hidden) fireTick(); };

function subscribeTick(cb: () => void): () => void {
  tickListeners.add(cb);
  if (!tickTimer) {
    tickTimer = setInterval(() => { if (!document.hidden) fireTick(); }, 1000);
    document.addEventListener('visibilitychange', onVisibleTick);
  }
  return () => {
    tickListeners.delete(cb);
    if (tickListeners.size === 0 && tickTimer) {
      clearInterval(tickTimer);
      tickTimer = null;
      document.removeEventListener('visibilitychange', onVisibleTick);
    }
  };
}

interface SlaTimerProps {
  /** طابع زمني لآخر رسالة عميل (epoch ms أو نص ISO) */
  since?: number | string | null;
  status: ConversationStatus;
  /** هل المحادثة مجموعة واتساب؟ المجموعات تُحسب بالساعات والدقائق وتصفر بعد 48 ساعة */
  isGroup?: boolean;
  /** نص وصفي قبل العداد (ترويسة المحادثة) أم عدّاد مختصر فقط (صفوف القائمة) */
  showLabel?: boolean;
  className?: string;
  /** P9: عند تمريره يُبلّغ الخادم عند أول وصول للحالة الحرجة (التصعيد
      الفعلي والادّعاء الذرّي ومنع التكرار خادمياً — هنا إطلاق واحد فقط) */
  escalate?: { chatJid: string; instance: string };
}

/** مفاتيح أُطلق تصعيدها من هذا العميل (نافذة انتظار واحدة = إطلاق واحد) */
const slaEscalationSent = new Set<string>();

const pad = (n: number) => String(n).padStart(2, '0');

export function SlaTimer({ since, status, isGroup = false, showLabel = false, className = '', escalate }: SlaTimerProps) {
  const [now, setNow] = useState(() => Date.now());

  const live = !!since && slaAppliesTo(status);

  useEffect(() => {
    if (!live) return;
    setNow(Date.now());
    return subscribeTick(() => setNow(Date.now()));
  }, [live, since]);

  // P9: أول وصول للحالة الحرجة ⇒ إطلاق تصعيد واحد لكل نافذة انتظار
  useEffect(() => {
    if (!escalate || !live || !since) return;
    const ts = new Date(since).getTime();
    if (isNaN(ts)) return;
    const minutes = Math.floor((now - ts) / 60000);
    if (slaLevelFor(minutes, status) !== 'critical') return;
    const key = `${escalate.chatJid}|${ts}`;
    if (slaEscalationSent.has(key)) return;
    slaEscalationSent.add(key);
    void fetch('/api/conversations/sla-breach', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_jid: escalate.chatJid, instance: escalate.instance }),
    }).catch(() => {
      slaEscalationSent.delete(key); // فشل شبكي: اسمح بمحاولة لاحقة
    });
  }, [escalate, live, since, now, status]);

  if (!since) return null;

  const ts = new Date(since).getTime();
  if (isNaN(ts)) return null;

  const totalSec = Math.max(0, Math.floor((now - ts) / 1000));
  const totalMinutes = Math.floor(totalSec / 60);
  const totalHours = Math.floor(totalMinutes / 60);

  // 1) المجموعات: تصفر وتلغى بعد 48 ساعة
  if (isGroup && totalHours >= 48) {
    return null;
  }
  // 2) المحادثات الفردية: تصفر وتلغى بعد 24 ساعة
  if (!isGroup && totalHours >= 24) {
    return null;
  }

  const level: SlaLevel = slaLevelFor(totalMinutes, status);

  // تنسيق الوقت دائماً بأرقام إنجليزية (ASCII / English numbers)
  let displayClock = '';
  if (isGroup) {
    // المجموعات: بالساعات والدقائق (hh:mm)
    displayClock = `${pad(totalHours)}:${pad(totalMinutes % 60)}`;
  } else {
    // الفردية: بالدقائق والثواني (mm:ss) حتى 59 دقيقة، ثم (hh:mm) إن طالت
    if (totalHours > 0) {
      displayClock = `${pad(totalHours)}:${pad(totalMinutes % 60)}`;
    } else {
      displayClock = `${pad(totalMinutes)}:${pad(totalSec % 60)}`;
    }
  }

  const resolvedLabel = level === 'resolved' ? 'تم الحل' : null;

  // spec B: عدّ تنازلي نحو هدف الرد (10 دقائق) للمحادثات الفردية —
  // قبل الهدف يظهر المتبقّي mm:ss متناقصاً كل ثانية، وبعد تجاوزه يظهر
  // «متجاوزة +mm:ss» بلون الخطر ونبض هادئ. المجموعات تبقى بعدّها
  // التصاعدي بالساعات كما هو معتمد (تصفر بعد 48 ساعة).
  const targetSec = SLA_CRITICAL_MIN * 60;
  const fmtClock = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  };
  const countdownActive = !isGroup && level !== 'resolved';
  const remainingSec = targetSec - totalSec;
  const breached = countdownActive && remainingSec <= 0;
  const countdownClock = breached ? fmtClock(-remainingSec) : fmtClock(Math.max(0, remainingSec));
  const pulseClass = breached ? 'animate-pulse' : '';

  if (showLabel) {
    const breachedNow = breached || level === 'critical';
    const labelText =
      resolvedLabel ||
      (countdownActive
        ? breached
          ? `متجاوزة +${countdownClock}`
          : countdownClock
        : displayClock);

    return (
      <span
        className={`inline-flex items-center gap-1 text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full border tabular-nums ${SLA_PILL_CLASS[level]} ${pulseClass} ${className}`}
        title={
          countdownActive
            ? breached
              ? `تجاوزت مهلة الرد (${SLA_CRITICAL_MIN} دقائق) منذ ${countdownClock}`
              : `المتبقّي للرد ضمن المهلة: ${countdownClock} (دقائق:ثوانٍ)`
            : `وقت الانتظار: ${displayClock} ${isGroup ? '(ساعات:دقائق - مجموعات)' : '(دقائق:ثواني)'}`
        }
      >
        {breachedNow && !resolvedLabel ? <OctagonAlert className="w-3.5 h-3.5 shrink-0" aria-hidden /> : <Timer className="w-3.5 h-3.5 shrink-0" aria-hidden />}
        <bdi dir="ltr">{labelText}</bdi>
      </span>
    );
  }

  // صفوف القائمة: مختصر جداً
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded-full border ${SLA_PILL_CLASS[level]} ${pulseClass} ${className}`}
      title={
        countdownActive
          ? breached
            ? `متجاوزة مهلة الرد منذ ${countdownClock}`
            : `المتبقّي للرد: ${countdownClock} (د:ث)`
          : `انتظار: ${displayClock} ${isGroup ? '(س:د)' : '(د:ث)'}`
      }
    >
      <Timer className="w-3 h-3 shrink-0" aria-hidden />
      <bdi dir="ltr">{countdownActive ? (breached ? `+${countdownClock}` : countdownClock) : displayClock}</bdi>
    </span>
  );
}
