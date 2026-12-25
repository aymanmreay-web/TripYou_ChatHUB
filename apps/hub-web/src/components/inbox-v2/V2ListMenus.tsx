/**
 * @task قوائم قائمة المحادثات: المزيد (خط ووسوم وصناديق) وورقة إجراءات الصف
 * الوسوم تصنيفات ثم وسوم من القاعدة، والصناديق صناديق المستخدم وحده،
 * وإجراءات الصف كاملة: تثبيت وأرشفة وكتم ومفضلة وقراءة وغير مقروءة
 * وقوائم وقفل وتفاصيل ومغادرة مجموعة وسلة للمدير حصراً.
 */
'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Archive, BellOff, CheckCheck, Info, ListPlus, LogOut, MailOpen, Pin, Star, Trash2, Users,
} from 'lucide-react';
import type { V2ConvItem, V2FilterTab, V2LineOption, V2RowAction } from './types';
import { V2MenuItem, V2SheetItem, V2SmartMenu } from './V2SmartMenu';
import { fetchConversationLists, fetchInboxes, fetchTagCategories, toggleListItemApi } from '../../lib/inbox-v2/actions';
import { notify } from '../overlay/notify';

export interface MoreFilter { line: string; tagId: string; tagName: string; inboxLineNames: string[]; inboxName: string }

