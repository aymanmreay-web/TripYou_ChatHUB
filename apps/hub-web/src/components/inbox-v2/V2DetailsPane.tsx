/**
 * @task عمود تفاصيل المحادثة بقياسات المحاكاة: سطح 340px/صورة 92px/اسم 16px
 * وجوال شاشة كاملة/صورة 94px/اسم 20px، نجمة دائرة 38px يمين الاسم، تابات
 * حشوة 8px 10px 0 وارتفاع 38/46px وخط 11.9/14.5px وتمييز سفلي 2.5px.
 * التمييز باستعلام حاوية: عمود السطح 340px فيقع تحت 350px حتى داخل إطار
 * معاينة الجوال، والافتراضي قياسات الجوال. 4 تابات مربوطة ونجمة حقيقية.
 * الوسوم من دمج القاعدة وتُدار بمسارها، والتصدير من رسائل الخيط المعروض،
 * والقفل بمسار الأقفال الخادمي — لا زر بلا معالج.
 */
'use client';

import React, { useEffect, useState } from 'react';
import { ChevronRight, Star, Tag, X } from 'lucide-react';
import type { V2ConvItem, V2InfoTab, V2Message, V2RowAction, V2Tag } from './types';
import { V2DetailsTabs } from './V2DetailsTabs';
import { V2Avatar } from './V2Avatar';
import { V2DetailsActions } from './V2DetailsActions';
import { V2ResolutionQueue } from './V2ResolutionQueue';
import { fetchTagCategories } from '../../lib/inbox-v2/actions';
import { V2DetailsAssign } from './V2DetailsAssign';
import { V2DetailsActionGrid, V2DetailsDanger, V2DetailsData, V2DetailsProperties, V2DetailsSignature } from './V2DetailsExtra';
import { memberCountLabel } from '../../lib/inbox-v2/mapList';
import { downloadTextFile, formatChatTranscript } from '../../lib/inbox/exportChat';
import { notify } from '../overlay/notify';
import { useApp } from '../../context/AppContext';

interface Props {
  conv: V2ConvItem | null;
  messages: V2Message[];
  onClose: () => void;
  onRowAction: (conv: V2ConvItem, action: V2RowAction) => void;
  onReload: () => void;
  onSendText?: (text: string) => Promise<boolean>;
}

