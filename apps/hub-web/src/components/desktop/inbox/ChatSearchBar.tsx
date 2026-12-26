'use client';

/**
 * شريط البحث داخل المحادثة (WP6) — مستخرج من NativeChatInbox في WP10
 * دون أي تغيير: نفس الحقل والعداد والتنقل والإغلاق.
 */
import React from 'react';
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';
import { IconButton } from '../../ui';
import { AR } from '../../../lib/i18n/ar';

export interface ChatSearchBarProps {
  chatSearchQuery: string;
  setChatSearchQuery: React.Dispatch<React.SetStateAction<string>>;
  setChatSearchIndex: React.Dispatch<React.SetStateAction<number>>;
  chatSearchMatches: unknown[];
  chatSearchIndex: number;
  goToSearchMatch: (index: number) => void;
  setChatSearchOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

export function ChatSearchBar({
  chatSearchQuery, setChatSearchQuery, setChatSearchIndex,
  chatSearchMatches, chatSearchIndex, goToSearchMatch, setChatSearchOpen,
}: ChatSearchBarProps) {
  return (
          <div className="bg-[var(--card-bg)] border-b border-[var(--border-subtle)] px-4 py-2 flex items-center gap-2 shrink-0">
            <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
            <input
              type="text"
              autoFocus
              value={chatSearchQuery}
              onChange={(e) => { setChatSearchQuery(e.target.value); setChatSearchIndex(0); }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && chatSearchMatches.length) {
                  e.preventDefault();
                  goToSearchMatch((chatSearchIndex + (e.shiftKey ? -1 : 1) + chatSearchMatches.length) % chatSearchMatches.length);
                }
                if (e.key === 'Escape') { setChatSearchOpen(false); setChatSearchQuery(''); }
              }}
              placeholder={AR.chat.searchPlaceholder}
              aria-label={AR.chat.searchInConversation}
              className="flex-1 min-w-0 bg-[var(--bg-main)] px-3 py-2 text-xs rounded-xl border border-[var(--border)] text-[var(--text-main)] outline-none focus:border-[var(--border-glow)]"
            />
            <span className="text-[11px] text-[var(--text-muted)] tabular-nums shrink-0" aria-live="polite">
              {chatSearchQuery.trim()
                ? chatSearchMatches.length
                  ? AR.chat.searchCounter(chatSearchIndex + 1, chatSearchMatches.length)
                  : AR.chat.searchNoResults
                : ''}
            </span>
            <IconButton
              onClick={() => chatSearchMatches.length && goToSearchMatch((chatSearchIndex - 1 + chatSearchMatches.length) % chatSearchMatches.length)}
              disabled={!chatSearchMatches.length}
              aria-label={AR.chat.searchPrev}
              className="h-9 w-9 min-h-0 rounded-lg [@media(hover:none)]:min-h-0"
              icon={<ChevronUp className="w-4 h-4" />}
            />
            <IconButton
              onClick={() => chatSearchMatches.length && goToSearchMatch((chatSearchIndex + 1) % chatSearchMatches.length)}
              disabled={!chatSearchMatches.length}
              aria-label={AR.chat.searchNext}
              className="h-9 w-9 min-h-0 rounded-lg [@media(hover:none)]:min-h-0"
              icon={<ChevronDown className="w-4 h-4" />}
            />
            <IconButton
              onClick={() => { setChatSearchOpen(false); setChatSearchQuery(''); }}
              aria-label={AR.common.close}
              className="h-9 w-9 min-h-0 rounded-lg [@media(hover:none)]:min-h-0"
              icon={<X className="w-4 h-4" />}
            />
          </div>

  );
}
