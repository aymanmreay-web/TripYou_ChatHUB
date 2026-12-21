'use client';

/**
 * سياق هيكل الجوال (PWA-1): جسر صغير بين شريط التبويبات (في AppShell)
 * وسطح المحادثات (في صفحة الصندوق):
 *  - inConversation: محادثة مفتوحة الآن → الشريط يختفي ويحلّ المؤلّف
 *    محله (FOUNDATIONS §3)، ويعود عند الرجوع.
 *  - chatsUnreadTotal: مجموع غير المقروء من نفس مصدر قائمة المحادثات
 *    (useConversationList عبر خط بيانات الجوال) — تنشره القائمة عند
 *    تركيبها، والشريط يعرضه شارةً صغيرة بلون التمييز.
 */
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';

export interface MobileShellContextValue {
  inConversation: boolean;
  setInConversation: (v: boolean) => void;
  /** شريط إجراءات جماعي ظاهر (وضع التحديد) — يحل محل شريط التبويبات */
  bulkBarActive: boolean;
  setBulkBarActive: (v: boolean) => void;
  chatsUnreadTotal: number;
  setChatsUnreadTotal: (n: number) => void;
}

const FALLBACK: MobileShellContextValue = {
  inConversation: false,
  setInConversation: () => {},
  bulkBarActive: false,
  setBulkBarActive: () => {},
  chatsUnreadTotal: 0,
  setChatsUnreadTotal: () => {},
};

const MobileShellContext = createContext<MobileShellContextValue>(FALLBACK);

export function MobileShellProvider({ children }: { children: React.ReactNode }) {
  // WP12 (§WP12: ‏visualViewport للوحة المفاتيح): ننشر ارتفاع نافذة
  // العرض المرئية في المتغير --vvh على <html> ما دام الهيكل مركّباً؛
  // جذر صندوق الجوال (MobileInbox) يستهلكه ارتفاعاً لطبقته الثابتة،
  // فحين تفتح لوحة المفاتيح (وينكمش visualViewport خصوصاً على iOS
  // حيث لا ينكمش 100dvh) يتقلّص الهيكل معها ويبقى المؤلّف فوق اللوحة
  // بدل أن يُدفن تحتها. عند غياب اللوحة يساوي الارتفاعُ ارتفاعَ
  // الشاشة نفسه فلا يتغير أي رسم.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const rootEl = document.documentElement;
    const sync = () => rootEl.style.setProperty('--vvh', `${vv.height}px`);
    sync();
    vv.addEventListener('resize', sync);
    vv.addEventListener('scroll', sync);
    return () => {
      vv.removeEventListener('resize', sync);
      vv.removeEventListener('scroll', sync);
      rootEl.style.removeProperty('--vvh');
    };
  }, []);

  const [inConversation, setInConversation] = useState(false);
  const [bulkBarActive, setBulkBarActive] = useState(false);
  const [chatsUnreadTotal, setChatsUnreadTotal] = useState(0);

  // عقد الشريط السفلي: نشر حالة ظهور الشريط سمةً على <html> فيستهلكها
  // رمز --bottom-inset في globals.css — كل التراكبات السفلية وحاويات
  // التمرير تُحدّ فوق الشريط من مصدر واحد، بلا إصلاحات موضعية.
  const tabBarHidden = inConversation || bulkBarActive;
  useEffect(() => {
    const rootEl = document.documentElement;
    rootEl.dataset.tabbar = tabBarHidden ? 'hidden' : 'visible';
    return () => {
      delete rootEl.dataset.tabbar;
    };
  }, [tabBarHidden]);
  const value = useMemo(
    () => ({
      inConversation, setInConversation,
      bulkBarActive, setBulkBarActive,
      chatsUnreadTotal, setChatsUnreadTotal,
    }),
    [inConversation, bulkBarActive, chatsUnreadTotal]
  );
  return <MobileShellContext.Provider value={value}>{children}</MobileShellContext.Provider>;
}

export function useMobileShell(): MobileShellContextValue {
  return useContext(MobileShellContext);
}
