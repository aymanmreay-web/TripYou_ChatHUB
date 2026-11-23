/**
 * C-1 — تدوير الخطوط (دوال نقية): توزيع المستلمين على مجموعة خطوط الحملة
 * بثلاث استراتيجيات. التوزيع يُحسب مرة واحدة ويُختم لكل مستلم (لاصق لكل
 * مستهدف — دراسة §5): الرد يهبط حتماً على خط الإرسال، وقفز الخطوة التالية
 * لخط آخر يقسم المحادثة. الاستراتيجيتان الحتميتان (دوري/مرجّح) قابلتان
 * لإعادة الاشتقاق من ترتيب المستلمين نفسه عند غياب عمود التخزين.
 */
import type { RotationStrategy } from './types';

export interface RotationLine {
  instance: string;
  /** الوزن للاستراتيجية المرجّحة (درجة الصحة عادة) */
  weight: number;
}

/** تناوب دوري بسيط: 1←أ، 2←ب، 3←ج، ثم يعاد */
export function assignRoundRobin(count: number, lines: RotationLine[]): string[] {
  if (lines.length === 0) return [];
  const out: string[] = [];
  for (let i = 0; i < count; i++) out.push(lines[i % lines.length].instance);
  return out;
}

/**
 * تناوب دوري مرجّح مموَّج (Smooth Weighted Round-Robin): الحصص تتناسب
 * مع الأوزان مع توزيع زمني متجانس — لا تتكتل رسائل الخط الأقوى متتالية.
 */
export function assignHealthWeighted(count: number, lines: RotationLine[]): string[] {
  const usable = lines.filter((l) => l.weight > 0);
  if (usable.length === 0) return assignRoundRobin(count, lines);
  if (usable.length === 1) return Array.from({ length: count }, () => usable[0].instance);
  const total = usable.reduce((a, l) => a + l.weight, 0);
  const current = usable.map(() => 0);
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    let best = 0;
    for (let j = 0; j < usable.length; j++) {
      current[j] += usable[j].weight;
      if (current[j] > current[best]) best = j;
    }
    current[best] -= total;
    out.push(usable[best].instance);
  }
  return out;
}

/** قفز عشوائي منتظم الاحتمال داخل المجموعة (بمولّد قابل للبذر للاختبار) */
export function assignRandom(count: number, lines: RotationLine[], rng: () => number): string[] {
  if (lines.length === 0) return [];
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const idx = Math.min(lines.length - 1, Math.floor(rng() * lines.length));
    out.push(lines[idx].instance);
  }
  return out;
}

/** واجهة موحدة: توزيع count مستلماً على الخطوط بالاستراتيجية المطلوبة */
export function assignLines(
  count: number,
  lines: RotationLine[],
  strategy: RotationStrategy,
  rng: () => number = Math.random
): string[] {
  if (count <= 0 || lines.length === 0) return [];
  switch (strategy) {
    case 'health_weighted':
      return assignHealthWeighted(count, lines);
    case 'random':
      return assignRandom(count, lines, rng);
    case 'round_robin':
    default:
      return assignRoundRobin(count, lines);
  }
}

/** عدّ التوزيع الفعلي لكل خط (للعرض والتحقق) */
export function distributionOf(assignments: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const a of assignments) out[a] = (out[a] || 0) + 1;
  return out;
}
