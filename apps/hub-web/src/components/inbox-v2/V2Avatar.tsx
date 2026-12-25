/**
 * @task صورة رمزية موحدة لكل أسطح المحادثات بقياس المحاكاة: حروف ملونة
 * (حرفان أبيضان على لون ثابت) تظهر فوراً في كل صف، والصورة الحقيقية
 * من وكيل الخادم نفسه تظهر فوقها عند وصولها، فلا مكان فارغ ولا أيقونة
 * مكسورة ولا تفاوت حجم بين صف وآخر أبداً.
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
  const latin = words[0].match(/^[A-Za-z]+/);
  if (latin && latin[0].length >= 2) {
    return latin[0].charAt(0).toUpperCase() + latin[0].charAt(1).toLowerCase();
  }
  // حرفا الاسم بلا «ال» التعريف: أحمد الشريف = أش، فندق الياسمين = في
  return words.slice(0, 2)
    .map((w) => (w.startsWith('ال') && w.length > 3 ? w.charAt(2) : w.charAt(0)))
    .join('');
}

export function V2Avatar({ src, title, isGroup, size, fontSize }: {
  src?: string; title: string; isGroup?: boolean; size: number; fontSize?: number;
}) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => { setLoaded(false); setFailed(false); }, [src]);
  const letters = initialsOf(title);
  const showLetters = /[\u0600-\u06FFA-Za-z]/.test(letters);
  return (
    <span
      aria-hidden="true"
      className="relative grid shrink-0 select-none place-items-center overflow-hidden rounded-full font-extrabold"
      style={{
        width: size, height: size,
        background: avatarColor(title), color: 'var(--ds-on-color)',
        fontSize: fontSize || Math.round(size * 0.34),
      }}
    >
      {showLetters ? letters : isGroup
        ? <Users style={{ width: size * 0.42, height: size * 0.42 }} strokeWidth={1.75} />
        : <User style={{ width: size * 0.42, height: size * 0.42 }} strokeWidth={1.75} />}
      {src && !failed && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          loading="lazy"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className="absolute inset-0 h-full w-full rounded-full object-cover transition-opacity duration-200"
          style={{ opacity: loaded ? 1 : 0 }}
        />
      )}
    </span>
  );
}
