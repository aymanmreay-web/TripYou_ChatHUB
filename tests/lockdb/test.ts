/**
 * اختبارات LOCK-DB (Q-029) — قفل محادثة خادمي مرتبط بقاعدة البيانات
 * لكل موظف + فكّ برمز شخصي مُجزّأ أو ببصمة WebAuthn.
 *
 * القبول المغطّى هنا:
 *  - الرمز يُحفظ مُجزّأً فقط (scrypt) ولا يظهر في أي رد أو سجل تدقيق،
 *    ومحاولاته محدودة المعدل (5 فاشلة → إيقاف 15 دقيقة يرفض حتى الصحيح).
 *  - القفل شخصي: موظف آخر لا يراه ولا يتأثر به (عزل كامل).
 *  - الحجب خادمي: الرسائل لا تُطلب من Evolution أصلاً أثناء الحجب،
 *    والمعاينة تُنزع من حمولة المحادثات، والإرسال/الإعادة يُرفضان 423.
 *  - فكّ ناجح = نافذة 30 دقيقة (منحة خادمية) ثم حجب تلقائي بانتهائها.
 *  - WebAuthn: تسجيل ومصادقة حقيقيان تشفيرياً بمُصادِق برمجي ES256
 *    ضد @simplewebauthn/server نفسه (لا محاكاة للمكتبة).
 *  - الإزالة النهائية للقفل تتطلب إثباتاً (رمز/رمز خطوة) — بلا إثبات 403.
 *
 * التشغيل من جذر المستودع: node tests/lockdb/run.mjs
 */
import { NextRequest } from 'next/server';
import { createHash, generateKeyPairSync, sign as cryptoSign, randomBytes } from 'node:crypto';
import * as locksLib from '../../apps/hub-web/src/lib/inbox/locks';
import * as webauthnLib from '../../apps/hub-web/src/lib/inbox/lockWebauthn';
import * as locksRoute from '../../apps/hub-web/src/app/api/conversations/locks/route';
import * as unlockRoute from '../../apps/hub-web/src/app/api/conversations/locks/unlock/route';
import * as pinRoute from '../../apps/hub-web/src/app/api/conversations/locks/pin/route';
import * as stepupRoute from '../../apps/hub-web/src/app/api/conversations/locks/stepup/route';
import * as registerRoute from '../../apps/hub-web/src/app/api/conversations/locks/webauthn/register/route';
import * as messagesRoute from '../../apps/hub-web/src/app/api/evolution/instances/[name]/messages/route';
import * as chatsRoute from '../../apps/hub-web/src/app/api/evolution/instances/[name]/chats/route';
import * as forwardRoute from '../../apps/hub-web/src/app/api/evolution/instances/[name]/forward/route';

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

const STAFF_A = 'staff-a';
const STAFF_B = 'staff-b';
const JID = '963900000001@s.whatsapp.net';
const INST = 'inst-1';

