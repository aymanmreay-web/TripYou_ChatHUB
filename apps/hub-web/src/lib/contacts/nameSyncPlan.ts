/**
 * @task خطة مزامنة أسماء جهات ومجموعات خط متصل (متطلبات المالك 2026-12-22)
 * عند ربط خط جديد أو مزامنة محادثاته تُجلب جهات الاتصال والمجموعات
 * وتُطابَق بأسمائها الحقيقية. اسم pushName عند fromMe هو اسم المالك
 * نفسه فلا يُعتمد اسماً للجهة أبداً، وازدواجية @lid و@s.whatsapp.net
 * تُحسم بالمعرّف البديل الهاتفي فتتحد الجهة الواحدة.
 */

export interface StagedName {
  jid: string;
  phone: string | null;
  name: string;
  avatar: string | null;
  isGroup: boolean;
}

export function meaningfulName(name: unknown): string {
  const n = String(name || '').trim();
  if (!n || n === 'Você' || n === 'voce') return '';
  if (/^[0-9+\-@ ]+$/.test(n)) return '';
  return n;
}

/** اسم محادثة آمن: pushName يُهمَل كلياً عندما آخر رسالة منا */
export function safeChatName(chat: any): string {
  const fromMe = chat?.lastMessage?.key?.fromMe === true;
  return meaningfulName(chat?.name) || (fromMe ? '' : meaningfulName(chat?.pushName));
}

function altPhoneJid(chat: any): string {
  const alt = chat?.lastMessage?.key?.remoteJidAlt || chat?.lastMessage?.key?.participantAlt || '';
  return typeof alt === 'string' && alt.endsWith('@s.whatsapp.net') ? alt : '';
}

export function stageLineNames(contacts: any[], chats: any[], groups: any[]): StagedName[] {
  const chatNames = new Map<string, string>();
  const lidToPhone = new Map<string, string>();
  for (const ch of Array.isArray(chats) ? chats : []) {
    const jid = String(ch?.remoteJid || ch?.id || '');
    if (!jid) continue;
    const name = safeChatName(ch);
    if (name) chatNames.set(jid, name);
    const alt = altPhoneJid(ch);
    if (jid.endsWith('@lid') && alt) lidToPhone.set(jid, alt.replace('@s.whatsapp.net', '').replace(/\D/g, ''));
  }
  const groupSubjects = new Map<string, { subject: string; avatar: string | null }>();
  for (const g of Array.isArray(groups) ? groups : []) {
    const jid = String(g?.id || g?.jid || '');
    const subject = meaningfulName(g?.subject || g?.name);
    if (jid.endsWith('@g.us') && subject) groupSubjects.set(jid, { subject, avatar: g?.pictureUrl || null });
  }

  const out = new Map<string, StagedName>();
  const seenPhones = new Set<string>();
  const push = (s: StagedName) => {
    if (!s.name) return;
    if (s.phone) {
      if (seenPhones.has(s.phone) && !out.has(s.jid)) return;
      seenPhones.add(s.phone);
    }
    const prev = out.get(s.jid);
    if (!prev || (!prev.phone && s.phone)) out.set(s.jid, s);
  };

  for (const c of Array.isArray(contacts) ? contacts : []) {
    const jid = String(c?.remoteJid || c?.id || '');
    if (!jid || jid.endsWith('@newsletter') || jid.endsWith('@broadcast')) continue;
    if (jid.endsWith('@g.us')) {
      const g = groupSubjects.get(jid);
      push({ jid, phone: null, name: g?.subject || meaningfulName(c?.name) || chatNames.get(jid) || '', avatar: g?.avatar || c?.profilePicUrl || null, isGroup: true });
      continue;
    }
    const phone = jid.endsWith('@s.whatsapp.net')
      ? jid.replace('@s.whatsapp.net', '').replace(/\D/g, '')
      : lidToPhone.get(jid) || null;
    const name = meaningfulName(c?.name) || meaningfulName(c?.pushName) || chatNames.get(jid) || '';
    push({ jid, phone: phone || null, name, avatar: c?.profilePicUrl || null, isGroup: false });
  }
  for (const [jid, g] of Array.from(groupSubjects.entries())) {
    push({ jid, phone: null, name: g.subject, avatar: g.avatar, isGroup: true });
  }
  for (const [jid, name] of Array.from(chatNames.entries())) {
    if (jid.endsWith('@newsletter')) continue;
    const phone = jid.endsWith('@s.whatsapp.net')
      ? jid.replace('@s.whatsapp.net', '').replace(/\D/g, '')
      : lidToPhone.get(jid) || null;
    push({ jid, phone: phone || null, name, avatar: null, isGroup: jid.endsWith('@g.us') });
  }
  return Array.from(out.values());
}
