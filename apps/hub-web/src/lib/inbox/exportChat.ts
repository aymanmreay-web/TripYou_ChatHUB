/**
 * تصدير المحادثة (بند المالك 2026-12-01 21:43 — مطابقة واتساب):
 * نص منسّق كنسخ واتساب الاحتياطي: سطر لكل رسالة بختم زمني واسم
 * المرسل، والوسائط تُذكر كعنصر نائب (مع رابطها إن وُجد). يعمل على
 * الخيط كما يُعرض — للمجموعات هو الخط الزمني المدمج نفسه.
 */

export interface ExportMessageLike {
  ts?: number;
  created_at?: string;
  sender_name?: string;
  direction?: string;
  body?: string;
  media_type?: string;
  media_url?: string;
  is_deleted?: boolean;
  is_revoked?: boolean;
}

const MEDIA_LABEL: Record<string, string> = {
  image: '[صورة]',
  video: '[فيديو]',
  audio: '[رسالة صوتية]',
  document: '[مستند]',
  sticker: '[ملصق]',
  location: '[موقع]',
  contact: '[جهة اتصال]',
};

function stamp(m: ExportMessageLike): string {
  if (typeof m.ts === 'number' && m.ts > 0) {
    const d = new Date(m.ts);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}، ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  }
  return m.created_at || '';
}

export function formatChatTranscript(
  title: string,
  messages: ExportMessageLike[],
  exportedAt: Date = new Date()
): string {
  const lines: string[] = [
    `محادثة واتساب مع ${title}`,
    `تاريخ التصدير: ${stamp({ ts: exportedAt.getTime() })}`,
    '',
  ];
  const sorted = [...messages].sort((a, b) => (a.ts || 0) - (b.ts || 0));
  for (const m of sorted) {
    const sender = m.sender_name || (m.direction === 'out' ? 'نحن' : title);
    let body: string;
    if (m.is_deleted || m.is_revoked) {
      body = 'حُذفت هذه الرسالة';
    } else if (m.media_type && m.media_type !== 'text') {
      const label = MEDIA_LABEL[m.media_type] || '[وسائط]';
      const caption = (m.body || '').trim();
      body = caption && caption !== label ? `${label} ${caption}` : label;
      if (m.media_url) body += ` (${m.media_url})`;
    } else {
      body = (m.body || '').trim();
    }
    if (!body) continue;
    lines.push(`[${stamp(m)}] ${sender}: ${body}`);
  }
  return lines.join('\n');
}

/** تنزيل نص كملف من المتصفح (بلا أي خادم) */
export function downloadTextFile(filename: string, text: string): void {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
