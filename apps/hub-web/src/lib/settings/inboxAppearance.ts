/**
 * تخصيصات شاشة المحادثات (WP-IA-1 — إضافة المالك 2026-11-24: كل تخصيصات
 * صفحة الرؤية التخيلية في قسم المظهر الحقيقي مع معاينة حية) — دوال نقية.
 *
 * التخزين: hub.app_settings بالمفتاح 'inbox_appearance' (نفس نمط التحفيز
 * في lib/settings/gamification.ts — لا SQL جديد). سطح واحد نظامي يديره
 * قسم «المظهر والثيمات» في مركز الإعدادات (صلاحية settings.manage على
 * الخادم)، ولا طبقة شخصية منفصلة — البساطة مقصودة.
 *
 * آلية التفعيل: applyInboxAppearance ينشر القيم رموزاً على <html>
 * (--list-w / --info-w / --fs-list موجودة منذ WP1، و--fs-msg تُنشَر هنا)
 * وسمات data-* لمفاتيح الإظهار وشكل الصورة وخلفية المحادثة. المستهلكون
 * الحاليون للرموز يُفعَّلون فوراً؛ وما لم يُوصَل بعد في شاشة المحادثات
 * الحقيقية موثّق في تسليم WP-IA-1 بمستهلكه (WP4/WP5/WP7) — لا مفاتيح
 * ميتة تدّعي العمل: المعاينة الحية في القسم تعكس كل قيمة فوراً.
 */

export interface InboxAppearanceSettings {
  /** حجم خط الرسائل (px) — 12..18، الافتراضي 14 */
  msgFontSize: number;
  /** حجم خط قائمة المحادثات (px) — 12..16 بخطوة 0.5، الافتراضي 13.5 (--fs-list) */
  listFontSize: number;
  /** عرض قائمة المحادثات (px) — 300..440، الافتراضي 360 (--list-w) */
  listWidth: number;
  /** عرض لوحة المعلومات (px) — 260..400، الافتراضي 320 (--info-w) */
  infoWidth: number;
  /** شكل الصور الرمزية */
  avatarShape: 'circle' | 'squircle';
  /** خلفية منطقة المحادثة */
  chatBackground: 'flat' | 'dots' | 'pattern';
  /** إظهار مؤقتات SLA في القائمة */
  showSla: boolean;
  /** إظهار شارات الحالة في القائمة */
  showStatusChips: boolean;
  /** إظهار الصور الرمزية في القائمة والمحادثة */
  showAvatars: boolean;
  /** إظهار لوحة المعلومات بجانب المحادثة */
  showInfoPanel: boolean;
  /** تباعد أسطر الرسائل — 1.3..1.9، الافتراضي 1.55 (خطة §3-ج) */
  msgLineHeight: number;
  /** حجم الصورة الرمزية في القائمة (px) — 30..44، الافتراضي 36 */
  listAvatarSize: number;
  /** أسطر معاينة آخر رسالة في صف القائمة: 1 أو 2 */
  previewLines: 1 | 2;
  /** لون خلفية منطقة المحادثة */
  chatTint: 'theme' | 'warm' | 'cool';
  /** جهة لوحة المعلومات */
  infoPanelSide: 'end' | 'start';
  /** إظهار اسم المُرسل في المحادثة */
  showSenderName: boolean;
  /** إظهار وقت الصف في القائمة */
  showRowTime: boolean;
}

export const INBOX_APPEARANCE_KEY = 'inbox_appearance';

export const DEFAULT_INBOX_APPEARANCE: InboxAppearanceSettings = {
  msgFontSize: 14,
  listFontSize: 13.5,
  listWidth: 360,
  infoWidth: 320,
  avatarShape: 'squircle',
  chatBackground: 'flat',
  showSla: true,
  showStatusChips: true,
  showAvatars: true,
  showInfoPanel: true,
  msgLineHeight: 1.55,
  listAvatarSize: 36,
  previewLines: 1,
  chatTint: 'theme',
  infoPanelSide: 'end',
  showSenderName: true,
  showRowTime: true,
};

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const numOr = (v: unknown, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback;
const boolOr = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);

