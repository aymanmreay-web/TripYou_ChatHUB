/**
 * @task ترويسة المحادثة وبحثها كما في المحاكاة المعتمدة (الجولة 15)
 * عنصراً عنصراً بلا نقل ولا حذف ولا إضافة: رجوع جوالاً (44px،
 * شيفرون 25)، صورة 44/43px واسم 14.3/16.5px، ثم الأزرار بترتيبها
 * الحرفي: تحديد، بحث، اتصال مزدوج (هاتف+فيديو 16px في زر 46px)،
 * تفاصيل، إغلاق — 38px سطحاً بزوايا 12px وفجوة 6px، و41px جوالاً
 * دائرية بفجوة 1px وحشوة 8px 8px 8px 12px. شريط البحث كبسولة
 * عائمة تحت شريط المثبتة: أيقونة، حقل، عدّاد، سابق/تالٍ/إغلاق،
 * باختصارات Enter وShift+Enter وEsc.
 */
'use client';

import React, { useState } from 'react';
import {
  ChevronDown, ChevronRight, ChevronUp, Info, Phone, Search, SquareCheckBig,
  User, Users, Video, X,
} from 'lucide-react';
import type { V2ConvItem } from './types';
import { CallMenuPopover } from './CallMenuPopover';
import { memberCountLabel } from '../../lib/inbox-v2/mapList';

interface Props {
  conv: V2ConvItem; compact: boolean; callOpen: boolean;
  typingLabel?: string | null;
  onBack?: () => void; onOpenDetails: () => void; onCloseChat: () => void;
  onToggleSearch: () => void; onToggleSelect: () => void;
  onToggleCall: () => void; onCallAction: (id: string) => void;
}

export function V2ChatHeader(props: Props) {
  const { conv, compact } = props;
  const [callAt, setCallAt] = useState<{ x: number; y: number } | null>(null);
  const size = compact ? 41 : 38;
  const avatar = compact ? 43 : 44;
  const btn = 'grid shrink-0 place-items-center transition-colors duration-200';
  const btnStyle = (w = size): React.CSSProperties => ({
    width: w, height: size, borderRadius: compact ? '50%' : 12, color: 'var(--ds-text-muted)',
  });
  const acts = [
    { label: 'تحديد الرسائل', icon: SquareCheckBig, fn: props.onToggleSelect },
    { label: 'بحث في المحادثة', icon: Search, fn: props.onToggleSearch },
  ];
  const callLeft = callAt ? Math.max(12, Math.min(callAt.x - 240, window.innerWidth - 252)) : 12;
  const callTop = callAt ? Math.max(12, Math.min(callAt.y + 6, window.innerHeight - 280)) : 12;

  return (
    <>
      <header className="flex shrink-0 items-center border-b"
        style={{
          padding: compact ? '8px 8px 8px 12px' : '9px 14px', gap: compact ? 4 : 11,
          background: 'var(--ds-surface)', borderColor: 'var(--ds-border)',
          boxShadow: '0 1px 0 var(--ds-border)',
        }}>
        {props.onBack && (
          <button type="button" aria-label="رجوع إلى المحادثات" title="رجوع إلى المحادثات"
            className="grid shrink-0 place-items-center rounded-full"
            style={{ width: 44, height: 44, color: 'var(--ds-accent)' }} onClick={props.onBack}>
            <ChevronRight className="h-[25px] w-[25px]" strokeWidth={1.75} />
          </button>
        )}
        <div className="flex min-w-0 flex-1 cursor-pointer items-center" role="button" tabIndex={0}
          title="بطاقة جهة الاتصال" aria-label="فتح بطاقة جهة الاتصال"
          style={{ gap: compact ? 9 : 11 }} onClick={props.onOpenDetails}
          onKeyDown={(e) => { if (e.key === 'Enter') props.onOpenDetails(); }}>
          {conv.avatarUrl
            ? <img src={conv.avatarUrl} alt="" className="shrink-0 rounded-full object-cover"
                style={{ width: avatar, height: avatar }} />
            : <span className="grid shrink-0 place-items-center rounded-full"
                style={{ width: avatar, height: avatar, background: 'var(--ds-accent-soft)', color: 'var(--ds-accent)' }}>
                {conv.isGroup
                  ? <Users className="h-[22px] w-[22px]" strokeWidth={1.75} />
                  : <User className="h-[22px] w-[22px]" strokeWidth={1.75} />}
              </span>}
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-bold leading-tight"
              style={{ fontSize: compact ? 16.5 : 14.3 }}>{conv.title}</h2>
            <p className="truncate leading-tight tabular-nums"
              style={{
                fontSize: compact ? 12.5 : 12,
                color: props.typingLabel ? 'var(--ds-success)' : 'var(--ds-text-muted)',
              }}>
              {props.typingLabel || memberCountLabel(conv)
                || (conv.phone ? <bdi dir="ltr">{conv.phone}</bdi> : 'محادثة')}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center" style={{ gap: compact ? 1 : 6 }}>
          {acts.map((b) => (
            <button key={b.label} type="button" aria-label={b.label} title={b.label}
              className={btn} style={btnStyle()} onClick={b.fn}>
              <b.icon className="h-5 w-5" strokeWidth={1.75} />
            </button>
          ))}
          <button type="button" aria-label="اتصال صوتي أو فيديو" title="اتصال صوتي أو فيديو"
            aria-haspopup="true" className={`${btn} flex items-center justify-center`}
            style={{ ...btnStyle(46), gap: 1 }}
            onClick={(e) => { setCallAt({ x: e.clientX, y: e.clientY }); props.onToggleCall(); }}>
            <Phone className="h-4 w-4" strokeWidth={1.75} />
            <Video className="h-4 w-4" strokeWidth={1.75} />
          </button>
          <button type="button" aria-label="إظهار / إخفاء التفاصيل" title="إظهار / إخفاء التفاصيل"
            className={btn} style={btnStyle()} onClick={props.onOpenDetails}>
            <Info className="h-5 w-5" strokeWidth={1.75} />
          </button>
          <button type="button" aria-label="إغلاق المحادثة" title="إغلاق المحادثة"
            className={btn} style={btnStyle()} onClick={props.onCloseChat}>
            <X className="h-5 w-5" strokeWidth={1.75} />
          </button>
        </div>
      </header>
      {props.callOpen && callAt && (
        <div className="fixed inset-0 z-50" role="presentation" onClick={props.onToggleCall}>
          <div className="absolute" style={{ left: callLeft, top: callTop }}
            onClick={(e) => e.stopPropagation()}>
            <CallMenuPopover onSelect={props.onCallAction} />
          </div>
        </div>
      )}
    </>
  );
}

