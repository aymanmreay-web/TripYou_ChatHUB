/**
 * @task بطاقة جهة اتصال وملصق داخل فقاعة الرسالة كما لقطات التخيلية:
 * البطاقة بصورة أحرف كبيرة واسم ورقم وزرا «مراسلة» و«حفظ في جهات
 * الاتصال» موصولين بفعلين حقيقيين، والملصق بلا فقاعة مع زري قائمة
 * ومفضلة دائريين فوقه ووقته كبسولة داكنة في الفقاعة الأم.
 */
'use client';

import React, { useState } from 'react';
import { ChevronDown, Star } from 'lucide-react';
import { V2Avatar } from './V2Avatar';
import { notify } from '../overlay/notify';
import type { V2Message } from './types';

export function V2ContactCard({ msg }: { msg: V2Message }) {
  const [saved, setSaved] = useState(false);
  const name = msg.contactName || msg.body || 'جهة اتصال';
  return (
    <div>
      <div className="flex items-center gap-3">
        <V2Avatar title={name} size={56} />
        <span className="min-w-0">
          <span className="block break-words text-[16px] font-extrabold leading-snug">{name}</span>
          {msg.contactPhone && (
            <bdi dir="ltr" className="mt-0.5 block text-[13.5px] tabular-nums"
              style={{ color: 'var(--ds-text-muted)' }}>
              {msg.contactPhone}
            </bdi>
          )}
        </span>
      </div>
      <div className="mt-3 flex gap-2">
        <button type="button"
          onClick={() => {
            const digits = String(msg.contactPhone || '').replace(/\D/g, '');
            if (digits) window.location.href = `/inbox?phone=${digits}`;
          }}
          className="min-h-[44px] flex-1 whitespace-nowrap rounded-[10px] border px-2 text-[13.5px] font-bold"
          style={{ borderColor: 'var(--ds-border)', color: 'var(--ds-accent)', background: 'var(--ds-surface)' }}>
          مراسلة
        </button>
        <button type="button" disabled={saved}
          onClick={async () => {
            const res = await fetch('/api/contacts', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                display_name: msg.contactName || msg.body || undefined,
                primary_phone: msg.contactPhone || undefined,
                source: 'shared_card',
              }),
            }).catch(() => null);
            if (res?.ok) {
              setSaved(true);
              notify({ kind: 'success', title: 'حُفظت في جهات الاتصال.' });
            } else {
              notify({ kind: 'error', title: 'تعذّر حفظ جهة الاتصال.' });
            }
          }}
          className="min-h-[44px] flex-1 whitespace-nowrap rounded-[10px] border px-2 text-[13.5px] font-bold disabled:opacity-80"
          style={{ borderColor: 'var(--ds-border)', color: 'var(--ds-text-muted)', background: 'var(--ds-surface)' }}>
          {saved ? '✓ محفوظة في جهات الاتصال' : 'حفظ في جهات الاتصال'}
        </button>
      </div>
    </div>
  );
}

export function V2StickerArt({ msg, onMenu }: {
  msg: V2Message;
  onMenu: (x: number, y: number) => void;
}) {
  if (!msg.mediaUrl) return null;
  const circle = 'absolute grid place-items-center rounded-full';
  const circleStyle = { background: 'var(--ds-backdrop)', color: 'var(--ds-on-color)' } as const;
  return (
    <span className="relative block w-[160px]">
      <img src={msg.mediaUrl} alt="ملصق" className="h-[160px] w-[160px] object-contain"
        onError={(e) => { e.currentTarget.style.display = 'none'; }} />
      <button type="button" aria-label="قائمة الرسالة" title="قائمة الرسالة"
        onClick={(e) => { e.stopPropagation(); onMenu(e.clientX, e.clientY); }}
        className={`${circle} top-0 h-[34px] w-[34px]`}
        style={{ ...circleStyle, insetInlineEnd: 0 }}>
        <ChevronDown className="h-[18px] w-[18px]" strokeWidth={1.75} />
      </button>
      <button type="button" aria-label="إضافة للمفضلة" title="إضافة للمفضلة"
        onClick={(e) => { e.stopPropagation(); onMenu(e.clientX, e.clientY); }}
        className={`${circle} h-[40px] w-[40px]`}
        style={{ ...circleStyle, insetInlineStart: 6, top: 34 }}>
        <Star className="h-[20px] w-[20px]" strokeWidth={1.75} />
      </button>
    </span>
  );
}
