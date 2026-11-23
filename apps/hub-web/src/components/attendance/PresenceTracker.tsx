'use client';

/**
 * متتبّع الحضور (ATT-1) — يُركَّب في AppShell عند تسجيل الدخول فقط:
 *  - يفتح جلسة دوام (login) ويرسل نبضة كل 60 ثانية تحمل last_activity_at
 *    ولحظات النشاط منذ النبضة السابقة إلى /api/attendance/session.
 *  - النشاط = مؤشر/نقر/تمرير/كتابة/لمس + تغيّر المسار + عودة ظهور
 *    التبويب (القراءة داخل النظام نشاط: التمرير وفتح المحادثات).
 *  - تجميع عبر التبويبات: مخزن مشترك في localStorage وقناة بث، وتبويب
 *    «قائد» واحد فقط يرسل النبضات حتى لا تتضاعف.
 *  - فشل الشبكة/القاعدة لا يزعج المستخدم أبداً: الحضور طبقة قياس.
 */
import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { apiFetch } from '../../lib/apiFetch';

const LS_INSTANTS = 'att:instants';
const LS_LEADER = 'att:leader';
const HEARTBEAT_MS = 60_000;
const SAMPLE_MS = 5_000;

function readInstants(): number[] {
  try {
    const raw = localStorage.getItem(LS_INSTANTS);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter((x) => typeof x === 'number') : [];
  } catch {
    return [];
  }
}

function writeInstants(list: number[]): void {
  try {
    localStorage.setItem(LS_INSTANTS, JSON.stringify(list.slice(-240)));
  } catch {
    /* تخزين ممتلئ/محظور: نتجاهل */
  }
}

export function PresenceTracker() {
  const pathname = usePathname();
  const sessionRef = useRef<string | null>(null);
  // عتبة الخمول من إعدادات المدير (تُجلب عند الفتح؛ الافتراضي 5 حتى تصل)
  const idleThresholdRef = useRef(5);
  const lastSampleRef = useRef(0);
  const routeRef = useRef<string | null>(null);
  const tabIdRef = useRef<string>('');

  if (!tabIdRef.current) {
    tabIdRef.current = Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  useEffect(() => {
    routeRef.current = pathname;
    // تغيّر المسار نشاط بحد ذاته
    const now = Date.now();
    const list = readInstants();
    list.push(now);
    writeInstants(list);
  }, [pathname]);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setInterval> | null = null;

    const record = () => {
      const now = Date.now();
      if (now - lastSampleRef.current < SAMPLE_MS) return;
      lastSampleRef.current = now;
      const list = readInstants();
      list.push(now);
      writeInstants(list);
    };

    const events: Array<[string, EventListener, AddEventListenerOptions?]> = [
      ['pointermove', record, { passive: true }],
      ['pointerdown', record],
      ['keydown', record],
      ['scroll', record, { passive: true, capture: true }],
      ['wheel', record, { passive: true }],
      ['touchstart', record, { passive: true }],
    ];
    events.forEach(([name, fn, opts]) => window.addEventListener(name, fn, opts));
    const onVis = () => {
      if (!document.hidden) record();
    };
    document.addEventListener('visibilitychange', onVis);

    const isLeader = (): boolean => {
      try {
        const raw = localStorage.getItem(LS_LEADER);
        const cur = raw ? JSON.parse(raw) : null;
        const now = Date.now();
        if (!cur || cur.tab === tabIdRef.current || now - Number(cur.at || 0) > 25_000) {
          localStorage.setItem(LS_LEADER, JSON.stringify({ tab: tabIdRef.current, at: now }));
          return true;
        }
        return false;
      } catch {
        return true;
      }
    };

    const sendHeartbeat = async () => {
      if (!alive || !sessionRef.current || !isLeader()) return;
      const instants = readInstants();
      const lastActivity = instants.length ? Math.max(...instants) : null;
      // نستهلك اللحظات حتى الآن فقط؛ ما يصل أثناء الإرسال يبقى للنبضة التالية
      const sent = instants.slice();
      try {
        const res = await apiFetch('/api/attendance/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'heartbeat',
            session_id: sessionRef.current,
            activity: sent.map((t) => new Date(t).toISOString()),
            last_activity_at: lastActivity ? new Date(lastActivity).toISOString() : null,
            route: routeRef.current,
            idle: lastActivity ? Date.now() - lastActivity > idleThresholdRef.current * 60_000 : true,
          }),
        });
        if (res.ok) {
          const remaining = readInstants().filter((t) => !sent.includes(t));
          writeInstants(remaining);
        }
      } catch {
        /* النبضة التالية تحمل الكل */
      }
    };

    (async () => {
      try {
        // عتبة الخمول الفعلية من إعدادات «زمن العمل» (فشلها لا يعطّل شيئاً)
        try {
          const sres = await apiFetch('/api/attendance/settings');
          const sjson = await sres.json().catch(() => null);
          const v = Number(sjson?.data?.idle_pause_minutes);
          if (Number.isFinite(v) && v >= 1 && v <= 60) idleThresholdRef.current = v;
        } catch { /* الافتراضي 5 */ }
        // معرّف جهاز لكل تبويب (يصمد عبر إعادة التحميل في نفس التبويب):
        // دخول جديد من نفس التبويب يستبدل جلسته القديمة فقط، ولا يمسّ
        // جلسات التبويبات الأخرى لنفس الموظف.
        let tabDevice = '';
        try {
          tabDevice = sessionStorage.getItem('att:device') || '';
          if (!tabDevice) {
            tabDevice = Math.random().toString(36).slice(2);
            sessionStorage.setItem('att:device', tabDevice);
          }
        } catch {
          tabDevice = tabIdRef.current;
        }
        const res = await apiFetch('/api/attendance/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'login',
            device: `${navigator.userAgent.slice(0, 90)}|${tabDevice}`,
          }),
        });
        const json = await res.json().catch(() => null);
        if (alive && json?.data?.session_id) {
          sessionRef.current = json.data.session_id;
          record();
          timer = setInterval(sendHeartbeat, HEARTBEAT_MS);
        }
      } catch {
        /* بلا جلسة حضور: التطبيق يعمل كالمعتاد */
      }
    })();

    const onUnload = () => {
      if (!sessionRef.current) return;
      try {
        fetch('/api/attendance/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          keepalive: true,
          body: JSON.stringify({ action: 'logout', session_id: sessionRef.current }),
        });
      } catch {
        /* الكنّاس يغلقها عند آخر نبضة */
      }
    };
    window.addEventListener('pagehide', onUnload);

    return () => {
      alive = false;
      if (timer) clearInterval(timer);
      events.forEach(([name, fn, opts]) => window.removeEventListener(name, fn, opts));
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', onUnload);
    };
  }, []);

  return null;
}
