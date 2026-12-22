/**
 * @task اختبارات إنشاء خط واتس جديد (طارئ 2026-12-22): تحقق فوري،
 * منع تكرار بالاسم والرقم في القاعدة والمحرك، صلاحية خادمية صارمة،
 * تراجع نظيف عند فشل خطاف الويب أو التسجيل، وتدقيق — كلها بمحاكاة
 * دون إنشاء خط فعلي أو مساس بخطوط قائمة.
 * التشغيل: node tests/lines/run.mjs
 */
import {
  createWhatsAppLine,
  validateCreateLine,
  type CreateLineDeps,
} from '../../apps/hub-web/src/lib/lines/createLine';
import { POST } from '../../apps/hub-web/src/app/api/evolution/instances/route';

let pass = 0;
let fail = 0;
function ok(cond: unknown, label: string) {
  if (cond) { pass++; console.log(`✓ ${label}`); }
  else { fail++; console.log(`✗ ${label}`); }
}

// ── التحقق الفوري ──────────────────────────────────────────────
ok(!validateCreateLine({ instanceName: '1bad', titleAr: 'خط', phone: '+963900000000' }).ok, 'اسم تقني يبدأ برقم مرفوض');
ok(!validateCreateLine({ instanceName: 'اسم', titleAr: 'خط', phone: '+963900000000' }).ok, 'اسم تقني عربي مرفوض');
ok(!validateCreateLine({ instanceName: 'Good_Name-1', titleAr: ' ', phone: '+963900000000' }).ok, 'مسمّى فارغ مرفوض');
ok(!validateCreateLine({ instanceName: 'Good1', titleAr: 'خط جديد', phone: '0900000000' }).ok, 'رقم محلي بلا رمز دولة مرفوض');
ok(!validateCreateLine({ instanceName: 'Good1', titleAr: 'خط جديد', phone: '+963900000000000000' }).ok, 'رقم أطول من الدولي مرفوض');
const v = validateCreateLine({ instanceName: 'MasterNew', titleAr: 'الرئيسي الجديد', phone: '00963 900-000-000' });
ok(v.ok && v.value.phoneE164 === '+963900000000', 'صيغة 00 تُطبَّع إلى + دولية');

// ── القلب بمحاكاة التبعيات ─────────────────────────────────────
function fakeDeps(over: Partial<CreateLineDeps> = {}) {
  const calls: string[] = [];
  const deps: CreateLineDeps = {
    findDbDuplicate: async () => { calls.push('dup'); return null; },
    listEngineInstances: async () => { calls.push('list'); return [{ name: 'Master', ownerDigits: '963911111111' }]; },
    createInstance: async () => { calls.push('create'); return { qrcode: { base64: 'QR64', pairingCode: '12345678' } }; },
    setWebhook: async () => { calls.push('webhook'); },
    insertLine: async () => { calls.push('insert'); return { id: 'id-1' }; },
    deleteLine: async () => { calls.push('deleteLine'); },
    deleteInstance: async () => { calls.push('deleteInstance'); },
    audit: async (a) => { calls.push('audit:' + a); },
    ...over,
  };
  return { deps, calls };
}
const INPUT = { instanceName: 'MasterNew', titleAr: 'الرئيسي الجديد', phone: '+963900000000' };

{
  const { deps, calls } = fakeDeps();
  const r = await createWhatsAppLine(INPUT, deps);
  ok(r.status === 'disconnected' && r.qrBase64 === 'QR64' && r.pairingCode === '12345678', 'نجاح: حالة غير متصل وQR وإقران');
  ok(calls.join(',') === 'dup,list,create,insert,webhook,audit:lines.create', 'نجاح: التسلسل والتدقيق');
}
{
  const { deps, calls } = fakeDeps({ findDbDuplicate: async () => 'phone' });
  const e = await createWhatsAppLine(INPUT, deps).catch((x) => x);
  ok(e.status === 409 && !calls.includes('create'), 'تكرار رقم في القاعدة: 409 بلا إنشاء');
}
{
  const { deps, calls } = fakeDeps({
    listEngineInstances: async () => [{ name: 'masternew', ownerDigits: '' }],
  });
  const e = await createWhatsAppLine(INPUT, deps).catch((x) => x);
  ok(e.status === 409 && !calls.includes('create'), 'تكرار اسم في المحرك (بلا حساسية حالة): 409');
}
{
  const { deps } = fakeDeps({
    listEngineInstances: async () => [{ name: 'Other', ownerDigits: '963900000000' }],
  });
  const e = await createWhatsAppLine(INPUT, deps).catch((x) => x);
  ok(e.status === 409 && e.field === 'phone', 'تكرار رقم في المحرك: 409');
}
{
  const { deps, calls } = fakeDeps({
    setWebhook: async () => { throw new Error('webhook down'); },
  });
  const e = await createWhatsAppLine(INPUT, deps).catch((x) => x);
  ok(e.status === 502 && calls.includes('deleteLine') && calls.includes('deleteInstance'),
    'فشل خطاف الويب: حذف السجل والجلسة معاً');
  ok(calls.includes('audit:lines.create_failed'), 'فشل خطاف الويب: مدقَّق');
}
{
  const { deps, calls } = fakeDeps({
    insertLine: async () => { throw new Error('db down'); },
  });
  const e = await createWhatsAppLine(INPUT, deps).catch((x) => x);
  ok(e.status === 500 && calls.includes('deleteInstance') && !calls.includes('webhook'),
    'فشل التسجيل: حذف الجلسة المنشأة ولا خطاف ويب');
}

