'use client';

/**
 * نافذة الاجتماعات للجوال (W-08 + W-08.1) — إعادة بناء حرفية على
 * التصميم المعتمد، فوق منطق VO-1 الحقيقي نفسه (useVoiceOffice +
 * /api/voice/online + /api/voice/pages) لا فوق لوحة سطح المكتب:
 *  - الرئيسية: شريط أيام الأسبوع (اليوم مميّز بلون التمييز العميق)،
 *    زر «اجتماع فوري» بعرض كامل، قسم «الاجتماعات المجدولة» (بطاقات
 *    التصميم: عنوان + وقت · مشاركون — تُعرض عند توفّر بياناتها)،
 *    بطاقة ملاحظة اجتماعات العملاء، وقسم الصوت اللاسلكي بزريه.
 *  - شاشة الصوت اللاسلكي: مبدّل «بث للكل / نداء مباشر»، شرائح اختيار
 *    الشخص، مسرح الميكروفون 148px (اضغط مطوّلاً — الإرسال أثناء
 *    الضغط فقط)، حالة الإرسال ومؤقّته، وسجلّ الإرسالات من التدقيق.
 *    دخول/مغادرة المكتب الصوتي جزء من حالة الشاشة الحقيقية: من هو
 *    خارج المكتب يرى زر الدخول مكان المسرح.
 * مصالحة VO-2 (هبط على main بـ PR #98، 2026-11-24): القائمة
 * المجدولة والاجتماع الفوري يعملان الآن على أسطح VO-2 الحقيقية
 * نفسها — GET/POST /api/meetings بنفس عقد قسم سطح المكتب — مع
 * بقاء شكل التصميم المعتمد حرفياً. الانضمام لغرفة LiveKit موصَل
 * عند الاتحاد: زر «انضمام» في ورقة التفاصيل (وبدء الاجتماع
 * الفوري) يجلب الرمز من POST /api/meetings/[id]/token ويعرض
 * مكوّن VO-2 نفسه (MeetingRoom) بملء شاشة الجوال.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ShieldX, Video, Radio, Phone, Mic, LogIn, LogOut, Volume2, Check,
} from 'lucide-react';
import { MobileSheet } from './MobileSheet';
import { MeetingRoom } from '../meetings/MeetingRoom';
import type { MeetingMode } from '../../lib/meetings/model';
import { useApp } from '../../context/AppContext';
import { useVoiceOffice } from '../voice/VoiceOfficeContext';
import { apiFetch } from '../../lib/apiFetch';
import { notify } from '../overlay/notify';
import { Avatar } from '../ui';
import { AR } from '../../lib/i18n/ar';
import { MobileScreen } from './MobileScreen';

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

interface DayCell {
  key: string;
  name: string;
  num: number;
  isToday: boolean;
}

/** مفتاح يوم محلي (YYYY-MM-DD) — يطابق بناء مفاتيح شريط الأيام */
function localDayKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** أيام الأسبوع الحالي ابتداءً من الأحد — اليوم مميّز كما في التصميم */
function currentWeek(): DayCell[] {
  const now = new Date();
  const sunday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());
  const cells: DayCell[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() + i);
    cells.push({
      key: localDayKey(d),
      name: d.toLocaleDateString('ar-SY-u-nu-latn', { weekday: 'long' }),
      num: d.getDate(),
      isToday: d.toDateString() === now.toDateString(),
    });
  }
  return cells;
}

/** صف اجتماع VO-2 — نفس حقول GET /api/meetings (lib/meetings/model) */
interface MeetingRow {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  mode?: MeetingMode;
  organizer_name?: string | null;
  cancelled_at: string | null;
  ended_at: string | null;
  my_role?: 'organizer' | 'invitee' | null;
  participants?: { staff_id: string; full_name: string; role: string }[];
}

type MeetingState = 'upcoming' | 'live' | 'ended' | 'cancelled';

function meetingStateOf(m: MeetingRow, nowMs: number): MeetingState {
  if (m.cancelled_at) return 'cancelled';
  if (m.ended_at) return 'ended';
  const start = Date.parse(m.starts_at);
  const end = Date.parse(m.ends_at);
  if (nowMs < start) return 'upcoming';
  if (nowMs <= end + 5 * 60_000) return 'live';
  return 'ended';
}

