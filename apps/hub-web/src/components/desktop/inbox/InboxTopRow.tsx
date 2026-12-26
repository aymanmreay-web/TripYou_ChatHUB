'use client';

/**
 * أعلى عمود قائمة المحادثات — مطابق للتصميم المرجعي:
 * 1) ترويسة الصندوق: شعار TripYou الدائري + اسم الشركة + إشعارات/أزرار + صورة الموظف
 * 2) مبدّل الصناديق كقائمة منسدلة: الصناديق هي منظور الاستقبال فقط (لا فرز وارد بالخط إطلاقاً)،
 *    وتظهر خطوط كل صندوق وحالتها داخل عناصر القائمة المنسدلة فقط.
 */
import React, { useState } from 'react';
import { Check, CheckCheck, ChevronDown, Inbox, ChevronLeft, ChevronRight, ClipboardList, Plus, Star, Tags, UsersRound } from 'lucide-react';
import { Menu } from '../../overlay/Menu';
import { Avatar, Button, IconButton } from '../../ui';
import { AR } from '../../../lib/i18n/ar';
import { filterTagsByScope, groupTagsByCategory } from '../../../lib/tags/grouping';
import { lineHealthMeta } from '../../../lib/inbox/lineHealth';
import { LineHealthDot } from './LineHealthDot';
import type { TagCategoryDef } from '../../../lib/tags/grouping';
import type { ConversationItem } from '../../../types';
import type { EvolutionInstanceSummary } from './useInboxData';

export interface InboxTopRowProps {
  user: any;
  inboxesList: { id: string; name_ar: string; filter_type: string; line_ids?: string[] }[];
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
  /** P11: تسميات واتساب الأصلية — مجموعة مستقلة في قائمة المرشّحات، قراءة فقط */
  waTags?: { id: string; name: string; color: string }[];
  tagCategories: TagCategoryDef[];
  can: (perm: string) => boolean;
  setNewChatOpen: React.Dispatch<React.SetStateAction<boolean>>;
  availableInstances: EvolutionInstanceSummary[];
  lineCounts: Record<string, number>;
  allLinesCount: number;
  setResolutionQueueOpen: React.Dispatch<React.SetStateAction<boolean>>;
  /** بند 9 (مطابقة واتساب): الرسائل المميزة عالمياً / قراءة الكل /
   *  مجموعة جديدة من مستوى القائمة — اختيارية */
  onOpenStarred?: () => void;
  onReadAll?: () => void;
  onNewGroup?: () => void;
  /** بند 5: زر القوائم المخصصة (يُبنى في الأب بحالته) */
  listsSlot?: React.ReactNode;
}