function freshDb() {
  (globalThis as any).__DB = {
    lines: new Map([[INST, { id: 'line-1', instance_name: INST, is_active: true }]]),
    conversations: new Map(),
    locks: new Map(),
    grants: new Map(),
    pins: new Map(),
    credentials: [],
    convSeq: 100,
    credSeq: 1,
  };
  (globalThis as any).__AUDITS = [];
  webauthnLib.__resetWebauthnStores();
}
function setStaff(id: string) {
  (globalThis as any).__AUTH = { staffId: id, email: `${id}@test`, roleKey: 'sales', permissions: new Set(['inbox.view', 'inbox.reply', 'inbox.forward']) };
}
function req(body?: unknown, url = 'http://test.local/api') {
  return new NextRequest(url, {
    method: 'POST',
    headers: { authorization: 'Bearer test-token', 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
async function data(res: any) { return res.json(); }
function audits(): any[] { return (globalThis as any).__AUDITS || []; }

/* ─────────────── مُصادِق برمجي WebAuthn (ES256) ─────────────── */
function cborHead(major: number, n: number): Buffer {
  const m = major << 5;
  if (n < 24) return Buffer.from([m | n]);
  if (n < 256) return Buffer.from([m | 24, n]);
  if (n < 65536) return Buffer.from([m | 25, (n >> 8) & 0xff, n & 0xff]);
  throw new Error('cbor: too big');
}
function cbor(value: any): Buffer {
  if (typeof value === 'number') {
    if (!Number.isInteger(value)) throw new Error('cbor: int only');
    if (value >= 0) return cborHead(0, value);
    return cborHead(1, -1 - value);
  }
  if (typeof value === 'string') {
    const b = Buffer.from(value, 'utf8');
    return Buffer.concat([cborHead(3, b.length), b]);
  }
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    const b = Buffer.from(value as any);
    return Buffer.concat([cborHead(2, b.length), b]);
  }
  if (Array.isArray(value)) {
    return Buffer.concat([cborHead(4, value.length), ...value.map(cbor)]);
  }
  if (value && typeof value === 'object') {
    const entries = value instanceof Map ? [...value.entries()] : Object.entries(value);
    return Buffer.concat([cborHead(5, entries.length), ...entries.flatMap(([k, v]) => [cbor(k), cbor(v)])]);
  }
  throw new Error('cbor: unsupported ' + typeof value);
}
const b64url = (buf: Buffer | Uint8Array) => Buffer.from(buf as any).toString('base64url');
const sha256 = (data: Buffer | string) => createHash('sha256').update(data as any).digest();

interface SoftAuth { credId: Buffer; privateKey: any; publicKeyCose: Buffer; counter: number }
function makeAuthenticator(): SoftAuth {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = publicKey.export({ format: 'jwk' }) as any;
  const cose = cbor(new Map<number, any>([
    [1, 2], [3, -7], [-1, 1],
    [-2, Buffer.from(jwk.x, 'base64url')],
    [-3, Buffer.from(jwk.y, 'base64url')],
  ]));
  return { credId: randomBytes(32), privateKey, publicKeyCose: cose, counter: 0 };
}
function clientData(type: string, challenge: string, origin: string) {
  return Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }), 'utf8');
}
function registrationResponse(auth: SoftAuth, challenge: string, rpId: string, origin: string) {
  const flags = Buffer.from([0x45]); // UP | UV | AT
  const signCount = Buffer.alloc(4); signCount.writeUInt32BE(auth.counter);
  const credIdLen = Buffer.alloc(2); credIdLen.writeUInt16BE(auth.credId.length);
  const authData = Buffer.concat([sha256(rpId), flags, signCount, Buffer.alloc(16), credIdLen, auth.credId, auth.publicKeyCose]);
  const attestationObject = cbor(new Map<string, any>([['fmt', 'none'], ['attStmt', new Map()], ['authData', authData]]));
  const cd = clientData('webauthn.create', challenge, origin);
  return {
    id: b64url(auth.credId),
    rawId: b64url(auth.credId),
    type: 'public-key',
    response: {
      attestationObject: b64url(attestationObject),
      clientDataJSON: b64url(cd),
      transports: ['internal'],
    },
    clientExtensionResults: {},
  };
}
function assertionResponse(auth: SoftAuth, challenge: string, rpId: string, origin: string) {
  auth.counter += 1;
  const flags = Buffer.from([0x05]); // UP | UV
  const signCount = Buffer.alloc(4); signCount.writeUInt32BE(auth.counter);
  const authData = Buffer.concat([sha256(rpId), flags, signCount]);
  const cd = clientData('webauthn.get', challenge, origin);
  const signature = cryptoSign('sha256', Buffer.concat([authData, sha256(cd)]), auth.privateKey);
  return {
    id: b64url(auth.credId),
    rawId: b64url(auth.credId),
    type: 'public-key',
    response: {
      authenticatorData: b64url(authData),
      clientDataJSON: b64url(cd),
      signature: b64url(signature),
      userHandle: null,
    },
    clientExtensionResults: {},
  };
}

