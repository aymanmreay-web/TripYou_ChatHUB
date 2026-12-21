import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../../lib/pg';
import { requirePermission } from '../../../../lib/serverAuth';
import {
  digitsOnly,
  formatE164,
  isAltIdDigits,
  isLidJid,
  phoneDigitsFromJid,
  phoneVariants,
} from '../../../../lib/contacts/phoneMatch';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

interface ContactRow {
  id: string;
  display_name: string;
  entity_type: string;
  primary_phone_e164: string | null;
  primary_phone: string | null;
  avatar_url: string | null;
  company: string | null;
  city: string | null;
  district: string | null;
  email: string | null;
  notes: string | null;
  is_favorite: boolean | null;
  wa_jid: string | null;
}

const CONTACT_COLS = `id, display_name, entity_type, primary_phone_e164, primary_phone,
  avatar_url, company, city, district, email, notes, is_favorite, wa_jid`;

/**
 * فحص تسجيل جهة اتصال عبر معرّف واتساب (jid) أو رقم الهاتف.
 * GET /api/contacts/check?jid=<chat_jid> [&phone=]
 * → { saved, contact, resolved_phone, via }
 *
 * WP7 — إصلاح G26 (حالة «محفوظة» للمعرّفات المشفّرة @lid):
 * المحادثة الفردية قد تأتي بمعرّف `XXXX@lid` لا يحمل رقماً، والجهة
 * محفوظة برقمها الحقيقي — فكانت المطابقة الحرفية تقول «غير محفوظة»
 * كذباً (الحالة الأولى: رقم المالك السوري 963962128616 في محادثة
 * بمعرّف مشفّر، وهو عضو في مجموعة test5). سلسلة الحلّ الآن:
 * 1) حلّ الـ @lid إلى رقم من بيانات الأعضاء (hub.whatsapp_group_members:
 *    participant_jid المشفّر ↔ phone_number)، وإلا من sender_jid
 *    لرسائل المحادثة الواردة (participantAlt المخزّن)، وإلا من صفّ جهة
 *    محفوظ بالمعرّف نفسه ويحمل رقماً. ورقم مخزّن يساوي أرقام المعرّف
 *    المشفّر نفسه (حفظ قديم مزيّف) يُحجَب عن الردّ دائماً.
 * 2) مطابقة هاتفية متعددة الصيغ (دولية/محلية: 09… ↔ +963…،
 *    05… ↔ +966…) عبر lib/contacts/phoneMatch على primary_phone_e164
 *    وprimary_phone وجزء الرقم من wa_jid.
 * 3) عند تعدّد الصفوف (صفّ مشفّر + صفّ هاتف للشخص نفسه) تُفضَّل
 *    الهوية الحاملة لرقم حقيقي — هي الأغنى للعرض والبطاقة.
 * الردّ متوافق خلفياً: saved + contact.id/display_name/entity_type
 * كما كان، والحقول الإضافية توسعة.
 */
