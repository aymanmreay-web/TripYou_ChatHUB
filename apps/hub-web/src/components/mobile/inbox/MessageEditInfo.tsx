/* نسخة شجرة الجوال المستقلة (المرحلة صفر): مطابقة سلوكياً لنسخة اللابتوب عند الفصل، وتتباعد لاحقاً بقياسات التخيلية. لا تستورد من شجرة اللابتوب. */
'use client';

/**
 * بند 10 (مطابقة واتساب): حوارا «تعديل الرسالة» و«معلومات الرسالة».
 * التعديل يمر بمسار /edit (الخط الأصلي يُحسم خادمياً)، والمعلومات
 * من /api/conversations/message-info (خط زمني إجمالي — لا قراءة
 * لكل مشارك لأن Evolution المنشور لا يبثّها).
 */
import React, { useEffect, useRef, useState } from 'react';
import { CheckCheck, Check, Eye, Send, X } from 'lucide-react';
import { Button } from '../../ui';
import { Dialog } from '../../overlay/Dialog';
import { WindowHeader } from '../../overlay/WindowHeader';
import type { ChatMessage } from '../../../types';

export function EditMessageDialog({
  msg,
  onClose,
  onSubmit,
}: {
  msg: ChatMessage | null;
  onClose: () => void;
  onSubmit: (text: string) => Promise<boolean>;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setText(msg?.body || '');
    setBusy(false);
  }, [msg]);

  if (!msg) return null;
  const isCaption = msg.media_type === 'image' || msg.media_type === 'video';
  return (
    <Dialog open onClose={onClose} ariaLabel="تعديل الرسالة" panelClassName="max-w-md rounded-3xl p-0 overflow-hidden">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3"><h3 className="text-sm font-bold text-[var(--text-main)]">{isCaption ? 'تعديل تعليق الوسائط' : 'تعديل الرسالة'}</h3><button type="button" aria-label="إغلاق" onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] hover:text-[var(--text-main)]"><X className="h-4 w-4" /></button></div>
      <div className="space-y-3 p-4">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={4}
          autoFocus
          className="w-full resize-none rounded-xl border border-[var(--border-subtle)] bg-[var(--card-surface)] px-3 py-2.5 text-sm text-[var(--text-main)] outline-none focus:border-[var(--border-glow)]"
        />
        <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
          يصل التعديل إلى الطرف الآخر كما في واتساب وتظهر بجانب الرسالة علامة «معدّلة».
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button
            variant="primary"
            disabled={busy || !text.trim() || text.trim() === (msg.body || '').trim()}
            onClick={async () => {
              setBusy(true);
              const ok = await onSubmit(text.trim());
              if (!ok) setBusy(false);
            }}
          >
            {busy ? 'جارٍ الحفظ…' : 'حفظ التعديل'}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

interface MessageInfoData {
  body: string | null;
  media_type: string;
  direction: string;
  status: string;
  sender_name: string | null;
  sent_at: string;
  delivered_at: string | null;
  read_at: string | null;
  is_edited: boolean;
  edited_at: string | null;
  events: { status: string; at: string }[];
}

const STATUS_STEPS: { key: string; label: string; icon: React.ReactNode }[] = [
  { key: 'sent', label: 'أُرسلت', icon: <Send className="h-4 w-4" /> },
  { key: 'delivered', label: 'سُلّمت', icon: <CheckCheck className="h-4 w-4" /> },
  { key: 'read', label: 'قُرئت / شوهدت', icon: <Eye className="h-4 w-4" /> },
];

function fmtTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('ar-SY-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' });
  } catch {
    return iso;
  }
}

