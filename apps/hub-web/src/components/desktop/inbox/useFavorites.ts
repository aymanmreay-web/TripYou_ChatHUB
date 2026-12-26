'use client';

/**
 * المفضلة المركزية للموظف (WP10 — استخراج بنيوي من NativeChatInbox):
 * الحالة والتحميل من الخادم/المحلي والتبديل والفتح والإزالة حرفياً كما
 * كانت. الفتح يعتمد على جسر الرابط العميق والموجه — يبقيان في الأب
 * ويُمرَّران هنا.
 */
import { useCallback, useEffect, useState } from 'react';
import { toast } from '../../common/Toaster';
import { planContactFavoriteToggle } from '../../../lib/inbox/contactFavorite';

export type FavoriteCategory = 'message' | 'file' | 'media' | 'direct_chat' | 'group' | 'contact';

export interface UseFavoritesParams {
  pendingChatDeepLink: React.MutableRefObject<string | null>;
  setDeepLinkTick: React.Dispatch<React.SetStateAction<number>>;
  routerPush: (path: string) => void;
}

export function useFavorites({ pendingChatDeepLink, setDeepLinkTick, routerPush }: UseFavoritesParams) {
  const router = { push: routerPush };
  // ─── المفضلة المركزية بحساب الموظف (Favorites System 6 Categories) ───
  const [favoritesDrawerOpen, setFavoritesDrawerOpen] = useState<boolean>(false);
  const [favTab, setFavTab] = useState<'messages' | 'files' | 'media' | 'direct' | 'groups' | 'contacts'>('messages');
  const [favoritesList, setFavoritesList] = useState<{
    id: string;
    category: 'message' | 'file' | 'media' | 'direct_chat' | 'group' | 'contact';
    title: string;
    subtitle?: string;
    createdAt: string;
    meta?: any;
  }[]>([]);

  // تحميل المفضلة من السيرفر وقاعدة البيانات
  const loadFavoritesFromServer = useCallback(async () => {
    try {
      const res = await fetch('/api/favorites');
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json.data)) {
          const mapped = json.data.map((f: any) => ({
            id: f.item_id || f.id,
            category: f.category,
            title: f.title,
            subtitle: f.subtitle,
            createdAt: f.created_at ? new Date(f.created_at).toLocaleDateString('ar-SY-u-nu-latn') : 'سابقاً',
            meta: f.meta,
          }));
          setFavoritesList(mapped);
          return;
        }
      }
    } catch (e) {
      console.warn('Failed loading favorites from server, fallback to localStorage', e);
    }
    // Fallback to localStorage
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('hub_favorites_v1');
        if (stored) setFavoritesList(JSON.parse(stored));
      } catch (e) {}
    }
  }, []);

  useEffect(() => {
    loadFavoritesFromServer();
  }, [loadFavoritesFromServer]);

  const handleToggleFavorite = async (
    item: { id: string; title: string; subtitle?: string; meta?: any },
    category: 'message' | 'file' | 'media' | 'direct_chat' | 'group' | 'contact'
  ) => {
    // مفضلة جهة الاتصال (قرار المالك 2026-12-01): المحادثة/المجموعة
    // تُفضَّل بهوية الجهة الموحّدة عبر الخطوط — لا بمفتاح نسخة خط
    // بعينه. المطابقات التاريخية تُحذَف كلها عند الإطفاء حتى لا تبقى
    // نسخ مكررة، والإضاءة تكتب عنصراً قانونياً واحداً.
    if ((category === 'direct_chat' || category === 'group') && item.meta?.chat_jid) {
      const plan = planContactFavoriteToggle(favoritesList, {
        chatJid: item.meta.chat_jid,
        isGroup: category === 'group',
        resolvedPhone: item.meta.resolved_phone || null,
      });
      if (plan.add) {
        const newFav = {
          id: plan.add.id,
          category: plan.add.category as typeof category,
          title: item.title,
          subtitle: item.subtitle,
          meta: { ...item.meta, ...plan.add.meta },
          createdAt: new Date().toLocaleDateString('ar-SY-u-nu-latn'),
        };
        const updated = [newFav, ...favoritesList];
        setFavoritesList(updated);
        if (typeof window !== 'undefined') {
          try { localStorage.setItem('hub_favorites_v1', JSON.stringify(updated)); } catch (e) {}
        }
        try {
          await fetch('/api/favorites', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              category: plan.add.category,
              title: item.title,
              subtitle: item.subtitle,
              item_id: plan.add.id,
              meta: newFav.meta,
            }),
          });
        } catch (err) {
          console.warn('Failed to save favorite to server:', err);
        }
      } else {
        const removeKeys = new Set(plan.remove.map((r) => `${r.category}:${r.id}`));
        const updated = favoritesList.filter((f) => !removeKeys.has(`${f.category}:${f.id}`));
        setFavoritesList(updated);
        if (typeof window !== 'undefined') {
          try { localStorage.setItem('hub_favorites_v1', JSON.stringify(updated)); } catch (e) {}
        }
        for (const r of plan.remove) {
          try {
            await fetch(`/api/favorites?item_id=${encodeURIComponent(r.id)}&category=${r.category}`, { method: 'DELETE' });
          } catch (err) {
            console.warn('Failed to delete favorite from server:', err);
          }
        }
      }
      return;
    }
    const exists = favoritesList.some((f) => f.id === item.id && f.category === category);
    if (exists) {
      const updated = favoritesList.filter((f) => !(f.id === item.id && f.category === category));
      setFavoritesList(updated);
      if (typeof window !== 'undefined') {
        try { localStorage.setItem('hub_favorites_v1', JSON.stringify(updated)); } catch (e) {}
      }
      try {
        await fetch(`/api/favorites?item_id=${encodeURIComponent(item.id)}&category=${category}`, { method: 'DELETE' });
      } catch (err) {
        console.warn('Failed to delete favorite from server:', err);
      }
    } else {
      const newFav = {
        id: item.id,
        category,
        title: item.title,
        subtitle: item.subtitle,
        meta: item.meta,
        createdAt: new Date().toLocaleDateString('ar-SY-u-nu-latn'),
      };
      const updated = [newFav, ...favoritesList];
      setFavoritesList(updated);
      if (typeof window !== 'undefined') {
        try { localStorage.setItem('hub_favorites_v1', JSON.stringify(updated)); } catch (e) {}
      }
      try {
        await fetch('/api/favorites', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            category,
            title: item.title,
            subtitle: item.subtitle,
            item_id: item.id,
            meta: item.meta,
          }),
        });
      } catch (err) {
        console.warn('Failed to save favorite to server:', err);
      }
    }
  };

  // WP10: فتح/إزالة عنصر مفضلة — كانا داخل درج المفضلة؛ بقيا هنا لأن
  // الفتح يعتمد على pendingChatDeepLink والموجه، والإزالة على القائمة.
  const handleOpenFavorite = (item: { id: string; category: string; meta?: unknown }) => {
    const meta: any = (item as any).meta || {};
    const jid = meta.chat_jid || meta.chatJid;
    setFavoritesDrawerOpen(false);
    if (jid) {
      pendingChatDeepLink.current = jid;
      setDeepLinkTick((t) => t + 1);
      // مهلة فشل مطابقة للمراقب
      setTimeout(() => {
        if (pendingChatDeepLink.current === jid) {
          pendingChatDeepLink.current = null;
          toast({ title: 'لم تُوجد المحادثة في نطاق صندوقك الحالي — افتح صندوقها أو خطها', kind: 'error' });
        }
      }, 5000);
    } else if (item.category === 'contact') {
      router.push('/module/contacts');
    } else {
      toast({ title: 'لا يوجد رابط محادثة محفوظ لهذا العنصر (مفضل قديم قبل التسجيل)', kind: 'info' });
    }
  };
  const handleRemoveFavorite = (item: { id: string; category: string }) => {
    setFavoritesList((prev) => prev.filter((x) => x.id !== item.id));
    try {
      localStorage.setItem('hub_favorites_v1', JSON.stringify(favoritesList.filter((x) => x.id !== item.id)));
    } catch {}
    fetch(`/api/favorites?item_id=${encodeURIComponent(item.id)}&category=${item.category}`, { method: 'DELETE' }).catch(() => {});
  };


  return {
    favoritesDrawerOpen, setFavoritesDrawerOpen, favTab, setFavTab,
    favoritesList, setFavoritesList, loadFavoritesFromServer,
    handleToggleFavorite, handleOpenFavorite, handleRemoveFavorite,
  };
}