export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'contacts.view');
  if (auth instanceof NextResponse) return auth;
  try {
    const { searchParams } = new URL(req.url);
    const jid = (searchParams.get('jid') || '').trim();
    const phone = (searchParams.get('phone') || '').trim();

    if (!jid && !phone) {
      return NextResponse.json({ saved: false, contact: null, resolved_phone: null, via: null });
    }

    const lid = isLidJid(jid);
    // إن كان «الرقم» المُمرَّر هو المعرّف المشفّر نفسه فأرقامه ليست رقماً
    const passedDigits = lid && digitsOnly(phone) === digitsOnly(jid) ? '' : digitsOnly(phone);

    let resolvedPhone: string | null = null;
    let via: string | null = null;

    // 1) حلّ @lid إلى رقم حقيقي
    if (lid) {
      const member = await q<{ phone_number: string }>(
        `select phone_number from hub.whatsapp_group_members
          where participant_jid = $1 and phone_number is not null
          limit 1`,
        [jid]
      ).catch(() => [] as { phone_number: string }[]);
      if (member[0]?.phone_number) {
        resolvedPhone = member[0].phone_number;
        via = 'lid_members';
      }
      if (!resolvedPhone) {
        // 1ب) رسائل المحادثة نفسها: storeMessage خزّن sender_jid من
        // participantAlt — للرسائل الواردة في محادثة @lid هو المعرّف
        // الحقيقي @s.whatsapp.net للطرف الآخر (إصلاح 2026-12-01:
        // جهات بلا مجموعة مشتركة كانت تبقى بلا رقم رغم أن رسائلها
        // تحمل الرقم الحقيقي).
        const msg = await q<{ sender_jid: string }>(
          `select sender_jid from hub.messages
            where chat_jid = $1 and direction = 'in'
              and sender_jid like '%@s.whatsapp.net'
            order by created_at desc
            limit 1`,
          [jid]
        ).catch(() => [] as { sender_jid: string }[]);
        if (msg[0]?.sender_jid) {
          resolvedPhone = msg[0].sender_jid;
          via = 'lid_messages';
        }
      }
      if (!resolvedPhone) {
        const own = await q<{ primary_phone_e164: string }>(
          `select primary_phone_e164 from hub.contacts
            where wa_jid = $1 and primary_phone_e164 is not null
            limit 1`,
          [jid]
        ).catch(() => [] as { primary_phone_e164: string }[]);
        if (own[0]?.primary_phone_e164) {
          resolvedPhone = own[0].primary_phone_e164;
          via = 'lid_contact';
        }
      }
    }

    // صيغ المطابقة المكافئة لكل الأرقام المرشّحة
    const variantSet = new Set<string>();
    for (const v of phoneVariants(resolvedPhone)) variantSet.add(v);
    for (const v of phoneVariants(passedDigits)) variantSet.add(v);
    for (const v of phoneVariants(phoneDigitsFromJid(jid))) variantSet.add(v);
    const variants = Array.from(variantSet);

    // 2) المرشّحون: بالمعرّف الحرفي (سلوك أصلي محفوظ) + بالمطابقة الهاتفية
    const byJid: ContactRow[] = jid
      ? await q<ContactRow>(
          `select ${CONTACT_COLS} from hub.contacts
            where wa_jid = $1
               or (entity_type = 'group' and (primary_phone_e164 = $1 or replace(replace(primary_phone_e164, '+', ''), '@g.us', '') = split_part($1, '@', 1)))
            limit 5`,
          [jid]
        ).catch(() => [] as ContactRow[])
      : [];

    let byPhone: ContactRow[] = [];
    if (variants.length > 0) {
      byPhone = await q<ContactRow>(
        `select ${CONTACT_COLS} from hub.contacts
          where regexp_replace(coalesce(primary_phone_e164, ''), '[^0-9]', '', 'g') = any($1::text[])
             or regexp_replace(coalesce(primary_phone, ''), '[^0-9]', '', 'g') = any($1::text[])
             or (wa_jid like '%@s.whatsapp.net' and split_part(wa_jid, '@', 1) = any($1::text[]))
          limit 5`,
        [variants]
      ).catch(() => [] as ContactRow[]);
    }

    // 3) الترتيب: حامل الرقم الحقيقي أولاً، ثم مطابقة المعرّف
    const seen = new Map<string, ContactRow>();
    for (const r of [...byPhone, ...byJid]) if (!seen.has(r.id)) seen.set(r.id, r);
    const candidates = Array.from(seen.values());
    candidates.sort(
      (a, b) => Number(!!b.primary_phone_e164) - Number(!!a.primary_phone_e164)
    );
    const contact = candidates[0] || null;

    if (contact && !via) {
      via = byJid.some((r) => r.id === contact.id && r.wa_jid === jid)
        ? 'jid'
        : byPhone.some((r) => r.id === contact.id)
          ? 'phone'
          : 'jid';
    }
    // حارس الرقم المزيّف (2026-12-01): صفّ حُفظ قبل الإصلاح قد يحمل
    // أرقام المعرّف المشفّر نفسه في حقل الهاتف — لا تُعرَض ولا تُحلّ
    // كرقم أبداً (الحجب في الردّ فقط؛ البيانات المخزّنة لا تُمسّ).
    if (contact && isAltIdDigits(contact.primary_phone_e164, jid)) {
      contact.primary_phone_e164 = null;
      if (isAltIdDigits(contact.primary_phone, jid)) contact.primary_phone = null;
    }
    if (!resolvedPhone && contact?.primary_phone_e164) {
      resolvedPhone = contact.primary_phone_e164;
    }

    return NextResponse.json({
      saved: !!contact,
      contact,
      resolved_phone: formatE164(resolvedPhone),
      via,
    });
  } catch (err: any) {
    console.error('[contacts/check GET]', err?.message);
    return NextResponse.json({ saved: false, contact: null, resolved_phone: null, via: null });
  }
}
