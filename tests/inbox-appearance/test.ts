/**
 * اختبارات تخصيصات شاشة المحادثات (WP-IA-1 — إضافة المالك 2026-11-24):
 * التطبيع والقصّ، التحقق من جسم الحفظ، ثبات رحلة التخزين في
 * hub.app_settings (JSON ذهاباً وإياباً)، أسبقية القيمة المخزّنة على
 * الافتراضي حقلًا بحقل (سطح واحد نظامي — لا طبقة شخصية)، وخريطة
 * الرموز/السمات المنشورة على <html>.
 * التشغيل من جذر المستودع: node tests/inbox-appearance/run.mjs
 */
import assert from 'node:assert/strict';
import {
  DEFAULT_INBOX_APPEARANCE,
  INBOX_APPEARANCE_KEY,
  normalizeInboxAppearance,
  validateInboxAppearanceInput,
  inboxAppearanceVars,
  inboxAppearanceDataset,
} from '../../apps/hub-web/src/lib/settings/inboxAppearance';

let passed = 0;
function check(name: string, fn: () => void) {
  try {
    fn();
    passed++;
  } catch (e: any) {
    console.error(`✗ ${name}: ${e.message}`);
    process.exitCode = 1;
  }
}

check('storage key is the app_settings key', () => {
  assert.equal(INBOX_APPEARANCE_KEY, 'inbox_appearance');
});

check('defaults equal the plan §3-ج tokens (14 / 13.5 / 360 / 320, all toggles on)', () => {
  assert.deepEqual(DEFAULT_INBOX_APPEARANCE, {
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
  });
});

check('normalize(null / garbage) → defaults', () => {
  assert.deepEqual(normalizeInboxAppearance(null), DEFAULT_INBOX_APPEARANCE);
  assert.deepEqual(normalizeInboxAppearance('x'), DEFAULT_INBOX_APPEARANCE);
  assert.deepEqual(normalizeInboxAppearance(42), DEFAULT_INBOX_APPEARANCE);
});

check('stored value wins over default per-field; missing fields fall back', () => {
  const v = normalizeInboxAppearance({ listWidth: 400, showSla: false });
  assert.equal(v.listWidth, 400);
  assert.equal(v.showSla, false);
  assert.equal(v.msgFontSize, DEFAULT_INBOX_APPEARANCE.msgFontSize);
  assert.equal(v.infoWidth, DEFAULT_INBOX_APPEARANCE.infoWidth);
  assert.equal(v.showInfoPanel, true);
});

check('numbers are clamped to their ranges and rounded (fonts to 0.5, widths to int)', () => {
  const v = normalizeInboxAppearance({ msgFontSize: 99, listFontSize: 1, listWidth: 100.6, infoWidth: 999 });
  assert.equal(v.msgFontSize, 18);
  assert.equal(v.listFontSize, 12);
  assert.equal(v.listWidth, 300);
  assert.equal(v.infoWidth, 400);
  assert.equal(normalizeInboxAppearance({ listFontSize: 13.7 }).listFontSize, 13.5);
  assert.equal(normalizeInboxAppearance({ msgFontSize: 12.2 }).msgFontSize, 12);
});

check('enums are whitelisted; unknown values fall back to defaults', () => {
  assert.equal(normalizeInboxAppearance({ avatarShape: 'circle' }).avatarShape, 'circle');
  assert.equal(normalizeInboxAppearance({ avatarShape: 'hexagon' }).avatarShape, 'squircle');
  assert.equal(normalizeInboxAppearance({ chatBackground: 'pattern' }).chatBackground, 'pattern');
  assert.equal(normalizeInboxAppearance({ chatBackground: 'photo' }).chatBackground, 'flat');
});

check('non-boolean toggles fall back to on; explicit false is respected', () => {
  const v = normalizeInboxAppearance({ showAvatars: 'yes', showInfoPanel: false });
  assert.equal(v.showAvatars, true);
  assert.equal(v.showInfoPanel, false);
});

