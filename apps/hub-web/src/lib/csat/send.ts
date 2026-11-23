/**
 * إرسال نماذج الرضا عبر Evolution API (CSAT-1) — مسار إرسال جديد فوق
 * طبقة Evolution الموحّدة (lib/evolution)، لا يلمس منطق الإرسال القائم
 * ولا بنية hub.messages: كل رسالة صادرة تُخزَّن بعد نجاحها عبر
 * storeOutboundStaffMessage القائمة نفسها (isAuto=true).
 *
 * قوالب الأزرار ⇒ /message/sendButtons، وقوالب القوائم ⇒ /message/sendList.
 * معرّفات الأزرار/الصفوف مشفّرة بالحالة (responseMatch) لا بالتسمية.
 */
import { evoFetch } from '../evolution';
import { storeOutboundStaffMessage } from '../webhookHandlers/storeMessage';
import type { ResolvedCsatTemplate } from './templates';
import { ratingReplyId, reasonReplyId } from './responseMatch';

/** إرسال النموذج المفعّل إلى محادثة — يعيد معرّف رسالة واتساب */
export async function sendCsatForm(
  instance: string,
  chatJid: string,
  tpl: ResolvedCsatTemplate
): Promise<string | null> {
  let waId: string | null = null;
  if (tpl.kind === 'list') {
    const data: any = await evoFetch(`/message/sendList/${encodeURIComponent(instance)}`, {
      method: 'POST',
      body: {
        number: chatJid,
        title: tpl.title,
        text: tpl.message,
        buttonText: tpl.listButtonLabel || 'قيّم الآن',
        sections: [
          {
            title: tpl.title,
            rows: tpl.options.map((o) => ({
              title: o.label,
              rowId: ratingReplyId(tpl.key, o.state),
            })),
          },
        ],
      },
    });
    waId = data?.key?.id || null;
  } else {
    const data: any = await evoFetch(`/message/sendButtons/${encodeURIComponent(instance)}`, {
      method: 'POST',
      body: {
        number: chatJid,
        title: tpl.title,
        text: tpl.message,
        footer: 'TripYou',
        buttons: tpl.options.map((o) => ({
          buttonId: ratingReplyId(tpl.key, o.state),
          buttonText: { displayText: o.label },
          type: 1,
        })),
      },
    });
    waId = data?.key?.id || null;
  }
  await storeOutboundStaffMessage({
    instance,
    chatJid,
    waMessageId: waId || `csat-${Date.now()}`,
    staffId: null,
    body: `${tpl.title}\n${tpl.message}`,
    mediaType: 'text',
    isAuto: true,
  });
  return waId;
}

/** رسالة الأسباب اللاحقة للقالب ٣ بعد اختيار «سيئة» (قائمة اختيار) */
export async function sendCsatReasonForm(
  instance: string,
  chatJid: string,
  tpl: ResolvedCsatTemplate
): Promise<void> {
  if (!tpl.hasReasonFollowup || !tpl.reasonMessage) return;
  const data: any = await evoFetch(`/message/sendList/${encodeURIComponent(instance)}`, {
    method: 'POST',
    body: {
      number: chatJid,
      title: tpl.title,
      text: tpl.reasonMessage,
      buttonText: tpl.reasonListButton || 'اختر السبب',
      sections: [
        {
          title: 'السبب الرئيسي',
          rows: tpl.reasons.map((r) => ({ title: r.label, rowId: reasonReplyId(r.key) })),
        },
      ],
    },
  });
  await storeOutboundStaffMessage({
    instance,
    chatJid,
    waMessageId: data?.key?.id || `csatr-${Date.now()}`,
    staffId: null,
    body: tpl.reasonMessage,
    mediaType: 'text',
    isAuto: true,
  });
}

/** رسالة نصية بسيطة (شكر/اعتذار) بنفس نمط الرد الآلي خارج الدوام */
export async function sendCsatText(instance: string, chatJid: string, text: string): Promise<void> {
  const data: any = await evoFetch(`/message/sendText/${encodeURIComponent(instance)}`, {
    method: 'POST',
    body: { number: chatJid, text },
  });
  await storeOutboundStaffMessage({
    instance,
    chatJid,
    waMessageId: data?.key?.id || `csat-thanks-${Date.now()}`,
    staffId: null,
    body: text,
    mediaType: 'text',
    isAuto: true,
  });
}
