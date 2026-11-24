/**
 * اختبارات WP7 — G26: فحص «محفوظة» للمعرّفات المشفّرة @lid + مطابقة
 * الأرقام متعددة الصيغ (دولية/محلية) في /api/contacts/check.
 *
 * الحالة الأولى حرفية من البيانات الحية (2026-11-24): محادثة المالك
 * بمعرّف مشفّر 104978077237376@lid — وهو عضو في مجموعة test5
 * (120363428819372052@g.us) حيث يقترن معرّفه برقمه 963962128616 —
 * وله صفّا جهة: صفّ بالمعرّف المشفّر بلا رقم، وصفّ برقمه الحقيقي.
 * قبل الإصلاح كان الفحص يقول «غير محفوظة» لأمثال هذه الحالة أو
 * يلتقط الصفّ الفقير؛ بعده: محفوظة، والهوية الغنية بالرقم تُختار،
 * والرقم المحلول يُعاد للوحة.
 *
 * التشغيل من جذر المستودع: node tests/contacts/run.mjs
 */
import { NextRequest } from 'next/server';
import * as checkRoute from '../../apps/hub-web/src/app/api/contacts/check/route';
import {
  digitsOnly,
  formatE164,
  isLidJid,
  phoneDigitsFromJid,
  phoneVariants,
  phonesMatch,
} from '../../apps/hub-web/src/lib/contacts/phoneMatch';

/* ───────────────────────── أدوات ───────────────────────── */
let passed = 0;
let failed = 0;
function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) passed++;
  else { failed++; console.error(`✗ ${label}\n  expected: ${e}\n  actual:   ${a}`); }
}
function ok(cond: boolean, label: string) { eq(cond, true, label); }

const DB = () => (globalThis as any).__DB;
function reset(contacts: any[], members: any[] = []) {
  (globalThis as any).__DB = { contacts, members };
}
async function check(query: string) {
  const res: any = await (checkRoute as any).GET(
    new NextRequest(`http://localhost/api/contacts/check?${query}`)
  );
  return res.data ?? (await res.json());
}

/* معرّفات الحالة الحية */
const OWNER_LID = '104978077237376@lid';
const OWNER_PHONE_ROW_ID = '8604af89-6148-495b-b7aa-27e06e49db1b';
const OWNER_LID_ROW_ID = '7cffd462-19fe-457c-b6ef-237ee0095e68';
const ownerPhoneRow = {
  id: OWNER_PHONE_ROW_ID,
  display_name: 'Ayman Mreay م.أيمن مريعي',
  entity_type: 'person',
  primary_phone_e164: '+963962128616',
  primary_phone: null,
  avatar_url: null,
  company: null, city: null, district: null, email: null, notes: null,
  is_favorite: false,
  wa_jid: '963962128616@s.whatsapp.net',
};
const ownerLidRow = {
  id: OWNER_LID_ROW_ID,
  display_name: 'Ayman Mreay م.أيمن مريعي',
  entity_type: 'person',
  primary_phone_e164: null,
  primary_phone: null,
  avatar_url: null,
  company: null, city: null, district: null, email: null, notes: null,
  is_favorite: false,
  wa_jid: OWNER_LID,
};
const ownerMember = { participant_jid: OWNER_LID, phone_number: '963962128616' };

