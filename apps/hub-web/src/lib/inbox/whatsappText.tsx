/**
 * تنسيق واتساب في طبقة العرض فقط (WP5 — G14): *عريض*، _مائل_،
 * ~مشطوب~، وكتل ```أحادية``` تُرسم منسّقة دون المساس بالنص الخام
 * المخزّن إطلاقاً. المُحلِّل آمن: يبني عناصر React حصراً (لا HTML
 * خاماً أبداً)، ويتعامل مع الروابط عبر formatMessageWithLinks
 * القائمة فلا يكسرها، ويترك العلامات الناقصة/غير المغلقة حرفية كما
 * هي، ولا يفعّل علامة داخل كلمة (snake_case والأسماء الملفية آمنة).
 * النصوص اللاتينية والأرقام تُعزل بـ <bdi> حتى لا تنكسر اتجاهية
 * السطر العربي (قاعدة الخطة: dir=auto + <bdi>).
 */
import React from 'react';
import { formatMessageWithLinks } from './messages';

/** نفس تعبير الروابط المستخدم في formatMessageWithLinks حتى يتطابق التقسيم */
const URL_SPLIT = /(https?:\/\/[^\s]+|www\.[^\s]+|wa\.me\/[^\s]+|t\.me\/[^\s]+)/gi;
const URL_TEST = /^(https?:\/\/[^\s]+|www\.[^\s]+|wa\.me\/[^\s]+|t\.me\/[^\s]+)$/i;

/**
 * حرف كلمة (حروف وأرقام بلغات التطبيق: عربية ولاتينية وعبرية وكيريلية
 * وصينية + الشرطة السفلية) — العلامة لا تفتح/تغلق ملاصقة له من الجهتين.
 * نطاقات صريحة بدل \p{} لأن هدف TS في المشروع أقدم من ES6.
 */
function isWordChar(ch: string): boolean {
  if (!ch) return false;
  const c = ch.codePointAt(0) ?? 0;
  return (
    (c >= 0x30 && c <= 0x39) || // 0-9
    (c >= 0x41 && c <= 0x5a) || // A-Z
    (c >= 0x61 && c <= 0x7a) || // a-z
    c === 0x5f || // _
    (c >= 0x00c0 && c <= 0x024f) || // لاتينية موسّعة
    (c >= 0x0400 && c <= 0x04ff) || // كيريلية
    (c >= 0x0590 && c <= 0x05ff) || // عبرية
    (c >= 0x0600 && c <= 0x06ff) || // عربية
    (c >= 0x0750 && c <= 0x077f) || // عربية مكمّلة
    (c >= 0x08a0 && c <= 0x08ff) || // عربية موسّعة
    (c >= 0x4e00 && c <= 0x9fff) // صينية موحّدة
  );
}

/** مقاطع لاتينية/رقمية تُعزل اتجاهياً */
const LATIN_RUN = /([A-Za-z0-9]+(?:[.,_@+/:~-][A-Za-z0-9]+)*)/g;

function renderPlain(text: string, kp: string): React.ReactNode[] {
  if (!text) return [];
  const parts = text.split(LATIN_RUN);
  return parts.map((part, i) =>
    i % 2 === 1 ? <bdi key={`${kp}-b${i}`}>{part}</bdi> : part
  );
}

/**
 * يبحث عن علامة إغلاق صالحة للعلامة المفتوحة عند open.
 * قواعد واتساب المحافظة: الفتح لا يلاصق حرف كلمة قبله ولا فراغاً بعده،
 * والإغلاق لا يسبقه فراغ ولا يلاصقه حرف كلمة بعده، والمحتوى غير فارغ.
 */
function findClosing(text: string, open: number, marker: string): number {
  const prev = open > 0 ? text[open - 1] : '';
  if (prev && isWordChar(prev)) return -1;
  const next = text[open + 1];
  if (!next || /\s/.test(next) || next === marker) return -1;
  for (let j = open + 2; j < text.length; j++) {
    if (text[j] !== marker) continue;
    const before = text[j - 1];
    if (/\s/.test(before)) continue;
    const after = j + 1 < text.length ? text[j + 1] : '';
    if (after && isWordChar(after)) continue;
    return j;
  }
  return -1;
}