export function MessageInfoDialog({
  msg,
  onClose,
}: {
  msg: ChatMessage | null;
  onClose: () => void;
}) {
  const [data, setData] = useState<MessageInfoData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fetchedFor = useRef<string | null>(null);

  useEffect(() => {
    if (!msg) return;
    const keyId = msg.msg_key_id || msg.id;
    const guard = `${msg.chat_jid}|${keyId}`;
    if (fetchedFor.current === guard) return;
    fetchedFor.current = guard;
    setData(null);
    setError(null);
    fetch(
      `/api/conversations/message-info?chat_jid=${encodeURIComponent(msg.chat_jid)}&wa_message_id=${encodeURIComponent(keyId)}`,
      { cache: 'no-store' }
    )
      .then(async (r) => {
        const json = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(json?.error || 'تعذّر جلب المعلومات');
        setData(json.info);
      })
      .catch((e: any) => setError(e?.message || 'تعذّر جلب المعلومات'));
  }, [msg]);

  if (!msg) return null;
  const reachedAt = new Map<string, string>();
  for (const ev of data?.events || []) {
    if (!reachedAt.has(ev.status)) reachedAt.set(ev.status, ev.at);
  }
  const order = ['queued', 'sending', 'sent', 'delivered', 'read', 'played'];
  const currentIdx = data ? order.indexOf(data.status) : -1;

  return (
    <Dialog open onClose={onClose} ariaLabel="معلومات الرسالة" panelClassName="max-w-sm rounded-3xl p-0 overflow-hidden">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3"><h3 className="text-sm font-bold text-[var(--text-main)]">معلومات الرسالة</h3><button type="button" aria-label="إغلاق" onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] hover:text-[var(--text-main)]"><X className="h-4 w-4" /></button></div>
      <div className="space-y-3 p-4">
        {msg.body && (
          <div className="rounded-xl bg-[var(--card-surface)] px-3 py-2.5 text-sm leading-relaxed text-[var(--text-main)]">
            {msg.body}
            {data?.is_edited && <span className="ms-2 text-[11px] text-[var(--text-muted)]">(معدّلة)</span>}
          </div>
        )}
        {error && <p className="text-xs font-semibold text-rose-300">{error}</p>}
        {!data && !error && <p className="text-xs text-[var(--text-muted)]">جارٍ الجلب…</p>}
        {data && (
          <>
            <div className="space-y-2">
              {/* spec H: الطوابع الثلاثة الصريحة من أعمدة الرسالة —
                  «—» عند غياب الطابع، مع رجوع لحدث الحالة عند الحاجة */}
              {[
                { label: 'أُرسلت', at: data.sent_at, icon: <Send className="h-4 w-4" /> },
                { label: 'سُلّمت', at: data.delivered_at || reachedAt.get('delivered') || null, icon: <CheckCheck className="h-4 w-4" /> },
                { label: 'قُرئت', at: data.read_at || reachedAt.get('read') || null, icon: <Eye className="h-4 w-4" /> },
              ].map((row) => (
                <div key={row.label} className="flex items-center gap-2 text-xs">
                  <span className={row.at ? 'text-emerald-400' : 'text-[var(--text-muted)]'}>{row.icon}</span>
                  <span className={row.at ? 'font-bold text-[var(--text-main)]' : 'text-[var(--text-muted)]'}>{row.label}</span>
                  <span className="text-[var(--text-muted)]">{fmtTime(row.at)}</span>
                </div>
              ))}
              {STATUS_STEPS.map((step) => {
                const stepIdx = order.indexOf(step.key);
                const reached = currentIdx >= stepIdx && stepIdx >= 0;
                const at = reachedAt.get(step.key) || (step.key === data.status ? data.sent_at : undefined);
                return (
                  <div key={step.key} className="flex items-center gap-2 text-xs">
                    <span className={reached ? 'text-emerald-400' : 'text-[var(--text-muted)]'}>
                      {reached ? <Check className="h-4 w-4" /> : step.icon}
                    </span>
                    <span className={reached ? 'font-bold text-[var(--text-main)]' : 'text-[var(--text-muted)]'}>
                      {step.label}
                    </span>
                    {reached && at && <span className="text-[var(--text-muted)]">{fmtTime(at)}</span>}
                  </div>
                );
              })}
              {data.status === 'failed' && (
                <p className="text-xs font-bold text-rose-300">فشل إرسال هذه الرسالة.</p>
              )}
            </div>
            {data.edited_at && (
              <p className="text-[11px] text-[var(--text-muted)]">آخر تعديل: {fmtTime(data.edited_at)}</p>
            )}
            {msg.chat_jid.endsWith('@g.us') && (
              <p className="rounded-xl bg-[var(--card-surface)] px-3 py-2 text-[11px] leading-relaxed text-[var(--text-muted)]">
                في المجموعات تُعرَض حالة الرسالة الإجمالية فقط — نظام واتساب المتصل لا يزوّد المنصة بقائمة «قرأها كل عضو» على حدة.
              </p>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
