/**
 * @task عمود التفاصيل في الواجهة الجديدة: ترويسة بـ 76px ونجمة يمين الاسم، 4 تابات (المحادثة، المجموعة، المهام، سجل النشاط)
 */
'use client';

import React, { useState } from 'react';
import { Download, Flag, Lock, Star, Tag, User, Users, X } from 'lucide-react';
import type { V2ConvItem, V2InfoTab } from './types';

interface Props {
  conv: V2ConvItem | null;
  onClose: () => void;
}

export function V2DetailsPane({ conv, onClose }: Props) {
  const [tab, setTab] = useState<V2InfoTab>('chat');
  const [activitySub, setActivitySub] = useState<'log' | 'team'>('log');
  const [fav, setFav] = useState(Boolean(conv?.isFavorite));

  if (!conv) return null;

  const tabs: Array<{ key: V2InfoTab; label: string }> = [
    { key: 'chat', label: 'المحادثة' },
    { key: 'group', label: conv.isGroup ? 'المجموعة' : 'جهة الاتصال' },
    { key: 'tasks', label: 'المهام' },
    { key: 'activity', label: 'سجل النشاط' },
  ];

  return (
    <aside
      dir="rtl"
      aria-label="تفاصيل المحادثة"
      className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border"
      style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)' }}
    >
      <header className="relative border-b p-4 text-center" style={{ borderColor: 'var(--ds-border)' }}>
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق التفاصيل"
          className="absolute left-3 top-3 grid h-8 w-8 place-items-center rounded-lg border"
          style={{ borderColor: 'var(--ds-border)', color: 'var(--ds-text-muted)' }}
        >
          <X className="h-4 w-4" />
        </button>
        <div
          className="mx-auto mb-2 grid h-[76px] w-[76px] place-items-center rounded-full border"
          style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)', color: 'var(--ds-text-muted)' }}
        >
          {conv.isGroup ? <Users className="h-8 w-8" /> : <User className="h-8 w-8" />}
        </div>
        <div className="flex items-center justify-center gap-1.5">
          <button type="button" onClick={() => setFav((v) => !v)} aria-label="المفضلة" className="p-0.5">
            <Star className="h-4 w-4" style={{ color: fav ? 'var(--ds-warning)' : 'var(--ds-text-muted)' }} fill={fav ? 'currentColor' : 'none'} />
          </button>
          <h3 className="truncate text-base font-extrabold">{conv.title}</h3>
        </div>
        <p className="mt-0.5 text-xs" style={{ color: 'var(--ds-text-muted)' }}>
          {conv.isGroup && conv.participantCount ? `${conv.participantCount} عضو` : conv.phone ? <bdi dir="ltr">{conv.phone}</bdi> : 'محادثة'}
        </p>
      </header>

      <nav className="flex border-b px-2 pt-1.5" style={{ borderColor: 'var(--ds-border)' }}>
        {tabs.map((t) => {
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className="flex-1 border-b-2 py-2 text-xs font-bold whitespace-nowrap"
              style={{
                borderBottomColor: active ? 'var(--ds-accent)' : 'transparent',
                color: active ? 'var(--ds-accent)' : 'var(--ds-text-muted)',
              }}
            >
              {t.label}
            </button>
          );
        })}
      </nav>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-right text-sm">
        {tab === 'chat' && (
          <>
            <div className="rounded-2xl border p-3 space-y-2" style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)' }}>
              <div className="flex items-center gap-1.5 text-xs font-extrabold">
                <Tag className="h-3.5 w-3.5" style={{ color: 'var(--ds-accent)' }} />
                <span>وسوم - قوائم المحادثة:</span>
              </div>
              <p className="text-xs" style={{ color: 'var(--ds-text-muted)' }}>
                أضف وسوماً من تصنيفاتها أو أدرج المحادثة في قائمة من القوائم المعتمدة.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className="flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold" style={{ borderColor: 'var(--ds-border)' }}>
                <Download className="h-3.5 w-3.5" /> <span>تصدير</span>
              </button>
              <button type="button" className="flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold" style={{ borderColor: 'var(--ds-border)' }}>
                <Flag className="h-3.5 w-3.5" /> <span>إبلاغ</span>
              </button>
              <button type="button" className="col-span-2 flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold" style={{ borderColor: 'var(--ds-border)' }}>
                <Lock className="h-3.5 w-3.5" /> <span>قفل المحادثة</span>
              </button>
            </div>
          </>
        )}

        {tab === 'group' && (
          <div className="space-y-2">
            <div className="text-xs font-bold" style={{ color: 'var(--ds-text-muted)' }}>
              {conv.isGroup ? `تصنيف المجموعة: ${conv.groupCategory === 'friend_company' ? 'شركة صديقة' : 'عام'}` : 'معلومات جهة الاتصال'}
            </div>
            <div className="rounded-xl border p-3 text-xs" style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)' }}>
              المعرف: <bdi dir="ltr">{conv.chatJid}</bdi>
            </div>
          </div>
        )}

        {tab === 'tasks' && (
          <div className="rounded-xl border p-3 text-xs" style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)', color: 'var(--ds-text-muted)' }}>
            المهام المرتبطة بهذه المحادثة
          </div>
        )}

        {tab === 'activity' && (
          <div className="space-y-3">
            <div className="flex gap-1 rounded-xl border p-1" style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)' }}>
              <button
                type="button"
                onClick={() => setActivitySub('log')}
                className="flex-1 rounded-lg py-1.5 text-xs font-bold"
                style={{ background: activitySub === 'log' ? 'var(--ds-surface)' : 'transparent' }}
              >
                سجل النشاط
              </button>
              <button
                type="button"
                onClick={() => setActivitySub('team')}
                className="flex-1 rounded-lg py-1.5 text-xs font-bold"
                style={{ background: activitySub === 'team' ? 'var(--ds-surface)' : 'transparent' }}
              >
                فريق العمل
              </button>
            </div>
            <div className="text-xs" style={{ color: 'var(--ds-text-muted)' }}>
              {activitySub === 'log' ? 'أحداث الإسناد والحالة والملاحظات الزمنية.' : 'المشاركون والمتابعون في هذه المحادثة.'}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