export function V2MoreMenu({ x, y, lines, filter, counts, activeTab, onSelectTab, onChange, onClose }: {
  x: number; y: number; lines: V2LineOption[]; filter: MoreFilter;
  counts?: Record<V2FilterTab, number>; activeTab?: V2FilterTab;
  onSelectTab?: (t: V2FilterTab) => void;
  onChange: (f: MoreFilter) => void; onClose: () => void;
}) {
  const [section, setSection] = useState<'root' | 'line' | 'tags' | 'inboxes'>('root');
  const [categories, setCategories] = useState<any[]>([]);
  const [openCat, setOpenCat] = useState('');
  const [allTags, setAllTags] = useState<any[]>([]);
  const [inboxes, setInboxes] = useState<any[]>([]);

  useEffect(() => {
    fetchTagCategories().then(({ json }) => setCategories(Array.isArray(json.categories) ? json.categories : [])).catch(() => {});
    fetch('/api/tags', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null))
      .then((j) => setAllTags(Array.isArray(j?.tags) ? j.tags : [])).catch(() => {});
    fetchInboxes().then(({ json }) => setInboxes(
      Array.isArray(json.inboxes) ? json.inboxes : Array.isArray(json.data) ? json.data : [],
    )).catch(() => {});
  }, []);

  const head = (label: string) => (
    <div className="px-2 py-1 text-[11px] font-extrabold" style={{ color: 'var(--ds-text-muted)' }}>{label}</div>
  );
  return (
    <V2SmartMenu x={x} y={y} width={248} onClose={onClose}>
      {section === 'root' && (
        <>
          {onSelectTab && counts && (
            <>
              {head('أقسام المحادثات')}
              {([
                ['pinned', 'المثبتة', Pin, 'var(--ds-sheet-blue)'], ['archived', 'المؤرشفة', Archive, 'var(--ds-sheet-slate)'],
                ['channels', 'القنوات والمجتمعات', Users, 'var(--ds-sheet-teal)'],
              ] as const).map(([key, label, Icon, color]) => (
                <V2SheetItem key={key} label={label} desc={`${counts[key]} محادثة`}
                  color={color}
                  onClick={() => { onSelectTab(key); onClose(); }}>
                  <Icon className="h-[22px] w-[22px]" strokeWidth={1.75} />
                </V2SheetItem>
              ))}
              <div aria-hidden className="mx-2 my-1 border-t" style={{ borderColor: 'var(--ds-border)' }} />
            </>
          )}
          {head('تصفية إضافية')}
          <V2MenuItem label="حسب الخط" onClick={() => setSection('line')} />
          <V2MenuItem label="حسب الوسوم" onClick={() => setSection('tags')} />
          <V2MenuItem label="حسب الصندوق" onClick={() => setSection('inboxes')} />
          {(filter.line || filter.tagId || filter.inboxName) && (
            <V2MenuItem label="مسح كل الفلاتر" danger onClick={() => {
              onChange({ line: '', tagId: '', tagName: '', inboxLineNames: [], inboxName: '' }); onClose();
            }} />
          )}
        </>
      )}
      {section === 'line' && (
        <>
          {head('حسب الخط — خطوطك المرتبطة فقط')}
          <V2MenuItem label="كل الخطوط" onClick={() => { onChange({ ...filter, line: '' }); onClose(); }} />
          {lines.map((l) => (
            <V2MenuItem key={l.instanceName} label={l.title}
              onClick={() => { onChange({ ...filter, line: l.instanceName }); onClose(); }} />
          ))}
        </>
      )}
      {section === 'tags' && (
        <>
          {head('حسب الوسوم — تصنيفات ثم وسوم')}
          <V2MenuItem label="كل الوسوم" onClick={() => { onChange({ ...filter, tagId: '', tagName: '' }); onClose(); }} />
          {categories.map((c) => (
            <React.Fragment key={c.key || c.id}>
              <V2MenuItem label={c.name_ar || c.name || c.key}
                onClick={() => setOpenCat(openCat === (c.key || c.id) ? '' : (c.key || c.id))} />
              {openCat === (c.key || c.id) && allTags
                .filter((t) => (t.category_key || t.category) === (c.key || c.id))
                .map((t) => (
                  <V2MenuItem key={t.id} label={`— ${t.name_ar || t.name}`}
                    onClick={() => { onChange({ ...filter, tagId: t.id, tagName: t.name_ar || t.name }); onClose(); }} />
                ))}
            </React.Fragment>
          ))}
          {categories.length === 0 && allTags.map((t) => (
            <V2MenuItem key={t.id} label={t.name_ar || t.name}
              onClick={() => { onChange({ ...filter, tagId: t.id, tagName: t.name_ar || t.name }); onClose(); }} />
          ))}
        </>
      )}
      {section === 'inboxes' && (
        <>
          {head('حسب الصندوق — صناديقك المرتبطة فقط')}
          <V2MenuItem label="كل الصناديق" onClick={() => {
            onChange({ ...filter, inboxLineNames: [], inboxName: '' }); onClose();
          }} />
          {inboxes.map((ib) => (
            <V2MenuItem key={ib.id} label={ib.title_ar || ib.name || ib.title || 'صندوق'}
              onClick={() => {
                onChange({
                  ...filter,
                  inboxLineNames: ib.line_ids || ib.line_names || [],
                  inboxName: ib.title_ar || ib.name || ib.title || 'صندوق',
                });
                onClose();
              }} />
          ))}
          {inboxes.length === 0 && (
            <p className="px-2 py-1 text-[11px]" style={{ color: 'var(--ds-text-muted)' }}>لا صناديق مرتبطة بحسابك</p>
          )}
        </>
      )}
    </V2SmartMenu>
  );
}

