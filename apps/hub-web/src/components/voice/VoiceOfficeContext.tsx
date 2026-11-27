'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
// @ts-ignore — livekit-client اختيارية؛ تُثبَّت في بيئة الإنتاج فقط
import { Room, RoomEvent, Track } from 'livekit-client';
// @ts-ignore
import type { RemoteTrack, RemoteTrackPublication, RemoteParticipant, Participant } from 'livekit-client';
import { supabase } from '../../lib/supabase';
import { apiFetch } from '../../lib/apiFetch';
import { useApp } from '../../context/AppContext';
import { notify } from '../overlay/notify';
import { AR } from '../../lib/i18n/ar';
import { OFFICE_ROOM, VOICE_SIGNAL_CHANNEL, type PageSignal } from '../../lib/voice/rooms';

/**
 * مزوّد المكتب الصوتي (VO-1) — يُركَّب في AppShell فوق كل التطبيق:
 *
 * - لا اتصال بأي غرفة حتى يدخل الموظف «المكتب الصوتي» صراحةً (زر الدخول):
 *   عندها يتصل بغرفة المكتب مشتركاً سامعاً فقط، والمايك ميت حتى يضغط
 *   زر النداء (Push-to-Talk) — لا قناة مفتوحة ولا نشر دائم.
 * - نداء البثّ: نشر المايك داخل غرفة المكتب أثناء الضغط فقط.
 * - النداء المباشر: غرفة منفصلة لكل زوج؛ الخادم يسجّل الحدث ويودع
 *   إشعار الجرس، وإشارة الانضمام اللحظية تُبثّ على قناة voice-pages
 *   (نمط قنوات البث في الصندوق) فيظهر للهدف تراكب النداء الوارد أينما كان.
 * - لا تسجيل للصوت في أي مسار.
 */

type OfficeStatus = 'out' | 'connecting' | 'in';
type Transmit = { kind: 'all' } | { kind: 'one'; targetId: string } | null;

interface VoiceOfficeValue {
  permitted: boolean;
  /** null = لم يُفحص بعد؛ false = الخادم بلا تهيئة LiveKit */
  serverReady: boolean | null;
  status: OfficeStatus;
  enterOffice: () => Promise<void>;
  leaveOffice: () => void;
  /** معرّفات من في غرفة المكتب الآن (من مشاركي LiveKit) */
  officePeerIds: string[];
  /** المتحدثون هذه اللحظة عبر الغرفتين */
  speakers: { id: string; name: string }[];
  transmitting: Transmit;
  startBroadcast: () => Promise<void>;
  startDirect: (targetId: string) => Promise<void>;
  stopTransmit: () => void;
  incoming: PageSignal | null;
  /** هل المنادِي حاضر الآن في غرفة النداء (صوته يصلك إن انضممت) */
  incomingLive: boolean;
  joinedIncoming: boolean;
  joinIncoming: () => Promise<void>;
  dismissIncoming: () => void;
  canPlaybackAudio: boolean;
  enableAudio: () => Promise<void>;
}

const Ctx = createContext<VoiceOfficeValue | null>(null);

export function useVoiceOffice(): VoiceOfficeValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useVoiceOffice outside VoiceOfficeProvider');
  return v;
}