async function main() {
  /* ─── دوال المطابقة النقية ─── */
  eq(digitsOnly('+963 962 128 616'), '963962128616', 'أرقام: تجريد الرموز');
  ok(isLidJid(OWNER_LID), 'معرّف: @lid يُكتشف');
  ok(!isLidJid('963962128616@s.whatsapp.net'), 'معرّف: الرقمي ليس @lid');
  eq(phoneDigitsFromJid(OWNER_LID), '', 'معرّف مشفّر: أرقامه ليست رقم هاتف');
  eq(phoneDigitsFromJid('966551234567@s.whatsapp.net'), '966551234567', 'معرّف رقمي: الرقم منه');
  eq(phoneDigitsFromJid('120363428819372052@g.us'), '', 'معرّف مجموعة: لا رقم');
  ok(phonesMatch('0962128616', '+963962128616'), 'مطابقة: محلي سوري 09 ↔ دولي +963');
  ok(phonesMatch('+963962128616', '0962128616'), 'مطابقة: دولي +963 ↔ محلي 09 (عكساً)');
  ok(phonesMatch('0551234567', '+966551234567'), 'مطابقة: محلي سعودي 05 ↔ دولي +966');
  ok(phonesMatch('00963962128616', '963962128616'), 'مطابقة: بادئة 00 تُجرَّد');
  ok(!phonesMatch('0962128616', '+963955000000'), 'مطابقة: أرقام مختلفة لا تتطابق');
  ok(!phonesMatch('', '+963962128616'), 'مطابقة: الفارغ لا يطابق');
  eq(formatE164('963962128616'), '+963962128616', 'تنسيق E.164');
  eq(formatE164('+963962128616'), '+963962128616', 'تنسيق E.164: idempotent');
  eq(formatE164(''), null, 'تنسيق E.164: الفارغ null');
  ok(phoneVariants('0962128616').includes('963962128616'), 'صيغ: المحلي يولّد الدولي');

  /* ─── الحالة الأولى: المالك في test5 (صفّان + عضوية) ─── */
  reset([ownerLidRow, ownerPhoneRow], [ownerMember]);
  let r = await check(`jid=${encodeURIComponent(OWNER_LID)}&phone=${encodeURIComponent(OWNER_LID)}`);
  eq(r.saved, true, 'test5: محفوظة رغم المعرّف المشفّر');
  eq(r.contact?.id, OWNER_PHONE_ROW_ID, 'test5: تُختار الهوية الحاملة للرقم لا صفّ المعرّف الفقير');
  eq(r.resolved_phone, '+963962128616', 'test5: الرقم محلول من بيانات الأعضاء');
  eq(r.via, 'lid_members', 'test5: مصدر الحلّ = الأعضاء');

  /* ─── صفّ الهاتف وحده + عضوية ─── */
  reset([ownerPhoneRow], [ownerMember]);
  r = await check(`jid=${encodeURIComponent(OWNER_LID)}&phone=${encodeURIComponent(OWNER_LID)}`);
  eq(r.saved, true, 'عضوية فقط: محفوظة عبر الرقم المحلول');
  eq(r.contact?.id, OWNER_PHONE_ROW_ID, 'عضوية فقط: نفس الهوية');

  /* ─── صفّ المعرّف وحده (لا أعضاء، لا رقم) ─── */
  reset([ownerLidRow], []);
  r = await check(`jid=${encodeURIComponent(OWNER_LID)}&phone=${encodeURIComponent(OWNER_LID)}`);
  eq(r.saved, true, 'صفّ المعرّف وحده: محفوظة بالمعرّف الحرفي');
  eq(r.contact?.id, OWNER_LID_ROW_ID, 'صفّ المعرّف وحده: هو الهوية');
  eq(r.resolved_phone, null, 'صفّ المعرّف وحده: لا رقم مختلق');

  /* ─── معرّف مشفّر بلا أي أثر ─── */
  reset([], []);
  r = await check(`jid=${encodeURIComponent('143611492589684@lid')}&phone=${encodeURIComponent('143611492589684@lid')}`);
  eq(r.saved, false, 'مشفّر مجهول: غير محفوظة بصدق');
  eq(r.resolved_phone, null, 'مشفّر مجهول: لا حلّ');

  /* ─── رقم محفوظ على صفّ المعرّف نفسه (بلا أعضاء) ─── */
  reset([{ ...ownerLidRow, primary_phone_e164: '+963962128616' }], []);
  r = await check(`jid=${encodeURIComponent(OWNER_LID)}&phone=${encodeURIComponent(OWNER_LID)}`);
  eq(r.saved, true, 'رقم على صفّ المعرّف: محفوظة');
  eq(r.resolved_phone, '+963962128616', 'رقم على صفّ المعرّف: يُحلّ منه');
  eq(r.via, 'lid_contact', 'رقم على صفّ المعرّف: مصدر الحلّ = الصفّ');

  /* ─── مطابقة الصيغ عبر المسار: محفوظ محلياً، سؤال دولي (والعكس) ─── */
  const localStored = {
    ...ownerPhoneRow,
    id: 'local-row',
    primary_phone_e164: null,
    primary_phone: '0962128616',
    wa_jid: null,
  };
  reset([localStored], []);
  r = await check(`jid=${encodeURIComponent('963962128616@s.whatsapp.net')}&phone=${encodeURIComponent('+963962128616')}`);
  eq(r.saved, true, 'صيغ: محفوظ بالمحلي 09 يُوجد بالدولي +963');
  eq(r.contact?.id, 'local-row', 'صيغ: الهوية المحلية تُختار');
  r = await check(`phone=${encodeURIComponent('0962128616')}`);
  eq(r.saved, true, 'صيغ: سؤال بالمحلي يجد المحفوظ بالمحلي');

  const intlStored = { ...ownerPhoneRow, id: 'intl-row', wa_jid: null };
  reset([intlStored], []);
  r = await check(`phone=${encodeURIComponent('0962128616')}`);
  eq(r.saved, true, 'صيغ: محفوظ بالدولي يُوجد بالسؤال المحلي');

  const saudi = {
    ...ownerPhoneRow,
    id: 'saudi-row',
    display_name: 'سارة العمري',
    primary_phone_e164: '+966551234567',
    wa_jid: '966551234567@s.whatsapp.net',
  };
  reset([saudi], []);
  r = await check(`phone=${encodeURIComponent('0551234567')}`);
  eq(r.saved, true, 'صيغ: سعودي 05 ↔ +966 عبر المسار');

  /* ─── انحدارات: السلوك الأصلي محفوظ ─── */
  reset([saudi], []);
  r = await check(`jid=${encodeURIComponent('966551234567@s.whatsapp.net')}&phone=${encodeURIComponent('+966551234567')}`);
  eq(r.saved, true, 'انحدار: معرّف رقمي حرفي ما زال يعمل');
  eq(r.via, 'jid', 'انحدار: مصدر المطابقة الحرفية jid');

  const groupRow = {
    ...ownerPhoneRow,
    id: 'group-row',
    entity_type: 'group',
    display_name: 'test5',
    primary_phone_e164: '120363428819372052@g.us',
    wa_jid: null,
  };
  reset([groupRow], []);
  r = await check(`jid=${encodeURIComponent('120363428819372052@g.us')}`);
  eq(r.saved, true, 'انحدار: مجموعة قديمة برقمها داخل primary_phone_e164');

  reset([ownerPhoneRow], []);
  r = await check('');
  eq(r.saved, false, 'انحدار: بلا معلمات = غير محفوظة');
  eq(r.contact, null, 'انحدار: بلا معلمات = لا جهة');
}

main()
  .catch((e) => { failed++; console.error('✗ استثناء:', e); })
  .finally(() => {
    console.log(`\nCONTACTS (WP7): ${passed} passed, ${failed} failed`);
    if (failed > 0) process.exitCode = 1;
  });
