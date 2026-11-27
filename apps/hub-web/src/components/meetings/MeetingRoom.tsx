'use client';

/**
 * غرفة الاجتماع (VO-2) — LiveKit فوق البنية المستضافة ذاتياً من VO-1.
 *
 * - وضع الفيديو: ينشر الكاميرا والميكروفون عند الدخول.
 * - وضع الصوت: لا يطلب الكاميرا إطلاقاً عند الدخول (قرار المالك لاجتماع
 *   العميل) — وزر «تشغيل الكاميرا» يرقّي أثناء المكالمة لأن الغرفة
 *   واحدة والمنحة عامة.
 * - لا تسجيل من أي نوع: لا Egress ولا أي استدعاء تسجيل هنا أو في
 *   الرموز (منحة نشر/اشتراك فقط).
 * - الحالة كلها من أحداث الغرفة الفعلية (مشاركون/مسارات/متحدث نشط).
 */
import React, { useEffect, useRef, useState } from 'react';
// @ts-ignore — livekit-client اختيارية؛ تُثبَّت في بيئة الإنتاج فقط
import { Room, RoomEvent, Track, type Participant, type RemoteTrack } from 'livekit-client';
import { Mic, MicOff, PhoneOff, Video, VideoOff, Volume2 } from 'lucide-react';
import { AR } from '../../lib/i18n/ar';
import type { MeetingMode } from '../../lib/meetings/model';
import { notify } from '../overlay/notify';

export interface MeetingRoomProps {
  token: string;
  url: string;
  mode: MeetingMode;
  title: string;
  /** المنظّم يرى «إنهاء للجميع» (يُنهي الاجتماع خادمياً ثم يخرج). */
  isOrganizer?: boolean;
  onLeave: () => void;
  onEnd?: () => Promise<void> | void;
  /** وضع المعاينة الثابتة (حزام الالتقاط) — بلاطات توضيحية بلا اتصال. */
  preview?: boolean;
}

interface Tile {
  identity: string;
  name: string;
  isLocal: boolean;
  micOn: boolean;
  camOn: boolean;
  speaking: boolean;
  videoTrack: any | null;
}

function snapshot(room: Room): Tile[] {
  const all: Participant[] = [room.localParticipant, ...Array.from(room.remoteParticipants.values())];
  return all.map((p) => {
    const camPub: any = p.getTrackPublication(Track.Source.Camera);
    const micPub: any = p.getTrackPublication(Track.Source.Microphone);
    return {
      identity: p.identity,
      name: p.name || p.identity,
      isLocal: p === (room.localParticipant as any),
      micOn: !!micPub && !micPub.isMuted,
      camOn: !!camPub && !camPub.isMuted && !!camPub.track,
      speaking: p.isSpeaking,
      videoTrack: camPub?.track || null,
    };
  });
}

function VideoEl({ track }: { track: any }) {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !track) return;
    track.attach(el);
    return () => {
      track.detach(el);
    };
  }, [track]);
  return <video ref={ref} autoPlay playsInline muted={false} className="h-full w-full object-cover" />;
}

