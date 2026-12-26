/* نسخة شجرة الجوال المستقلة (المرحلة صفر): مطابقة سلوكياً لنسخة اللابتوب عند الفصل، وتتباعد لاحقاً بقياسات التخيلية. لا تستورد من شجرة اللابتوب. */
'use client';

/**
 * منتقي الإيموجي الاحترافي (emoji-picker-element) — ChatHUB v2 بند 3.
 *
 * مكوّن ويب قياسي يُحمَّل ديناميكياً على العميل فقط (لا SSR): أثناء
 * التحميل — أو عند فشله — يُعرَض البديل الاحتياطي الذي يمرّره المستدعي
 * (الشبكة الثابتة السابقة)، فلا تتعطل الكتابة أبداً. الواجهة والبيانات
 * بالعربية (i18n/ar + بيانات emojibase العربية)، وحدث الاختيار
 * emoji-click يعيد الرمز النصي نفسه إلى المستدعي.
 */
import React, { useEffect, useRef, useState } from 'react';

export interface EmojiPickerProps {
  /** يُستدعى بالرمز المختار (unicode) */
  onPick: (emoji: string) => void;
  /** بديل آمن أثناء التحميل/الفشل (شبكة ثابتة) */
  fallback?: React.ReactNode;
  /** ارتفاع منطقة المنتقي */
  height?: number;
}

export function EmojiPicker({ onPick, fallback, height = 320 }: EmojiPickerProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await import('emoji-picker-element');
        const arModule: any = await import('emoji-picker-element/i18n/ar');
        if (cancelled || !hostRef.current) return;
        const el: any = document.createElement('emoji-picker');
        if (arModule?.default) el.i18n = arModule.default;
        el.locale = 'en';
        // إصلاح 2026-12-01 (عيب «تعذر تحميل رمز مشاعر»): حزمة البيانات
        // لا تحتوي مجموعة عربية أصلاً — الرابط القديم يعيد 404 على الـCDN
        // نفسه فلا تُبنى الشبكة أبداً. البيانات الآن محلية من نفس الأصل
        // (public/emoji-data/en.json — emojibase كاملة، 1932 رمزاً) فلا
        // اعتماد على شبكة خارجية؛ واجهة المنتقي تبقى عربية عبر i18n/ar.
        el.dataSource = '/emoji-data/en.json';
        el.style.width = '100%';
        el.style.height = `${height}px`;
        el.addEventListener('emoji-click', (e: any) => {
          const unicode = e?.detail?.unicode;
          if (unicode) pickRef.current(unicode);
        });
        hostRef.current.appendChild(el);
        setReady(true);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [height]);

  if (failed) return <>{fallback ?? null}</>;

  return (
    <div dir="ltr" className="w-full">
      {!ready &&
        (fallback ?? (
          <div className="p-4 text-center text-xs text-[var(--text-muted)]">
            جارٍ تحميل منتقي الإيموجي…
          </div>
        ))}
      <div ref={hostRef} style={{ display: ready ? 'block' : 'none' }} />
    </div>
  );
}