/* ════════════════ أ: تجزئة الرمز والتحقق منه ════════════════ */
{
  const hash = await locksLib.hashLockPin('4821');
  ok(hash.startsWith('scrypt$'), 'تجزئة: صيغة scrypt موسومة');
  ok(!hash.includes('4821'), 'تجزئة: النص الأصلي غير موجود في التجزئة');
  eq(await locksLib.verifyLockPin('4821', hash), true, 'تجزئة: الرمز الصحيح يتحقق');
  eq(await locksLib.verifyLockPin('4822', hash), false, 'تجزئة: رمز خاطئ يُرفض');
  eq(await locksLib.verifyLockPin('4821', 'garbage'), false, 'تجزئة: قيمة مخزّنة فاسدة تُرفض بأمان');
  ok((await locksLib.hashLockPin('4821')) !== hash, 'تجزئة: ملح عشوائي — تجزئتان مختلفتان للرمز نفسه');
  eq(locksLib.validateLockPin('123'), 'يجب أن يتكوّن الرمز من 4 إلى 6 أرقام', 'صيغة: 3 أرقام مرفوضة');
  eq(locksLib.validateLockPin('1234567'), 'يجب أن يتكوّن الرمز من 4 إلى 6 أرقام', 'صيغة: 7 أرقام مرفوضة');
  eq(locksLib.validateLockPin('12a4'), 'يجب أن يتكوّن الرمز من 4 إلى 6 أرقام', 'صيغة: حروف مرفوضة');
  eq(locksLib.validateLockPin('123456'), null, 'صيغة: 6 أرقام مقبولة');
}

/* ════════════════ ب: دورة القفل كاملة عبر المسارات ════════════════ */
freshDb();
setStaff(STAFF_A);
{
  // قفل بلا هوية قفل → 412
  let res: any = await locksRoute.POST(req({ chat_jid: JID, instance: INST }));
  eq(res.status, 412, 'قفل بلا رمز/بصمة: 412 هوية قفل مطلوبة');

  // تعيين الرمز
  res = await pinRoute.POST(req({ pin: '4821' }));
  eq(res.status, 200, 'تعيين الرمز: 200');
  const stored = (globalThis as any).__DB.pins.get(STAFF_A);
  ok(stored && stored.pin_hash.startsWith('scrypt$'), 'الرمز مخزّن مُجزّأً فقط');
  ok(!JSON.stringify(stored).includes('"4821"') && stored.pin_hash !== '4821', 'لا رمز خاماً في التخزين');

  // القفل الآن ينجح
  res = await locksRoute.POST(req({ chat_jid: JID, instance: INST }));
  eq(res.status, 200, 'القفل بعد تعيين الرمز: 200');
  const lockJson = JSON.stringify(await data(res));
  ok(!lockJson.includes('scrypt'), 'رد القفل لا يحمل أي تجزئة');

  // اللقطة: مقفلة وغير مفتوحة، والهوية ظاهرة بلا أسرار
  res = await locksRoute.GET(req(undefined, 'http://test.local/api/conversations/locks'));
  const snap = (await data(res)).data;
  eq(snap.locks.length, 1, 'اللقطة: قفل واحد');
  eq(snap.locks[0].unlocked, false, 'اللقطة: محجوبة قبل أي فكّ');
  eq(snap.pin_set, true, 'اللقطة: الرمز معيّن');
  ok(!JSON.stringify(snap).includes('scrypt'), 'اللقطة لا تحمل أي تجزئة');

  // عزل الموظفين: B لا يرى القفل ولا يُحجب عنه شيء
  setStaff(STAFF_B);
  res = await locksRoute.GET(req(undefined, 'http://test.local/api/conversations/locks'));
  const snapB = (await data(res)).data;
  eq(snapB.locks.length, 0, 'عزل: لقطة موظف آخر فارغة');
  eq(await locksLib.isWithheld(STAFF_B, snap.locks[0].conversation_id), false, 'عزل: لا حجب على موظف آخر');
  res = await unlockRoute.POST(req({ chat_jid: JID, instance: INST, pin: '4821' }));
  eq(res.status, 409, 'عزل: فكّ قفل غير موجود للموظف الآخر 409');

  // إزالة بلا إثبات → 403
  setStaff(STAFF_A);
  res = await locksRoute.DELETE(req({ chat_jid: JID, instance: INST }));
  eq(res.status, 403, 'إزالة القفل بلا إثبات: 403');

  // فكّ برمز خاطئ → 403، وبرمز صحيح → منحة ~30 دقيقة
  res = await unlockRoute.POST(req({ chat_jid: JID, instance: INST, pin: '9999' }));
  eq(res.status, 403, 'فكّ برمز خاطئ: 403');
  res = await unlockRoute.POST(req({ chat_jid: JID, instance: INST, pin: '4821' }));
  eq(res.status, 200, 'فكّ برمز صحيح: 200');
  const unlockBody = await data(res);
  const mins = (new Date(unlockBody.expires_at).getTime() - Date.now()) / 60000;
  ok(mins > 29 && mins <= 30, 'نافذة الفكّ: 30 دقيقة (قرار التصميم)');
  eq(await locksLib.isWithheld(STAFF_A, snap.locks[0].conversation_id), false, 'بعد الفكّ: غير محجوبة');

  // إعادة القفل الفوري
  res = await unlockRoute.DELETE(req({ chat_jid: JID, instance: INST }));
  eq(res.status, 200, 'إعادة القفل: 200');
  eq(await locksLib.isWithheld(STAFF_A, snap.locks[0].conversation_id), true, 'بعد إعادة القفل: محجوبة');

  // انتهاء المنحة زمنياً يعيد الحجب تلقائياً
  await unlockRoute.POST(req({ chat_jid: JID, instance: INST, pin: '4821' }));
  const grantKey = `${STAFF_A}|${snap.locks[0].conversation_id}`;
  (globalThis as any).__DB.grants.get(grantKey).expires_at = new Date(Date.now() - 1000);
  eq(await locksLib.isWithheld(STAFF_A, snap.locks[0].conversation_id), true, 'انتهاء المنحة: حجب تلقائي');

  // إزالة نهائية بإثبات الرمز
  res = await locksRoute.DELETE(req({ chat_jid: JID, instance: INST, pin: '4821' }));
  eq(res.status, 200, 'إزالة نهائية بالرمز: 200');
  res = await locksRoute.GET(req(undefined, 'http://test.local/api/conversations/locks'));
  eq((await data(res)).data.locks.length, 0, 'بعد الإزالة: لا أقفال');

  // التدقيق: قفل وفكّ وإزالة موثّقة وبلا رمز
  const actions = audits().map((a: any) => a.action);
  ok(actions.includes('conversation.lock'), 'تدقيق: conversation.lock');
  ok(actions.includes('conversation.unlock'), 'تدقيق: conversation.unlock');
  ok(actions.includes('conversation.lock_remove'), 'تدقيق: conversation.lock_remove');
  ok(!JSON.stringify(audits()).includes('4821'), 'تدقيق: لا رمز في سجل التدقيق');
}

