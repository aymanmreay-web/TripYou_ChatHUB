'use client';

import React, { useState, useEffect } from 'react';
import { 
  Tag, 
  Plus, 
  Trash2, 
  Edit3, 
  CheckCircle2, 
  Clock, 
  AlertCircle, 
  ShieldAlert, 
  RefreshCw, 
  Palette, 
  Activity, 
  Check, 
  Search, 
  Sparkles, 
  Save, 
  X, 
  ArrowUp, 
  ArrowDown, 
  SlidersHorizontal, 
  ExternalLink,
  Archive,
  ArchiveRestore,
  FolderPlus
} from 'lucide-react';
import { AppShell } from '../../../components/layout/AppShell';
import { PhoneSwitch } from '../../../components/mobile/PhoneSwitch';
import { MobileLabels } from '../../../components/mobile/MobileLabels';
import { MobileScreen } from '../../../components/mobile/MobileScreen';
import {
  fetchTags, createTag, updateTag, deleteTag, setTagActive,
  fetchStatuses, saveStatus, deleteStatus, reorderStatuses,
} from '../../../lib/hubDb';
import { ModernColorPicker } from '../../../components/common/ModernColorPicker';
import { Dialog } from '../../../components/overlay/Dialog';
import { WindowHeader } from '../../../components/overlay/WindowHeader';
import { MessageSquare, ArrowLeftRight } from 'lucide-react';
import {
  groupTagsByCategory, filterTagGroups,
  DEFAULT_CATEGORY, type TagCategoryDef,
} from '../../../lib/tags/grouping';
import { TAG_COLOR_FAMILIES, familyBaseColor } from '../../../lib/tags/palette';

interface TagItem {
  id: string;
  name: string;
  hex_color: string;
  count: number;
  scope?: 'contact' | 'conversation' | 'both';
  category_key?: string | null;
  description?: string | null;
  is_active: boolean;
  /** TAGS-V3: عدّادات منفصلة لكل سطح */
  conv_count?: number;
  contact_count?: number;
  campaign_count?: number;
  task_count?: number;
}

interface StatusDef {
  key: string;
  title_ar: string;
  title_en: string;
  description_ar: string;
  hex_color: string;
  sla_max_minutes: number;
  ordinal: number;
  is_custom?: boolean;
}

interface WaLabelItem {
  id: string;
  name_ar: string;
  color: string;
  whatsapp_label_id: string | null;
  chats_count: number;
}

/**
 * FIX-TAGS (العيب 2): حقول الإدخال كانت bg-n-900 + text-white — تحت الثيمات
 * الفاتحة (google) تنقلب n-900 فاتحة فيصير النص الأبيض غير مرئي أثناء
 * الكتابة رغم أن الوسم يُنشأ فعلياً. كل الحقول الآن بمتغيرات الثيم.
 */
const inputCls =
  'w-full bg-[var(--card-bg)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2 text-xs text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none';

