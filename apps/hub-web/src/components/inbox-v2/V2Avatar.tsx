/**
 * @task صورة رمزية موحدة لكل أسطح المحادثات: مصدر وكيل الخادم نفسه في
 * القائمة والترويسة والتفاصيل، وعند غياب الصورة حقاً أو فشل جلبها يظهر
 * بديل حرفي ملون أو أيقونة، لا أيقونة صورة مكسورة أبداً.
 */
'use client';
import React, { useEffect, useState } from 'react';
import { User, Users } from 'lucide-react';

const PALETTE = [217, 168, 32, 330, 262, 200, 142, 18].map((h) => `hsl(${h} 72% 42%)`);
export function avatarColor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
export function initialsOf(title: string): string {
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '؟';
  return words.slice(0, 2).map((w) => w.charAt(0)).join('');
}

export function V2Avatar({ src, title, isGroup, size, fontSize }: {
  src?: string; title: string; isGroup?: boolean; size: number; fontSize?: number;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [src]);
  const box: React.CSSProperties = { width: size, height: size };
  if (src && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt="" style={box} loading="lazy"
        className="shrink-0 rounded-full object-cover"
        onError={() => setFailed(true)} />
    );
  }
  const letters = initialsOf(title);
  const showLetters = /[\u0600-\u06FFA-Za-z]/.test(letters);
  return (
    <span aria-hidden="true" style={{ ...box, background: avatarColor(title), color: 'var(--ds-on-accent)', fontSize: fontSize || Math.round(size * 0.34) }}
      className="grid shrink-0 place-items-center rounded-full font-extrabold">
      {showLetters ? letters : isGroup
        ? <Users style={{ width: size * 0.42, height: size * 0.42 }} strokeWidth={1.75} />
        : <User style={{ width: size * 0.42, height: size * 0.42 }} strokeWidth={1.75} />}
    </span>
  );
}
