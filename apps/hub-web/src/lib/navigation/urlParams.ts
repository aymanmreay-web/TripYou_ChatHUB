'use client';

/**
 * متجر باراميترات عنوان الصفحة (?section= / ?tab= / ?inbox=) — إعادة هيكلة
 * إدارة الصناديق (المرحلة 2): الشريط الجانبي المتحول وقسم الصناديق في مركز
 * الإعدادات يتواصلان عبر عنوان الصفحة نفسه دون إعادة تحميل.
 *
 * لماذا لا useSearchParams من next/navigation؟ صفحة الإعدادات تُبدّل الأقسام
 * بـ window.history.replaceState مباشرة (changeSection)، وهذا المتجر يلتقط
 * كل كتابات history (pushState/replaceState) وpopstate فيُبقي المشتركين
 * متزامنين مع العنوان مهما كان مصدر التبديل (رابط Next أو كتابة يدوية).
 */
import { useSyncExternalStore } from 'react';

const subscribers = new Set<() => void>();
let installed = false;

function notifySubscribers() {
  subscribers.forEach((fn) => fn());
}

function ensureInstalled() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  const origPush = window.history.pushState.bind(window.history);
  const origReplace = window.history.replaceState.bind(window.history);
  window.history.pushState = ((...args: Parameters<History['pushState']>) => {
    const r = origPush(...args);
    notifySubscribers();
    return r;
  }) as History['pushState'];
  window.history.replaceState = ((...args: Parameters<History['replaceState']>) => {
    const r = origReplace(...args);
    notifySubscribers();
    return r;
  }) as History['replaceState'];
  window.addEventListener('popstate', notifySubscribers);
}

function subscribe(cb: () => void): () => void {
  ensureInstalled();
  subscribers.add(cb);
  return () => {
    subscribers.delete(cb);
  };
}

function readParam(name: string): string | null {
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get(name);
}

/** قيمة باراميتر من عنوان الصفحة — تتحدث مباشرة مع أي تبديل للعنوان. */
export function useUrlParam(name: string): string | null {
  return useSyncExternalStore(
    subscribe,
    () => readParam(name),
    () => null
  );
}

/** كتابة باراميترات في العنوان (replaceState) دون إعادة تحميل أو تمرير. */
export function setUrlParams(updates: Record<string, string | null | undefined>): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(updates)) {
    if (value === null || value === undefined || value === '') url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  window.history.replaceState(null, '', url.toString());
}