function LabelsPageContent() {
  const [activeTab, setActiveTab] = useState<'tags' | 'statuses' | 'evolution_labels'>('tags');
  const [tags, setTags] = useState<TagItem[]>([]);
  const [statuses, setStatuses] = useState<StatusDef[]>([]);

  // FIX-TAGS: تصنيفات الوسوم (من /api/tags/categories — available=false قبل تطبيق مقترح القاعدة)
  const [categories, setCategories] = useState<TagCategoryDef[]>([DEFAULT_CATEGORY]);
  const [taxonomyAvailable, setTaxonomyAvailable] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');

  // New & Edit Tag
  const [newTagName, setNewTagName] = useState('');
  const [newTagHex, setNewTagHex] = useState('#8b5cf6');
  // م8: نطاق الوسم — يحدد أين يظهر (جهات / محادثات / كلاهما)
  const [newTagScope, setNewTagScope] = useState<'contact' | 'conversation' | 'both'>('both');
  const [newTagCategory, setNewTagCategory] = useState<string>('');
  const [newTagDescription, setNewTagDescription] = useState('');
  const [editingTag, setEditingTag] = useState<TagItem | null>(null);
  const [editingTagScope, setEditingTagScope] = useState<'contact' | 'conversation' | 'both'>('both');

  // Status Edit & Create Modal
  const [editingStatus, setEditingStatus] = useState<StatusDef | null>(null);
  const [isCreatingStatus, setIsCreatingStatus] = useState(false);

  // Search & Loading
  const [searchQuery, setSearchQuery] = useState('');
  // FIX-TAGS (العيب 4): تسميات واتساب الحقيقية من القاعدة — كانت بيانات وهمية مكتوبة في الكود
  const [waLabels, setWaLabels] = useState<WaLabelItem[]>([]);
  const [loadingWaLabels, setLoadingWaLabels] = useState(false);
  const [syncingWa, setSyncingWa] = useState(false);
  const [waSyncSummary, setWaSyncSummary] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const showNotification = (msg: string) => {
    setSaveError(null);
    setSaveSuccess(msg);
    setTimeout(() => setSaveSuccess(null), 3000);
  };

  const showError = (msg: string) => {
    setSaveSuccess(null);
    setSaveError(msg);
    setTimeout(() => setSaveError(null), 8000);
  };

  const reloadTags = async () => setTags(await fetchTags());
  const reloadStatuses = async () => setStatuses(await fetchStatuses());

  const reloadCategories = async () => {
    try {
      const res = await fetch('/api/tags/categories');
      const j = await res.json();
      setTaxonomyAvailable(!!j.available);
      if (Array.isArray(j.categories) && j.categories.length > 0) setCategories(j.categories);
    } catch { /* التصنيفات غير متاحة — يبقى التجميع تحت «عام» */ }
  };

  const loadWaLabels = async () => {
    setLoadingWaLabels(true);
    try {
      const res = await fetch('/api/tags/whatsapp');
      const j = await res.json();
      setWaLabels(Array.isArray(j.labels) ? j.labels : []);
    } catch {
      setWaLabels([]);
    } finally {
      setLoadingWaLabels(false);
    }
  };

  useEffect(() => {
    (async () => {
      try {
        await Promise.all([reloadTags(), reloadStatuses()]);
      } catch (e: any) {
        showError(`تعذّر تحميل البيانات: ${e.message}`);
      }
    })();
    reloadCategories();
    loadWaLabels();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Add Tag
  const handleAddTag = async () => {
    if (!newTagName.trim()) return;
    try {
      await createTag(
        newTagName, newTagHex, tags.length + 1, newTagScope,
        taxonomyAvailable ? (newTagCategory || null) : undefined,
        taxonomyAvailable ? (newTagDescription.trim() || null) : undefined
      );
      setNewTagName('');
      setNewTagScope('both');
      setNewTagCategory('');
      setNewTagDescription('');
      await reloadTags();
      showNotification('تمت إضافة الوسم');
    } catch (e: any) {
      showError(`تعذّر إضافة الوسم: ${e.message}`);
    }
  };

  // Save Edit Tag
  const handleSaveEditTag = async () => {
    if (!editingTag || !editingTag.name.trim()) return;
    try {
      await updateTag(
        editingTag.id, editingTag.name, editingTag.hex_color, editingTagScope,
        taxonomyAvailable ? (editingTag.category_key ?? null) : undefined,
        {
          description: taxonomyAvailable ? (editingTag.description ?? null) : undefined,
          isActive: editingTag.is_active !== false,
        }
      );
      setEditingTag(null);
      await reloadTags();
      showNotification('تم تعديل الوسم');
    } catch (e: any) {
      showError(`تعذّر تعديل الوسم: ${e.message}`);
    }
  };

  // Delete Tag
  const handleDeleteTag = async (id: string) => {
    try {
      await deleteTag(id);
      await reloadTags();
      showNotification('تم حذف الوسم');
    } catch (e: any) {
      showError(`تعذّر حذف الوسم: ${e.message}`);
    }
  };

  // Archive / Restore Tag (FIX-TAGS) — الأرشفة تُخفي الوسم من المنتقيات دون حذف ارتباطاته
  const handleToggleTagActive = async (t: TagItem) => {
    try {
      await setTagActive(t.id, t.is_active === false);
      await reloadTags();
      showNotification(t.is_active === false ? 'تمت استعادة الوسم' : 'تمت أرشفة الوسم');
    } catch (e: any) {
      showError(`تعذّر تغيير حالة الوسم: ${e.message}`);
    }
  };

  // Add Category (FIX-TAGS)
  const handleAddCategory = async () => {
    if (!newCategoryName.trim()) return;
    try {
      const res = await fetch('/api/tags/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name_ar: newCategoryName.trim(), scope: 'both' }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || 'تعذّر إنشاء التصنيف');
      setNewCategoryName('');
      await reloadCategories();
      showNotification('تمت إضافة التصنيف');
    } catch (e: any) {
      showError(`تعذّر إضافة التصنيف: ${e.message}`);
    }
  };

  // Save or Create Status
  const handleSaveStatus = async () => {
    if (!editingStatus || !editingStatus.title_ar.trim()) return;
    try {
      if (isCreatingStatus) {
        const baseKey = editingStatus.title_en?.trim()
          ? editingStatus.title_en.toLowerCase().replace(/[^a-z0-9]/g, '_')
          : `status_${Date.now().toString(36)}`;
        const key = statuses.some((s) => s.key === baseKey)
          ? `${baseKey}_${Date.now().toString(36)}`
          : baseKey;
        await saveStatus(
          { ...editingStatus, key, title_en: key.toUpperCase(), ordinal: statuses.length + 1, is_custom: true },
          true
        );
      } else {
        await saveStatus({ ...editingStatus, is_custom: !!editingStatus.is_custom }, false);
      }
      const savedTitle = editingStatus.title_ar;
      setEditingStatus(null);
      setIsCreatingStatus(false);
      await reloadStatuses();
      showNotification(`تم حفظ حالة "${savedTitle}"`);
    } catch (e: any) {
      showError(`تعذّر حفظ الحالة: ${e.message}`);
    }
  };

  // Delete Custom Status
  const handleDeleteCustomStatus = async (key: string) => {
    try {
      await deleteStatus(key);
      await reloadStatuses();
      showNotification('تم حذف الحالة');
    } catch (e: any) {
      showError(`تعذّر حذف الحالة: ${e.message}`);
    }
  };

  // Reorder Statuses
  const handleMoveStatus = async (index: number, direction: 'up' | 'down') => {
    const newIdx = direction === 'up' ? index - 1 : index + 1;
    if (newIdx < 0 || newIdx >= statuses.length) return;

    const copy = [...statuses];
    [copy[index], copy[newIdx]] = [copy[newIdx], copy[index]];
    const reordered = copy.map((s, idx) => ({ ...s, ordinal: idx + 1 }));
    setStatuses(reordered);
    try {
      await reorderStatuses(reordered.map((s) => ({ ...s, is_custom: !!s.is_custom })));
    } catch (e: any) {
      showError(`تعذّر حفظ الترتيب: ${e.message}`);
      await reloadStatuses();
    }
  };

  // FIX-TAGS (العيب 4): مزامنة حقيقية — تجلب التسميات من Evolution وتخزّنها
  // وتربطها بمحادثاتها في hub.conversation_tags فتظهر في صندوق الوارد فعلياً
  const handleSyncWaLabels = async () => {
    setSyncingWa(true);
    setWaSyncSummary(null);
    try {
      const res = await fetch('/api/tags/whatsapp', { method: 'POST' });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || 'فشلت المزامنة');
      const t = j.totals || { labels: 0, associations: 0, lines_ok: 0, lines_failed: 0 };
      setWaSyncSummary(
        `تمت مزامنة ${t.labels} تسمية وربطها بـ ${t.associations} محادثة — خطوط ناجحة: ${t.lines_ok}${t.lines_failed ? ` · فاشلة: ${t.lines_failed}` : ''}`
      );
      await loadWaLabels();
    } catch (e: any) {
      showError(`تعذّرت مزامنة تسميات واتساب: ${e.message}`);
    } finally {
      setSyncingWa(false);
    }
  };

  // TAGS-V3: فلترا التصنيف والاستخدام — شرائح موحّدة المقاس فوق الشبكة
  const [catFilter, setCatFilter] = useState<string>('all');
  const [usageFilter, setUsageFilter] = useState<'all' | 'conversation' | 'contact' | 'campaign' | 'task'>('all');

  const usageCountOf = (t: TagItem, u: typeof usageFilter): number => {
    if (u === 'conversation') return t.conv_count ?? 0;
    if (u === 'contact') return t.contact_count ?? 0;
    if (u === 'campaign') return t.campaign_count ?? 0;
    if (u === 'task') return t.task_count ?? 0;
    return t.count;
  };

  const visibleTags = tags.filter((t) => {
    if (catFilter !== 'all' && (t.category_key || DEFAULT_CATEGORY.key) !== catFilter) return false;
    if (usageFilter !== 'all' && usageCountOf(t, usageFilter) <= 0) return false;
    return true;
  });

  // FIX-TAGS: التجميع المصنّف — نفس دالة المنتقي الموحّد، والبحث يحافظ على البنية
  const tagGroups = filterTagGroups(groupTagsByCategory(visibleTags, categories), searchQuery);

  return (
    <>
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain" dir="rtl">
        <div className="px-3 sm:px-6 py-4 sm:py-6 pb-24 lg:pb-8 max-w-7xl w-full mx-auto space-y-6">

        {/* Header - نقي ومباشر بدون حشو */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[var(--text-main)] flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[var(--primary)] flex items-center justify-center text-white shadow-lg">
                <Tag className="w-5 h-5" />
              </div>
              الوسوم والحالات
            </h1>
          </div>

          {saveSuccess && (
            <div className="flex items-center gap-2 px-4 py-2 rounded-2xl bg-[color-mix(in_srgb,var(--ok)_15%,transparent)] border border-[color-mix(in_srgb,var(--ok)_30%,transparent)] text-[var(--ok)] text-xs font-bold animate-in fade-in">
              <CheckCircle2 className="w-4 h-4" />
              {saveSuccess}
            </div>
          )}
          {saveError && (
            <div className="flex items-center gap-2 px-4 py-2 rounded-2xl bg-[color-mix(in_srgb,var(--bad)_15%,transparent)] border border-[color-mix(in_srgb,var(--bad)_30%,transparent)] text-[var(--bad)] text-xs font-bold max-w-md">
              <X className="w-4 h-4 shrink-0" />
              {saveError}
            </div>
          )}
        </div>

        {/* Tab Selector - أسماء نقية بدون ترقيم مبتذل */}
        <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] pb-2">
          {[
            { key: 'tags', label: 'وسوم المحادثات', icon: Tag, count: tags.length },
            { key: 'statuses', label: 'دورة الحالات ومهل الاستجابة', icon: Activity, count: statuses.length },
            { key: 'evolution_labels', label: 'تسميات واتساب المزامنة', icon: ExternalLink, count: waLabels.length },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key as any)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-bold transition-all ${
                  active
                    ? 'bg-purple-600 text-white shadow-md shadow-purple-950/40 border border-purple-400/40'
                    : 'text-[var(--text-muted)] hover:text-white hover:bg-[var(--card-elevated)]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] bg-black/20 font-mono">
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* ═══ TAB 1: وسوم المحادثات مع منتقي الألوان العصري ═══ */}
        {activeTab === 'tags' && (
          <div className="space-y-6">
            
            {/* إضافة وسم جديد */}
            <div className="p-5 rounded-2xl bg-[var(--card-elevated)] border border-[var(--border-subtle)] shadow-sm space-y-4">
              <h3 className="text-xs font-bold text-[var(--text-main)] flex items-center gap-2">
                <Plus className="w-4 h-4 text-purple-400" />
                إضافة وسم جديد
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-6 space-y-1">
                  <label className="text-xs text-n-300">اسم الوسم:</label>
                  <input
                    type="text"
                    placeholder="مثال: عميل مهم، رحلات موسمية، استفسار عاجل..."
                    value={newTagName}
                    onChange={(e) => setNewTagName(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleAddTag()}
                    className={inputCls}
                  />
                </div>

                <div className="sm:col-span-4">
                  <ModernColorPicker
                    value={newTagHex}
                    onChange={setNewTagHex}
                    label="لون الوسم:"
                  />
                </div>

                {/* م8: نطاق تطبيق الوسم */}
                <div className="sm:col-span-6 space-y-1">
                  <label className="text-xs text-n-300">نطاق التطبيق — أين يظهر هذا الوسم؟</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {([
                      ['contact', 'جهات الاتصال', <Tag key="i" className="h-3.5 w-3.5" aria-hidden />],
                      ['conversation', 'المحادثات', <MessageSquare key="i" className="h-3.5 w-3.5" aria-hidden />],
                      ['both', 'كلاهما', <ArrowLeftRight key="i" className="h-3.5 w-3.5" aria-hidden />],
                    ] as const).map(([val, label, icon]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setNewTagScope(val)}
                        className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl text-[11px] font-bold transition-all ${
                          newTagScope === val
                            ? 'bg-[var(--primary)] text-white shadow-md'
                            : 'bg-[var(--card-bg)] border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-main)]'
                        }`}
                      >
                        {icon}
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* FIX-TAGS: التصنيف والوصف — يظهران عند تفعيل مقترح التصنيفات */}
                {taxonomyAvailable && (
                  <>
                    <div className="sm:col-span-3 space-y-1">
                      <label className="text-xs text-n-300">التصنيف:</label>
                      <select
                        value={newTagCategory}
                        onChange={(e) => setNewTagCategory(e.target.value)}
                        className={inputCls}
                      >
                        <option value="">عام (بدون تصنيف)</option>
                        {categories.filter((c) => c.key !== DEFAULT_CATEGORY.key).map((c) => (
                          <option key={c.key} value={c.key}>{c.name_ar}</option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-3 space-y-1">
                      <label className="text-xs text-n-300">وصف الوسم (اختياري):</label>
                      <input
                        type="text"
                        placeholder="متى يُستخدم هذا الوسم؟"
                        value={newTagDescription}
                        onChange={(e) => setNewTagDescription(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                  </>
                )}

                <div className="sm:col-span-6">
                  <button
                    onClick={handleAddTag}
                    className="w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold flex items-center justify-center gap-2 transition-all shadow-md"
                  >
                    <Plus className="w-4 h-4" />
                    إضافة
                  </button>
                </div>
              </div>

              {/* FIX-TAGS: إدارة التصنيفات */}
              {taxonomyAvailable ? (
                <div className="flex flex-wrap items-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
                  <div className="space-y-1 flex-1 min-w-[200px]">
                    <label className="text-xs text-n-300">تصنيف جديد:</label>
                    <input
                      type="text"
                      placeholder="مثال: مرحلة الحجز"
                      value={newCategoryName}
                      onChange={(e) => setNewCategoryName(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleAddCategory()}
                      className={inputCls}
                    />
                  </div>
                  <button
                    onClick={handleAddCategory}
                    className="px-4 py-2 rounded-xl bg-[var(--card-bg)] border border-[var(--border-subtle)] text-xs font-bold text-[var(--text-main)] flex items-center gap-2 hover:border-purple-500 transition-all"
                  >
                    <FolderPlus className="w-3.5 h-3.5" />
                    إضافة تصنيف
                  </button>
                  <span className="text-[10px] text-n-400 pb-2">
                    التصنيفات الحالية: {categories.map((c) => c.name_ar).join(' · ')}
                  </span>
                </div>
              ) : (
                <p className="text-[10px] text-n-400 pt-2 border-t border-[var(--border-subtle)]">
                  تصنيفات الوسوم تُفعَّل بتطبيق مقترح قاعدة البيانات FIX-TAGS — حتى ذلك الحين تظهر كل الوسوم تحت «عام» وتبقى قابلة للإسناد في كل الأسطح.
                </p>
              )}
            </div>

            {/* شريط البحث */}
            <div className="flex items-center justify-between gap-4">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-n-400 absolute right-3 top-2.5" />
                <input
                  type="text"
                  placeholder="بحث في الوسوم أو التصنيفات..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-[var(--card-bg)] border border-[var(--border-subtle)] rounded-xl pr-9 pl-3 py-1.5 text-xs text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:border-purple-500 focus:outline-none"
                />
              </div>
              <span className="text-xs text-n-400">
                الإجمالي: <strong className="text-[var(--text-main)] font-mono">{tags.length}</strong>
              </span>
            </div>

            {/* TAGS-V3: فلتر التصنيفات — شرائح موحّدة المقاس */}
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {[{ key: 'all', name_ar: 'كل التصنيفات' }, ...categories].map((c) => {
                  const active = catFilter === c.key;
                  const n = c.key === 'all' ? tags.length : tags.filter((t) => (t.category_key || DEFAULT_CATEGORY.key) === c.key).length;
                  return (
                    <button
                      key={c.key}
                      type="button"
                      onClick={() => setCatFilter(c.key)}
                      aria-pressed={active}
                      className={`h-8 inline-flex items-center gap-1.5 px-3 rounded-full text-[11px] font-bold border transition-all ${
                        active
                          ? 'bg-purple-600 text-white border-purple-400/50 shadow'
                          : 'bg-[var(--card-bg)] text-[var(--text-muted)] border-[var(--border-subtle)] hover:text-[var(--text-main)]'
                      }`}
                    >
                      {c.key !== 'all' && (
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: familyBaseColor(c.key) }} />
                      )}
                      <span>{c.name_ar}</span>
                      <span className="font-mono text-[10px] opacity-75">{n}</span>
                    </button>
                  );
                })}
              </div>
              {/* TAGS-V3: فلتر «حسب الاستخدام» — نفس المقاس الموحّد */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold text-[var(--text-muted)]">حسب الاستخدام:</span>
                {([
                  ['all', 'الكل'],
                  ['conversation', 'المحادثات'],
                  ['contact', 'جهات الاتصال'],
                  ['campaign', 'الحملات'],
                  ['task', 'المهام'],
                ] as const).map(([key, label]) => {
                  const active = usageFilter === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setUsageFilter(key)}
                      aria-pressed={active}
                      className={`h-8 inline-flex items-center px-3 rounded-full text-[11px] font-bold border transition-all ${
                        active
                          ? 'bg-cyan-600 text-white border-cyan-400/50 shadow'
                          : 'bg-[var(--card-bg)] text-[var(--text-muted)] border-[var(--border-subtle)] hover:text-[var(--text-main)]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
                {(usageFilter === 'campaign' || usageFilter === 'task') && (
                  <span className="text-[10px] text-n-400">الحملات والمهام أصبحت قابلة للوسم مع هذه الحزمة — الربط من بطاقة الحملة أو تفاصيل المهمة.</span>
                )}
              </div>
            </div>

            {/* FIX-TAGS: شبكة الوسوم مجمّعة بالتصنيفات — نفس بنية المنتقي الموحّد */}
            {tagGroups.map((group) => (
              <div key={group.category.key} className="space-y-3">
                <div className="flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: group.category.color || familyBaseColor(group.category.key) }}
                  />
                  <h3 className="text-xs font-extrabold text-[var(--text-main)]">{group.category.name_ar}</h3>
                  <span className="text-[10px] text-n-400 font-mono">({group.tags.length})</span>
                  <div className="flex-1 h-px bg-[var(--border-subtle)]" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
                  {group.tags.map((t) => (
                    <div
                      key={t.id}
                      className={`p-3.5 rounded-2xl border border-white/5 bg-n-900/60 transition-all hover:scale-[1.02] flex items-center justify-between shadow-sm ${t.is_active === false ? 'opacity-55' : ''}`}
                      style={{ borderRightWidth: '4px', borderRightColor: t.hex_color }}
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-3.5 h-3.5 rounded-lg shadow-sm"
                          style={{ backgroundColor: t.hex_color }}
                        />
                        <div>
                          <span className="text-xs font-bold text-[var(--text-main)]">{t.name}</span>
                          <div className="text-[10px] text-n-400 font-mono mt-0.5">
                            محادثات: {t.conv_count ?? 0} · جهات اتصال: {t.contact_count ?? 0} · حملات: {t.campaign_count ?? 0} · مهام: {t.task_count ?? 0}
                          </div>
                          {t.description && (
                            <div className="text-[9px] text-n-400 mt-0.5 max-w-[140px] truncate" title={t.description}>
                              {t.description}
                            </div>
                          )}
                          {t.scope && t.scope !== 'both' && (
                            <span className="mt-1 inline-flex items-center gap-1 rounded bg-n-800 px-1.5 py-0.5 text-[9px] text-n-400">
                              {t.scope === 'contact' ? (
                                <><Tag className="h-3 w-3" aria-hidden /> جهات</>
                              ) : (
                                <><MessageSquare className="h-3 w-3" aria-hidden /> محادثات</>
                              )}
                            </span>
                          )}
                          {t.is_active === false && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-[color-mix(in_srgb,var(--bad)_15%,transparent)] text-[var(--bad)] mt-1 inline-block mr-1">
                              مؤرشف
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => {
                            setEditingTag({ ...t, is_active: t.is_active !== false });
                            setEditingTagScope(t.scope || 'both');
                          }}
                          className="p-1.5 rounded-lg text-n-400 hover:text-[var(--text-main)] hover:bg-white/10 transition-colors"
                          title="تعديل"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => handleToggleTagActive(t)}
                          className="p-1.5 rounded-lg text-n-400 hover:text-[var(--warn)] hover:bg-[color-mix(in_srgb,var(--warn)_10%,transparent)] transition-colors"
                          title={t.is_active === false ? 'استعادة من الأرشيف' : 'أرشفة (إخفاء من المنتقيات دون حذف الارتباطات)'}
                        >
                          {t.is_active === false ? <ArchiveRestore className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                        </button>

                        <button
                          onClick={() => handleDeleteTag(t.id)}
                          className="p-1.5 rounded-lg text-n-400 hover:text-[var(--bad)] hover:bg-[color-mix(in_srgb,var(--bad)_10%,transparent)] transition-colors"
                          title="حذف"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {tagGroups.length === 0 && (
              <p className="text-xs text-n-400 text-center py-6">لا وسوم مطابقة — جرّب بحثاً آخر أو أضف وسماً جديداً.</p>
            )}

            {/* TAGS-V3: دليل الألوان — كل تصنيف عائلة لونية بثماني درجات متدرجة */}
            <div className="p-5 rounded-2xl bg-[var(--card-elevated)] border border-[var(--border-subtle)] space-y-3">
              <h3 className="text-xs font-bold text-[var(--text-main)] flex items-center gap-2">
                <Palette className="w-4 h-4 text-purple-400" />
                دليل الألوان — لون كل وسم يأتي من عائلة تصنيفه
              </h3>
              <p className="text-[11px] text-n-400">
                لكل تصنيف عائلة لونية واحدة بثماني درجات من الفاتح إلى العميق؛ يُلوَّن الوسم افتراضياً بدرجة عائلته بحسب ترتيبه داخل التصنيف، فيبقى لون أي وسم دالاًّ على تصنيفه أينما ظهر.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {TAG_COLOR_FAMILIES.filter((f) => categories.some((c) => c.key === f.key)).map((f) => (
                  <div key={f.key} className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-[var(--text-main)]">{f.name_ar}</span>
                      <span className="text-[10px] text-n-400 font-mono">
                        {tags.filter((t) => (t.category_key || DEFAULT_CATEGORY.key) === f.key).length} وسم
                      </span>
                    </div>
                    <div className="flex h-3 rounded-full overflow-hidden border border-white/10">
                      {f.shades.map((s) => (
                        <span key={s} className="flex-1" style={{ backgroundColor: s }} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* TAGS-V3: قواعد الوسم التلقائي — مصممة بالكامل ومعطّلة حتى التفعيل اللاحق (لا ربط بـ hub.tag_rules بعد) */}
            <div className="p-5 rounded-2xl bg-[var(--card-elevated)] border border-dashed border-[var(--border-subtle)] space-y-4 opacity-70" aria-disabled="true">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-xs font-bold text-[var(--text-main)] flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[var(--warn)]" />
                  قواعد الوسم التلقائي
                </h3>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[color-mix(in_srgb,var(--warn)_15%,transparent)] border border-[color-mix(in_srgb,var(--warn)_40%,transparent)] text-[var(--warn)]">
                  قيد الإنجاز — ستُفعَّل لاحقاً
                </span>
              </div>
              <p className="text-[11px] text-n-400">
                عند التفعيل ستُسنِد القواعد الوسوم تلقائياً عند تحقق شرطها — مثال: كل محادثة تحوي كلمة «تأشيرة» تأخذ وسم «فيزا». القسم مصمم الآن بكامل خياراته ومعطّل حتى نعالجه في خطوة لاحقة؛ لا يُحفَظ أي شيء منه حالياً.
              </p>
              <fieldset disabled className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <label className="text-xs text-n-300">اسم القاعدة:</label>
                  <input type="text" placeholder="مثال: تأشيرة تلقائياً" className={inputCls} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-n-300">نوع المطابقة:</label>
                  <select className={inputCls} defaultValue="contains">
                    <option value="contains">يحتوي النص على كلمة</option>
                    <option value="starts">يبدأ الرقم بـ</option>
                    <option value="saved">جهة محفوظة</option>
                    <option value="unsaved">رقم غير محفوظ</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-n-300">الشرط:</label>
                  <input type="text" placeholder="الكلمة أو البادئة…" className={inputCls} />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-n-300">الوسم الهدف:</label>
                  <select className={inputCls} defaultValue="">
                    <option value="">اختر وسماً…</option>
                    {tags.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-n-300">الأولوية:</label>
                  <input type="number" placeholder="1" className={inputCls} />
                </div>
              </fieldset>
              <button type="button" disabled className="px-4 py-2 rounded-xl bg-[var(--card-bg)] border border-[var(--border-subtle)] text-xs font-bold text-n-500 cursor-not-allowed">
                إضافة قاعدة (معطّل)
              </button>
              <div className="space-y-1.5">
                {[
                  ['فيزا ← تأشيرة', 'يحتوي النص على «تأشيرة»'],
                  ['أرقام سعودية ← السعودية', 'يبدأ الرقم بـ ‎+966'],
                  ['غير المحفوظة ← رقم غير محفوظ', 'المرسل ليس جهة محفوظة'],
                ].map(([name, cond]) => (
                  <div key={name} className="flex items-center justify-between px-3 py-2 rounded-xl bg-[var(--card-bg)] border border-[var(--border-subtle)]">
                    <span className="text-[11px] font-bold text-n-400">{name}</span>
                    <span className="text-[10px] text-n-500">{cond}</span>
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-n-800 text-n-500">معطّلة</span>
                  </div>
                ))}
              </div>
            </div>

            {/* نافذة تعديل الوسم مع منتقي الألوان العصري (WP11: Dialog الموحّد) */}
            <Dialog
              open={!!editingTag}
              onClose={() => setEditingTag(null)}
              ariaLabel="تعديل الوسم"
              panelClassName="max-w-sm rounded-3xl p-5"
              title={
                <WindowHeader
                  icon={<Tag className="h-5 w-5" aria-hidden />}
                  title="تعديل الوسم"
                  bordered
                />
              }
            >
              {editingTag && (
                <div className="space-y-4 pt-4 text-right">
                  <div className="space-y-2">
                    <label className="text-xs text-n-300">اسم الوسم:</label>
                    <input
                      type="text"
                      value={editingTag.name}
                      onChange={(e) => setEditingTag({ ...editingTag, name: e.target.value })}
                      className={inputCls}
                    />
                  </div>

                  <div className="space-y-2">
                    <ModernColorPicker
                      value={editingTag.hex_color}
                      onChange={(hex) => setEditingTag({ ...editingTag, hex_color: hex })}
                      label="اللون المختار:"
                    />
                  </div>

                  {/* م8: نطاق التطبيق */}
                  <div className="space-y-1.5">
                    <label className="text-xs text-n-300">نطاق التطبيق:</label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {([
                        ['contact', 'جهات', <Tag key="i" className="h-3.5 w-3.5" aria-hidden />],
                        ['conversation', 'محادثات', <MessageSquare key="i" className="h-3.5 w-3.5" aria-hidden />],
                        ['both', 'كلاهما', <ArrowLeftRight key="i" className="h-3.5 w-3.5" aria-hidden />],
                      ] as const).map(([val, label, icon]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setEditingTagScope(val)}
                          className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl text-[10px] font-bold transition-all ${
                            editingTagScope === val
                              ? 'bg-[var(--primary)] text-white'
                              : 'bg-[var(--card-bg)] border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-main)]'
                          }`}
                        >
                          {icon}
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* FIX-TAGS: التصنيف والوصف والأرشفة */}
                  {taxonomyAvailable && (
                    <>
                      <div className="space-y-1.5">
                        <label className="text-xs text-n-300">التصنيف:</label>
                        <select
                          value={editingTag.category_key || ''}
                          onChange={(e) => setEditingTag({ ...editingTag, category_key: e.target.value || null })}
                          className={inputCls}
                        >
                          <option value="">عام (بدون تصنيف)</option>
                          {categories.filter((c) => c.key !== DEFAULT_CATEGORY.key).map((c) => (
                            <option key={c.key} value={c.key}>{c.name_ar}</option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs text-n-300">وصف الوسم:</label>
                        <input
                          type="text"
                          value={editingTag.description || ''}
                          onChange={(e) => setEditingTag({ ...editingTag, description: e.target.value })}
                          placeholder="متى يُستخدم هذا الوسم؟"
                          className={inputCls}
                        />
                      </div>
                    </>
                  )}
                  <label className="flex items-center gap-2 text-xs text-n-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingTag.is_active === false}
                      onChange={(e) => setEditingTag({ ...editingTag, is_active: !e.target.checked })}
                      className="accent-[var(--bad)]"
                    />
                    مؤرشف (لا يظهر في منتقيات الإسناد)
                  </label>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
                    <button
                      onClick={() => setEditingTag(null)}
                      className="min-h-[44px] px-4 rounded-full text-xs text-[var(--text-main)] bg-[var(--card-surface)]"
                    >
                      إلغاء
                    </button>
                    <button
                      onClick={handleSaveEditTag}
                      className="min-h-[44px] px-5 rounded-full bg-[var(--primary)] hover:opacity-90 text-white text-xs font-bold"
                    >
                      حفظ التعديل
                    </button>
                  </div>
                </div>
              )}
            </Dialog>

          </div>
        )}

        {/* ═══ TAB 2: دورة الحالات مع خيار إضافة حالة مخصصة جديدة ═══ */}
        {activeTab === 'statuses' && (
          <div className="space-y-6">
            
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-n-300">
                تحكم كامل بالحالات الافتراضية، أو أنشئ حالات خاصة بالمواسم والعقود الخاصة بمهل استجابة مخصصة.
              </div>

              {/* زر إضافة حالة مخصصة جديدة */}
              <button
                onClick={() => {
                  setEditingStatus({
                    key: '',
                    title_ar: '',
                    title_en: '',
                    description_ar: '',
                    hex_color: '#6366f1',
                    sla_max_minutes: 15,
                    ordinal: statuses.length + 1,
                    is_custom: true
                  });
                  setIsCreatingStatus(true);
                }}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--primary)] hover:opacity-90 text-white text-xs font-bold shadow-md"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة حالة مخصصة جديدة</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {statuses.map((s, index) => (
                <div
                  key={s.key}
                  className="p-5 rounded-2xl border border-white/5 bg-n-900/70 space-y-4 shadow-lg hover:border-purple-500/50 transition-all flex flex-col justify-between"
                  style={{ borderTopWidth: '4px', borderTopColor: s.hex_color }}
                >
                  <div>
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="flex items-center gap-2">
                          <span
                            className="w-3 h-3 rounded-full shadow-sm"
                            style={{ backgroundColor: s.hex_color }}
                          />
                          <h3 className="text-sm font-extrabold text-[var(--text-main)]">{s.title_ar}</h3>
                        </div>
                        <div className="mt-1 flex items-center gap-1.5">
                          <span className="text-[10px] font-mono font-bold tracking-widest text-purple-300 bg-purple-950/80 px-2 py-0.5 rounded-md border border-purple-800">
                            {s.title_en}
                          </span>
                          <span className="text-[10px] text-n-500 font-mono">({s.key})</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        {s.is_custom && (
                          <button
                            onClick={() => handleDeleteCustomStatus(s.key)}
                            className="p-1 rounded-lg text-n-500 hover:text-[var(--bad)] hover:bg-[color-mix(in_srgb,var(--bad)_10%,transparent)]"
                            title="حذف هذه الحالة المخصصة"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <span className="text-[10px] text-n-500 font-mono">#{s.ordinal}</span>
                      </div>
                    </div>

                    <p className="text-xs text-n-300 mt-3 leading-relaxed min-h-[44px]">
                      {s.description_ar}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-purple-900/30 space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-n-400 flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-[var(--warn)]" />
                        مهلة الاستجابة:
                      </span>
                      <span className="font-bold text-[var(--text-main)] font-mono">
                        {s.sla_max_minutes > 0 ? `${s.sla_max_minutes} دقيقة` : 'مفتوح (بدون مهلة)'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => handleMoveStatus(index, 'up')}
                          disabled={index === 0}
                          className="p-1 rounded-lg text-n-400 hover:text-[var(--text-main)] hover:bg-white/10 disabled:opacity-20"
                          title="تقديم"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleMoveStatus(index, 'down')}
                          disabled={index === statuses.length - 1}
                          className="p-1 rounded-lg text-n-400 hover:text-[var(--text-main)] hover:bg-white/10 disabled:opacity-20"
                          title="تأخير"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <button
                        onClick={() => {
                          setEditingStatus(s);
                          setIsCreatingStatus(false);
                        }}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-600/30 hover:bg-purple-600 text-purple-200 hover:text-white border border-purple-500/40 text-xs font-semibold transition-all"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>تعديل</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* نافذة تعديل أو إضافة حالة مع منتقي الألوان العصري (WP11: Dialog الموحّد) */}
            <Dialog
              open={!!editingStatus}
              onClose={() => setEditingStatus(null)}
              ariaLabel={isCreatingStatus ? 'إضافة حالة مخصصة جديدة' : 'تخصيص الحالة'}
              panelClassName="max-w-md rounded-3xl p-6"
              title={
                <WindowHeader
                  icon={<SlidersHorizontal className="h-5 w-5" aria-hidden />}
                  title={isCreatingStatus ? 'إضافة حالة مخصصة جديدة' : `تخصيص الحالة: ${editingStatus?.title_ar ?? ''}`}
                  bordered
                />
              }
            >
              {editingStatus && (
                <div className="space-y-4 pt-4 text-right">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs text-n-300">الاسم العربي:</label>
                      <input
                        type="text"
                        placeholder="مثال: حجز موسمي"
                        value={editingStatus.title_ar}
                        onChange={(e) => setEditingStatus({ ...editingStatus, title_ar: e.target.value })}
                        className={inputCls}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs text-n-300">الرمز بالإنجليزية:</label>
                      <input
                        type="text"
                        placeholder="SEASONAL"
                        value={editingStatus.title_en}
                        onChange={(e) => setEditingStatus({ ...editingStatus, title_en: e.target.value.toUpperCase() })}
                        className={`${inputCls} font-mono`}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs text-n-300">الشرح والتفاصيل تحت الحالة:</label>
                    <textarea
                      rows={3}
                      value={editingStatus.description_ar}
                      onChange={(e) => setEditingStatus({ ...editingStatus, description_ar: e.target.value })}
                      placeholder="متى يتم تطبيق هذه الحالة وما الهدف منها..."
                      className={inputCls}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3 items-end">
                    <div className="space-y-1.5">
                      <label className="text-xs text-n-300">مهلة الاستجابة (بالدقائق):</label>
                      <input
                        type="number"
                        min={0}
                        value={editingStatus.sla_max_minutes}
                        onChange={(e) => setEditingStatus({ ...editingStatus, sla_max_minutes: parseInt(e.target.value) || 0 })}
                        className={`${inputCls} font-mono`}
                      />
                      <span className="text-[10px] text-n-400">0 تعني بدون عداد مهلة</span>
                    </div>

                    <div>
                      <ModernColorPicker
                        value={editingStatus.hex_color}
                        onChange={(hex) => setEditingStatus({ ...editingStatus, hex_color: hex })}
                        label="لون الحالة العصري:"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-subtle)]">
                    <button
                      onClick={() => setEditingStatus(null)}
                      className="min-h-[44px] px-4 rounded-full text-xs text-[var(--text-main)] bg-[var(--card-surface)]"
                    >
                      إلغاء
                    </button>
                    <button
                      onClick={handleSaveStatus}
                      className="min-h-[44px] px-5 rounded-full bg-[var(--primary)] hover:opacity-90 text-white text-xs font-bold flex items-center gap-2"
                    >
                      <Save className="w-3.5 h-3.5" />
                      حفظ التغييرات
                    </button>
                  </div>
                </div>
              )}
            </Dialog>

          </div>
        )}

        {/* ═══ TAB 3: تسميات واتساب بيزنس — بيانات حقيقية من القاعدة (FIX-TAGS) ═══ */}
        {activeTab === 'evolution_labels' && (
          <div className="p-6 rounded-2xl bg-[var(--card-elevated)] border border-[var(--border-subtle)] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-purple-900/30">
              <div>
                <h2 className="text-base font-bold text-[var(--text-main)] flex items-center gap-2">
                  <RefreshCw className="w-4 h-4 text-[var(--ok)]" />
                  تسميات WhatsApp Business
                </h2>
                <p className="text-xs text-n-300 mt-1">
                  تُزامَن من حسابات واتساب بزنس عبر Evolution وتُربط بمحادثاتها هنا — الأعداد أدناه هي ارتباطات فعلية في قاعدة البيانات، وتظهر التسمية على محادثاتها في صندوق الوارد.
                </p>
              </div>

              <button
                onClick={handleSyncWaLabels}
                disabled={syncingWa}
                className="px-4 py-2 rounded-xl bg-purple-950 hover:bg-purple-900 text-purple-200 text-xs font-semibold flex items-center gap-2 border border-purple-800 transition-all disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingWa ? 'animate-spin' : ''}`} />
                مزامنة التسميات الآن
              </button>
            </div>

            {waSyncSummary && (
              <div className="flex items-center gap-2 px-4 py-2 rounded-2xl bg-[color-mix(in_srgb,var(--ok)_15%,transparent)] border border-[color-mix(in_srgb,var(--ok)_30%,transparent)] text-[var(--ok)] text-xs font-bold">
                <CheckCircle2 className="w-4 h-4" />
                {waSyncSummary}
              </div>
            )}

            {loadingWaLabels ? (
              <p className="text-xs text-n-400 text-center py-6">جارٍ تحميل التسميات المزامنة…</p>
            ) : waLabels.length === 0 ? (
              <p className="text-xs text-n-400 text-center py-6 leading-relaxed">
                لا توجد تسميات مزامنة بعد في قاعدة البيانات.
                <br />
                اضغط «مزامنة التسميات الآن» لجلب تسميات واتساب بزنس وربطها بمحادثاتها.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
                {waLabels.map((lbl) => (
                  <div
                    key={lbl.id}
                    className="p-4 rounded-xl bg-purple-950/30 border border-purple-900/40 flex items-center justify-between"
                  >
                    <div className="flex items-center gap-3">
                      <span 
                        className="w-3.5 h-3.5 rounded-full shadow-md"
                        style={{ backgroundColor: lbl.color }}
                      />
                      <div>
                        <div className="text-sm font-bold text-[var(--text-main)]">{lbl.name_ar}</div>
                        <div className="text-[11px] text-purple-300/60 mt-0.5">
                          {lbl.chats_count} محادثة مرتبطة
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

      </div>
      </div>
    </>
  );
}

export default function LabelsAndTagsPage() {
  return (
    <PhoneSwitch
      mobile={
        <AppShell>
          <MobileLabels />
        </AppShell>
      }
      desktop={
        <AppShell>
          <LabelsPageContent />
        </AppShell>
      }
    />
  );
}
