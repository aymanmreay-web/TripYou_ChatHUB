'use client';

/**
 * درج المفضلة المركزية — مستخرج من NativeChatInbox في WP10 إلى Panel
 * الموحّد (components/overlay) بتبويباته الستة وترويسة WindowHeader.
 * كان درجاً يدوياً (طبقة ثابتة + خلفية مصنوعة يدوياً بلا حبس تركيز ولا
 * إغلاق بـEscape)؛ المحتوى والتصفية والفتح/الإزالة حرفياً كما كانت —
 * منطق الفتح والإزالة يبقى في الأب ويُمرَّر كمعالجَين.
 */
import React from 'react';
import { ExternalLink, Star, Trash2 } from 'lucide-react';
import { Panel } from '../../overlay/Panel';
import { WindowHeader } from '../../overlay/WindowHeader';
import { IconButton } from '../../ui';

export interface FavoriteItem {
  id: string;
  category: string;
  title: string;
  subtitle?: string;
  createdAt: string;
  meta?: unknown;
}

const FAV_TABS = [
  { id: 'messages', label: 'الرسائل' },
  { id: 'files', label: 'المستندات والملفات' },
  { id: 'media', label: 'الصور والفيديو' },
  { id: 'direct', label: 'محادثات فردية' },
  { id: 'groups', label: 'المجموعات' },
  { id: 'contacts', label: 'جهات الاتصال' },
];

export interface FavoritesDrawerProps {
  favoritesList: FavoriteItem[];
  favTab: string;
  setFavTab: React.Dispatch<React.SetStateAction<any>>;
  setFavoritesDrawerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  onOpenFavorite: (item: FavoriteItem) => void;
  onRemoveFavorite: (item: FavoriteItem) => void;
}

export function FavoritesDrawer({
  favoritesList, favTab, setFavTab, setFavoritesDrawerOpen, onOpenFavorite, onRemoveFavorite,
}: FavoritesDrawerProps) {
  return (
    <Panel
      open
      onClose={() => setFavoritesDrawerOpen(false)}
      ariaLabel="المفضلة المركزية للموظف"
      panelClassName="border-l border-[color-mix(in_srgb,var(--accent)_30%,transparent)]"
      title={
        <WindowHeader
          icon={<Star className="h-5 w-5 fill-[var(--warn)] text-[var(--warn)]" />}
          tone="warn"
          title="المفضلة المركزية للموظف"
        />
      }
      tabs={FAV_TABS}
      activeTab={favTab}
      onTabChange={(k) => setFavTab(k as any)}
    >
<div className="space-y-2">
        {favoritesList.filter((f) => {
          if (favTab === 'messages') return f.category === 'message';
          if (favTab === 'files') return f.category === 'file';
          if (favTab === 'media') return f.category === 'media';
          if (favTab === 'direct') return f.category === 'direct_chat';
          if (favTab === 'groups') return f.category === 'group';
          return f.category === 'contact';
        }).length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48 text-n-500 text-xs">
            <Star className="w-8 h-8 stroke-1 text-n-600 mb-2" />
            <span>لا توجد عناصر محفوظة في هذا التبويب حتى الآن</span>
          </div>
        ) : (
          favoritesList
            .filter((f) => {
              if (favTab === 'messages') return f.category === 'message';
              if (favTab === 'files') return f.category === 'file';
              if (favTab === 'media') return f.category === 'media';
              if (favTab === 'direct') return f.category === 'direct_chat';
              if (favTab === 'groups') return f.category === 'group';
              return f.category === 'contact';
            })
            .map((item) => (
              <div
                key={item.id}
                className="p-3 rounded-2xl bg-n-900/70 border border-[color-mix(in_srgb,var(--ds-on-accent)_5%,transparent)] hover:border-[color-mix(in_srgb,var(--accent)_40%,transparent)] flex items-start justify-between gap-3 group transition-all"
              >
                <div className="flex-1 min-w-0">
                  <div className="text-[var(--text-main)] text-xs font-semibold truncate">{item.title}</div>
                  {item.subtitle && (
                    <div className="text-[10px] text-n-400 mt-0.5 truncate">{item.subtitle}</div>
                  )}
                  <div className="text-[9px] text-[color-mix(in_srgb,var(--accent)_80%,transparent)] mt-1">{item.createdAt}</div>
                </div>
                <div className="flex items-center gap-1">
                  {/* م8-ج3: فتح العنصر — يضبط الرابط العميق مباشرة (نبضة فورية) أو يفتح جهات الاتصال */}
                  <IconButton
                    onClick={() => onOpenFavorite(item)}
                    className="h-auto w-auto min-h-0 [@media(hover:none)]:h-auto [@media(hover:none)]:w-auto [@media(hover:none)]:min-h-0 p-1.5 rounded-lg bg-[color-mix(in_srgb,var(--accent)_20%,transparent)] text-[var(--accent)] hover:bg-[color-mix(in_srgb,var(--accent)_40%,transparent)] hover:text-[var(--accent)]"
                    title="فتح في المحادثة"
                    aria-label="فتح في المحادثة"
                    icon={<ExternalLink className="w-3.5 h-3.5" />}
                  />
                  <IconButton
                    onClick={() => onRemoveFavorite(item)}
                    className="h-auto w-auto min-h-0 [@media(hover:none)]:h-auto [@media(hover:none)]:w-auto [@media(hover:none)]:min-h-0 text-n-500 hover:text-[var(--bad)] hover:bg-transparent p-1 opacity-60 group-hover:opacity-100"
                    title="إزالة من المفضلة"
                    aria-label="إزالة من المفضلة"
                    icon={<Trash2 className="w-3.5 h-3.5" />}
                  />
                </div>
              </div>
            ))
        )}
</div>
    </Panel>
  );
}
