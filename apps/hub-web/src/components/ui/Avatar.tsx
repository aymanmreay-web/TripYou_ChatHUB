'use client';

import React, { useEffect, useState } from 'react';
import { initialsOrLetter, shortName } from '../../lib/nameUtils';
import { User } from 'lucide-react';

/* WP3: ألوان Google من متغيرات الثيم (--g1..--g4) لا قيماً ثابتة */
const TONES = ['var(--g1)', 'var(--g2)', 'var(--g3)', 'var(--g4)'];

function tone(seed: string | number): string {
  const n = typeof seed === 'number' ? seed : Array.from(seed).reduce((a, c) => a + c.charCodeAt(0), 0);
  return TONES[n % TONES.length];
}

export interface AvatarProps {
  name: string;
  seed?: string | number;
  size?: number; // px
  ring?: boolean; // حلقة ألوان جوجل الدوّارة
  presenceColor?: string; // نقطة الحضور
  /** WP3: الشكل الموحّد squircle بانحناء 34% (الافتراضي)، أو دائرة كاملة */
  shape?: 'squircle' | 'circle';
  className?: string;
  /** WP4: رابط صورة حقيقية تُرسم بدل الأحرف عند توفرها (مع تراجع مرحلي عند فشل التحميل) */
  src?: string;
  /** WP4: رابط احتياطي يُجرَّب بعد فشل src وقبل التراجع إلى الأحرف */
  fallbackSrc?: string;
}

/** أفاتار بالحرفين الأولين. الحلقة تُستخدم للمحادثات غير المقروءة أو الملف الشخصي. */
export function Avatar({ name, seed, size = 44, ring = false, presenceColor, shape = 'circle', className = '', src, fallbackSrc }: AvatarProps) {
  const c = tone(seed ?? name);
  const radius = shape === 'circle' ? 'rounded-full' : 'rounded-[34%]';
  const ringRadius = shape === 'circle' ? 'rounded-full' : 'rounded-[38%]';
  // WP4: مراحل مصدر الصورة — 0=src، 1=fallbackSrc، 2=الأحرف (التراجع النهائي)
  const [imgStage, setImgStage] = useState(0);
  useEffect(() => setImgStage(0), [src]);
  const imgSrc = imgStage === 0 ? src : imgStage === 1 ? fallbackSrc : undefined;
  return (
    <span
      dir="rtl"
      className={`avatar-root relative inline-grid shrink-0 place-items-center ${radius} ${ring ? `avatar-ring ${ringRadius} p-[2px]` : ''} ${className}`}
      style={{ width: size, height: size }}
      aria-label={name}
    >
      {/* ChatHUB v2 (مهمة 7): الأحرف تُرسم دائماً كطبقة أساس والصورة فوقها —
          حتى يعمل نمط «الاسم فقط» (data-avatar="name") بإخفاء الصورة CSS،
          وشكل الدائرة (data-avatar-shape) يطال الطبقتين معاً. */}
      <span
        className={`avatar-initials grid h-full w-full place-items-center ${radius} font-semibold text-[var(--text-main)]`}
        style={{
          background: `color-mix(in srgb, ${c} 22%, var(--card-bg))`,
          fontSize: size * 0.36,
          fontFamily: 'var(--font-head)',
        }}
      >
        {initialsOrLetter(name, '') || <User size={size * 0.52} strokeWidth={1.75} aria-hidden />}
      </span>
      {imgSrc && (
        <img
          src={imgSrc}
          onError={() => setImgStage((s) => s + 1)}
          className={`absolute object-cover ${radius} ${ring ? 'inset-[2px]' : 'inset-0 h-full w-full'}`}
          alt=""
        />
      )}
      {presenceColor && (
        <i
          className="absolute bottom-0 end-0 rounded-full border-2 border-[var(--card-bg)]"
          style={{ width: size * 0.26, height: size * 0.26, background: presenceColor }}
        />
      )}
    </span>
  );
}

/** كبسولة الاسم: أفاتار + أول كلمتين من الاسم داخل حلقة ألوان متحركة. تُستخدم في رأس المحادثة وصفحة الملف. */
export function NameCapsule({ name, seed, large = false }: { name: string; seed?: string | number; large?: boolean }) {
  return (
    <span dir="rtl" className="avatar-ring inline-flex min-w-0 rounded-full p-[2px]">
      <span
        className={`flex min-w-0 items-center gap-2 rounded-full bg-[var(--card-bg)] ${large ? 'py-1 pe-5 ps-1' : 'py-0.5 pe-3.5 ps-0.5'}`}
      >
        <Avatar name={name} seed={seed} size={large ? 48 : 32} />
        <span
          className={`truncate font-semibold text-[var(--text-main)] ${large ? 'text-lg' : 'text-sm'}`}
          style={{ fontFamily: 'var(--font-head)' }}
        >
          {shortName(name)}
        </span>
      </span>
    </span>
  );
}
