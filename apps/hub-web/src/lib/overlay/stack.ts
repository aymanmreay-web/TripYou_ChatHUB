/**
 * منطق مكدّس التراكبات النقي (بلا DOM) — يُختبر وحدوياً ويقود
 * OverlayProvider. القواعد المثبّتة هنا من القسم 15:
 * - مستوى أولي واحد فقط: فتح Dialog/Panel جديد يستبدل الأولي المفتوح
 *   (يُبلَّغ المستدعي بمعرّف المستبدَل ليحسم أي ask() معلّق).
 * - Menu/Popover يطفو فوق الأولي ولا يستبدله، وهو دائماً في القمة.
 * - الإغلاق من القمة فقط (Escape/الخلفية يغلقان الأعلى).
 */
import type { OverlayKind } from './types';

export interface OverlayEntry {
  id: string;
  kind: OverlayKind;
}

export function isPrimary(kind: OverlayKind): boolean {
  return kind === 'dialog' || kind === 'panel';
}

export interface OpenResult {
  list: OverlayEntry[];
  /** معرّف تراكب أولي استُبدل بهذا الفتح، إن وجد. */
  replacedId: string | null;
}

export function openEntry(list: OverlayEntry[], entry: OverlayEntry): OpenResult {
  if (!isPrimary(entry.kind)) {
    return { list: [...list.filter((e) => e.id !== entry.id), entry], replacedId: null };
  }
  const replaced = list.find((e) => isPrimary(e.kind)) || null;
  const kept = list.filter((e) => !isPrimary(e.kind) && e.id !== entry.id);
  return { list: [...kept, entry], replacedId: replaced ? replaced.id : null };
}

export function closeEntry(list: OverlayEntry[], id: string): OverlayEntry[] {
  return list.filter((e) => e.id !== id);
}

/** الأعلى هو آخر Menu إن وجد، وإلا الأولي الوحيد. */
export function topEntry(list: OverlayEntry[]): OverlayEntry | null {
  return list.length ? list[list.length - 1] : null;
}

export function primaryEntry(list: OverlayEntry[]): OverlayEntry | null {
  return list.find((e) => isPrimary(e.kind)) || null;
}

export function hasPrimary(list: OverlayEntry[]): boolean {
  return primaryEntry(list) !== null;
}
