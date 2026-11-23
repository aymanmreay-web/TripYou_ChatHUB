'use client';

import { useEffect } from 'react';
import {
  applyInboxAppearance,
  normalizeInboxAppearance,
} from '../../lib/settings/inboxAppearance';

/**
 * محمّل تخصيصات شاشة المحادثات (WP-IA-1): عند بدء التطبيق يجلب القيم
 * المحفوظة في hub.app_settings وينشرها رموزاً وسمات على <html>، فتقرأها
 * أي شاشة مبنية على رموز WP1 (--list-w/--info-w/--fs-list/--fs-msg)
 * وسمات الإظهار. عند أي فشل تبقى افتراضيات globals.css — لا كسر أبداً.
 */
export function InboxAppearanceLoader() {
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch('/api/settings/inbox-appearance');
        if (!res.ok) return;
        const json = await res.json();
        if (alive) applyInboxAppearance(normalizeInboxAppearance(json.data));
      } catch {
        /* تبقى الافتراضيات */
      }
    })();
    return () => {
      alive = false;
    };
  }, []);
  return null;
}
