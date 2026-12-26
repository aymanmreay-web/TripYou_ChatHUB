/* نسخة شجرة الجوال المستقلة (المرحلة صفر): مطابقة سلوكياً لنسخة اللابتوب عند الفصل، وتتباعد لاحقاً بقياسات التخيلية. لا تستورد من شجرة اللابتوب. */
'use client';

/**
 * بندا 3 و4 (مطابقة واتساب) — نسخة الجوال: صفّا «سمة المحادثة»
 * و«إضافة اختصار» داخل ورقة التفاصيل، بحواراتهما. الحالة (السمة
 * الحالية) عند الأب الذي يطبّقها على الخيط؛ هذا المكوّن يعرض ويحفظ
 * عبر /api/conversations/appearance فقط.
 */
import React, { useState } from 'react';
import { Palette, Share2, X } from 'lucide-react';
import { Button } from '../../ui';
import { Dialog } from '../../overlay/Dialog';
import { WindowHeader } from '../../overlay/WindowHeader';
import { notify } from '../../overlay/notify';
import { CHAT_THEMES } from '../../../lib/inbox/chatThemes';
import { downloadTextFile } from '../../../lib/inbox/exportChat';

export function ThemeShortcutActions({
  chatJid,
  title,
  themeKey,
  onThemeChange,
}: {
  chatJid: string;
  title: string;
  themeKey: string;
  onThemeChange: (key: string) => void;
}) {
  const [themeOpen, setThemeOpen] = useState(false);
  const [shortcutOpen, setShortcutOpen] = useState(false);
  const deepLink = `${typeof window !== 'undefined' ? window.location.origin : ''}/inbox?chat=${encodeURIComponent(chatJid)}`;

  const applyTheme = async (key: string) => {
    onThemeChange(key);
    setThemeOpen(false);
    try {
      const res = await fetch('/api/conversations/appearance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_jid: chatJid, theme_key: key }),
      });
      if (!res.ok) throw new Error('failed');
      notify({ title: 'حُفظت سمة المحادثة', kind: 'success' });
    } catch {
      notify({ title: 'تعذّر حفظ السمة', kind: 'error' });
    }
  };

  const rowCls =
    'flex min-h-[48px] w-full items-center gap-3 rounded-xl px-4 py-3 text-[15px] font-semibold text-[var(--text-main)]';

  return (
    <>
      <button type="button" className={rowCls} onClick={() => setThemeOpen(true)}>
        <Palette className="h-5 w-5 shrink-0 text-[var(--text-muted)]" />
        سمة المحادثة
      </button>
      <button type="button" className={rowCls} onClick={() => setShortcutOpen(true)}>
        <Share2 className="h-5 w-5 shrink-0 text-[var(--text-muted)]" />
        إضافة اختصار
      </button>

      <Dialog open={themeOpen} onClose={() => setThemeOpen(false)} ariaLabel="سمة المحادثة" panelClassName="max-w-sm rounded-3xl p-0 overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3"><h3 className="text-sm font-bold text-[var(--text-main)]">سمة المحادثة</h3><button type="button" aria-label="إغلاق" onClick={() => setThemeOpen(false)} className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] hover:text-[var(--text-main)]"><X className="h-4 w-4" /></button></div>
        <div className="grid grid-cols-4 gap-2 p-4">
          {CHAT_THEMES.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => void applyTheme(t.key)}
              className={`flex flex-col items-center gap-1.5 rounded-2xl border p-2 ${
                themeKey === t.key
                  ? 'border-[var(--border-glow)] bg-[var(--accent-soft)]'
                  : 'border-[var(--border-subtle)]'
              }`}
            >
              <span className="h-10 w-full rounded-xl border border-black/10" style={{ background: t.threadBg || 'var(--bg-main)' }} />
              <span className="text-[11px] font-semibold text-[var(--text-main)]">{t.label}</span>
            </button>
          ))}
        </div>
        <p className="px-4 pb-4 text-[11px] leading-relaxed text-[var(--text-muted)]">
          السمة محلية في المنصة لهذه المحادثة فقط.
        </p>
      </Dialog>

      <Dialog open={shortcutOpen} onClose={() => setShortcutOpen(false)} ariaLabel="إضافة اختصار" panelClassName="max-w-sm rounded-3xl p-0 overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3"><h3 className="text-sm font-bold text-[var(--text-main)]">إضافة اختصار</h3><button type="button" aria-label="إغلاق" onClick={() => setShortcutOpen(false)} className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] hover:text-[var(--text-main)]"><X className="h-4 w-4" /></button></div>
        <div className="space-y-3 p-4">
          <p className="text-xs leading-relaxed text-[var(--text-muted)]">
            افتح الرابط ثم اختر «إضافة إلى الشاشة الرئيسية» من قائمة المتصفح، أو نزّل ملف اختصار لسطح المكتب.
          </p>
          <div className="flex items-center gap-2">
            <input
              readOnly
              dir="ltr"
              value={deepLink}
              onFocus={(e) => e.currentTarget.select()}
              className="min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--card-surface)] px-3 py-2 text-left text-[11px] text-[var(--text-main)]"
            />
            <Button
              variant="primary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(deepLink);
                  notify({ title: 'نُسخ رابط المحادثة', kind: 'success' });
                } catch {
                  notify({ title: 'تعذّر النسخ التلقائي — انسخ الرابط يدوياً', kind: 'error' });
                }
              }}
            >
              نسخ
            </Button>
          </div>
          <Button
            variant="ghost"
            className="w-full border border-[var(--border-subtle)]"
            onClick={() => {
              downloadTextFile(`${title}.url`, `[InternetShortcut]\r\nURL=${deepLink}\r\n`);
              notify({ title: 'نُزّل ملف الاختصار', kind: 'success' });
            }}
          >
            تنزيل اختصار لسطح المكتب (.url)
          </Button>
        </div>
      </Dialog>
    </>
  );
}
