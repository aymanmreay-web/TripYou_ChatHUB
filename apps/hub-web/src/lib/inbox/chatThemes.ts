/**
 * سمات المحادثة (مطابقة واتساب — بند 3): مظهر محلي للمنصة لكل محادثة،
 * يُخزَّن بخادم لكل chat_jid (hub.conversation_appearance) ويُطبَّق على
 * منطقة الخيط فقط (خلفية + لون فقاعاتنا الصادرة). لا علاقة له بواتساب
 * نفسه ولا يخرج أي شيء للعميل.
 */

export interface ChatThemeDef {
  key: string;
  label: string;
  /** خلفية منطقة الرسائل (CSS background) */
  threadBg: string;
  /** لون فقاعة الرسائل الصادرة */
  bubbleOut: string;
  /** لون نص الفقاعة الصادرة */
  bubbleOutText: string;
  /** لون معاينة للعينات في المنتقي */
  swatch: string;
}

export const CHAT_THEMES: ChatThemeDef[] = [
  {
    key: 'default', label: 'الافتراضية',
    threadBg: '', bubbleOut: '', bubbleOutText: '', swatch: '#7c3aed',
  },
  {
    key: 'sand', label: 'رملية',
    threadBg: 'linear-gradient(180deg,#f5ecd7,#efe3c8)', bubbleOut: '#d9b96a', bubbleOutText: '#3d2f10', swatch: '#d9b96a',
  },
  {
    key: 'sky', label: 'سماوية',
    threadBg: 'linear-gradient(180deg,#dceefb,#c8e2f7)', bubbleOut: '#7db8e8', bubbleOutText: '#0d2c47', swatch: '#7db8e8',
  },
  {
    key: 'rose', label: 'وردية',
    threadBg: 'linear-gradient(180deg,#fbe7ef,#f7d3e2)', bubbleOut: '#eda4c3', bubbleOutText: '#57152f', swatch: '#eda4c3',
  },
  {
    key: 'mint', label: 'نعناعية',
    threadBg: 'linear-gradient(180deg,#e2f5e9,#cdf0da)', bubbleOut: '#8fd6a8', bubbleOutText: '#0f3d22', swatch: '#8fd6a8',
  },
  {
    key: 'night', label: 'ليلية',
    threadBg: 'linear-gradient(180deg,#1d2433,#141a26)', bubbleOut: '#2f6f4f', bubbleOutText: '#eafff3', swatch: '#2f6f4f',
  },
  {
    key: 'grape', label: 'عنبية',
    threadBg: 'linear-gradient(180deg,#efe7fb,#e0d0f7)', bubbleOut: '#a678f0', bubbleOutText: '#ffffff', swatch: '#a678f0',
  },
];

export const DEFAULT_CHAT_THEME_KEY = 'default';

export function chatThemeByKey(key: string | null | undefined): ChatThemeDef {
  return CHAT_THEMES.find((t) => t.key === key) || CHAT_THEMES[0];
}

export function isChatThemeKey(key: unknown): key is string {
  return typeof key === 'string' && CHAT_THEMES.some((t) => t.key === key);
}

/**
 * نمط CSS لمنطقة الخيط: يعيد تعريف متغيرَي فقاعات الصادر القائمين
 * (--bubble-user-bg / --bubble-user-text) على حاوية الخيط فقط، ويضع
 * خلفية المنطقة. الافتراضية ترجع كائناً فارغاً (لا لمس للمظهر الحالي).
 */
export function chatThemeStyle(key: string | null | undefined): Record<string, string> {
  const t = chatThemeByKey(key);
  if (t.key === DEFAULT_CHAT_THEME_KEY) return {};
  const style: Record<string, string> = {};
  if (t.bubbleOut) style['--bubble-user-bg'] = t.bubbleOut;
  if (t.bubbleOutText) style['--bubble-user-text'] = t.bubbleOutText;
  if (t.threadBg) style.background = t.threadBg;
  return style;
}