export function V2ChatSearchBar({ compact, query, matchLabel, onSearch, onPrev, onNext, onClose }: {
  compact: boolean; query: string; matchLabel: string;
  onSearch: (q: string) => void; onPrev: () => void; onNext: () => void; onClose: () => void;
}) {
  const nav = 'grid shrink-0 place-items-center rounded-full';
  const navStyle: React.CSSProperties = {
    width: compact ? 40 : 34, height: compact ? 40 : 34, color: 'var(--ds-text-muted)',
  };
  return (
    <div role="search" aria-label="بحث داخل المحادثة"
      className="relative z-10 flex shrink-0 items-center"
      style={{
        margin: compact ? '8px 8px 2px' : '8px 14px 2px', padding: '5px 6px 5px 12px', gap: 6,
        background: 'var(--ds-surface)', border: '1.5px solid var(--ds-accent)', borderRadius: 999,
        boxShadow: '0 10px 28px color-mix(in srgb, var(--ds-text) 18%, transparent)',
      }}>
      <Search className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} style={{ color: 'var(--ds-accent)' }} />
      <input dir="rtl" autoFocus value={query} placeholder="ابحث داخل هذه المحادثة..."
        aria-label="ابحث داخل هذه المحادثة" autoComplete="off"
        onChange={(e) => onSearch(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); if (e.shiftKey) onPrev(); else onNext(); }
          if (e.key === 'Escape') { e.preventDefault(); onClose(); }
        }}
        className="min-h-[34px] min-w-0 flex-1 bg-transparent text-right font-semibold outline-none"
        style={{ fontSize: 14, color: 'var(--ds-text)' }} />
      <span className="shrink-0 text-xs font-bold tabular-nums" style={{ color: 'var(--ds-text-muted)' }}>
        <bdi dir="ltr">{matchLabel}</bdi>
      </span>
      <button type="button" aria-label="النتيجة السابقة" title="النتيجة السابقة" className={nav} style={navStyle} onClick={onPrev}>
        <ChevronUp className="h-[17px] w-[17px]" strokeWidth={1.75} />
      </button>
      <button type="button" aria-label="النتيجة التالية" title="النتيجة التالية" className={nav} style={navStyle} onClick={onNext}>
        <ChevronDown className="h-[17px] w-[17px]" strokeWidth={1.75} />
      </button>
      <button type="button" aria-label="إغلاق البحث" title="إغلاق البحث" className={nav} style={navStyle} onClick={onClose}>
        <X className="h-4 w-4" strokeWidth={1.75} />
      </button>
    </div>
  );
}
