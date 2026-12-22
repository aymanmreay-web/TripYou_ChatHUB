/**
 * @task شريط المحادثة العلوي الموحد وبحثها بعدّاد واتصالها الرباعي
 * عدد الأعضاء من مصدر واحد memberCountLabel، والأيقونات 22px بسمك 1.75.
 */
'use client';

import React from 'react';
import { ArrowRight, ChevronDown, ChevronUp, Info, ListChecks, Lock, Phone, Search, User, Users, X } from 'lucide-react';
import type { V2ConvItem } from './types';
import { CallMenuPopover } from './CallMenuPopover';
import { memberCountLabel } from '../../lib/inbox-v2/mapList';

interface Props {
  conv: V2ConvItem;
  callOpen: boolean;
  searchOpen: boolean;
  searchQuery: string;
  matchLabel: string;
  typingLabel?: string | null;
  onBack?: () => void;
  onOpenDetails: () => void;
  onCloseChat: () => void;
  onToggleSearch: () => void;
  onToggleSelect: () => void;
  onToggleCall: () => void;
  onCallAction: (id: string) => void;
  onSearch: (q: string) => void;
  onPrevMatch: () => void;
  onNextMatch: () => void;
  onCloseSearch: () => void;
}

export function V2ChatHeader(props: Props) {
  const { conv } = props;
  const btn = 'grid h-10 w-10 place-items-center rounded-xl border transition-opacity duration-200 hover:opacity-80';
  const actions = [
    { label: 'بحث داخل المحادثة', icon: Search, fn: props.onToggleSearch },
    { label: 'تحديد الرسائل', icon: ListChecks, fn: props.onToggleSelect },
    { label: 'قفل المحادثة', icon: Lock, fn: props.onOpenDetails },
    { label: 'خيارات الاتصال', icon: Phone, fn: props.onToggleCall },
    { label: 'التفاصيل', icon: Info, fn: props.onOpenDetails },
    { label: 'إغلاق المحادثة', icon: X, fn: props.onCloseChat },
  ];
  return (
    <>
      <header className="flex items-center justify-between gap-2 border-b px-3.5 py-2.5"
        style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)' }}>
        <div className="flex min-w-0 cursor-pointer items-center gap-2.5" onClick={props.onOpenDetails}>
          {props.onBack && (
            <button type="button" aria-label="رجوع" className={btn} style={{ borderColor: 'var(--ds-border)' }}
              onClick={(e) => { e.stopPropagation(); props.onBack?.(); }}>
              <ArrowRight className="h-5 w-5" strokeWidth={1.75} />
            </button>
          )}
          {conv.avatarUrl
            ? <img src={conv.avatarUrl} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />
            : <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border"
                style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)' }}>
                {conv.isGroup ? <Users className="h-5 w-5" strokeWidth={1.75} /> : <User className="h-5 w-5" strokeWidth={1.75} />}
              </span>}
          <div className="min-w-0">
            <h2 className="truncate text-sm font-extrabold">{conv.title}</h2>
            <p className="truncate text-xs tabular-nums"
              style={{ color: props.typingLabel ? 'var(--ds-accent)' : 'var(--ds-text-muted)' }}>
              {props.typingLabel || memberCountLabel(conv) || (conv.phone ? <bdi dir="ltr">{conv.phone}</bdi> : 'محادثة')}
            </p>
          </div>
        </div>
        <div className="relative flex items-center gap-1.5">
          {actions.map((b) => (
            <button key={b.label} type="button" onClick={b.fn} aria-label={b.label} className={btn}
              style={{ borderColor: 'var(--ds-border)' }}>
              <b.icon className="h-[22px] w-[22px]" strokeWidth={1.75} />
            </button>
          ))}
          {props.callOpen && (
            <div className="absolute left-0 top-11 z-40"><CallMenuPopover onSelect={props.onCallAction} /></div>
          )}
        </div>
      </header>
      {props.searchOpen && (
        <div className="flex items-center gap-2 border-b px-3 py-2"
          style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)' }}>
          <input dir="rtl" value={props.searchQuery} placeholder="ابحث داخل الرسائل..."
            onChange={(e) => props.onSearch(e.target.value)}
            className="min-h-[40px] flex-1 rounded-xl border px-3 py-1.5 text-right text-sm"
            style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)' }} />
          <span className="text-xs font-bold tabular-nums" style={{ color: 'var(--ds-text-muted)' }}>
            <bdi dir="ltr">{props.matchLabel}</bdi>
          </span>
          <button type="button" aria-label="السابق" className="p-2" onClick={props.onPrevMatch}><ChevronUp className="h-4 w-4" strokeWidth={1.75} /></button>
          <button type="button" aria-label="التالي" className="p-2" onClick={props.onNextMatch}><ChevronDown className="h-4 w-4" strokeWidth={1.75} /></button>
          <button type="button" aria-label="إغلاق" className="p-2" onClick={props.onCloseSearch}><X className="h-4 w-4" strokeWidth={1.75} /></button>
        </div>
      )}
    </>
  );
}