/** تطبيع قيمة مخزّنة/قادمة: كل حقل يُقصّ إلى نطاقه أو يعود لافتراضيه */
export function normalizeInboxAppearance(raw: unknown): InboxAppearanceSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_INBOX_APPEARANCE };
  const r = raw as Record<string, unknown>;
  return {
    msgFontSize: clamp(Math.round(numOr(r.msgFontSize, DEFAULT_INBOX_APPEARANCE.msgFontSize) * 2) / 2, 12, 18),
    listFontSize: clamp(Math.round(numOr(r.listFontSize, DEFAULT_INBOX_APPEARANCE.listFontSize) * 2) / 2, 12, 16),
    listWidth: clamp(Math.round(numOr(r.listWidth, DEFAULT_INBOX_APPEARANCE.listWidth)), 300, 440),
    infoWidth: clamp(Math.round(numOr(r.infoWidth, DEFAULT_INBOX_APPEARANCE.infoWidth)), 260, 400),
    avatarShape: r.avatarShape === 'circle' ? 'circle' : 'squircle',
    chatBackground: r.chatBackground === 'dots' || r.chatBackground === 'pattern' ? r.chatBackground : 'flat',
    showSla: boolOr(r.showSla, true),
    showStatusChips: boolOr(r.showStatusChips, true),
    showAvatars: boolOr(r.showAvatars, true),
    showInfoPanel: boolOr(r.showInfoPanel, true),
    msgLineHeight: clamp(Math.round(numOr(r.msgLineHeight, DEFAULT_INBOX_APPEARANCE.msgLineHeight) * 20) / 20, 1.3, 1.9),
    listAvatarSize: clamp(Math.round(numOr(r.listAvatarSize, DEFAULT_INBOX_APPEARANCE.listAvatarSize)), 30, 44),
    previewLines: r.previewLines === 2 ? 2 : 1,
    chatTint: r.chatTint === 'warm' || r.chatTint === 'cool' ? r.chatTint : 'theme',
    infoPanelSide: r.infoPanelSide === 'start' ? 'start' : 'end',
    showSenderName: boolOr(r.showSenderName, true),
    showRowTime: boolOr(r.showRowTime, true),
  };
}

export type InboxAppearanceInputResult =
  | { ok: true; value: InboxAppearanceSettings }
  | { ok: false; error: string };

/** تحقق جسم الحفظ: الأنواع صارمة، والقيم خارج النطاق تُقصّ بالتطبيع */
export function validateInboxAppearanceInput(body: unknown): InboxAppearanceInputResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'جسم الطلب غير صالح' };
  }
  const r = body as Record<string, unknown>;
  for (const key of ['msgFontSize', 'listFontSize', 'listWidth', 'infoWidth', 'msgLineHeight', 'listAvatarSize'] as const) {
    if (key in r && (typeof r[key] !== 'number' || !Number.isFinite(r[key] as number))) {
      return { ok: false, error: 'القيم الرقمية في تخصيصات شاشة المحادثات يجب أن تكون أرقاماً' };
    }
  }
  for (const key of ['showSla', 'showStatusChips', 'showAvatars', 'showInfoPanel', 'showSenderName', 'showRowTime'] as const) {
    if (key in r && typeof r[key] !== 'boolean') {
      return { ok: false, error: 'مفاتيح الإظهار يجب أن تكون منطقية (تشغيل/إيقاف)' };
    }
  }
  if ('avatarShape' in r && r.avatarShape !== 'circle' && r.avatarShape !== 'squircle') {
    return { ok: false, error: 'شكل الصورة الرمزية غير معروف' };
  }
  if ('chatBackground' in r && !['flat', 'dots', 'pattern'].includes(r.chatBackground as string)) {
    return { ok: false, error: 'خلفية المحادثة غير معروفة' };
  }
  if ('previewLines' in r && r.previewLines !== 1 && r.previewLines !== 2) {
    return { ok: false, error: 'أسطر المعاينة يجب أن تكون 1 أو 2' };
  }
  if ('chatTint' in r && !['theme', 'warm', 'cool'].includes(r.chatTint as string)) {
    return { ok: false, error: 'لون خلفية المحادثة غير معروف' };
  }
  if ('infoPanelSide' in r && r.infoPanelSide !== 'end' && r.infoPanelSide !== 'start') {
    return { ok: false, error: 'جهة لوحة المعلومات غير معروفة' };
  }
  return { ok: true, value: normalizeInboxAppearance(r) };
}

/** رموز CSS المنشورة على <html> — نقية لتصلح للاختبار */
export function inboxAppearanceVars(cfg: InboxAppearanceSettings): Record<string, string> {
  return {
    '--fs-msg': `${cfg.msgFontSize}px`,
    '--fs-list': `${cfg.listFontSize}px`,
    '--list-w': `${cfg.listWidth}px`,
    '--info-w': `${cfg.infoWidth}px`,
    '--msg-lh': `${cfg.msgLineHeight}`,
    '--avatar-list': `${cfg.listAvatarSize}px`,
  };
}

/** سمات data-* المنشورة على <html> — نقية لتصلح للاختبار */
export function inboxAppearanceDataset(cfg: InboxAppearanceSettings): Record<string, string> {
  return {
    avatarShape: cfg.avatarShape,
    chatBg: cfg.chatBackground,
    showSla: cfg.showSla ? '1' : '0',
    showStatusChips: cfg.showStatusChips ? '1' : '0',
    showAvatars: cfg.showAvatars ? '1' : '0',
    showInfoPanel: cfg.showInfoPanel ? '1' : '0',
    previewLines: `${cfg.previewLines}`,
    chatTint: cfg.chatTint,
    infoSide: cfg.infoPanelSide,
    showSenderName: cfg.showSenderName ? '1' : '0',
    showRowTime: cfg.showRowTime ? '1' : '0',
  };
}

/** نشر التخصيصات حياً على <html> (رموز + سمات) — تُستدعى عند بدء التطبيق وعند كل تغيير */
export function applyInboxAppearance(cfg: InboxAppearanceSettings): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const vars = inboxAppearanceVars(cfg);
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  const ds = inboxAppearanceDataset(cfg);
  for (const [k, v] of Object.entries(ds)) root.dataset[k] = v;
}