// ── المسار الخادمي: صلاحية وتوصيل وتراجع بمحاكاة كاملة ────────
const g = globalThis as any;
g.__DB = {
  allKeys: ['lines.view', 'lines.create', 'lines.manage', 'inbox.view'],
  rolePerms: { super_admin: [], sales_lead: ['lines.view'], support_agent: ['inbox.view'] },
  staff: [
    { id: 'super', full_name: 'super', auth_user_id: 'au_super', role: 'super_admin', status: 'active' },
    { id: 'lead', full_name: 'lead', auth_user_id: 'au_lead', role: 'sales_lead', status: 'active' },
    { id: 'agent', full_name: 'agent', auth_user_id: 'au_agent', role: 'support_agent', status: 'active' },
  ],
  tokens: { t_super: { id: 'au_super' }, t_lead: { id: 'au_lead' }, t_agent: { id: 'au_agent' } },
  overrides: {},
  lineAccess: [],
};
g.__LINES = { rows: [], audit: [], failInsert: false };
const evo = { calls: [] as string[], webhookFails: false, instances: [] as any[] };
g.fetch = async (url: string, init: any = {}) => {
  const u = String(url);
  evo.calls.push(`${init.method || 'GET'} ${u.replace('https://evo.example.test', '')}`);
  const json = (data: any, status = 200) =>
    new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
  if (u.endsWith('/instance/fetchInstances')) return json(evo.instances);
  if (u.endsWith('/instance/create')) return json({ qrcode: { base64: 'QR64', pairingCode: '87654321' } });
  if (u.includes('/webhook/set/')) return evo.webhookFails ? json({ message: 'no' }, 500) : json({ ok: true });
  if (u.includes('/instance/delete/')) return json({ ok: true });
  return json({}, 404);
};

const req = (who: string | null, body: any) =>
  new Request('http://localhost/api/evolution/instances', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(who ? { authorization: `Bearer t_${who}` } : {}),
    },
    body: JSON.stringify(body),
  });

ok((await POST(req(null, INPUT))).status === 401, 'مسار: بلا جلسة 401');
ok((await POST(req('agent', INPUT))).status === 403, 'مسار: موظف بلا صلاحية خطوط 403');
ok((await POST(req('lead', INPUT))).status === 403, 'مسار: lines.view وحدها لا تكفي 403');
ok((await POST(req('super', { ...INPUT, phone: '123' }))).status === 400, 'مسار: رقم فاسد 400');

evo.instances = [{ name: 'Master', ownerJid: '963911111111@s.whatsapp.net' }];
const created = await POST(req('super', INPUT));
const createdBody: any = await (created as any).json();
ok(created.status === 201 && createdBody.line?.status === 'disconnected', 'مسار: إنشاء ناجح 201 بحالة غير متصل');
ok(evo.calls.some((c) => c === 'POST /instance/create'), 'مسار: أُنشئت الجلسة في المحرك');
ok(evo.calls.some((c) => c === 'POST /webhook/set/MasterNew'), 'مسار: ضُبط خطاف الويب');
ok(g.__LINES.rows.length === 1 && g.__LINES.audit.some((a: any) => a.action === 'lines.create'),
  'مسار: سُجّل الخط ودُقّق الإنشاء');

ok((await POST(req('super', INPUT))).status === 409, 'مسار: إعادة الإنشاء نفسها تكرار 409');

// تراجع خطاف الويب عبر المسار كاملاً
g.__LINES.rows = [];
evo.webhookFails = true;
evo.calls = [];
const rolled = await POST(req('super', { ...INPUT, instanceName: 'SecondLine' }));
ok(rolled.status === 502 && g.__LINES.rows.length === 0, 'مسار: فشل خطاف الويب حذف السجل');
ok(evo.calls.some((c) => c === 'DELETE /instance/delete/SecondLine'), 'مسار: فشل خطاف الويب حذف الجلسة');
evo.webhookFails = false;

console.log(`\n${pass}/${pass + fail} ناجح`);
if (fail) process.exit(1);