export function MeetingRoom({ token, url, mode, title, isOrganizer = false, onLeave, onEnd, preview = false }: MeetingRoomProps) {
  const [tiles, setTiles] = useState<Tile[]>([]);
  const [connected, setConnected] = useState(false);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(mode === 'video');
  const [elapsed, setElapsed] = useState(0);
  const roomRef = useRef<Room | null>(null);
  const audioSinkRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (preview) {
      setConnected(true);
      setTiles([
        { identity: 'p1', name: 'أنت', isLocal: true, micOn: true, camOn: mode === 'video', speaking: false, videoTrack: null },
        { identity: 'p2', name: 'ضيف — عميل', isLocal: false, micOn: true, camOn: mode === 'video', speaking: true, videoTrack: null },
        { identity: 'p3', name: 'Denis', isLocal: false, micOn: false, camOn: false, speaking: false, videoTrack: null },
      ]);
      return;
    }
    const room = new Room({ adaptiveStream: true, dynacast: true });
    roomRef.current = room;
    let disposed = false;
    const startedAt = Date.now();
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 1000);

    const refresh = () => {
      if (!disposed) setTiles(snapshot(room));
    };
    const attachAudio = (_track: RemoteTrack, pub: any, participant: any) => {
      if (pub?.kind === Track.Kind.Audio && audioSinkRef.current) {
        const el = _track.attach();
        audioSinkRef.current.appendChild(el);
      }
      refresh();
    };
    const detachAudio = (track: RemoteTrack) => {
      track.detach().forEach((el: HTMLMediaElement) => el.remove());
      refresh();
    };

    room
      .on(RoomEvent.ParticipantConnected, refresh)
      .on(RoomEvent.ParticipantDisconnected, refresh)
      .on(RoomEvent.TrackSubscribed, attachAudio)
      .on(RoomEvent.TrackUnsubscribed, detachAudio)
      .on(RoomEvent.TrackMuted, refresh)
      .on(RoomEvent.TrackUnmuted, refresh)
      .on(RoomEvent.ActiveSpeakersChanged, refresh)
      .on(RoomEvent.LocalTrackPublished, refresh)
      .on(RoomEvent.LocalTrackUnpublished, refresh)
      .on(RoomEvent.Disconnected, () => {
        if (!disposed) onLeave();
      });

    (async () => {
      try {
        await room.connect(url, token);
        // الصوت دائماً؛ الكاميرا في وضع الفيديو فقط — وضع الصوت لا
        // يطلب إذن الكاميرا إطلاقاً عند الدخول (قرار المالك).
        await room.localParticipant.setMicrophoneEnabled(true);
        if (mode === 'video') await room.localParticipant.setCameraEnabled(true);
        if (!disposed) {
          setConnected(true);
          refresh();
        }
      } catch (err) {
        if (!disposed) notify({ title: AR.meetings.roomConnectFailed, kind: 'error' });
      }
    })();

    return () => {
      disposed = true;
      clearInterval(timer);
      room.disconnect().catch(() => {});
      roomRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preview]);

  const toggleMic = async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !micOn;
    try {
      await room.localParticipant.setMicrophoneEnabled(next);
      setMicOn(next);
    } catch {
      notify({ title: AR.meetings.roomMicDenied, kind: 'error' });
    }
  };

  const toggleCam = async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !camOn;
    try {
      await room.localParticipant.setCameraEnabled(next);
      setCamOn(next);
    } catch {
      notify({ title: AR.meetings.roomMicDenied, kind: 'error' });
    }
  };

  const leave = () => {
    roomRef.current?.disconnect().catch(() => {});
    onLeave();
  };

  const endForAll = async () => {
    try {
      if (onEnd) await onEnd();
    } finally {
      leave();
    }
  };

  const mm = String(Math.floor(elapsed / 60)).padStart(2, '0');
  const ss = String(elapsed % 60).padStart(2, '0');

  return (
    <section className="flex flex-col gap-4" aria-label={title}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-2 rounded-full bg-[color-mix(in_srgb,var(--bad)_15%,transparent)] px-3 py-1 text-xs font-bold text-[var(--bad)]">
            <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--bad)]" />
            {AR.meetings.roomLive} · {mm}:{ss}
          </span>
          <h2 className="text-base font-bold text-[var(--text-main)]">{title}</h2>
        </div>
        {mode === 'audio' && <span className="text-xs text-[var(--text-muted)]">{AR.meetings.roomAudioOnly}</span>}
      </div>

      {!connected && !preview ? (
        <p className="py-10 text-center text-sm text-[var(--text-muted)]">{AR.meetings.roomConnecting}</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {tiles.map((t) => (
            <div
              key={t.identity}
              className={`relative aspect-video overflow-hidden rounded-2xl border bg-[var(--card-elevated)] ${
                t.speaking ? 'border-[var(--accent)]' : 'border-[var(--border-subtle)]'
              }`}
            >
              {t.camOn && t.videoTrack ? (
                <VideoEl track={t.videoTrack} />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-[var(--text-muted)]">
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--card-surface)] text-base font-bold text-[var(--text-main)]">
                    {(t.name || '?').slice(0, 1)}
                  </span>
                  {t.camOn && <Video className="h-4 w-4" aria-hidden />}
                </div>
              )}
              <div className="absolute bottom-2 right-2 flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-bold text-white">
                {t.micOn ? <Mic className="h-3 w-3" aria-hidden /> : <MicOff className="h-3 w-3" aria-hidden />}
                <span>{t.isLocal ? AR.meetings.roomYou : t.name}</span>
                {t.speaking && <Volume2 className="h-3 w-3" aria-hidden />}
              </div>
            </div>
          ))}
        </div>
      )}

      <div ref={audioSinkRef} className="hidden" aria-hidden />

      <div className="flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={toggleMic}
          aria-label={AR.meetings.roomMic}
          className={`flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-full border px-4 text-sm font-bold ${
            micOn
              ? 'border-[var(--border-subtle)] bg-[var(--card-surface)] text-[var(--text-main)]'
              : 'border-transparent bg-[color-mix(in_srgb,var(--bad)_18%,transparent)] text-[var(--bad)]'
          }`}
        >
          {micOn ? <Mic className="h-5 w-5" aria-hidden /> : <MicOff className="h-5 w-5" aria-hidden />}
          {AR.meetings.roomMic}
        </button>
        <button
          type="button"
          onClick={toggleCam}
          aria-label={camOn ? AR.meetings.roomCam : AR.meetings.roomEnableCam}
          className={`flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-full border px-4 text-sm font-bold ${
            camOn
              ? 'border-[var(--border-subtle)] bg-[var(--card-surface)] text-[var(--text-main)]'
              : 'border-[var(--border-subtle)] bg-[var(--card-surface)] text-[var(--text-muted)]'
          }`}
        >
          {camOn ? <Video className="h-5 w-5" aria-hidden /> : <VideoOff className="h-5 w-5" aria-hidden />}
          {camOn ? AR.meetings.roomCam : AR.meetings.roomEnableCam}
        </button>
        <button
          type="button"
          onClick={leave}
          className="flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[var(--bad)] px-5 text-sm font-bold text-white"
        >
          <PhoneOff className="h-5 w-5" aria-hidden />
          {AR.meetings.roomLeave}
        </button>
        {isOrganizer && onEnd && (
          <button
            type="button"
            onClick={endForAll}
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[var(--bad)] px-5 text-sm font-bold text-[var(--bad)]"
          >
            {AR.meetings.roomEnd}
          </button>
        )}
      </div>
    </section>
  );
}