async function fetchToken(room: string): Promise<{ token: string; url: string } | { error: string; status: number }> {
  const res = await apiFetch('/api/voice/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ room }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { error: data?.error || AR.voice.connectFailed, status: res.status };
  return { token: data.token, url: data.url };
}

export function VoiceOfficeProvider({ children }: { children: React.ReactNode }) {
  const { user } = useApp();
  const myId = user?.id || '';
  const myName = user?.full_name || '';
  const permitted = !!user?.permissions?.includes('meetings.view');

  const [serverReady, setServerReady] = useState<boolean | null>(null);
  const [status, setStatus] = useState<OfficeStatus>('out');
  const [officePeerIds, setOfficePeerIds] = useState<string[]>([]);
  const [speakers, setSpeakers] = useState<{ id: string; name: string }[]>([]);
  const [transmitting, setTransmitting] = useState<Transmit>(null);
  const [incoming, setIncoming] = useState<PageSignal | null>(null);
  const [incomingLive, setIncomingLive] = useState(false);
  const [joinedIncoming, setJoinedIncoming] = useState(false);
  const [canPlaybackAudio, setCanPlaybackAudio] = useState(true);

  const officeRoomRef = useRef<Room | null>(null);
  const pageRoomRef = useRef<Room | null>(null);
  /** لمن تعود غرفة النداء الحالية: نداء صادر مني أم وارد أستمع إليه */
  const pageRoomRoleRef = useRef<'out' | 'in' | null>(null);
  const roomSpeakersRef = useRef<Map<string, { id: string; name: string }[]>>(new Map());
  const signalChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const incomingRef = useRef<PageSignal | null>(null);
  const incomingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const audioSinkRef = useRef<HTMLDivElement | null>(null);
  const statusRef = useRef<OfficeStatus>('out');
  statusRef.current = status;
  incomingRef.current = incoming;

  /* ---------- أدوات الغرف ---------- */

  const wireRoom = useCallback((room: Room) => {
    room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack, _pub: RemoteTrackPublication, _p: RemoteParticipant) => {
      if (track.kind === Track.Kind.Audio) {
        const el = track.attach();
        el.setAttribute('data-voice-audio', '1');
        audioSinkRef.current?.appendChild(el);
      }
    });
    room.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
      track.detach().forEach((el: HTMLMediaElement) => el.remove());
    });
    room.on(RoomEvent.ActiveSpeakersChanged, (parts: Participant[]) => {
      roomSpeakersRef.current.set(
        room.name,
        parts.filter((p) => p.identity !== myId).map((p) => ({ id: p.identity, name: p.name || p.identity }))
      );
      const union = new Map<string, { id: string; name: string }>();
      roomSpeakersRef.current.forEach((list) => list.forEach((s) => union.set(s.id, s)));
      setSpeakers(Array.from(union.values()));
    });
    room.on(RoomEvent.Disconnected, () => {
      roomSpeakersRef.current.delete(room.name);
      const union = new Map<string, { id: string; name: string }>();
      roomSpeakersRef.current.forEach((list) => list.forEach((s) => union.set(s.id, s)));
      setSpeakers(Array.from(union.values()));
    });
    room.on(RoomEvent.AudioPlaybackStatusChanged, () => {
      setCanPlaybackAudio(room.canPlaybackAudio);
    });
  }, [myId]);

  const refreshOfficePeers = useCallback((room: Room) => {
    const ids = [room.localParticipant.identity, ...Array.from(room.remoteParticipants.keys())];
    setOfficePeerIds(ids);
  }, []);

  const connectRoom = useCallback(
    async (roomName: string): Promise<Room | null> => {
      const got = await fetchToken(roomName);
      if ('error' in got) {
        if (got.status === 503) setServerReady(false);
        notify({ title: got.error, kind: 'error' });
        return null;
      }
      setServerReady(true);
      const room = new Room();
      wireRoom(room);
      try {
        await room.connect(got.url, got.token);
        await room.localParticipant.setMicrophoneEnabled(false);
        try {
          await room.startAudio();
        } catch {
          /* يُعالج عبر canPlaybackAudio وزر تفعيل الصوت */
        }
        setCanPlaybackAudio(room.canPlaybackAudio);
        return room;
      } catch {
        notify({ title: AR.voice.connectFailed, kind: 'error' });
        try {
          room.disconnect();
        } catch { /* تجاهل */ }
        return null;
      }
    },
    [wireRoom]
  );

  /* ---------- دخول/خروج المكتب ---------- */

  const enterOffice = useCallback(async () => {
    if (statusRef.current !== 'out') return;
    setStatus('connecting');
    const room = await connectRoom(OFFICE_ROOM);
    if (!room) {
      setStatus('out');
      return;
    }
    officeRoomRef.current = room;
    refreshOfficePeers(room);
    room.on(RoomEvent.ParticipantConnected, () => refreshOfficePeers(room));
    room.on(RoomEvent.ParticipantDisconnected, () => refreshOfficePeers(room));
    room.on(RoomEvent.Disconnected, () => {
      officeRoomRef.current = null;
      setOfficePeerIds([]);
      setStatus('out');
    });
    setStatus('in');
  }, [connectRoom, refreshOfficePeers]);

  const leaveOffice = useCallback(() => {
    try {
      officeRoomRef.current?.disconnect();
    } catch { /* تجاهل */ }
    officeRoomRef.current = null;
    setOfficePeerIds([]);
    setStatus('out');
  }, []);

  /* ---------- إنهاء نداء وارد ---------- */

  const endIncoming = useCallback(() => {
    if (incomingTimerRef.current) clearTimeout(incomingTimerRef.current);
    incomingTimerRef.current = null;
    setIncoming(null);
    setIncomingLive(false);
    setJoinedIncoming(false);
    // لا نفصل إلا غرفة النداء الوارد — غرفة نداء صادر جارٍ لا تُمسّ
    if (pageRoomRoleRef.current === 'in') {
      const room = pageRoomRef.current;
      pageRoomRef.current = null;
      pageRoomRoleRef.current = null;
      if (room) {
        setTimeout(() => {
          try {
            room.disconnect();
          } catch { /* تجاهل */ }
        }, 400);
      }
    }
  }, []);

  const dismissIncoming = useCallback(() => endIncoming(), [endIncoming]);

  /* ---------- الانضمام لغرفة نداء وارد (سماعاً) ---------- */

  const joinPageRoomListen = useCallback(
    async (signal: PageSignal) => {
      if (pageRoomRef.current) return;
      const room = await connectRoom(signal.room);
      if (!room) return;
      pageRoomRef.current = room;
      pageRoomRoleRef.current = 'in';
      setJoinedIncoming(true);
      const callerHere = () => room.remoteParticipants.has(signal.fromId);
      setIncomingLive(callerHere());
      room.on(RoomEvent.ParticipantConnected, () => setIncomingLive(callerHere()));
      room.on(RoomEvent.ParticipantDisconnected, (p: RemoteParticipant) => {
        if (p.identity === signal.fromId) endIncoming();
      });
      room.on(RoomEvent.Disconnected, () => {
        if (incomingRef.current?.room === signal.room) endIncoming();
      });
    },
    [connectRoom, endIncoming]
  );

  const joinIncoming = useCallback(async () => {
    if (incomingRef.current) await joinPageRoomListen(incomingRef.current);
  }, [joinPageRoomListen]);

  /* ---------- قناة إشارات النداء ---------- */

  useEffect(() => {
    if (!permitted || !myId) return;
    const channel = supabase.channel(VOICE_SIGNAL_CHANNEL, { config: { broadcast: { self: false } } });
    channel
      .on('broadcast', { event: 'page' }, ({ payload }: { payload: PageSignal }) => {
        if (!payload || payload.toId !== myId) return;
        setIncoming(payload);
        if (incomingTimerRef.current) clearTimeout(incomingTimerRef.current);
        incomingTimerRef.current = setTimeout(() => endIncoming(), 45_000);
        // انضمام سماعي تلقائي إن كنت داخل المكتب؛ وإلا يبقى التراكب بزر انضمام
        if (statusRef.current === 'in') void joinPageRoomListen(payload);
      })
      .on('broadcast', { event: 'page-end' }, ({ payload }: { payload: { room: string; fromId: string } }) => {
        if (incomingRef.current && payload?.room === incomingRef.current.room) endIncoming();
      })
      .subscribe();
    signalChannelRef.current = channel;
    return () => {
      supabase.removeChannel(channel);
      signalChannelRef.current = null;
    };
  }, [permitted, myId, endIncoming, joinPageRoomListen]);

  const sendSignal = useCallback((event: string, payload: unknown) => {
    signalChannelRef.current?.send({ type: 'broadcast', event, payload });
  }, []);

  /* ---------- الإرسال (الضغط للتكلم) ---------- */

  const stopTransmit = useCallback(() => {
    setTransmitting((cur) => {
      if (!cur) return cur;
      if (cur.kind === 'all') {
        officeRoomRef.current?.localParticipant.setMicrophoneEnabled(false).catch(() => undefined);
      } else if (pageRoomRoleRef.current === 'out') {
        const room = pageRoomRef.current;
        if (room) {
          const roomName = room.name;
          room.localParticipant.setMicrophoneEnabled(false).catch(() => undefined);
          sendSignal('page-end', { room: roomName, fromId: myId });
          pageRoomRef.current = null;
          pageRoomRoleRef.current = null;
          setTimeout(() => {
            try {
              room.disconnect();
            } catch { /* تجاهل */ }
          }, 700);
        }
      }
      return null;
    });
  }, [myId, sendSignal]);

  const startBroadcast = useCallback(async () => {
    const room = officeRoomRef.current;
    if (!room || statusRef.current !== 'in' || transmitting) return;
    // تسجيل الحدث في التدقيق (لا يمنع الصوت إن فشل)
    void apiFetch('/api/voice/page', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetStaffId: null }),
    }).catch(() => undefined);
    try {
      await room.localParticipant.setMicrophoneEnabled(true);
      setTransmitting({ kind: 'all' });
    } catch {
      notify({ title: AR.voice.micDenied, kind: 'error' });
    }
  }, [transmitting]);

  const startDirect = useCallback(
    async (targetId: string) => {
      if (transmitting || pageRoomRef.current) return;
      let roomName = '';
      try {
        const res = await apiFetch('/api/voice/page', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ targetStaffId: targetId }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.room) {
          notify({ title: data?.error || AR.voice.connectFailed, kind: 'error' });
          return;
        }
        roomName = data.room as string;
      } catch {
        notify({ title: AR.voice.connectFailed, kind: 'error' });
        return;
      }
      const signal: PageSignal = { room: roomName, fromId: myId, fromName: myName, toId: targetId };
      sendSignal('page', signal);
      const room = await connectRoom(roomName);
      if (!room) return;
      pageRoomRef.current = room;
      pageRoomRoleRef.current = 'out';
      try {
        await room.localParticipant.setMicrophoneEnabled(true);
        setTransmitting({ kind: 'one', targetId });
      } catch {
        notify({ title: AR.voice.micDenied, kind: 'error' });
        pageRoomRef.current = null;
        pageRoomRoleRef.current = null;
        try {
          room.disconnect();
        } catch { /* تجاهل */ }
      }
    },
    [transmitting, connectRoom, myId, myName, sendSignal]
  );

  const enableAudio = useCallback(async () => {
    for (const room of [officeRoomRef.current, pageRoomRef.current]) {
      if (room) {
        try {
          await room.startAudio();
        } catch { /* تجاهل */ }
      }
    }
    const any = officeRoomRef.current || pageRoomRef.current;
    if (any) setCanPlaybackAudio(any.canPlaybackAudio);
  }, []);

  /* ---------- تنظيف عند إزالة المزوّد ---------- */
  useEffect(() => {
    return () => {
      try {
        officeRoomRef.current?.disconnect();
      } catch { /* تجاهل */ }
      try {
        pageRoomRef.current?.disconnect();
      } catch { /* تجاهل */ }
    };
  }, []);

  const value = useMemo<VoiceOfficeValue>(
    () => ({
      permitted,
      serverReady,
      status,
      enterOffice,
      leaveOffice,
      officePeerIds,
      speakers,
      transmitting,
      startBroadcast,
      startDirect,
      stopTransmit,
      incoming,
      incomingLive,
      joinedIncoming,
      joinIncoming,
      dismissIncoming,
      canPlaybackAudio,
      enableAudio,
    }),
    [
      permitted,
      serverReady,
      status,
      enterOffice,
      leaveOffice,
      officePeerIds,
      speakers,
      transmitting,
      startBroadcast,
      startDirect,
      stopTransmit,
      incoming,
      incomingLive,
      joinedIncoming,
      joinIncoming,
      dismissIncoming,
      canPlaybackAudio,
      enableAudio,
    ]
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      {/* مصبّ عناصر الصوت البعيدة (غير مرئي) */}
      <div ref={audioSinkRef} aria-hidden="true" style={{ display: 'none' }} />
    </Ctx.Provider>
  );
}