const MEETING_STATE_AR: Record<MeetingState, string> = {
  upcoming: 'قادم',
  live: 'مباشر الآن',
  ended: 'منتهٍ',
  cancelled: 'ملغي',
};

export function MobileMeetings() {
  const { user } = useApp();
  const router = useRouter();
  const hasPermission = !!user?.permissions?.includes('meetings.view');
  const [view, setView] = useState<'home' | 'ptt'>('home');
  const [pttMode, setPttMode] = useState<'all' | 'one'>('all');
  const [selectedDay, setSelectedDay] = useState<string>('');
  const week = useMemo(currentWeek, []);
  const canCreate = !!user?.permissions?.includes('meetings.create');
  const [meetings, setMeetings] = useState<MeetingRow[]>([]);
  const [meetingsLoaded, setMeetingsLoaded] = useState(false);
  const [detail, setDetail] = useState<MeetingRow | null>(null);
  const [instantOpen, setInstantOpen] = useState(false);
  const [onlineStaff, setOnlineStaff] = useState<OnlineStaff[]>([]);
  const [inviteSel, setInviteSel] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [room, setRoom] = useState<{ meeting: MeetingRow; token: string; url: string } | null>(null);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    const today = week.find((d) => d.isToday);
    if (today) setSelectedDay(today.key);
  }, [week]);

  /* اجتماعات VO-2 الحقيقية — GET /api/meetings (نفس سطح سطح المكتب) */
  const loadMeetings = useCallback(async () => {
    try {
      const res = await apiFetch('/api/meetings');
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        setMeetings(Array.isArray(data?.meetings) ? data.meetings : []);
      }
    } catch { /* قبل اتحاد VO-2 قد لا يوجد المسار — القائمة تبقى فارغة بصدق */ }
    setMeetingsLoaded(true);
  }, []);

  useEffect(() => { void loadMeetings(); }, [loadMeetings]);

  /* انضمام غرفة VO-2 — نفس عقد سطح المكتب: رمز من الخادم ثم الغرفة */
  const joinMeeting = useCallback(async (m: MeetingRow) => {
    if (joining) return;
    setJoining(true);
    try {
      const res = await apiFetch(`/api/meetings/${m.id}/token`, { method: 'POST' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify({ title: json?.error || AR.meetings.roomConnectFailed, kind: 'error' });
        return;
      }
      setDetail(null);
      setRoom({ meeting: m, token: json.token, url: json.url });
    } catch {
      notify({ title: AR.meetings.roomConnectFailed, kind: 'error' });
    } finally {
      setJoining(false);
    }
  }, [joining]);

  const endFromRoom = useCallback(async () => {
    if (!room) return;
    await apiFetch(`/api/meetings/${room.meeting.id}/end`, { method: 'POST' }).catch(() => {});
    notify({ title: AR.meetings.endedOk, kind: 'success' });
    void loadMeetings();
  }, [room, loadMeetings]);

  const dayMeetings = useMemo(() => {
    if (!selectedDay) return [];
    return meetings
      .filter((m) => !m.cancelled_at && localDayKey(new Date(m.starts_at)) === selectedDay)
      .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  }, [meetings, selectedDay]);

  const openInstant = useCallback(async () => {
    if (!canCreate) {
      notify({ title: 'اجتماع فوري', body: 'صلاحية إنشاء الاجتماعات (meetings.create) غير متوفرة لهذا الحساب.', kind: 'error' });
      return;
    }
    setInviteSel([]);
    setInstantOpen(true);
    try {
      const res = await apiFetch('/api/voice/online');
      if (res.ok) {
        const data = await res.json();
        setOnlineStaff(Array.isArray(data?.staff) ? data.staff : []);
      }
    } catch { /* قائمة الدعوة تبقى فارغة — الإنشاء بلا مدعوين ممكن */ }
  }, [canCreate]);

  const startInstant = useCallback(async () => {
    if (creating) return;
    setCreating(true);
    try {
      const now = new Date();
      const res = await apiFetch('/api/meetings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'اجتماع فوري',
          starts_at: now.toISOString(),
          ends_at: new Date(now.getTime() + 60 * 60_000).toISOString(),
          invitee_ids: inviteSel,
          instant: true,
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify({ title: j?.error || 'تعذّر إنشاء الاجتماع', kind: 'error' });
        return;
      }
      notify({ title: 'بدأ الاجتماع الفوري', kind: 'success' });
      setInstantOpen(false);
      /* كسطح المكتب: بدء الفوري يدخل الغرفة مباشرة إن أعاد الخادم الاجتماع */
      if (j?.meeting) void joinMeeting(j.meeting as MeetingRow);
      else void loadMeetings();
    } catch {
      notify({ title: 'تعذّر إنشاء الاجتماع', kind: 'error' });
    } finally {
      setCreating(false);
    }
  }, [creating, inviteSel, loadMeetings, joinMeeting]);

  if (!hasPermission) {
    return (
      <MobileScreen title="الاجتماعات">
        <div className="px-4 pt-10 text-center" dir="rtl">
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-6">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--bad)]/30 bg-[var(--bad)]/10 text-[var(--bad)]">
              <ShieldX className="h-8 w-8" aria-hidden="true" />
            </div>
            <h2 className="mb-2 text-[17px] font-bold text-[var(--text-main)]">صلاحية غير متوفرة لهذا الحساب</h2>
            <p className="mb-6 text-sm leading-relaxed text-[var(--text-muted)]">
              يتطلب قسم <strong className="text-[var(--text-main)]">الاجتماعات</strong> الحصول على صلاحية:{' '}
              <code className="rounded border border-[var(--border-subtle)] bg-[var(--card-surface)] px-2 py-0.5 font-mono text-xs">meetings.view</code>
            </p>
            <Link href="/inbox" className="inline-flex min-h-[48px] items-center rounded-xl bg-[var(--accent)] px-5 text-sm font-bold text-[var(--on-accent)]">
              العودة للمحادثات
            </Link>
          </div>
        </div>
      </MobileScreen>
    );
  }

  if (view === 'ptt') {
    return <MobilePttScreen initialMode={pttMode} onBack={() => setView('home')} />;
  }

  /* غرفة الاجتماع (VO-2 MeetingRoom) — تملأ شاشة الجوال عند الانضمام */
  if (room) {
    const leaveRoom = () => {
      setRoom(null);
      void loadMeetings();
    };
    return (
      <MobileScreen title={room.meeting.title} onBack={leaveRoom}>
        <div className="px-3.5 pb-5 pt-1.5" dir="rtl">
          <MeetingRoom
            token={room.token}
            url={room.url}
            mode={room.meeting.mode ?? 'video'}
            title={room.meeting.title}
            isOrganizer={room.meeting.my_role === 'organizer'}
            onLeave={leaveRoom}
            onEnd={room.meeting.my_role === 'organizer' ? endFromRoom : undefined}
          />
        </div>
      </MobileScreen>
    );
  }

  return (
    <MobileScreen title="الاجتماعات" onBack={() => router.back()}>
      <div className="px-3.5 pb-5 pt-1.5" dir="rtl">
        {/* شريط أيام الأسبوع */}
        <div className="flex gap-1.5 overflow-x-auto pb-2.5 pt-1 scrollbar-none" role="list" aria-label="أيام الأسبوع">
          {week.map((d) => {
            const selected = selectedDay === d.key;
            return (
              <button
                key={d.key}
                type="button"
                role="listitem"
                onClick={() => setSelectedDay(d.key)}
                aria-pressed={selected}
                className={`flex min-h-[62px] w-[52px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-[14px] border px-0 py-2 ${
                  d.isToday
                    ? 'border-[var(--accent-d)] bg-[var(--accent-d)] text-white'
                    : 'border-[var(--border-subtle)] bg-[var(--card-bg)] text-[var(--text-secondary)]'
                } ${selected ? 'shadow-[0_0_0_1px_var(--accent)]' : ''}`}
              >
                <span className="text-[11px] font-semibold leading-tight">
                  {d.name}
                  {d.isToday ? ' · اليوم' : ''}
                </span>
                <span className={`text-[16px] font-bold leading-tight ${d.isToday ? 'text-white' : 'text-[var(--text-main)]'}`}>
                  <bdi>{d.num}</bdi>
                </span>
              </button>
            );
          })}
        </div>

        {/* اجتماع فوري */}
        <button
          type="button"
          onClick={() => void openInstant()}
          className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-[13px] bg-[var(--accent)] text-[15px] font-bold text-white"
        >
          <Video className="h-[21px] w-[21px]" aria-hidden="true" />
          اجتماع فوري
        </button>

        {/* الاجتماعات المجدولة — بطاقات التصميم من GET /api/meetings */}
        <h3 className="mb-2 mt-[18px] text-[12px] font-bold text-[var(--text-muted)]">الاجتماعات المجدولة</h3>
        {dayMeetings.length === 0 ? (
          <p className="px-0.5 text-[13px] leading-relaxed text-[var(--text-muted)]">
            {meetingsLoaded ? 'لا توجد اجتماعات مجدولة' : 'جارٍ التحميل…'}
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {dayMeetings.map((m) => {
              const st = meetingStateOf(m, Date.now());
              const names = (m.participants || []).map((p) => p.full_name).filter(Boolean);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setDetail(m)}
                  className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3.5 py-[13px] text-start"
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[14px] font-bold text-[var(--text-main)]">{m.title}</span>
                    {st === 'live' && (
                      <span className="shrink-0 rounded-full bg-[var(--ok)]/15 px-2 py-0.5 text-[10.5px] font-bold text-[var(--ok)]">مباشر الآن</span>
                    )}
                  </span>
                  <span className="mt-1 block text-[12px] leading-relaxed text-[var(--text-muted)]">
                    <bdi>{fmtTime(m.starts_at)}</bdi> – <bdi>{fmtTime(m.ends_at)}</bdi>
                    {names.length > 0 ? ` · ${names.slice(0, 3).join('، ')}${names.length > 3 ? '…' : ''}` : ''}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* اجتماعات العملاء — نصّ التصميم */}
        <div className="mt-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-surface)] px-3.5 py-[13px] text-[12.5px] leading-[1.9] text-[var(--text-secondary)]">
          <b className="text-[var(--text-main)]">اجتماعات العملاء:</b>{' '}
          زر الاجتماع مع العميل يعيش داخل شريط أدوات المحادثة نفسها — يُرسل رابط الانضمام في محادثة واتساب الجارية، وينضم العميل بلا أي حساب.
        </div>

        {/* الصوت اللاسلكي */}
        <h3 className="mb-2 mt-[18px] text-[12px] font-bold text-[var(--text-muted)]">الصوت اللاسلكي — Push-to-Talk</h3>
        <div className="mt-2.5 flex gap-2">
          <button
            type="button"
            onClick={() => { setPttMode('all'); setView('ptt'); }}
            className="flex min-h-[56px] flex-1 items-center justify-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] text-[13.5px] font-bold text-[var(--text-main)]"
          >
            <Radio className="h-[22px] w-[22px]" aria-hidden="true" />
            بث للكل
          </button>
          <button
            type="button"
            onClick={() => { setPttMode('one'); setView('ptt'); }}
            className="flex min-h-[56px] flex-1 items-center justify-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] text-[13.5px] font-bold text-[var(--text-main)]"
          >
            <Phone className="h-[22px] w-[22px]" aria-hidden="true" />
            نداء
          </button>
        </div>
        <p className="mx-0.5 mt-2.5 text-[11.5px] leading-[1.8] text-[var(--text-muted)]">
          «بث للكل» و«نداء» يفتحان نافذة الصوت اللاسلكي — اضغط مطولًا على زر الميكروفون للإرسال، وسجلّ الإرسالات يُحدّث مباشرة.
        </p>
      </div>

      {/* تفاصيل اجتماع — بطاقة التصميم موسّعة في ورقة سفلية صلبة */}
      <MobileSheet open={!!detail} onClose={() => setDetail(null)} title={detail?.title || 'اجتماع'} ariaLabel="تفاصيل الاجتماع">
        {detail && (
          <div dir="rtl">
            {(() => {
              const st = meetingStateOf(detail, Date.now());
              const names = (detail.participants || []).map((p) => p.full_name).filter(Boolean);
              return (
                <>
                  <div className="mb-2 flex items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${st === 'live' ? 'bg-[var(--ok)]/15 text-[var(--ok)]' : 'bg-[var(--card-surface)] text-[var(--text-secondary)]'}`}>
                      {MEETING_STATE_AR[st]}
                    </span>
                    <span className="text-[12px] text-[var(--text-muted)]">
                      <bdi>{fmtTime(detail.starts_at)}</bdi> – <bdi>{fmtTime(detail.ends_at)}</bdi>
                    </span>
                  </div>
                  {detail.organizer_name && (
                    <p className="py-1 text-[13px] text-[var(--text-secondary)]">المنظّم: <span className="font-semibold text-[var(--text-main)]">{detail.organizer_name}</span></p>
                  )}
                  {names.length > 0 && (
                    <p className="py-1 text-[13px] leading-relaxed text-[var(--text-secondary)]">المشاركون: <span className="font-semibold text-[var(--text-main)]">{names.join('، ')}</span></p>
                  )}
                  {(st === 'live' || st === 'upcoming') && (
                    <button
                      type="button"
                      disabled={joining}
                      onClick={() => void joinMeeting(detail)}
                      className="mt-3 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-[13px] bg-[var(--accent)] text-[15px] font-bold text-white disabled:opacity-60"
                    >
                      <Video className="h-[21px] w-[21px]" aria-hidden="true" />
                      {joining ? 'جارٍ الاتصال…' : AR.meetings.join}
                    </button>
                  )}
                </>
              );
            })()}
          </div>
        )}
      </MobileSheet>

      {/* اجتماع فوري — اختيار المدعوين ثم إنشاء حقيقي عبر /api/meetings */}
      <MobileSheet open={instantOpen} onClose={() => setInstantOpen(false)} title="اجتماع فوري" ariaLabel="اجتماع فوري">
        <div dir="rtl">
          <p className="mb-2 text-[12.5px] leading-relaxed text-[var(--text-muted)]">اختر من تدعوهم — أو ابدأ بلا دعوات وشارك الرابط لاحقاً.</p>
          <div className="flex flex-wrap gap-1.5">
            {onlineStaff.filter((s) => !s.isSelf).map((s) => {
              const on = inviteSel.includes(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setInviteSel((prev) => (on ? prev.filter((x) => x !== s.id) : [...prev, s.id]))}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-semibold ${on ? 'border-[var(--accent-d)] bg-[var(--accent-d)] text-white' : 'border-[var(--border-subtle)] bg-[var(--card-surface)] text-[var(--text-secondary)]'}`}
                >
                  {on && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                  {s.fullName}
                  {s.online ? '' : ' · غير متصل'}
                </button>
              );
            })}
            {onlineStaff.filter((s) => !s.isSelf).length === 0 && (
              <span className="text-[12.5px] text-[var(--text-muted)]">لا يوجد فريق متاح للدعوة الآن</span>
            )}
          </div>
          <button
            type="button"
            disabled={creating}
            onClick={() => void startInstant()}
            className="mt-4 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-[13px] bg-[var(--accent)] text-[15px] font-bold text-white disabled:opacity-60"
          >
            <Video className="h-[21px] w-[21px]" aria-hidden="true" />
            {creating ? 'جارٍ البدء…' : 'بدء الاجتماع الآن'}
          </button>
        </div>
      </MobileSheet>
    </MobileScreen>
  );
}

/* ─── شاشة الصوت اللاسلكي (W-08.1) — منطق VO-1 نفسه عبر useVoiceOffice ─── */
function MobilePttScreen({
  initialMode, onBack,
}: {
  initialMode: 'all' | 'one';
  onBack: () => void;
}) {
  const v = useVoiceOffice();
  const [mode, setMode] = useState<'all' | 'one'>(initialMode);
  const [targetId, setTargetId] = useState('');
  const [staff, setStaff] = useState<OnlineStaff[]>([]);
  const [pages, setPages] = useState<PageLogEntry[]>([]);
  const [elapsed, setElapsed] = useState(0);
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
    return () => {
      clearInterval(a);
      clearInterval(b);
    };
  }, [loadStaff, loadPages]);

  const wasTransmitting = useRef(false);
  useEffect(() => {
    if (wasTransmitting.current && !v.transmitting) {
      setElapsed(0);
      const t = setTimeout(loadPages, 600);
      return () => clearTimeout(t);
    }
    wasTransmitting.current = !!v.transmitting;
  }, [v.transmitting, loadPages]);

  useEffect(() => {
    if (!v.transmitting) return;
    const t = setInterval(() => setElapsed((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [v.transmitting]);

  const others = useMemo(() => staff.filter((s) => !s.isSelf), [staff]);
  const speakerNames = useMemo(() => v.speakers.map((s) => s.name), [v.speakers]);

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

  const stateText = v.transmitting
    ? v.transmitting.kind === 'all'
      ? T.transmittingAll
      : T.transmittingOne
    : speakerNames.length > 0
      ? `${speakerNames.join('، ')} — ${T.speakingNow}`
      : v.status === 'in'
        ? 'اضغط مطولًا على الميكروفون للتحدث'
        : v.status === 'connecting'
          ? T.connecting
          : T.outOffice;

  const timerText = v.transmitting
    ? `${String(Math.floor(elapsed / 60)).padStart(2, '0')}:${String(elapsed % 60).padStart(2, '0')}`
    : '';

  return (
    <MobileScreen
      title="الصوت اللاسلكي"
      onBack={onBack}
      actions={<span className="shrink-0 text-[12px] font-bold text-[var(--accent)]">Push-to-Talk</span>}
    >
      <div className="px-3.5 pb-5 pt-1.5" dir="rtl">
        {/* مبدّل الوضع — تصميم .segm */}
        <div className="flex rounded-[13px] border border-[var(--border-subtle)] bg-[var(--card-surface)] p-[3px]" role="group" aria-label="وضع الإرسال">
          {(
            [
              { key: 'all' as const, label: 'بث للكل' },
              { key: 'one' as const, label: 'نداء مباشر' },
            ]
          ).map((o) => (
            <button
              key={o.key}
              type="button"
              onClick={() => setMode(o.key)}
              aria-pressed={mode === o.key}
              className={`min-h-[44px] flex-1 rounded-[10px] text-[13px] font-bold ${
                mode === o.key
                  ? 'bg-[var(--accent-d)] text-white'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>

        {/* اختيار الشخص — شرائح التصميم */}
        {mode === 'one' && (
          <>
            <div className="mb-[7px] mt-3.5 text-[12.5px] font-bold text-[var(--text-secondary)]">نداء إلى</div>
            <div className="flex flex-wrap gap-1.5">
              {others.length === 0 && (
                <span className="text-[12.5px] text-[var(--text-muted)]">…</span>
              )}
              {others.map((s) => {
                const selected = targetId === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    disabled={!s.online}
                    onClick={() => setTargetId(s.id)}
                    aria-pressed={selected}
                    className={`flex min-h-[38px] items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-semibold disabled:opacity-40 ${
                      selected
                        ? 'border-[var(--accent-d)] bg-[var(--accent-d)] text-white'
                        : 'border-[var(--border-subtle)] bg-[var(--card-surface)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <span className={`h-2 w-2 rounded-full ${s.online ? 'bg-[var(--ok)]' : 'bg-[var(--text-muted)]'}`} aria-hidden="true" />
                    {s.fullName}
                    {!s.online && <span className="text-[11px]">— غير متصل</span>}
                  </button>
                );
              })}
            </div>
          </>
        )}

        {/* مسرح الميكروفون */}
        <div className="flex flex-col items-center px-0 pb-1.5 pt-[18px]">
          {v.serverReady === false ? (
            <div className="w-full rounded-2xl border border-[var(--warn)]/40 bg-[var(--warn)]/10 px-3.5 py-[13px] text-[12.5px] leading-[1.9] text-[var(--text-secondary)]">
              {T.serverNotReady}
            </div>
          ) : v.status !== 'in' ? (
            <>
              <button
                type="button"
                onClick={() => void v.enterOffice()}
                disabled={v.status === 'connecting'}
                className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-[13px] bg-[var(--accent)] text-[15px] font-bold text-white disabled:opacity-50"
              >
                <LogIn className="h-5 w-5" aria-hidden="true" />
                {v.status === 'connecting' ? T.connecting : T.enterOffice}
              </button>
              <p className="mt-3 text-center text-[12.5px] leading-relaxed text-[var(--text-muted)]">{T.outOffice}</p>
            </>
          ) : (
            <>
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
                className={`grid h-[148px] w-[148px] touch-none select-none place-items-center rounded-full border-[3px] transition ${
                  v.transmitting
                    ? 'border-[var(--bad)] bg-[var(--bad)]/15 text-[var(--bad)]'
                    : canTransmit
                      ? 'border-[var(--border-subtle)] bg-[var(--card-surface)] text-[var(--accent)]'
                      : 'cursor-not-allowed border-[var(--border-subtle)] bg-[var(--card-surface)] text-[var(--text-muted)] opacity-60'
                }`}
              >
                <Mic className="h-[52px] w-[52px]" strokeWidth={1.8} aria-hidden="true" />
              </button>

              {/* موجة الإرسال/التحدّث */}
              <div className="mt-2 flex h-[30px] items-end gap-[3px]" aria-hidden="true">
                {(v.transmitting || speakerNames.length > 0) &&
                  [0.5, 0.9, 0.35, 0.75, 0.55, 1, 0.45, 0.8, 0.6, 0.95, 0.4, 0.7].map((d, i) => (
                    <span
                      key={i}
                      className="w-1 animate-pulse rounded-full bg-[var(--bad)]"
                      style={{ height: `${6 + d * 22}px`, animationDelay: `${i * 90}ms` }}
                    />
                  ))}
              </div>

              <div className="mt-3.5 min-h-[24px] text-center text-[14px] font-bold text-[var(--text-main)]" aria-live="polite">
                {stateText}
              </div>
              <div className="min-h-[18px] text-[12px] tabular-nums text-[var(--text-muted)]">
                {timerText && <bdi dir="ltr">{timerText}</bdi>}
              </div>

              <div className="mt-1 flex items-center gap-2">
                {!v.canPlaybackAudio && (
                  <button
                    type="button"
                    onClick={() => void v.enableAudio()}
                    className="flex min-h-[44px] items-center gap-1.5 rounded-full border border-[var(--border-subtle)] px-3.5 text-[12.5px] font-semibold text-[var(--text-main)]"
                  >
                    <Volume2 className="h-4 w-4" aria-hidden="true" />
                    تفعيل الصوت
                  </button>
                )}
                <button
                  type="button"
                  onClick={v.leaveOffice}
                  className="flex min-h-[44px] items-center gap-1.5 rounded-full border border-[var(--border-subtle)] px-3.5 text-[12.5px] font-semibold text-[var(--bad)]"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  {T.leaveOffice}
                </button>
              </div>
            </>
          )}
        </div>

        {/* ملاحظة الوضعين — نصّ التصميم */}
        <div className="mt-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-surface)] px-3.5 py-[13px] text-[12.5px] leading-[1.9] text-[var(--text-secondary)]">
          وضعان فقط كما اعتُمد: <b className="text-[var(--text-main)]">بث للكل</b> أو <b className="text-[var(--text-main)]">نداء مباشر</b> لشخص واحد — لا قنوات دائمة مفتوحة. الإرسال يعمل أثناء الضغط فقط.
        </div>

        {/* سجلّ الإرسالات */}
        <h3 className="mb-2 mt-[18px] text-[12px] font-bold text-[var(--text-muted)]">سجل الإرسالات</h3>
        {pages.length === 0 ? (
          <p className="px-0.5 text-[12.5px] text-[var(--text-muted)]">{T.recentEmpty}</p>
        ) : (
          <div>
            {pages.map((p) => (
              <div key={p.id} className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] px-0.5 py-[11px]">
                <Avatar name={p.actorName} seed={p.actorName} size={32} />
                <span className="min-w-0 flex-1 truncate text-[13px] text-[var(--text-secondary)]">
                  <b className="text-[var(--text-main)]">{p.actorName}</b>{' '}
                  · {p.mode === 'broadcast' ? T.pageBroadcast : `${T.pageDirectPrefix} ${p.targetName || ''}`}
                </span>
                <span className="shrink-0 text-[12px] tabular-nums text-[var(--text-muted)]">
                  <bdi dir="ltr">{fmtTime(p.at)}</bdi>
                </span>
              </div>
            ))}
          </div>
        )}
        <p className="mt-3 text-[11.5px] leading-[1.8] text-[var(--text-muted)]">{T.noRecordingNote}</p>
      </div>
    </MobileScreen>
  );
}
