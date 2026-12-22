'use client';

/**
 * قسم الاجتماعات (VO-2) — بنموذج Microsoft Teams كما اعتمده المالك:
 * تقويم (شهري/أسبوعي)، اجتماع لحظي، جدولة، قائمة قادمة/سابقة، ودخول
 * الغرفة. كل الحالة من الخادم (hub.meetings + المشاركون) — لا حالة
 * محلية وهمية؛ والحالة الظاهرة (قادم/مباشر/انتهى/ملغي) محسوبة من
 * الصفوف بنموذج lib/meetings/model النقي.
 *
 * اجتماعات العملاء (من زر المحادثة) تظهر هنا بنوع «عميل» مع نمطها،
 * ومنظّمها يدخل غرفتها من هنا بنفس مسار الرموز.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Clock, Plus, Users, Video, Volume2, Zap } from 'lucide-react';
import { apiFetch } from '../../lib/apiFetch';
import { AR } from '../../lib/i18n/ar';
import {
  meetingState,
  meetingsOnDay,
  monthGrid,
  sameDay,
  sortMeetings,
  startOfDay,
  type MeetingRow,
  type MeetingState,
} from '../../lib/meetings/model';
import { notify } from '../overlay/notify';
import { useOverlay } from '../overlay/OverlayProvider';
import { MeetingRoom } from './MeetingRoom';
import { ScheduleMeetingDialog, type ScheduleDraft } from './ScheduleMeetingDialog';
import { InstantMeetingDialog } from './InstantMeetingDialog';
import type { StaffOption } from './StaffPicker';

export interface MeetingsPreviewData {
  meetings: MeetingRow[];
  staff: StaffOption[];
}

interface RoomSession {
  meeting: MeetingRow;
  token: string;
  url: string;
  preview?: boolean;
}

const WEEKDAYS = ['الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت', 'الأحد'];

function fmtTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
}

function stateBadge(state: MeetingState) {
  switch (state) {
    case 'live':
      return <span className="rounded-full bg-[color-mix(in_srgb,var(--bad)_15%,transparent)] px-2 py-0.5 text-[11px] font-bold text-[var(--bad)]">{AR.meetings.liveBadge}</span>;
    case 'upcoming':
      return <span className="rounded-full bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] px-2 py-0.5 text-[11px] font-bold text-[var(--accent)]">{AR.meetings.upcomingBadge}</span>;
    case 'ended':
      return <span className="rounded-full bg-[var(--card-elevated)] px-2 py-0.5 text-[11px] font-bold text-[var(--text-muted)]">{AR.meetings.ended}</span>;
    case 'cancelled':
      return <span className="rounded-full bg-[var(--card-elevated)] px-2 py-0.5 text-[11px] font-bold text-[var(--text-muted)]">{AR.meetings.cancelled}</span>;
  }
}

export function MeetingsSection({ canCreate, previewData }: { canCreate: boolean; previewData?: MeetingsPreviewData }) {
  const { ask } = useOverlay();
  const [meetings, setMeetings] = useState<MeetingRow[]>(previewData?.meetings || []);
  const [staff, setStaff] = useState<StaffOption[]>(previewData?.staff || []);
  const [loading, setLoading] = useState(!previewData);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<'month' | 'week'>('month');
  const [cursor, setCursor] = useState(() => startOfDay(new Date()));
  const [selectedDay, setSelectedDay] = useState(() => startOfDay(new Date()));
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [instantOpen, setInstantOpen] = useState(false);
  const [room, setRoom] = useState<RoomSession | null>(null);
  const nowMs = Date.now();

  const load = useCallback(async () => {
    if (previewData) return;
    setLoading(true);
    try {
      const [mRes, sRes] = await Promise.all([apiFetch('/api/meetings'), apiFetch('/api/voice/online')]);
      const mJson = await mRes.json().catch(() => ({}));
      if (!mRes.ok) {
        setError(mJson?.error || AR.meetings.loadFailed);
        setMeetings([]);
      } else {
        setError(null);
        setMeetings(mJson.meetings || []);
      }
      if (sRes.ok) {
        const sJson = await sRes.json();
        setStaff((sJson.staff || []).map((s: any) => ({ id: s.id, fullName: s.fullName, online: !!s.online, isSelf: !!s.isSelf })));
      }
    } catch {
      setError(AR.meetings.loadFailed);
    } finally {
      setLoading(false);
    }
  }, [previewData]);

  useEffect(() => {
    load();
  }, [load]);

  const withState = useMemo(
    () => meetings.map((m) => ({ m, state: meetingState(m, nowMs) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [meetings]
  );
  const upcoming = useMemo(
    () => sortMeetings(withState.filter((x) => x.state === 'live' || x.state === 'upcoming').map((x) => x.m)),
    [withState]
  );
  const past = useMemo(
    () => sortMeetings(withState.filter((x) => x.state === 'ended' || x.state === 'cancelled').map((x) => x.m)).reverse(),
    [withState]
  );
  const todayCount = useMemo(() => meetingsOnDay(meetings, new Date()).filter((m) => meetingState(m, nowMs) !== 'cancelled').length, [meetings, nowMs]);
  const nextMeeting = upcoming[0] || null;
  const onlineCount = staff.filter((s) => s.online).length;
  const grid = useMemo(() => monthGrid(cursor.getFullYear(), cursor.getMonth()), [cursor]);
  const weekDays = useMemo(() => {
    const monday = new Date(selectedDay);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    return Array.from({ length: 7 }, (_, i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i));
  }, [selectedDay]);
  const visibleDays = view === 'month' ? grid : weekDays;
  const dayMeetings = useMemo(() => sortMeetings(meetingsOnDay(meetings, selectedDay)), [meetings, selectedDay]);

  const join = async (m: MeetingRow) => {
    if (previewData) {
      setRoom({ meeting: m, token: 'preview', url: 'wss://preview', preview: true });
      return;
    }
    try {
      const res = await apiFetch(`/api/meetings/${m.id}/token`, { method: 'POST' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify({ title: json?.error || AR.meetings.roomConnectFailed, kind: 'error' });
        return;
      }
      setRoom({ meeting: m, token: json.token, url: json.url });
    } catch {
      notify({ title: AR.meetings.roomConnectFailed, kind: 'error' });
    }
  };

  const endFromRoom = async () => {
    if (!room || previewData) return;
    await apiFetch(`/api/meetings/${room.meeting.id}/end`, { method: 'POST' }).catch(() => {});
    notify({ title: AR.meetings.endedOk, kind: 'success' });
    load();
  };

  const endOrCancel = async (m: MeetingRow, state: MeetingState) => {
    const res = await ask({
      title: state === 'upcoming' ? AR.meetings.cancelMeeting + '؟' : AR.meetings.endMeeting + '؟',
      body: m.title,
      danger: true,
    });
    if (!res.confirmed) return;
    const r = await apiFetch(`/api/meetings/${m.id}/end`, { method: 'POST' });
    if (r.ok) {
      notify({ title: state === 'upcoming' ? AR.meetings.cancelledOk : AR.meetings.endedOk, kind: 'success' });
      load();
    } else {
      const j = await r.json().catch(() => ({}));
      notify({ title: j?.error || AR.meetings.createFailed, kind: 'error' });
    }
  };

  const createScheduled = async (draft: ScheduleDraft): Promise<boolean> => {
    const res = await apiFetch('/api/meetings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: draft.title, starts_at: draft.startsAt, ends_at: draft.endsAt, invitee_ids: draft.inviteeIds }),
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      notify({ title: j?.error || AR.meetings.createFailed, kind: 'error' });
      return false;
    }
    notify({ title: AR.meetings.createdOk, kind: 'success' });
    load();
    return true;
  };

  const startInstant = async (inviteeIds: string[]): Promise<boolean> => {
    const now = new Date();
    const res = await apiFetch('/api/meetings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: AR.meetings.instantDefaultTitle,
        starts_at: now.toISOString(),
        ends_at: new Date(now.getTime() + 60 * 60_000).toISOString(),
        invitee_ids: inviteeIds,
        instant: true,
      }),
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      notify({ title: j?.error || AR.meetings.createFailed, kind: 'error' });
      return false;
    }
    const j = await res.json();
    load();
    if (j?.meeting) join(j.meeting as MeetingRow);
    return true;
  };

  if (room) {
    return (
      <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-5">
        <MeetingRoom
          token={room.token}
          url={room.url}
          mode={room.meeting.mode}
          title={room.meeting.title}
          isOrganizer={room.meeting.my_role === 'organizer'}
          preview={room.preview}
          onLeave={() => {
            setRoom(null);
            load();
          }}
          onEnd={room.meeting.my_role === 'organizer' ? endFromRoom : undefined}
        />
      </div>
    );
  }

  const renderMeetingRow = (m: MeetingRow) => {
    const state = meetingState(m, nowMs);
    const joinable = state === 'live' || state === 'upcoming';
    return (
      <li key={m.id} className="flex flex-col gap-2 border-b border-[var(--border-subtle)] py-3 last:border-b-0">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-[var(--text-main)]">{m.title}</p>
            <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
              <span className="flex items-center gap-1">
                <Clock className="h-3 w-3" aria-hidden />
                {fmtTime(m.starts_at)} – {fmtTime(m.ends_at)}
              </span>
              <span>{m.kind === 'client' ? AR.meetings.clientBadge : AR.meetings.internalBadge}</span>
              <span className="flex items-center gap-1">
                {m.mode === 'video' ? <Video className="h-3 w-3" aria-hidden /> : <Volume2 className="h-3 w-3" aria-hidden />}
                {m.mode === 'video' ? AR.meetings.videoMeeting : AR.meetings.audioMeeting}
              </span>
            </p>
          </div>
          {stateBadge(state)}
        </div>
        {m.participants && m.participants.length > 0 && (
          <p className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
            <Users className="h-3 w-3" aria-hidden />
            {m.participants.map((p) => (
              <span key={p.staff_id} className="rounded-full bg-[var(--card-elevated)] px-2 py-0.5">
                {p.full_name}
                {p.joined_at ? ` · ${AR.meetings.joinedMark}` : ''}
              </span>
            ))}
          </p>
        )}
        {joinable && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => join(m)}
              className="flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--accent)] px-4 text-sm font-bold text-white"
            >
              <Video className="h-4 w-4" aria-hidden />
              {AR.meetings.join}
            </button>
            {m.my_role === 'organizer' && (
              <button
                type="button"
                onClick={() => endOrCancel(m, state)}
                className="flex min-h-[44px] items-center rounded-full border border-[var(--border-subtle)] px-4 text-sm font-bold text-[var(--bad)]"
              >
                {state === 'upcoming' ? AR.meetings.cancelMeeting : AR.meetings.endMeeting}
              </button>
            )}
          </div>
        )}
      </li>
    );
  };

  return (
    <div className="flex flex-col gap-5">
      {canCreate && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setScheduleOpen(true)}
            className="flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--accent)] px-5 text-sm font-bold text-white"
          >
            <Plus className="h-4 w-4" aria-hidden />
            {AR.meetings.schedule}
          </button>
          <button
            type="button"
            onClick={() => setInstantOpen(true)}
            className="flex min-h-[44px] items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--card-surface)] px-5 text-sm font-bold text-[var(--text-main)]"
          >
            <Zap className="h-4 w-4" aria-hidden />
            {AR.meetings.instant}
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: AR.meetings.statToday, value: String(todayCount) },
          { label: AR.meetings.statNext, value: nextMeeting ? `${fmtTime(nextMeeting.starts_at)} — ${nextMeeting.title}` : '—' },
          { label: AR.meetings.statAvailable, value: `${onlineCount} ${AR.meetings.ofMembers(onlineCount, staff.length)}` },
          { label: AR.meetings.upcoming, value: String(upcoming.length) },
        ].map((s) => (
          <div key={s.label} className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-4">
            <p className="text-[11px] font-bold text-[var(--text-muted)]">{s.label}</p>
            <p className="mt-1 truncate text-lg font-bold text-[var(--text-main)]">{s.value}</p>
          </div>
        ))}
      </div>

      {error ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--card-surface)] p-5 text-sm text-[var(--text-muted)]">{error}</div>
      ) : loading ? (
        <p className="py-8 text-center text-sm text-[var(--text-muted)]">…</p>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[1fr_380px]">
          <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-5" aria-label={AR.meetings.calendar}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-base font-bold text-[var(--text-main)]">
                <CalendarDays className="h-5 w-5" aria-hidden />
                {AR.meetings.calendar} — {cursor.toLocaleDateString('ar-SY-u-nu-latn', { month: 'long', year: 'numeric' })}
              </h2>
              <div className="flex items-center gap-2">
                <div className="flex overflow-hidden rounded-full border border-[var(--border-subtle)]">
                  {(['week', 'month'] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setView(v)}
                      aria-pressed={view === v}
                      className={`min-h-[44px] px-4 text-sm font-bold ${view === v ? 'bg-[var(--accent)] text-white' : 'text-[var(--text-muted)]'}`}
                    >
                      {v === 'week' ? AR.meetings.weekly : AR.meetings.monthly}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const t = startOfDay(new Date());
                    setCursor(t);
                    setSelectedDay(t);
                  }}
                  className="min-h-[44px] rounded-full border border-[var(--border-subtle)] px-4 text-sm font-bold text-[var(--text-main)]"
                >
                  {AR.meetings.todayBtn}
                </button>
                <button
                  type="button"
                  aria-label="prev"
                  onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[var(--border-subtle)] text-[var(--text-main)]"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden />
                </button>
                <button
                  type="button"
                  aria-label="next"
                  onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[var(--border-subtle)] text-[var(--text-main)]"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden />
                </button>
              </div>
            </div>
            <div className="mb-1 grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-[var(--text-muted)]">
              {WEEKDAYS.map((d) => (
                <span key={d} className="py-1">{d}</span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {visibleDays.map((day) => {
                const dayMs = meetingsOnDay(meetings, day).filter((m) => meetingState(m, nowMs) !== 'cancelled');
                const isSel = sameDay(day, selectedDay);
                const isToday = sameDay(day, new Date());
                const inMonth = day.getMonth() === cursor.getMonth();
                return (
                  <button
                    key={day.toISOString()}
                    type="button"
                    onClick={() => {
                      setSelectedDay(startOfDay(day));
                      setCursor(new Date(day.getFullYear(), day.getMonth(), 1));
                    }}
                    aria-pressed={isSel}
                    className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl border text-sm ${
                      isSel
                        ? 'border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_12%,transparent)] font-bold text-[var(--text-main)]'
                        : `border-transparent ${inMonth ? 'text-[var(--text-main)]' : 'text-[var(--text-muted)] opacity-50'}`
                    }`}
                  >
                    <span className={isToday ? 'flex h-6 w-6 items-center justify-center rounded-full bg-[var(--accent)] font-bold text-white' : ''}>{day.getDate()}</span>
                    {dayMs.length > 0 && (
                      <span className="flex items-center gap-0.5">
                        {dayMs.slice(0, 3).map((m) => (
                          <span key={m.id} className={`h-1.5 w-1.5 rounded-full ${m.kind === 'client' ? 'bg-[var(--warn)]' : 'bg-[var(--accent)]'}`} />
                        ))}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <div className="mt-4 border-t border-[var(--border-subtle)] pt-3">
              <h3 className="mb-1 text-sm font-bold text-[var(--text-main)]">
                {AR.meetings.dayMeetings} — {selectedDay.toLocaleDateString('ar-SY-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' })}
              </h3>
              {dayMeetings.length === 0 ? (
                <p className="py-2 text-xs text-[var(--text-muted)]">{AR.meetings.noDay}</p>
              ) : (
                <ul>{dayMeetings.map(renderMeetingRow)}</ul>
              )}
            </div>
          </section>

          <div className="flex flex-col gap-5">
            <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-5" aria-label={AR.meetings.upcoming}>
              <h2 className="mb-2 text-base font-bold text-[var(--text-main)]">
                {AR.meetings.upcoming} · {upcoming.length}
              </h2>
              {upcoming.length === 0 ? (
                <p className="py-2 text-xs text-[var(--text-muted)]">{AR.meetings.noUpcoming}</p>
              ) : (
                <ul>{upcoming.map(renderMeetingRow)}</ul>
              )}
            </section>
            <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-5" aria-label={AR.meetings.past}>
              <h2 className="mb-2 text-base font-bold text-[var(--text-main)]">{AR.meetings.past}</h2>
              {past.length === 0 ? (
                <p className="py-2 text-xs text-[var(--text-muted)]">{AR.meetings.noPast}</p>
              ) : (
                <ul>{past.slice(0, 8).map(renderMeetingRow)}</ul>
              )}
            </section>
          </div>
        </div>
      )}

      <ScheduleMeetingDialog open={scheduleOpen} onClose={() => setScheduleOpen(false)} staff={staff} onSubmit={createScheduled} />
      <InstantMeetingDialog open={instantOpen} onClose={() => setInstantOpen(false)} staff={staff} onStart={startInstant} />
    </div>
  );
}