export function V2RowSheet({ conv, canTrash, onAction, onOpenDetails, onClose }: {
  conv: V2ConvItem; canTrash?: boolean;
  onAction: (conv: V2ConvItem, action: V2RowAction) => void;
  onOpenDetails?: (conv: V2ConvItem) => void;
  onClose: () => void;
}) {
  const [lists, setLists] = useState<any[]>([]);
  const [showLists, setShowLists] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    sheetRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const onNavKey = (e: React.KeyboardEvent) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const items = Array.from(sheetRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') || []);
    if (items.length === 0) return;
    e.preventDefault();
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1
      : e.key === 'ArrowDown' ? (at + 1) % items.length : (at - 1 + items.length) % items.length;
    items[next].focus();
  };
  useEffect(() => {
    fetchConversationLists().then(({ ok, json }) => {
      if (ok) setLists(Array.isArray(json.lists) ? json.lists : []);
    }).catch(() => {});
  }, []);

  const act = (action: V2RowAction) => { onAction(conv, action); onClose(); };
  const items: Array<{ action: V2RowAction; label: string; danger?: boolean; icon: typeof Pin; color: string }> = [
    { action: 'pin', label: conv.isPinned ? 'إلغاء التثبيت' : 'تثبيت', icon: Pin, color: 'var(--ds-sheet-blue)' },
    { action: 'archive', label: conv.isArchived ? 'إخراج من الأرشيف' : 'أرشفة', icon: Archive, color: 'var(--ds-sheet-slate)' },
    { action: 'mute', label: conv.isMuted ? 'إلغاء الكتم' : 'كتم دائماً', icon: BellOff, color: 'var(--ds-sheet-violet)' },
    ...(conv.isMuted ? [] : [
      { action: 'mute8h' as V2RowAction, label: 'كتم 8 ساعات', icon: BellOff, color: 'var(--ds-sheet-violet)' },
      { action: 'muteWeek' as V2RowAction, label: 'كتم أسبوعاً', icon: BellOff, color: 'var(--ds-sheet-violet)' },
    ]),
    { action: 'favorite', label: conv.isFavorite ? 'إزالة من المفضلة' : 'إضافة للمفضلة', icon: Star, color: 'var(--ds-sheet-amber)' },
    { action: 'read', label: 'تعليم كمقروءة', icon: CheckCheck, color: 'var(--ds-sheet-green)' },
    { action: 'unread', label: 'تعليم كغير مقروءة', icon: MailOpen, color: 'var(--ds-sheet-cyan)' },
    ...(conv.isGroup ? [{ action: 'leave' as V2RowAction, label: 'مغادرة المجموعة', danger: true, icon: LogOut, color: 'var(--ds-sheet-danger)' }] : []),
    ...(canTrash ? [{ action: 'trash' as V2RowAction, label: 'نقل إلى سلة المحذوفات', danger: true, icon: Trash2, color: 'var(--ds-sheet-danger)' }] : []),
  ];
  return (
    <div className="fixed inset-0 z-50 flex items-end"
      style={{ background: 'var(--ds-backdrop)' }}
      onClick={onClose} role="presentation">
      <div ref={sheetRef} dir="rtl" role="menu" onClick={(e) => e.stopPropagation()} onKeyDown={onNavKey}
        className="max-h-[calc(100dvh-24px)] w-full space-y-1 overflow-y-auto rounded-t-[26px] border p-3 [container-type:inline-size]"
        style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)', boxShadow: 'var(--ds-shadow-md)', paddingBottom: 'calc(12px + env(safe-area-inset-bottom))' }}>
        <div aria-hidden className="mx-auto mb-2 h-[5px] w-[44px] rounded-full"
          style={{ background: 'var(--ds-border)' }} />
        <div className="px-2 py-1 text-sm font-extrabold">{conv.title}</div>
        {items.map((a) => (
          <V2SheetItem key={a.action} label={a.label} danger={a.danger} color={a.color} onClick={() => act(a.action)}>
            <a.icon className="h-[22px] w-[22px]" strokeWidth={1.75} />
          </V2SheetItem>
        ))}
        <V2SheetItem label="إضافة إلى قائمة" color="var(--ds-sheet-teal)" onClick={() => setShowLists((v) => !v)}>
          <ListPlus className="h-[22px] w-[22px]" strokeWidth={1.75} />
        </V2SheetItem>
        {showLists && lists.map((l) => (
          <V2MenuItem key={l.id} label={`— ${l.name}`} onClick={async () => {
            const { ok, json } = await toggleListItemApi(l.id, conv.chatJid, true);
            notify(ok
              ? { kind: 'success', title: `أُضيفت المحادثة إلى قائمة ${l.name}.` }
              : { kind: 'error', title: json?.error || 'تعذّرت الإضافة للقائمة.' });
            onClose();
          }} />
        ))}
        {showLists && lists.length === 0 && (
          <p className="px-2 py-1 text-[11px]" style={{ color: 'var(--ds-text-muted)' }}>لا قوائم متوفرة بعد</p>
        )}
        {onOpenDetails && (
          <V2SheetItem label="التفاصيل والإسناد والحالة والقفل" color="var(--ds-sheet-blue)" onClick={() => { onOpenDetails(conv); onClose(); }}>
            <Info className="h-[22px] w-[22px]" strokeWidth={1.75} />
          </V2SheetItem>
        )}
      </div>
    </div>
  );
}