/* ════════════════ ج: تحديد معدل محاولات الرمز ════════════════ */
freshDb();
setStaff(STAFF_A);
{
  await pinRoute.POST(req({ pin: '1357' }));
  await locksRoute.POST(req({ chat_jid: JID, instance: INST }));

  for (let i = 1; i <= 4; i++) {
    const r: any = await unlockRoute.POST(req({ chat_jid: JID, instance: INST, pin: '0000' }));
    eq(r.status, 403, `معدل: محاولة خاطئة ${i} → 403`);
  }
  const fifth: any = await unlockRoute.POST(req({ chat_jid: JID, instance: INST, pin: '0000' }));
  eq(fifth.status, 429, 'معدل: المحاولة الخامسة → 429 إيقاف مؤقت');
  const duringLockout: any = await unlockRoute.POST(req({ chat_jid: JID, instance: INST, pin: '1357' }));
  eq(duringLockout.status, 429, 'معدل: حتى الرمز الصحيح مرفوض أثناء الإيقاف');
  // محاكاة مرور 15 دقيقة
  (globalThis as any).__DB.pins.get(STAFF_A).locked_until = new Date(Date.now() - 1000);
  const after: any = await unlockRoute.POST(req({ chat_jid: JID, instance: INST, pin: '1357' }));
  eq(after.status, 200, 'معدل: بعد انقضاء الإيقاف ينجح الرمز الصحيح');
  eq((globalThis as any).__DB.pins.get(STAFF_A).failed_attempts, 0, 'معدل: النجاح يصفّر العدّاد');

  // تغيير الرمز يتطلب الحالي، والخاطئ يُحسب محاولة
  let r: any = await pinRoute.POST(req({ pin: '2468', current_pin: '0000' }));
  eq(r.status, 403, 'تغيير الرمز: الحالي الخاطئ 403');
  r = await pinRoute.POST(req({ pin: '2468', current_pin: '1357' }));
  eq(r.status, 200, 'تغيير الرمز: بالحالي الصحيح 200');
  eq(await locksLib.verifyLockPin('2468', (globalThis as any).__DB.pins.get(STAFF_A).pin_hash), true, 'تغيير الرمز: الجديد فعّال');
}

