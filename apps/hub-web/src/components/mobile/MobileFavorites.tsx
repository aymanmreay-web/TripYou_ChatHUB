'use client';

/**
 * نافذة مفضلة الجوال (W-06) — نفس مصدر سطح المكتب: GET /api/favorites
 * (تبويبات الفئات + بحث) وحذف DELETE /api/favorites?id=. لا مصدر
 * موازياً: قراءة الخادم فقط (قاعدة البيانات الموحدة للجوال).
 * فتح محادثة مفضلة ينتقل إلى صندوق الوارد.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Star, Search, X, Loader2, Trash2, MessageSquare, FileText, Image as ImageIcon, User, Users, Bookmark } from 'lucide-react';
import { notify } from '../overlay/notify';
import { useOverlay } from '../overlay/OverlayProvider';
import { MobileScreen } from './MobileScreen';

interface FavoriteItem {
  id: string;
  category: 'message' | 'file' | 'media' | 'direct_chat' | 'group' | 'contact';
  item_id: string;
  title: string;
  subtitle?: string;
  meta?: any;
  created_at: string;
}

const TABS: Array<{ key: string; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: 'all', label: 'الكل', icon: Star },
  { key: 'message', label: 'الرسائل', icon: MessageSquare },
  { key: 'file', label: 'الملفات والمستندات', icon: FileText },
  { key: 'media', label: 'الميديا (صور وفيديو)', icon: ImageIcon },
  { key: 'direct_chat', label: 'محادثات فردية', icon: User },
  { key: 'group', label: 'محادثات مجموعات', icon: Users },
  { key: 'contact', label: 'جهات الاتصال', icon: Bookmark },
];

const CATEGORY_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  message: MessageSquare, file: FileText, media: ImageIcon, direct_chat: User, group: Users, contact: Bookmark,
};

export function MobileFavorites() {
  const router = useRouter();
  const { ask } = useOverlay();
  const [activeTab, setActiveTab] = useState('all');
  const [search, setSearch] = useState('');
  const [searchApplied, setSearchApplied] = useState('');
  const [favorites, setFavorites] = useState<FavoriteItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const url = activeTab === 'all'
        ? `/api/favorites${searchApplied ? `?search=${encodeURIComponent(searchApplied)}` : ''}`
        : `/api/favorites?category=${activeTab}${searchApplied ? `&search=${encodeURIComponent(searchApplied)}` : ''}`;
      const res = await fetch(url);
      if (res.ok) {
        const json = await res.json();
        setFavorites(Array.isArray(json.data) ? json.data : []);
      }
    } catch {
      notify({ title: 'تعذر تحميل المفضلة', kind: 'error' });
    } finally {
      setLoading(false);
    }
  }, [activeTab, searchApplied]);

  useEffect(() => { void load(); }, [load]);

  const remove = async (fav: FavoriteItem) => {
    const res = await ask({
      title: 'إزالة من المفضلة؟',
      body: `«${fav.title}»`,
      confirmLabel: 'إزالة',
      danger: true,
    });
    if (!res.confirmed) return;
    try {
      const r = await fetch(`/api/favorites?id=${fav.id}`, { method: 'DELETE' });
      if (!r.ok) throw new Error('remove_failed');
      setFavorites((prev) => prev.filter((f) => f.id !== fav.id));
      notify({ title: 'أُزيلت من المفضلة', kind: 'success' });
    } catch {
      notify({ title: 'تعذّرت الإزالة', kind: 'error' });
    }
  };

  const open = (fav: FavoriteItem) => {
    if (fav.category === 'contact') {
      router.push('/module/contacts');
    } else {
      const jid = fav.meta?.chat_jid || fav.meta?.chatJid || fav.item_id;
      router.push(jid ? `/inbox?chat=${encodeURIComponent(jid)}` : '/inbox');
    }
  };

  return (
    <MobileScreen title="المفضلة" subtitle="الوصول السريع إلى ما ميّزته بنجمة">
      <form className="px-3 pt-3" onSubmit={(e) => { e.preventDefault(); setSearchApplied(search.trim()); }}>
        <div className="flex min-h-[48px] items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3">
          <Search className="h-5 w-5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث في المفضلة…"
            className="min-w-0 flex-1 bg-transparent text-[15px] text-[var(--text-main)] outline-none"
            aria-label="بحث في المفضلة"
          />
          {search && (
            <button type="button" aria-label="مسح البحث" onClick={() => { setSearch(''); setSearchApplied(''); }} className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-muted)]">
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </form>

      <div className="flex gap-2 overflow-x-auto px-3 pb-1 pt-2.5 scrollbar-none" dir="rtl">
        {TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setActiveTab(t.key)}
              className={`flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-bold ${
                activeTab === t.key
                  ? 'bg-[var(--accent)] text-[var(--on-accent)]'
                  : 'border border-[var(--border-subtle)] bg-[var(--card-elevated)] text-[var(--text-muted)]'
              }`}
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 p-10 text-[13px] text-[var(--text-muted)]">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          جارٍ تحميل المفضلة…
        </div>
      ) : favorites.length === 0 ? (
        <div className="m-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-10 text-center">
          <Star className="mx-auto mb-3 h-10 w-10 text-[var(--text-muted)] opacity-50" aria-hidden="true" />
          <p className="text-sm text-[var(--text-muted)]">لا عناصر مفضلة في هذا التبويب</p>
        </div>
      ) : (
        <div className="mx-3 mt-2 divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)]">
          {favorites.map((fav) => {
            const Icon = CATEGORY_ICONS[fav.category] || Star;
            return (
              <div key={fav.id} className="flex items-center gap-3 px-3 py-3">
                <button type="button" onClick={() => open(fav)} className="flex min-w-0 flex-1 items-center gap-3 text-right">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)]/10 text-[var(--accent)]">
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold text-[var(--text-main)]">{fav.title}</span>
                    {fav.subtitle && <span className="mt-0.5 block truncate text-[13px] text-[var(--text-muted)]">{fav.subtitle}</span>}
                    <span className="mt-0.5 block text-[11px] text-[var(--text-muted)]">
                      {new Date(fav.created_at).toLocaleDateString('ar-SY-u-nu-latn', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={`إزالة ${fav.title} من المفضلة`}
                  onClick={() => void remove(fav)}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--bad)]"
                >
                  <Trash2 className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </MobileScreen>
  );
}
