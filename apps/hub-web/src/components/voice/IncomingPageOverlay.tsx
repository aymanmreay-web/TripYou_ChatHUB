'use client';

import React from 'react';
import { PhoneIncoming, Volume2, X } from 'lucide-react';
import { useVoiceOffice } from './VoiceOfficeContext';
import { AR } from '../../lib/i18n/ar';
import { Button } from '../ui/Button';

/**
 * تراكب النداء الوارد (VO-1) — يظهر فوق أي شاشة في التطبيق لحظة وصول
 * نداء مباشر: اسم المنادِي، وحالة الاتصال، وزر الانضمام إن لم يكن
 * الانضمام السماعي التلقائي قد حدث (حين يكون المستلم داخل المكتب).
 */
export function IncomingPageOverlay() {
  const v = useVoiceOffice();
  if (!v.permitted || !v.incoming) return null;

  const callerSpeaking = v.speakers.some((s) => s.id === v.incoming?.fromId);

  return (
    <div
      role="alertdialog"
      aria-label={AR.voice.incomingTitle}
      className="fixed bottom-4 left-4 z-50 w-[calc(100vw-2rem)] max-w-sm rounded-2xl border border-n-700 bg-[var(--card-bg)] p-4 shadow-2xl"
    >
      <div className="flex items-start gap-3">
        <div className="relative shrink-0">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400">
            <PhoneIncoming className="h-6 w-6" />
          </div>
          <span className="absolute -end-0.5 -top-0.5 flex h-3.5 w-3.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
            <span className="relative inline-flex h-3.5 w-3.5 rounded-full bg-emerald-400" />
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-n-400">{AR.voice.incomingTitle}</p>
          <p className="truncate text-base font-bold text-[var(--text-main)]">
            {AR.voice.incomingFrom}: {v.incoming.fromName}
          </p>
          <p className="mt-0.5 text-xs text-n-400" aria-live="polite">
            {callerSpeaking
              ? 'يتحدث الآن — صوته يصلك'
              : v.joinedIncoming
                ? v.incomingLive
                  ? 'متصل بالنداء — بانتظار أن يتكلم'
                  : 'جارٍ وصل النداء…'
                : 'اضغط للانضمام وسماع النداء'}
          </p>
        </div>
        <button
          type="button"
          onClick={v.dismissIncoming}
          aria-label={AR.voice.dismissPage}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-n-400 transition hover:bg-n-800 hover:text-[var(--text-main)]"
        >
          <X className="h-4.5 w-4.5" />
        </button>
      </div>
      <div className="mt-3 flex items-center gap-2">
        {!v.joinedIncoming ? (
          <Button variant="primary" size="sm" onClick={() => void v.joinIncoming()} className="flex-1">
            <PhoneIncoming className="ms-1.5 h-4 w-4" />
            {AR.voice.joinPage}
          </Button>
        ) : !v.canPlaybackAudio ? (
          <Button variant="primary" size="sm" onClick={() => void v.enableAudio()} className="flex-1">
            <Volume2 className="ms-1.5 h-4 w-4" />
            {AR.voice.enableAudio}
          </Button>
        ) : null}
        <Button variant="secondary" size="sm" onClick={v.dismissIncoming}>
          {AR.voice.dismissPage}
        </Button>
      </div>
    </div>
  );
}
