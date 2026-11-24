'use client';

/**
 * صفحة انضمام ضيف اجتماع العميل (VO-2) — عامة بلا حساب وبلا تسجيل
 * دخول: بوابتها رمز الرابط الموقّع في ?t= وحده (يتحقق الخادم من
 * تجزئته المخزنة وحالة الاجتماع). الضيف يكتب اسمه وينضم — في وضع
 * الصوت لا تُطلب الكاميرا إطلاقاً، والترقية للفيديو أثناء المكالمة
 * بزرّ واحد لأن الغرفة واحدة.
 */
import React, { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { Video } from 'lucide-react';
import { AR } from '../../../lib/i18n/ar';
import type { MeetingMode, MeetingState } from '../../../lib/meetings/model';
import { MeetingRoom } from '../../../components/meetings/MeetingRoom';

interface PublicInfo {
  title: string;
  mode: MeetingMode;
  state: MeetingState;
  starts_at: string;
  organizer_name: string | null;
}

export default function GuestJoinPage() {
  const params = useParams<{ id: string }>();
  const search = useSearchParams();
  const t = search.get('t') || '';
  const [info, setInfo] = useState<PublicInfo | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [session, setSession] = useState<{ token: string; url: string } | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`/api/meetings/public/${params.id}?t=${encodeURIComponent(t)}`, { cache: 'no-store' });
        if (!res.ok) {
          setInvalid(true);
          return;
        }
        setInfo(await res.json());
      } catch {
        setInvalid(true);
      }
    })();
  }, [params.id, t]);

  const join = async () => {
    if (busy) return;
    setBusy(true);
    setJoinError(null);
    try {
      const res = await fetch(`/api/meetings/public/${params.id}/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ t, name: name.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setJoinError(json?.error || AR.meetings.guestInvalid);
        return;
      }
      setSession({ token: json.token, url: json.url });
    } catch {
      setJoinError(AR.meetings.roomConnectFailed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col justify-center px-4 py-10">
      <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-6">
        <div className="mb-5 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[color-mix(in_srgb,var(--accent)_15%,transparent)] text-[var(--accent)]">
            <Video className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <h1 className="text-base font-bold text-[var(--text-main)]">{AR.meetings.guestJoinTitle}</h1>
            <p className="text-[11px] text-[var(--text-muted)]">{AR.meetings.guestNoAccount}</p>
          </div>
        </div>

        {invalid ? (
          <p className="py-6 text-center text-sm font-bold text-[var(--bad)]">{AR.meetings.guestInvalid}</p>
        ) : !info ? (
          <p className="py-6 text-center text-sm text-[var(--text-muted)]">{AR.meetings.guestLoading}</p>
        ) : session ? (
          <MeetingRoom
            token={session.token}
            url={session.url}
            mode={info.mode}
            title={info.title}
            onLeave={() => setSession(null)}
          />
        ) : info.state === 'ended' ? (
          <p className="py-6 text-center text-sm font-bold text-[var(--text-muted)]">{AR.meetings.guestEnded}</p>
        ) : info.state === 'cancelled' ? (
          <p className="py-6 text-center text-sm font-bold text-[var(--bad)]">{AR.meetings.guestCancelled}</p>
        ) : (
          <div className="flex flex-col gap-4">
            <div>
              <p className="text-sm font-bold text-[var(--text-main)]">{info.title}</p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                {info.mode === 'video' ? AR.meetings.videoMeeting : AR.meetings.audioMeeting}
                {info.organizer_name ? ` · ${AR.meetings.guestWith(info.organizer_name)}` : ''}
              </p>
              {info.state === 'upcoming' && <p className="mt-2 text-xs text-[var(--warn)]">{AR.meetings.guestWaiting}</p>}
            </div>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-bold text-[var(--text-muted)]">{AR.meetings.guestNameLabel}</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={AR.meetings.guestNamePlaceholder}
                className="min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--card-surface)] px-3 py-2 text-sm text-[var(--text-main)] outline-none"
              />
            </label>
            {joinError && <p className="text-xs font-bold text-[var(--bad)]">{joinError}</p>}
            <button
              type="button"
              onClick={join}
              disabled={busy}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[var(--accent)] px-5 text-sm font-bold text-white disabled:opacity-50"
            >
              <Video className="h-4 w-4" aria-hidden />
              {AR.meetings.guestJoinBtn}
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
