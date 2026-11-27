'use client';

/**
 * الصف العلوي المدمج فوق قائمة المحادثات (WP2، 44px) — مستخرج من
 * NativeChatInbox في WP10 دون أي تغيير: اختيار الصندوق، قائمة الخط
 * (Menu الموحّد)، قائمة فلتر الوسوم (Menu الموحّد)، زر «جديدة»، وزر
 * طلبات اعتماد الحلّ. حالتا موضع القائمتين داخليتان هنا الآن.
 */
import React, { useState } from 'react';
import { Check, ClipboardList, PhoneCall, Plus, Tags } from 'lucide-react';
import { Menu } from '../overlay/Menu';
import { Button, IconButton } from '../ui';
import { AR } from '../../lib/i18n/ar';
import { groupTagsByCategory } from '../../lib/tags/grouping';
import type { TagCategoryDef } from '../../lib/tags/grouping';
import type { ConversationItem } from '../../types';
import type { EvolutionInstanceSummary } from './useInboxData';

export interface InboxTopRowProps {
  user: any;
  inboxesList: { id: string; name_ar: string; filter_type: string }[];
  selectedInboxId: string;
  setSelectedInboxId: React.Dispatch<React.SetStateAction<string>>;
  setLineFilter: React.Dispatch<React.SetStateAction<string>>;
  lineFilter: string;
  instances: EvolutionInstanceSummary[];
  conversations: ConversationItem[];
  getLineDisplayTitle: (name: string) => string;
  tagFilter: string;
  setTagFilter: React.Dispatch<React.SetStateAction<string>>;
  dbTags: { id: string; name: string; hex_color: string; scope?: 'contact' | 'conversation' | 'both'; category_key?: string | null; count?: number }[];
  tagCategories: TagCategoryDef[];
  can: (perm: string) => boolean;
  setNewChatOpen: React.Dispatch<React.SetStateAction<boolean>>;
  availableInstances: EvolutionInstanceSummary[];
  lineCounts: Record<string, number>;
  allLinesCount: number;
  setResolutionQueueOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

export function InboxTopRow({
  user, inboxesList, selectedInboxId, setSelectedInboxId, setLineFilter,
  lineFilter, instances, conversations, getLineDisplayTitle,
  tagFilter, setTagFilter, dbTags, tagCategories, can,
  setNewChatOpen, setResolutionQueueOpen, availableInstances, lineCounts, allLinesCount,
}: InboxTopRowProps) {
  const [lineMenuPos, setLineMenuPos] = useState<{ right: number; top: number } | null>(null);
  const [tagMenuPos, setTagMenuPos] = useState<{ right: number; top: number } | null>(null);
  return (
    <>
      <div
  data-inbox-top-row
  className="h-[44px] shrink-0 flex items-center gap-1.5 px-2 bg-[var(--card-bg)] border-b border-l border-[var(--border-subtle)]"
>
  {/* اختيار الصندوق — نص فقط، بلا تسمية «الصندوق:» وفواصل */}
  <select
    value={selectedInboxId}
    onChange={(e) => {
      setSelectedInboxId(e.target.value);
      setLineFilter('all');
    }}
    className="min-w-0 flex-1 bg-[var(--card-elevated)] text-xs text-[var(--text-main)] border border-[var(--border-subtle)] rounded-xl px-2.5 h-9 outline-none focus:border-[var(--primary)] font-bold transition-colors"
    title="اختيار الصندوق"
  >
    {user?.role === 'super_admin' ? (
      <option value="all">كل الصناديق (عرض مجمّع للإشراف)</option>
    ) : inboxesList.length > 1 ? (
      <option value="all">كل الصناديق المخصصة لي (مجمّع)</option>
    ) : null}
    {inboxesList.map((ib) => (
      <option key={ib.id} value={ib.id}>
        {ib.name_ar} {ib.filter_type === 'groups' ? '(مجموعات)' : ib.filter_type === 'dm' ? '(فردي)' : ''}
      </option>
    ))}
  </select>

  {/* اختيار الخط — قائمة تراكب: الخطوط المتصلة فقط (قرار
      المالك) وبنقطة حالة ثابتة بلا نبض (سقف الحركة WP2) */}
  <IconButton
    onClick={(e) => {
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      setLineMenuPos({ right: Math.max(8, window.innerWidth - r.right), top: r.bottom + 6 });
    }}
    className={`relative w-9 h-9 rounded-xl border ${
      lineFilter !== 'all'
        ? 'bg-[var(--accent-soft)] border-[var(--border-glow)] text-[var(--primary)]'
        : 'bg-[var(--card-elevated)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-main)]'
    }`}
    title="تصفية حسب الخط"
    aria-label="تصفية حسب الخط"
    icon={(
      <>
        <PhoneCall className="w-4 h-4" />
        {lineFilter !== 'all' && (
          <span className="absolute top-1 left-1 w-1.5 h-1.5 rounded-full bg-[var(--primary)]" />
        )}
      </>
    )}
  />

  {/* فلتر الوسوم — قائمة تراكب */}
  {dbTags.length > 0 && (
    <IconButton
      onClick={(e) => {
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        setTagMenuPos({ right: Math.max(8, window.innerWidth - r.right), top: r.bottom + 6 });
      }}
      className={`relative w-9 h-9 rounded-xl border ${
        tagFilter
          ? 'bg-[var(--accent-soft)] border-[var(--border-glow)] text-[var(--primary)]'
          : 'bg-[var(--card-elevated)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-main)]'
      }`}
      title="فلترة المحادثات حسب الوسم"
      aria-label="فلترة حسب الوسم"
      icon={(
        <>
          <Tags className="w-4 h-4" />
          {tagFilter && (
            <span className="absolute top-1 left-1 w-1.5 h-1.5 rounded-full bg-[var(--primary)]" />
          )}
        </>
      )}
    />
  )}

  {/* محادثة جديدة — الزر في موضعه من لوحة v3. WP8 ربطت إذن
      chat.start (الكتالوج والمنح) وWP9 فعّلت التدفق الكامل:
      من لا يملك الصلاحية يرى الزر معطّلاً بسببها (قبول الخطة)،
      ومن يملكها يفتح نافذة البدء بثلاث خطوات (NewChatDialog)
      ومسار الخادم يعيد فرض الصلاحية وفحص الرقم قبل أي إنشاء */}
  <Button
    variant="primary"
    disabled={!can('chat.start')}
    onClick={() => setNewChatOpen(true)}
    className="h-9 px-3 text-white text-xs font-bold gap-1.5 disabled:opacity-60 disabled:cursor-not-allowed"
    title={can('chat.start') ? AR.newChat.title : AR.newChat.noPermission}
  >
    <Plus className="w-4 h-4" />
    <span>جديدة</span>
  </Button>

  {/* CSAT-1: طلبات اعتماد الحلّ — طابور المشرف وطلباتي */}
  <IconButton
    onClick={() => setResolutionQueueOpen(true)}
    className="w-9 h-9 rounded-xl border bg-[var(--card-elevated)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
    title="طلبات اعتماد الحلّ"
    aria-label="طلبات اعتماد الحلّ"
    icon={<ClipboardList className="w-4 h-4" />}
  />
</div>

{/* قائمة اختيار الخط */}
<Menu
  open={!!lineMenuPos}
  onClose={() => setLineMenuPos(null)}
  ariaLabel="اختيار الخط"
  className="w-60"
  style={
    lineMenuPos
      ? {
          right: lineMenuPos.right,
          top: Math.min(lineMenuPos.top, window.innerHeight - 280),
        }
      : undefined
  }
>
  <Button
    variant="ghost"
    onClick={() => {
      setLineFilter('all');
      setLineMenuPos(null);
    }}
    className={`w-full h-auto justify-start gap-2 px-3 py-2 text-right text-xs font-normal hover:bg-[var(--card-elevated)] ${
      lineFilter === 'all' ? 'font-bold text-[var(--primary)]' : 'text-[var(--text-main)]'
    }`}
  >
    <span className="flex-1">جميع الخطوط</span>
    <span className="text-[10px] opacity-70 font-mono">({allLinesCount})</span>
    {lineFilter === 'all' && <Check className="w-3.5 h-3.5" />}
  </Button>
  {availableInstances.map((inst) => {
    // قرار المالك: الخط غير المتصل فعلياً لا يظهر إطلاقاً
    if (inst.connectionStatus !== 'open') return null;
    const count = lineCounts[inst.name] || 0;
    const active = lineFilter === inst.name;
    return (
      <Button
        variant="ghost"
        key={inst.name}
        onClick={() => {
          setLineFilter(inst.name);
          setLineMenuPos(null);
        }}
        className={`w-full h-auto justify-start gap-2 px-3 py-2 text-right text-xs font-normal hover:bg-[var(--card-elevated)] ${
          active ? 'font-bold text-[var(--primary)]' : 'text-[var(--text-main)]'
        }`}
        title={`${getLineDisplayTitle(inst.name)} — متصل`}
      >
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
        <bdi dir="ltr" className="flex-1 truncate">{getLineDisplayTitle(inst.name)}</bdi>
        <span className="text-[10px] opacity-70 font-mono">({count})</span>
        {active && <Check className="w-3.5 h-3.5" />}
      </Button>
    );
  })}
</Menu>

{/* قائمة فلتر الوسوم — FIX-TAGS: مجمّعة بتصنيفاتها */}
<Menu
  open={!!tagMenuPos}
  onClose={() => setTagMenuPos(null)}
  ariaLabel="فلترة حسب الوسم"
  className="w-56"
  style={
    tagMenuPos
      ? {
          right: tagMenuPos.right,
          top: Math.min(tagMenuPos.top, window.innerHeight - 280),
        }
      : undefined
  }
>
  <Button
    variant="ghost"
    onClick={() => {
      setTagFilter('');
      setTagMenuPos(null);
    }}
    className={`w-full h-auto justify-start gap-2 px-3 py-2 text-right text-xs font-normal hover:bg-[var(--card-elevated)] ${
      !tagFilter ? 'font-bold text-[var(--primary)]' : 'text-[var(--text-main)]'
    }`}
  >
    <span className="flex-1">كل الوسوم</span>
    {!tagFilter && <Check className="w-3.5 h-3.5" />}
  </Button>
  {groupTagsByCategory(
    dbTags.map((t) => ({ id: t.id, name: t.name, color: t.hex_color, scope: t.scope, category_key: t.category_key ?? null, count: t.count })),
    tagCategories
  ).map((g) => (
    <div key={g.category.key}>
      <div className="px-3 pt-2 pb-1 text-[10px] font-bold text-[var(--text-muted)]">
        {g.category.name_ar}
      </div>
      {g.tags.map((t) => (
        <Button
          variant="ghost"
          key={t.id}
          onClick={() => {
            setTagFilter(t.name);
            setTagMenuPos(null);
          }}
          className={`w-full h-auto justify-start gap-2 px-3 py-2 text-right text-xs font-normal hover:bg-[var(--card-elevated)] ${
            tagFilter === t.name ? 'font-bold text-[var(--primary)]' : 'text-[var(--text-main)]'
          }`}
        >
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ background: t.color || 'var(--primary)' }}
          />
          <span className="flex-1 truncate">{t.name}</span>
          {tagFilter === t.name && <Check className="w-3.5 h-3.5" />}
        </Button>
      ))}
    </div>
  ))}
</Menu>


    </>
  );
}