/* ════════════════ د: الحجب على مسارات Evolution ════════════════ */
freshDb();
setStaff(STAFF_A);
{
  await pinRoute.POST(req({ pin: '4821' }));
  await locksRoute.POST(req({ chat_jid: JID, instance: INST }));

  let fetchCalls: string[] = [];
  const realFetch = globalThis.fetch;
  (globalThis as any).fetch = async (url: string) => {
    fetchCalls.push(String(url));
    if (String(url).includes('findMessages')) {
      return { ok: true, status: 200, json: async () => ({ messages: { records: [{ id: 'm1' }] } }), text: async () => '' };
    }
    if (String(url).includes('findChats')) {
      return {
        ok: true, status: 200,
        json: async () => ([
          { remoteJid: JID, lastMessage: { message: { conversation: 'سرّي' } } },
          { remoteJid: '963900000002@s.whatsapp.net', lastMessage: { message: { conversation: 'علني' } } },
        ]),
        text: async () => '',
      };
    }
    return { ok: true, status: 200, json: async () => ({}), text: async () => '' };
  };

  try {
    // الرسائل محجوبة: عقد المحظور وبلا أي نداء لـ Evolution
    fetchCalls = [];
    let res: any = await messagesRoute.GET(
      req(undefined, `http://test.local/api?chatId=${encodeURIComponent(JID)}`),
      { params: { name: INST } }
    );
    eq(res.status, 200, 'حجب الرسائل: 200 بعقد المحظور');
    const lockedBody = await data(res);
    eq(lockedBody.locked, true, 'حجب الرسائل: locked=true');
    eq(lockedBody.messages.records.length, 0, 'حجب الرسائل: صفر سجلات');
    eq(fetchCalls.length, 0, 'حجب الرسائل: Evolution لم يُستدعَ أصلاً');

    // المعاينة منزوعة من حمولة المحادثات للمقفلة فقط
    res = await chatsRoute.GET(req(undefined, 'http://test.local/api'), { params: { name: INST } });
    const chats = await data(res);
    eq(chats[0].locked, true, 'حجب المعاينة: المقفلة مُعلَّمة locked');
    eq('lastMessage' in chats[0], false, 'حجب المعاينة: lastMessage منزوعة من الحمولة');
    eq(chats[1].lastMessage.message.conversation, 'علني', 'حجب المعاينة: غير المقفلة سليمة');

    // موظف آخر يرى المحتوى كاملاً (قفل A لا يحجبه)
    setStaff(STAFF_B);
    res = await messagesRoute.GET(
      req(undefined, `http://test.local/api?chatId=${encodeURIComponent(JID)}`),
      { params: { name: INST } }
    );
    const bBody = await data(res);
    eq(bBody.messages.records.length, 1, 'عزل المسارات: موظف آخر يقرأ الرسائل');
    res = await chatsRoute.GET(req(undefined, 'http://test.local/api'), { params: { name: INST } });
    const bChats = await data(res);
    eq(bChats[0].lastMessage.message.conversation, 'سرّي', 'عزل المسارات: المعاينة كاملة لموظف آخر');
    setStaff(STAFF_A);

    // الإرسال إلى مقفلة → 423 قبل أي نداء إرسال
    fetchCalls = [];
    res = await messagesRoute.POST(
      req({ to: JID, text: 'مرحبا' }),
      { params: { name: INST } }
    );
    eq(res.status, 423, 'حجب الإرسال: 423');
    eq(fetchCalls.filter((u) => u.includes('sendText')).length, 0, 'حجب الإرسال: لا نداء إرسال');

    // إعادة التوجيه من مصدر مقفل → 423
    res = await forwardRoute.POST(
      req({ to: '963900000002@s.whatsapp.net', key: { remoteJid: JID, fromMe: false, id: 'm1' } }),
      { params: { name: INST } }
    );
    eq(res.status, 423, 'حجب إعادة التوجيه: 423 للمصدر المقفل');

    // بعد الفكّ: الرسائل تتدفق من جديد
    await unlockRoute.POST(req({ chat_jid: JID, instance: INST, pin: '4821' }));
    res = await messagesRoute.GET(
      req(undefined, `http://test.local/api?chatId=${encodeURIComponent(JID)}`),
      { params: { name: INST } }
    );
    const openBody = await data(res);
    eq(openBody.messages.records.length, 1, 'بعد الفكّ: الرسائل تصل من Evolution');
  } finally {
    (globalThis as any).fetch = realFetch;
  }
}