export function InboxTopRow({
  user, inboxesList, selectedInboxId, setSelectedInboxId, setLineFilter,
  instances, getLineDisplayTitle,
  tagFilter, setTagFilter, dbTags, waTags, tagCategories, can,
  setNewChatOpen, setResolutionQueueOpen,
  onOpenStarred, onReadAll, onNewGroup, listsSlot,
}: InboxTopRowProps) {
  const [inboxMenuPos, setInboxMenuPos] = useState<{ right: number; top: number; width: number } | null>(null);
  const [tagMenuPos, setTagMenuPos] = useState<{ right: number; top: number } | null>(null);
  // بند 4 (2026-12-01): قائمة الوسوم بفئات + قائمة فرعية لكل فئة
  const [tagCatOpen, setTagCatOpen] = useState<string | null>(null);

  const selectedInbox = inboxesList.find((ib) => ib.id === selectedInboxId);
  const currentInboxLabel =
    selectedInboxId === 'all'
      ? user?.role === 'super_admin'
        ? 'الصندوق الموحّد'
        : 'كل الصناديق المخصصة لي'
      : selectedInbox?.name_ar || 'الصندوق';

  const getLineStatusMeta = (lineIdOrName: string) => {
    const inst = instances.find(
      (i) => i.name === lineIdOrName || (i as any).id === lineIdOrName
    );
    // P10: دلالات الصحة من المصدر المشترك lineHealthMeta (نفس الشكل السابق)
    const meta = lineHealthMeta(inst?.connectionStatus);
    return {
      title: getLineDisplayTitle(inst?.name || lineIdOrName),
      dotClass: meta.dotClass,
      label: meta.label,
    };
  };

  return (
    <>
      <div
        data-inbox-top-row
        className="shrink-0 flex flex-col gap-2 px-3 pt-2.5 pb-2 bg-[var(--card-bg)] border-b border-l border-[var(--border-subtle)]"
        dir="rtl"
      >
        {/* الصف الأول: شعار TripYou + العنوان + أزرار سريعة + صورة الموظف */}
        <div className="flex items-center gap-2 min-w-0">
          <span className="ty-unread-ring w-9 h-9 rounded-full grid place-items-center shrink-0">
            <span className="relative z-10 w-8 h-8 rounded-full bg-gradient-to-br from-[var(--ok)] to-[var(--ok)] text-[var(--ds-on-accent)] font-extrabold text-[11px] grid place-items-center border-2 border-[var(--card-bg)]">
              TY
            </span>
          </span>
          <div className="flex-1 min-w-0">
            <div className="text-[12.5px] font-bold text-[var(--text-main)] truncate">
              <bdi>TripYou</bdi> · صندوق المحادثات
            </div>
            <div className="text-[11px] text-[var(--text-muted)] truncate">
              {user?.full_name || 'إدارة الحجوزات'}
            </div>
          </div>

          {dbTags.length > 0 && (
            <IconButton
              onClick={(e) => {
                const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                setTagMenuPos({ right: Math.max(8, window.innerWidth - r.right), top: r.bottom + 6 });
              }}
              className={`relative w-8 h-8 rounded-xl border ${
                tagFilter
                  ? 'bg-[var(--accent-soft)] border-[var(--border-glow)] text-[var(--primary)]'
                  : 'bg-[var(--card-elevated)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-main)]'
              }`}
              title="فلترة المحادثات حسب الوسم"
              aria-label="فلترة حسب الوسم"
              icon={
                <>
                  <Tags className="w-3.5 h-3.5" />
                  {tagFilter && (
                    <span className="absolute top-1 left-1 w-1.5 h-1.5 rounded-full bg-[var(--primary)]" />
                  )}
                </>
              }
            />
          )}

          <IconButton
            onClick={() => setResolutionQueueOpen(true)}
            className="w-8 h-8 rounded-xl border bg-[var(--card-elevated)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
            title="طلبات اعتماد الحلّ"
            aria-label="طلبات اعتماد الحلّ"
            icon={<ClipboardList className="w-3.5 h-3.5" />}
          />

          {/* بند 5: القوائم المخصصة — تصفية وإدارة */}
          {listsSlot}

          {/* بند 9: الرسائل المميزة في كل المحادثات */}
          {onOpenStarred && (
            <IconButton
              onClick={onOpenStarred}
              className="w-8 h-8 rounded-xl border bg-[var(--card-elevated)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--warn)]"
              title="الرسائل المميزة بنجمة — كل المحادثات"
              aria-label="الرسائل المميزة بنجمة"
              icon={<Star className="w-3.5 h-3.5" />}
            />
          )}

          {/* بند 9: قراءة الكل */}
          {onReadAll && (
            <IconButton
              onClick={onReadAll}
              className="w-8 h-8 rounded-xl border bg-[var(--card-elevated)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
              title="تعليم كل المحادثات كمقروءة"
              aria-label="قراءة الكل"
              icon={<CheckCheck className="w-3.5 h-3.5" />}
            />
          )}

          {/* بند 9: مجموعة جديدة من مستوى القائمة */}
          {onNewGroup && can('groups.manage') && (
            <IconButton
              onClick={onNewGroup}
              className="w-8 h-8 rounded-xl border bg-[var(--card-elevated)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
              title="مجموعة واتساب جديدة"
              aria-label="مجموعة جديدة"
              icon={<UsersRound className="w-3.5 h-3.5" />}
            />
          )}

          <Button
            variant="primary"
            disabled={!can('chat.start')}
            onClick={() => setNewChatOpen(true)}
            className="h-8 px-2.5 text-[var(--ds-on-accent)] text-[11.5px] font-bold gap-1 disabled:opacity-60 disabled:cursor-not-allowed rounded-xl"
            title={can('chat.start') ? AR.newChat.title : AR.newChat.noPermission}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>جديدة</span>
          </Button>

          {user && (
            <Avatar
              src={user.avatar_url}
              name={user.full_name || 'م'}
              size={32}
              className="border border-[var(--primary)] shrink-0"
            />
          )}
        </div>

        {/* الصف الثاني: مبدّل الصناديق المنسدل (منظور الاستقبال فقط — خطوط الصندوق داخل قائمته المنسدلة) */}
        <button
          type="button"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setInboxMenuPos({
              right: Math.max(8, window.innerWidth - r.right),
              top: r.bottom + 6,
              width: r.width,
            });
          }}
          aria-expanded={!!inboxMenuPos}
          aria-haspopup="menu"
          className="w-full h-9 px-3 rounded-full border border-[var(--border-subtle)] bg-[var(--card-elevated)] text-[var(--text-main)] text-xs font-bold flex items-center gap-2 hover:border-[var(--primary)] transition-colors"
        >
          <Inbox className="w-4 h-4 shrink-0 text-[var(--text-muted)]" aria-hidden />
          <span className="flex-1 text-right truncate">{currentInboxLabel}</span>
          <ChevronDown className={`w-3.5 h-3.5 text-[var(--text-muted)] transition-transform ${inboxMenuPos ? 'rotate-180' : ''}`} />
        </button>
      </div>

      {/* قائمة مبدّل الصناديق المنسدلة — خطوط كل صندوق تظهر هنا فقط ضمن عناصره */}
      <Menu
        open={!!inboxMenuPos}
        onClose={() => setInboxMenuPos(null)}
        ariaLabel="قائمة الصناديق — منظور الاستقبال"
        className="min-w-[250px] max-w-[320px]"
        style={
          inboxMenuPos
            ? {
                right: inboxMenuPos.right,
                top: Math.min(inboxMenuPos.top, window.innerHeight - 300),
                width: Math.max(inboxMenuPos.width, 250),
              }
            : undefined
        }
      >
        {(user?.role === 'super_admin' || inboxesList.length > 1) && (
          <Button
            variant="ghost"
            onClick={() => {
              setSelectedInboxId('all');
              setLineFilter('all');
              setInboxMenuPos(null);
            }}
            className={`w-full h-auto justify-start gap-2 px-3 py-2 text-right text-xs hover:bg-[var(--card-elevated)] ${
              selectedInboxId === 'all' ? 'bg-[var(--accent-soft)] font-bold text-[var(--primary)]' : 'text-[var(--text-main)]'
            }`}
          >
            <span className="flex-1">
              <span className="block">{user?.role === 'super_admin' ? 'الصندوق الموحّد' : 'كل الصناديق المخصصة لي'}</span>
              <span className="block text-[10.5px] font-normal text-[var(--text-muted)] mt-0.5">
                عرض مجمّع لصناديق الاستقبال المتاحة
              </span>
            </span>
            {selectedInboxId === 'all' && <Check className="w-3.5 h-3.5 shrink-0" />}
          </Button>
        )}
        {inboxesList.map((ib) => {
          const active = selectedInboxId === ib.id;
          const lines = ib.line_ids || [];
          return (
            <Button
              variant="ghost"
              key={ib.id}
              onClick={() => {
                setSelectedInboxId(ib.id);
                setLineFilter('all');
                setInboxMenuPos(null);
              }}
              className={`w-full h-auto justify-start gap-2 px-3 py-2 text-right text-xs hover:bg-[var(--card-elevated)] ${
                active ? 'bg-[var(--accent-soft)] font-bold text-[var(--primary)]' : 'text-[var(--text-main)]'
              }`}
            >
              <span className="flex-1 min-w-0">
                <span className="block truncate">
                  {ib.name_ar} {ib.filter_type === 'groups' ? '(مجموعات)' : ib.filter_type === 'dm' ? '(فردي)' : ''}
                </span>
                {lines.length > 0 && (
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] font-normal text-[var(--text-muted)] mt-0.5">
                    <span>الخطوط:</span>
                    {lines.map((l) => {
                      const meta = getLineStatusMeta(l);
                      const inst = instances.find(
                        (i) => i.name === l || (i as any).id === l
                      );
                      return (
                        <span key={l} className="inline-flex items-center gap-1">
                          <bdi>{meta.title}</bdi>
                          <LineHealthDot state={inst?.connectionStatus} />
                        </span>
                      );
                    })}
                  </span>
                )}
              </span>
              {active && <Check className="w-3.5 h-3.5 shrink-0" />}
            </Button>
          );
        })}
      </Menu>

      {/* قائمة فلتر الوسوم — بفئات، وكل فئة تفتح قائمة فرعية بوسومها فقط (بند 4) */}
      <Menu
        open={!!tagMenuPos}
        onClose={() => { setTagMenuPos(null); setTagCatOpen(null); }}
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
        {(() => {
          const groups = groupTagsByCategory(
            filterTagsByScope(
              dbTags.map((t) => ({ id: t.id, name: t.name, color: t.hex_color, scope: t.scope, category_key: t.category_key ?? null, count: t.count })),
              'conversation'
            ),
            tagCategories
          );
          const wa = waTags ?? [];
          const openGroup = tagCatOpen === 'wa' ? null : groups.find((g) => g.category.key === tagCatOpen);
          const rowCls = (active: boolean) =>
            `w-full h-auto justify-start gap-2 px-3 py-2 text-right text-xs font-normal hover:bg-[var(--card-elevated)] ${
              active ? 'font-bold text-[var(--primary)]' : 'text-[var(--text-main)]'
            }`;
          const tagRow = (t: { id: string; name: string; color?: string | null }) => (
            <Button
              variant="ghost"
              key={t.id}
              onClick={() => {
                setTagFilter(t.name);
                setTagMenuPos(null);
                setTagCatOpen(null);
              }}
              className={rowCls(tagFilter === t.name)}
            >
              <span className="w-2 h-2 rounded-full shrink-0" style={{ background: t.color || 'var(--primary)' }} />
              <span className="flex-1 truncate">{t.name}</span>
              {tagFilter === t.name && <Check className="w-3.5 h-3.5" />}
            </Button>
          );
          if (tagCatOpen !== null) {
            return (
              <div>
                <Button variant="ghost" onClick={() => setTagCatOpen(null)} className={rowCls(false)}>
                  <ChevronRight className="w-3.5 h-3.5" />
                  <span className="flex-1">كل التصنيفات</span>
                </Button>
                <div className="px-3 pt-2 pb-1 text-[10px] font-bold text-[var(--text-muted)]">
                  {tagCatOpen === 'wa' ? 'وسوم واتساب' : openGroup?.category.name_ar}
                </div>
                {(tagCatOpen === 'wa' ? wa : openGroup?.tags || []).map(tagRow)}
              </div>
            );
          }
          return (
            <div>
              <Button
                variant="ghost"
                onClick={() => {
                  setTagFilter('');
                  setTagMenuPos(null);
                }}
                className={rowCls(!tagFilter)}
              >
                <span className="flex-1">كل الوسوم</span>
                {!tagFilter && <Check className="w-3.5 h-3.5" />}
              </Button>
              {groups.map((g) => (
                <Button
                  variant="ghost"
                  key={g.category.key}
                  onClick={() => setTagCatOpen(g.category.key)}
                  className={rowCls(g.tags.some((t) => t.name === tagFilter))}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ background: g.category.color || 'var(--primary)' }}
                  />
                  <span className="flex-1 truncate">{g.category.name_ar}</span>
                  <span className="tabular-nums text-[var(--text-muted)]"><bdi>{g.tags.length}</bdi></span>
                  <ChevronLeft className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                </Button>
              ))}
              {wa.length > 0 && (
                <Button variant="ghost" onClick={() => setTagCatOpen('wa')} className={rowCls(wa.some((t) => t.name === tagFilter))}>
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ background: 'var(--primary)' }} />
                  <span className="flex-1 truncate">وسوم واتساب</span>
                  <span className="tabular-nums text-[var(--text-muted)]"><bdi>{wa.length}</bdi></span>
                  <ChevronLeft className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                </Button>
              )}
            </div>
          );
        })()}
      </Menu>
    </>
  );
}
