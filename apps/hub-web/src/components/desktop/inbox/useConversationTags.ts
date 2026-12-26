'use client';

/**
 * وسوم المحادثات وحالاتها (WP10 — استخراج بنيوي من NativeChatInbox):
 * سجل الوسوم والتصنيفات وتعريفات الحالات من القاعدة، ووسوم المحادثة
 * النشطة وتبديلها — حرفياً كما كانت (FIX-TAGS/TAGS-V3).
 */
import { useEffect, useState } from 'react';
import { fetchTags } from '../../../lib/hubDb';
import { setDynamicStatuses, type DynamicStatusDef } from '../../../lib/inbox/uiMaps';
import { DEFAULT_CATEGORY, type TagCategoryDef } from '../../../lib/tags/grouping';
import type { ConversationItem } from '../../../types';

export interface UseConversationTagsParams {
  activeConversation: ConversationItem | null;
  selectedInstanceName: string;
  setConversations: React.Dispatch<React.SetStateAction<ConversationItem[]>>;
}

export function useConversationTags({ activeConversation, selectedInstanceName, setConversations }: UseConversationTagsParams) {
  // ─── م3: وسوم القاعدة الحقيقية — سجل الوسوم + وسم المحادثة النشطة + محرر منبثق ───
  // FIX-TAGS: النوع موسّع بالنطاق والتصنيف والعداد ليغذّي المنتقي المصنّف الموحّد
  const [dbTags, setDbTags] = useState<{ id: string; name: string; hex_color: string; scope?: 'contact' | 'conversation' | 'both'; category_key?: string | null; count?: number }[]>([]);
  // FIX-TAGS: تعريفات تصنيفات الوسوم (تُحمَّل من /api/tags/categories)
  const [tagCategories, setTagCategories] = useState<TagCategoryDef[]>([DEFAULT_CATEGORY]);
  // FIX-TAGS (العيب 3): تعريفات حالات المحادثة من القاعدة — تشمل الحالات المخصصة
  const [statusDefs, setStatusDefs] = useState<DynamicStatusDef[]>([]);
  const [activeConvTagIds, setActiveConvTagIds] = useState<string[]>([]);
  // P11: تسميات واتساب الأصلية لهذه المحادثة (kind='whatsapp') — عرض فقط،
  // لا تدخل محرّر الوسوم ولا أي كتابة؛ وسجلّها العام لقائمة مرشّحات القائمة.
  const [activeWaTags, setActiveWaTags] = useState<{ id: string; name: string; color: string }[]>([]);
  const [waTagRegistry, setWaTagRegistry] = useState<{ id: string; name: string; color: string }[]>([]);
  const [tagMenuOpen, setTagMenuOpen] = useState(false);
  // TAGS-V3: مسودة وسوم المحادثة — لا تُحفَظ إلا بزر «حفظ»
  const [tagDraftIds, setTagDraftIds] = useState<string[]>([]);
  const [tagSaving, setTagSaving] = useState(false);

  // تحميل سجل الوسوم مرة واحدة (من hub.hub_tags عبر دوال hubDb)
  // FIX-TAGS: الوسوم المؤرشفة تُستبعد من كل منتقيات الصندوق
  useEffect(() => {
    (async () => {
      try {
        const rows = await fetchTags();
        setDbTags(
          rows
            .filter((t) => t.is_active !== false && (t.name || '').trim().length > 0)
            .map((t) => ({ id: t.id, name: t.name, hex_color: t.hex_color, scope: t.scope, category_key: t.category_key ?? null, count: t.count }))
        );
      } catch { /* صامت */ }
    })();
  }, []);

  // FIX-TAGS: تحميل تصنيفات الوسوم + تعريفات الحالات (نظامية + مخصصة) مرة واحدة
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/tags/categories');
        const j = await res.json();
        if (Array.isArray(j.categories) && j.categories.length > 0) setTagCategories(j.categories);
      } catch { /* صامت — يبقى التجميع تحت «عام» */ }
      try {
        const res = await fetch('/api/statuses');
        const j = await res.json();
        const defs: DynamicStatusDef[] = Array.isArray(j.statuses) ? j.statuses : [];
        if (defs.length > 0) {
          setStatusDefs(defs);
          // تسجيلها في سجل uiMaps: تسميات وشارات الحالات المخصصة تظهر في الصف والترويسة ولوحة المعلومات
          setDynamicStatuses(defs);
        }
      } catch { /* صامت — تبقى القائمة الاحتياطية الثابتة */ }
    })();
  }, []);

  // --- م3: جلب وسوم المحادثة النشطة من القاعدة عند تغييرها ---
  useEffect(() => {
    if (!activeConversation?.chat_jid) { setActiveConvTagIds([]); setActiveWaTags([]); return; }
    let alive = true;
    (async () => {
      try {
        const res = await fetch(
          `/api/conversations?chat_jid=${encodeURIComponent(activeConversation.chat_jid)}&instance=${encodeURIComponent(activeConversation.line_id || selectedInstanceName)}`,
          { cache: 'no-store' }
        );
        if (!res.ok) return;
        const data = await res.json();
        if (!alive) return;
        setActiveConvTagIds((data.tags || []).map((t: any) => t.id));
        // P11: فصل تسميات واتساب عن وسومنا — تُعرض للقراءة فقط في اللوحة
        setActiveWaTags(
          (data.tags || [])
            .filter((t: any) => t.kind === 'whatsapp' && (t.name_ar || '').trim().length > 0)
            .map((t: any) => ({ id: t.id, name: (t.name_ar || '').trim(), color: t.color }))
        );
      } catch { /* صامت */ }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConversation?.chat_jid, activeConversation?.line_id]);

  // P11: سجلّ تسميات واتساب العام (للعرض في قائمة المرشّحات كمجموعة مستقلة)
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/tags/whatsapp', { cache: 'no-store' });
        if (!res.ok) return;
        const j = await res.json();
        setWaTagRegistry(
          (j.labels || [])
            .filter((l: any) => l.is_active !== false && (l.name_ar || '').trim().length > 0)
            .map((l: any) => ({ id: l.id, name: (l.name_ar || '').trim(), color: l.color }))
        );
      } catch { /* صامت — غياب المجموعة لا يعطّل المرشّحات */ }
    })();
  }, []);

  // --- م3: إضافة/إزالة وسم على المحادثة النشطة (قاعدة حقيقية + تحديث محلي فوري) ---
  const handleToggleConversationTag = async (tagId: string) => {
    if (!activeConversation?.chat_jid) return;
    const has = activeConvTagIds.includes(tagId);
    const tag = dbTags.find((t) => t.id === tagId);
    setActiveConvTagIds((prev) => (has ? prev.filter((x) => x !== tagId) : [...prev, tagId]));
    if (tag) {
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConversation.id
            ? { ...c, tags: has ? (c.tags || []).filter((n) => n !== tag.name) : Array.from(new Set([...(c.tags || []), tag.name])) }
            : c
        )
      );
    }
    try {
      await fetch('/api/conversations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_jid: activeConversation.chat_jid,
          instance: activeConversation.line_id || selectedInstanceName,
          tag_id: tagId,
          action: has ? 'remove' : 'add',
          all_lines: true, // الوسم يُطبق على المحادثة عبر كل خطوطها — نفس العميل = نفس المحادثة
        }),
      });
    } catch (err) {
      console.warn('[toggle tag] non-critical:', err);
    }
  };

  // --- م3: حفظ حالة المحادثة عبر API القاعدة الحقيقية (بدل upsert الأعمى القديم) ---


  return {
    dbTags, setDbTags, tagCategories, statusDefs, activeConvTagIds,
    activeWaTags, waTagRegistry,
    tagMenuOpen, setTagMenuOpen, tagDraftIds, setTagDraftIds,
    tagSaving, setTagSaving, handleToggleConversationTag,
  };
}