/** محلِّل العلامات المضمّنة (عريض/مائل/مشطوب) — تداخل متداخل مدعوم بالعودية */
function parseInline(text: string, kp: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let buf = '';
  let i = 0;
  let k = 0;
  const flush = () => {
    if (buf) {
      nodes.push(
        <React.Fragment key={`${kp}-t${k++}`}>{renderPlain(buf, `${kp}-t${k}`)}</React.Fragment>
      );
      buf = '';
    }
  };
  while (i < text.length) {
    const ch = text[i];
    if (ch === '`') {
      const close = text.indexOf('`', i + 1);
      if (close > i + 1 && !text.slice(i + 1, close).includes('\n')) {
        flush();
        const key = `${kp}-ic${k++}`;
        nodes.push(
          <code
            key={key}
            dir="auto"
            className="inline-block rounded-md bg-black/10 dark:bg-white/15 px-1.5 py-0.5 font-mono text-[0.9em] leading-snug"
          >
            {text.slice(i + 1, close)}
          </code>
        );
        i = close + 1;
        continue;
      }
    }
    if (ch === '*' || ch === '_' || ch === '~') {
      const close = findClosing(text, i, ch);
      if (close > i + 1) {
        flush();
        const inner = parseInline(text.slice(i + 1, close), `${kp}-m${k}`);
        const key = `${kp}-m${k++}`;
        if (ch === '*') nodes.push(<strong key={key}>{inner}</strong>);
        else if (ch === '_') nodes.push(<em key={key}>{inner}</em>);
        else nodes.push(<s key={key}>{inner}</s>);
        i = close + 1;
        continue;
      }
    }
    buf += ch;
    i++;
  }
  flush();
  return nodes;
}

/** يقسم النص حول الروابط: الرابط يُرسم بمكوّنه القائم، وما عداه يمر بالمحلِّل */
function renderWithLinks(text: string, kp: string): React.ReactNode[] {
  const parts = text.split(URL_SPLIT);
  const out: React.ReactNode[] = [];
  parts.forEach((part, i) => {
    if (!part) return;
    if (URL_TEST.test(part)) {
      out.push(
        <React.Fragment key={`${kp}-u${i}`}>{formatMessageWithLinks(part)}</React.Fragment>
      );
    } else {
      out.push(...parseInline(part, `${kp}-p${i}`));
    }
  });
  return out;
}

interface TextBlock {
  type: 'text' | 'code';
  text: string;
}

/** كتل ```...``` تُفصل أولاً وتُعرض حرفية بلا أي تنسيق داخلي */
function splitCodeBlocks(content: string): TextBlock[] {
  const blocks: TextBlock[] = [];
  let rest = content;
  for (;;) {
    const start = rest.indexOf('```');
    if (start === -1) {
      if (rest) blocks.push({ type: 'text', text: rest });
      break;
    }
    const end = rest.indexOf('```', start + 3);
    if (end === -1 || end === start + 3) {
      // كتلة غير مغلقة أو فارغة: يبقى النص حرفياً كاملاً
      blocks.push({ type: 'text', text: rest });
      break;
    }
    if (start > 0) blocks.push({ type: 'text', text: rest.slice(0, start) });
    blocks.push({ type: 'code', text: rest.slice(start + 3, end) });
    rest = rest.slice(end + 3);
  }
  return blocks;
}

/** رسم كتلة نصية مع دعم اقتباس واتساب (> سطر) داخل مستطيل رمادي */
function renderTextBlock(text: string, kp: string): React.ReactNode[] {
  const lines = text.split('\n');
  const out: React.ReactNode[] = [];
  lines.forEach((line, idx) => {
    const qMatch = line.match(/^>\s?(.*)$/);
    if (qMatch) {
      out.push(
        <span
          key={`${kp}-q${idx}`}
          dir="auto"
          className="my-0.5 block rounded-lg border-s-2 border-[var(--text-muted)]/60 bg-black/5 dark:bg-white/10 px-2.5 py-1 text-[0.92em] leading-snug"
        >
          {renderWithLinks(qMatch[1], `${kp}-ql${idx}`)}
        </span>
      );
    } else {
      out.push(
        <React.Fragment key={`${kp}-l${idx}`}>
          {idx > 0 && '\n'}
          {renderWithLinks(line, `${kp}-ll${idx}`)}
        </React.Fragment>
      );
    }
  });
  return out;
}

/** المدخل الوحيد: نص خام ← عناصر منسّقة آمنة للعرض داخل فقاعة الرسالة */
export function renderWhatsAppText(content: string): React.ReactNode {
  if (!content) return null;
  const blocks = splitCodeBlocks(content);
  return blocks.map((block, i) =>
    block.type === 'code' ? (
      <code
        key={`c${i}`}
        dir="auto"
        className="my-0.5 block whitespace-pre-wrap rounded-md bg-black/10 dark:bg-white/15 px-2.5 py-1 font-mono text-[0.92em] leading-snug"
      >
        {block.text}
      </code>
    ) : (
      <React.Fragment key={`t${i}`}>{renderTextBlock(block.text, `b${i}`)}</React.Fragment>
    )
  );
}