check('persistence round-trip: JSON stored in app_settings comes back identical', () => {
  const cfg = normalizeInboxAppearance({
    msgFontSize: 15.5, listFontSize: 14, listWidth: 388, infoWidth: 300,
    avatarShape: 'circle', chatBackground: 'dots',
    showSla: false, showStatusChips: true, showAvatars: false, showInfoPanel: true,
    msgLineHeight: 1.7, listAvatarSize: 40, previewLines: 2,
    chatTint: 'warm', infoPanelSide: 'start', showSenderName: false, showRowTime: false,
  });
  const stored = JSON.stringify(cfg);
  assert.deepEqual(normalizeInboxAppearance(JSON.parse(stored)), cfg);
});

check('extended fields clamp/whitelist: line-height, avatar size, preview lines, tint, side', () => {
  const v = normalizeInboxAppearance({ msgLineHeight: 3, listAvatarSize: 99, previewLines: 5, chatTint: 'neon', infoPanelSide: 'left' });
  assert.equal(v.msgLineHeight, 1.9);
  assert.equal(v.listAvatarSize, 44);
  assert.equal(v.previewLines, 1);
  assert.equal(v.chatTint, 'theme');
  assert.equal(v.infoPanelSide, 'end');
  assert.equal(normalizeInboxAppearance({ msgLineHeight: 1.72 }).msgLineHeight, 1.7);
  assert.equal(validateInboxAppearanceInput({ previewLines: 3 }).ok, false);
  assert.equal(validateInboxAppearanceInput({ chatTint: 'warm' }).ok, true);
});

check('validate: rejects non-objects and wrong types with Arabic errors', () => {
  assert.equal(validateInboxAppearanceInput(null).ok, false);
  assert.equal(validateInboxAppearanceInput([1]).ok, false);
  const badNum = validateInboxAppearanceInput({ listWidth: 'wide' });
  assert.equal(badNum.ok, false);
  const badBool = validateInboxAppearanceInput({ showSla: 1 });
  assert.equal(badBool.ok, false);
  const badEnum = validateInboxAppearanceInput({ avatarShape: 'oval' });
  assert.equal(badEnum.ok, false);
});

check('validate: a valid partial body normalizes to a full settings object', () => {
  const r = validateInboxAppearanceInput({ listWidth: 372, chatBackground: 'pattern' });
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.value.listWidth, 372);
    assert.equal(r.value.chatBackground, 'pattern');
    assert.equal(r.value.msgFontSize, 14);
  }
});

check('published CSS vars map exactly to the WP1 tokens + --fs-msg', () => {
  assert.deepEqual(inboxAppearanceVars(DEFAULT_INBOX_APPEARANCE), {
    '--fs-msg': '14px',
    '--fs-list': '13.5px',
    '--list-w': '360px',
    '--info-w': '320px',
    '--msg-lh': '1.55',
    '--avatar-list': '36px',
  });
  assert.deepEqual(inboxAppearanceVars(normalizeInboxAppearance({ listWidth: 400, msgFontSize: 16 })), {
    '--fs-msg': '16px',
    '--fs-list': '13.5px',
    '--list-w': '400px',
    '--info-w': '320px',
    '--msg-lh': '1.55',
    '--avatar-list': '36px',
  });
});

check('published dataset reflects shape, background and the four toggles', () => {
  assert.deepEqual(inboxAppearanceDataset(DEFAULT_INBOX_APPEARANCE), {
    avatarShape: 'squircle',
    chatBg: 'flat',
    showSla: '1',
    showStatusChips: '1',
    showAvatars: '1',
    showInfoPanel: '1',
    previewLines: '1',
    chatTint: 'theme',
    infoSide: 'end',
    showSenderName: '1',
    showRowTime: '1',
  });
  const off = inboxAppearanceDataset(normalizeInboxAppearance({ showSla: false, showInfoPanel: false, avatarShape: 'circle', chatBackground: 'dots', previewLines: 2, chatTint: 'cool', infoPanelSide: 'start', showRowTime: false }));
  assert.equal(off.showSla, '0');
  assert.equal(off.showInfoPanel, '0');
  assert.equal(off.avatarShape, 'circle');
  assert.equal(off.chatBg, 'dots');
  assert.equal(off.previewLines, '2');
  assert.equal(off.chatTint, 'cool');
  assert.equal(off.infoSide, 'start');
  assert.equal(off.showRowTime, '0');
});

console.log(`tests/inbox-appearance: ${passed} passed`);
if (process.exitCode) console.error('tests/inbox-appearance: FAILURES above');