/* ════════════════ هـ: WebAuthn — تسجيل ومصادقة حقيقيان ════════════════ */
freshDb();
setStaff(STAFF_A);
{
  const { rpID: rpId, origin: expectedOrigin } = webauthnLib.rpConfig();
  eq(rpId, 'hub.69.62.122.89.sslip.io', 'WebAuthn: معرّف RP = اسم مضيف الإنتاج');
  const authenticator = makeAuthenticator();

  // تسجيل أول (Bootstrap بلا هوية سابقة) عبر المكتبة
  const options = await webauthnLib.buildRegistrationOptions(STAFF_A, 'موظف أ');
  const reg = registrationResponse(authenticator, options.challenge, rpId, expectedOrigin);
  const stored = await webauthnLib.verifyAndStoreRegistration(STAFF_A, reg, 'جهاز الاختبار');
  eq(stored.ok, true, 'WebAuthn: تسجيل مُصادِق برمجي يتحقق ويُخزَّن');
  const creds = (globalThis as any).__DB.credentials;
  eq(creds.length, 1, 'WebAuthn: بيانات اعتماد واحدة مخزّنة');
  ok(!('privateKey' in creds[0]) && typeof creds[0].public_key === 'string' && creds[0].public_key.length > 20,
    'WebAuthn: مفتاح عام فقط — لا خاص ولا بيانات بيومترية');

  // تحدٍّ مستهلَك لا يُعاد
  const replay = await webauthnLib.verifyAndStoreRegistration(STAFF_A, reg, 'نسخة');
  eq(replay.ok, false, 'WebAuthn: إعادة استخدام التحدي مرفوضة');

  // مصادقة لفكّ القفل
  const ao = await webauthnLib.buildAssertionOptions(STAFF_A, 'unlock');
  if (!ao.ok) throw new Error('buildAssertionOptions failed');
  const assertOptions: any = ao.options;
  ok(assertOptions.allowCredentials.length === 1, 'WebAuthn: خيارات المصادقة تقصر على أجهزة الموظف');
  const assertion = assertionResponse(authenticator, assertOptions.challenge, rpId, expectedOrigin);
  const verified = await webauthnLib.verifyAssertion(STAFF_A, 'unlock', assertion);
  eq(verified.ok, true, 'WebAuthn: مصادقة صحيحة تتحقق');
  eq((globalThis as any).__DB.credentials[0].counter, 1, 'WebAuthn: العدّاد يتقدّم بعد المصادقة');

  // توقيع مزيّف (مفتاح آخر) يُرفض
  const other = makeAuthenticator();
  other.credId = authenticator.credId; // نفس المعرّف، مفتاح مختلف
  const ao2 = await webauthnLib.buildAssertionOptions(STAFF_A, 'unlock');
  if (!ao2.ok) throw new Error('buildAssertionOptions failed (forged)');
  const forged = assertionResponse(other, (ao2.options as any).challenge, rpId, expectedOrigin);
  const forgedResult = await webauthnLib.verifyAssertion(STAFF_A, 'unlock', forged);
  eq(forgedResult.ok, false, 'WebAuthn: توقيع بمفتاح آخر مرفوض');

  // مسار الفكّ بالبصمة عبر المسار: قفل ثم فكّ ببصمة
  await locksRoute.POST(req({ chat_jid: JID, instance: INST }));
  const snapRes: any = await locksRoute.GET(req(undefined, 'http://test.local/api/conversations/locks'));
  const convId = (await data(snapRes)).data.locks[0].conversation_id;
  eq(await locksLib.isWithheld(STAFF_A, convId), true, 'بصمة: محجوبة قبل الفكّ');
  const assertRoute = await import('../../apps/hub-web/src/app/api/conversations/locks/webauthn/assert/route');
  const verifyRoute = await import('../../apps/hub-web/src/app/api/conversations/locks/webauthn/assert/verify/route');
  let res: any = await assertRoute.POST(req({ chat_jid: JID, instance: INST, purpose: 'unlock' }));
  eq(res.status, 200, 'بصمة: خيارات مصادقة عبر المسار 200');
  const opts = await data(res);
  const resp = assertionResponse(authenticator, opts.challenge, rpId, expectedOrigin);
  res = await verifyRoute.POST(req({ chat_jid: JID, instance: INST, purpose: 'unlock', response: resp }));
  eq(res.status, 200, 'بصمة: فكّ القفل بالبصمة عبر المسار 200');
  eq(await locksLib.isWithheld(STAFF_A, convId), false, 'بصمة: الفكّ بالبصمة يمنح النافذة');
  const unlockAudit = audits().find((a: any) => a.action === 'conversation.unlock' && a.detail?.method === 'webauthn');
  ok(!!unlockAudit, 'بصمة: تدقيق الفكّ يذكر الطريقة webauthn');

  // بوابة الإثبات: تسجيل جهاز ثانٍ بلا إثبات → 403، وبرمز خطوة → 200
  res = await registerRoute.POST(req({}));
  eq(res.status, 403, 'إثبات: تسجيل جهاز جديد بلا إثبات 403 (هوية موجودة)');
  // رمز خطوة يحتاج رمز القفل — لم يُعيَّن بعد لهذا الموظف: نعيّنه أولاً
  await pinRoute.POST(req({ pin: '7777' }));
  res = await stepupRoute.POST(req({ pin: '7777' }));
  eq(res.status, 200, 'إثبات: رمز خطوة بالرمز الصحيح 200');
  const { stepup_token } = await data(res);
  res = await registerRoute.POST(req({ stepup_token }));
  eq(res.status, 200, 'إثبات: خيارات التسجيل برمز الخطوة 200');
  // رمز الخطوة أحادي الاستخدام
  res = await registerRoute.POST(req({ stepup_token }));
  eq(res.status, 403, 'إثبات: رمز الخطوة لا يُستخدم مرتين');
}