export function V2DetailsPane({ conv, messages, onClose, onRowAction, onReload, onSendText }: Props) {
  const { user } = useApp();
  const [tab, setTab] = useState<V2InfoTab>('chat');
  const [allTags, setAllTags] = useState<V2Tag[]>([]);
  const [tagPick, setTagPick] = useState('');
  const [tagCats, setTagCats] = useState<any[]>([]);
  const [openCat, setOpenCat] = useState('');

  useEffect(() => {
    fetchTagCategories()
      .then(({ json }) => setTagCats(Array.isArray(json.categories) ? json.categories : []))
      .catch(() => {});
    fetch('/api/tags', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setAllTags(Array.isArray(j?.tags)
        ? j.tags.map((t: any) => ({ id: t.id, name: t.name_ar || t.name, color: t.color, kind: t.kind, category_key: t.category_key })) : []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('[role="menu"],[role="dialog"]')) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!conv) return null;
  const tabs: Array<{ key: V2InfoTab; label: string }> = [
    { key: 'chat', label: 'المحادثة' },
    { key: 'group', label: conv.isGroup ? 'المجموعة' : 'جهة الاتصال' },
    { key: 'tasks', label: 'المهام' },
    { key: 'activity', label: 'سجل النشاط' },
  ];

  const changeTag = async (tagId: string, action: 'add' | 'remove') => {
    if (!tagId || !conv.lineId) return;
    const res = await fetch('/api/conversations', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_jid: conv.chatJid, instance: conv.lineId, tag_id: tagId, action }),
    });
    if (res.ok) onReload();
    else notify({ kind: 'error', title: 'تعذّر تحديث الوسم.' });
  };

  const exportChat = () => {
    const text = formatChatTranscript(conv.title, messages.map((m) => ({
      ts: m.ts, sender_name: m.senderName, direction: m.fromMe ? 'out' : 'in',
      body: m.body, media_type: m.mediaType, media_url: m.mediaUrl, is_deleted: m.isDeleted,
    })));
    downloadTextFile(`${conv.title}.txt`, text);
  };

  return (
    <aside dir="rtl" aria-label="تفاصيل المحادثة"
      className="flex h-full min-h-0 w-full flex-col overflow-hidden border [container-type:inline-size] lg:rounded-2xl"
      style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)' }}>
      <div className="flex items-center gap-1 lg:hidden" style={{ padding: '6px 8px' }}>
        <button type="button" onClick={onClose} aria-label="رجوع إلى المحادثة"
          className="grid h-[44px] w-[44px] place-items-center rounded-full" style={{ color: 'var(--ds-accent)' }}>
          <ChevronRight className="h-[25px] w-[25px]" strokeWidth={1.75} />
        </button>
        <h3 className="text-[16.5px] font-extrabold">تفاصيل المحادثة</h3>
      </div>
      <header className="relative border-b text-center" style={{ borderColor: 'var(--ds-border)', padding: '14px 16px 10px' }}>
        <button type="button" onClick={onClose} aria-label="إغلاق التفاصيل"
          className="absolute left-3 top-3 hidden h-[38px] w-[38px] place-items-center rounded-full border lg:grid"
          style={{ borderColor: 'var(--ds-border)', color: 'var(--ds-text-muted)' }}>
          <X className="h-4 w-4" strokeWidth={1.75} />
        </button>
        <div className="mb-2 flex justify-center"><V2Avatar src={conv.avatarUrl} title={conv.title} isGroup={conv.isGroup} size={94} fontSize={34} /></div>
        <div className="flex items-center justify-center gap-[10px]">
          <button type="button" onClick={() => onRowAction(conv, 'favorite')} aria-label="المفضلة"
            className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full border"
            style={{ borderColor: 'var(--ds-border)', background: 'var(--ds-surface-muted)' }}>
            <Star className="h-5 w-5" strokeWidth={1.75}
              style={{ color: conv.isFavorite ? 'var(--ds-warning)' : 'var(--ds-text-muted)' }}
              fill={conv.isFavorite ? 'currentColor' : 'none'} />
          </button>
          <h3 className="truncate text-[20px] font-extrabold [@container(max-width:350px)]:text-[16px]">{conv.title}</h3>
        </div>
        <p className="mt-[3px] text-[15.3px] font-semibold tabular-nums [@container(max-width:350px)]:text-[12.5px]" style={{ color: 'var(--ds-text-muted)' }}>
          {conv.isGroup
            ? `مجموعة واتساب${memberCountLabel(conv) ? ` · ${memberCountLabel(conv)}` : ''}`
            : <>جهة اتصال واتساب{conv.phone ? <> · <bdi dir="ltr">{conv.phone}</bdi></> : ''}</>}
        </p>
      </header>

      <nav className="flex border-b" style={{ borderColor: 'var(--ds-border)', padding: '6px 8px 0', gap: 2, overflowX: 'auto' }}>
        {tabs.map((t) => (
          <button key={t.key} type="button" onClick={() => setTab(t.key)}
            className="min-h-[46px] flex-none whitespace-nowrap px-[14px] py-[9px] text-[14.5px] font-bold [@container(max-width:350px)]:h-[38px] [@container(max-width:350px)]:text-[11.9px]"
            style={{
              borderBottom: `2.5px solid ${tab === t.key ? 'var(--ds-accent)' : 'transparent'}`,
              color: tab === t.key ? 'var(--ds-accent)' : 'var(--ds-text-muted)',
            }}>{t.label}</button>
        ))}
      </nav>

      <div className="min-h-0 flex-1 space-y-[22px] overflow-y-auto text-right text-sm" style={{ padding: '16px 16px 26px' }}>
        {tab === 'chat' && (
          <>
            <section>
              <h4 className="mb-2 text-[15.5px] font-extrabold [@container(max-width:350px)]:text-[13px]">التحكم بالمحادثة</h4>
              <V2DetailsAssign conv={conv} onReload={onReload} />
              <div className="mt-2"><V2ResolutionQueue conv={conv} onReload={onReload} /></div>
            </section>
            <div className="space-y-2 rounded-2xl border p-3"
              style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)' }}>
              <div className="flex items-center gap-1.5 text-xs font-extrabold">
                <Tag className="h-3.5 w-3.5" strokeWidth={1.75} style={{ color: 'var(--ds-accent)' }} /> وسوم - قوائم المحادثة:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {conv.tags.length === 0 && <span className="text-xs" style={{ color: 'var(--ds-text-muted)' }}>لا وسوم بعد</span>}
                {conv.tags.filter((t) => t.kind !== 'whatsapp').map((t) => {
                  const c = t.color && /^#[0-9a-f]{3,8}$/i.test(t.color) ? t.color : null;
                  return (
                  <span key={t.id} className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold"
                    style={c
                      ? { borderColor: c, background: `color-mix(in srgb, ${c} 16%, var(--ds-surface))`, color: 'var(--ds-text)' }
                      : { borderColor: 'var(--ds-accent)', background: 'var(--ds-accent-soft)', color: 'var(--ds-text)' }}>
                    <button type="button" aria-label={`إزالة وسم ${t.name}`} onClick={() => changeTag(t.id, 'remove')}
                      className="grid h-4 w-4 shrink-0 place-items-center rounded-full">
                      <X className="h-3 w-3" strokeWidth={2} />
                    </button>
                    {t.name}
                  </span>
                  );
                })}
              </div>
              {conv.tags.some((t) => t.kind === 'whatsapp') && (
                <div className="space-y-1">
                  <div className="text-[11px] font-bold" style={{ color: 'var(--ds-text-muted)' }}>
                    وسوم واتساب — من تطبيق واتساب، للعرض فقط
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {conv.tags.filter((t) => t.kind === 'whatsapp').map((t) => (
                      <span key={t.id} className="rounded-full border px-2.5 py-1 text-[11px]"
                        style={{ borderColor: 'var(--ds-border)', color: 'var(--ds-text-muted)' }}>{t.name}</span>
                    ))}
                  </div>
                </div>
              )}
              {tagCats.length > 0 ? (
                <div className="space-y-1.5">
                  {tagCats.map((c) => {
                    const key = c.key || c.id;
                    const catTags = allTags.filter((t: any) => (t as any).category_key === key || (t as any).category === key);
                    return (
                      <div key={key}>
                        <button type="button" onClick={() => setOpenCat(openCat === key ? '' : key)}
                          className="h-[52px] w-full rounded-[14px] border px-3 text-right text-xs font-bold [@container(max-width:350px)]:h-[42px] [@container(max-width:350px)]:rounded-[10px]"
                          style={{ borderColor: openCat === key ? 'var(--ds-accent)' : 'var(--ds-border)', background: 'var(--ds-surface)' }}>
                          {c.name_ar || c.name || key}
                        </button>
                        {openCat === key && (
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {catTags.length === 0 && <span className="text-[11px]" style={{ color: 'var(--ds-text-muted)' }}>لا وسوم في هذا التصنيف</span>}
                            {catTags.map((t) => {
                              const current = conv.tags.some((x) => x.id === t.id);
                              return (
                                <button key={t.id} type="button"
                                  onClick={() => changeTag(t.id, current ? 'remove' : 'add')}
                                  className="min-h-[38px] rounded-full border px-3 py-1 text-[11px] font-bold"
                                  style={{
                                    borderColor: current ? 'var(--ds-accent)' : 'var(--ds-border)',
                                    background: current ? 'var(--ds-accent-soft)' : 'var(--ds-surface)',
                                    color: current ? 'var(--ds-accent)' : 'var(--ds-text)',
                                  }}>{t.name}{current ? ' ✓' : ''}</button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="flex gap-2">
                  <select dir="rtl" value={tagPick} onChange={(e) => setTagPick(e.target.value)} aria-label="اختيار وسم"
                    className="h-[52px] min-w-0 flex-1 rounded-[14px] border px-2 text-xs [@container(max-width:350px)]:h-[42px] [@container(max-width:350px)]:rounded-[10px]"
                    style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)' }}>
                    <option value="">اختر وسماً للإضافة</option>
                    {allTags.filter((t) => !conv.tags.some((c) => c.id === t.id))
                      .map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                  <button type="button" onClick={() => changeTag(tagPick, 'add')}
                    className="h-[52px] rounded-[14px] px-4 text-xs font-bold [@container(max-width:350px)]:h-[42px] [@container(max-width:350px)]:rounded-[10px]"
                    style={{ background: 'var(--ds-accent)', color: 'var(--ds-on-accent)' }}>إضافة</button>
                </div>
              )}
            </div>
            <V2DetailsActions conv={conv} onRowAction={onRowAction} onReload={onReload} onSendText={onSendText} section="lists" />
            <V2DetailsData conv={conv} messageCount={messages.length} />
            <V2DetailsActionGrid conv={conv} onRowAction={onRowAction} onExport={exportChat}
              onReport={() => window.dispatchEvent(new Event('v2-details-report'))}
              onLock={() => window.dispatchEvent(new Event('v2-details-lock'))}
              onSelect={() => { window.dispatchEvent(new Event('v2-select-messages')); onClose(); }} />
            <V2DetailsActions conv={conv} onRowAction={onRowAction} onReload={onReload} onSendText={onSendText} section="actions" />
            <V2DetailsSignature conv={conv} />
            <V2DetailsProperties conv={conv} onReload={onReload} />
            <V2DetailsTabs conv={conv} tab="chat" />
            <V2DetailsDanger conv={conv} onRowAction={onRowAction} onReload={onReload} />
          </>
        )}
        {tab !== 'chat' && <V2DetailsTabs conv={conv} tab={tab} />}
      </div>
    </aside>
  );
}
