/**
 * @task عرض نص واتساب كما يقرأ: عريض ومائل ومشطوب وأحادي بلا نجوم
 * خام، وتعقيم أسماء العرض والإشارات من المعرفات الخام (@lid وأرقام
 * طويلة) فلا يظهر معرف أبداً في أي سطح.
 */
import React from 'react';

/** اسم عرض نظيف: معرف خام أو رقم طويل وحده يصير بديلاً مهذباً. */
export function cleanDisplayName(raw?: string | null, fallback = 'مشارك'): string {
  const name = String(raw || '').trim();
  if (!name) return fallback;
  if (/@(lid|s\.whatsapp\.net|g\.us|newsletter|c\.us)$/i.test(name)) return fallback;
  if (/^\+?[\d\s()-]{10,}$/.test(name)) return fallback;
  if (/^\d{10,}@?$/.test(name)) return fallback;
  return name;
}

/** إشارات @رقم طويل داخل النص لا تظهر خاماً أبداً. */
export function sanitizeMentions(text: string): string {
  return text.replace(/@(\d{10,})(?:@(lid|s\.whatsapp\.net))?/g, '@مشارك');
}

const TOKEN = /(\*\S(?:[^*\n]*\S)?\*|_\S(?:[^_\n]*\S)?_|~\S(?:[^~\n]*\S)?~|```[\s\S]+?```)/g;

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const parts = text.split(TOKEN).filter((p) => p !== '');
  return parts.map((part, i) => {
    const key = `${keyPrefix}-${i}`;
    if (part.length > 2 && part.startsWith('*') && part.endsWith('*')) {
      return <strong key={key}>{renderInline(part.slice(1, -1), key)}</strong>;
    }
    if (part.length > 2 && part.startsWith('_') && part.endsWith('_')) {
      return <em key={key}>{renderInline(part.slice(1, -1), key)}</em>;
    }
    if (part.length > 2 && part.startsWith('~') && part.endsWith('~')) {
      return <s key={key}>{renderInline(part.slice(1, -1), key)}</s>;
    }
    if (part.length > 6 && part.startsWith('```') && part.endsWith('```')) {
      return (
        <code key={key} dir="ltr" className="rounded px-1 font-mono text-[0.92em]"
          style={{ background: 'color-mix(in srgb, var(--ds-text) 8%, transparent)' }}>
          {part.slice(3, -3)}
        </code>
      );
    }
    return <React.Fragment key={key}>{part}</React.Fragment>;
  });
}

/** نص رسالة منسقاً كما واتساب، بلا أي علامة تنسيق خام. */
export function WaText({ text }: { text: string }) {
  return <>{renderInline(sanitizeMentions(text), 'wa')}</>;
}