/* ════════════════ و: القفل الجماعي (WP9 يستهلك الحالة نفسها) ════════════════ */
freshDb();
setStaff(STAFF_A);
{
  const { lockAction, runBulk } = await import('../../apps/hub-web/src/lib/inbox/bulkActions');
  const calls: any[] = [];
  const fetchFn = async (url: string, init: any) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return { ok: true, status: 200, json: async () => ({ success: true }) };
  };
  const action = lockAction(fetchFn as any);
  const outcome = await runBulk(
    [
      { chat_jid: JID, instance_name: INST },
      { chat_jid: '963900000009@s.whatsapp.net', instance_name: INST },
    ],
    (t) => action(t)
  );
  eq(outcome.okCount, 2, 'جماعي: هدفان ناجحان');
  eq(calls[0].url, '/api/conversations/locks', 'جماعي: يضرب مسار الأقفال الخادمي نفسه');
  eq(calls[0].body.chat_jid, JID, 'جماعي: الجسم يحمل jid والخط');
}

/* ════════════════ ز: عقود مصدرية ════════════════ */
{
  const { readFileSync } = await import('node:fs');
  const root = new URL('../../', import.meta.url).pathname;
  const migration = readFileSync(root + 'db/migrations/0016_lockdb_conversation_locks_webauthn.sql', 'utf8');
  for (const t of ['hub.conversation_locks', 'hub.conversation_unlock_grants', 'hub.staff_lock_pins', 'hub.staff_webauthn_credentials']) {
    ok(migration.includes(t), `عقد: الهجرة تنشئ ${t}`);
  }
  ok(!migration.toLowerCase().includes('private_key'), 'عقد: لا مفتاح خاص في الهجرة');
  const inbox = readFileSync(root + 'apps/hub-web/src/components/desktop/inbox/NativeChatInbox.tsx', 'utf8');
  ok(!inbox.includes('hub_locked_chats_pins'), 'عقد: مسار localStorage القديم محذوف من الصندوق');
  ok(!inbox.includes("'1234'"), 'عقد: باب 1234 الخلفي محذوف');
  const locksLibSrc = readFileSync(root + 'apps/hub-web/src/lib/inbox/locks.ts', 'utf8');
  ok(locksLibSrc.includes('createHash') || locksLibSrc.includes('scrypt'), 'عقد: تجزئة الرمز scrypt');
}

console.log(`\nLOCK-DB: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
