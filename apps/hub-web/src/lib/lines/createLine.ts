/**
 * @task قلب إنشاء خط واتس جديد من داخل المنصة (طارئ 2026-12-22): تحقق
 * صارم من الاسم التقني والمسمّى والرقم الدولي، منع التكرار بالاسم
 * والرقم في القاعدة والمحرك، إنشاء الجلسة في Evolution ثم التسجيل في
 * hub.lines بحالة غير متصل ثم ضبط خطاف الويب، مع تراجع نظيف عند فشل
 * أي خطوة حتى لا يبقى يتيم في المحرك أو القاعدة. منطق نقي بحقن
 * التبعيات ليُختبر بالمحاكاة؛ التوصيل الفعلي في مسار instances.
 */

import {
  validateCreateLine,
  LINE_WEBHOOK_EVENTS,
  type CreateLineInput,
  type ValidLine,
} from './validateLine';

export {
  validateCreateLine,
  LINE_WEBHOOK_EVENTS,
  type CreateLineInput,
  type ValidLine,
  type ValidateResult,
} from './validateLine';

export class CreateLineError extends Error {
  status: number;
  field?: string;
  constructor(message: string, status = 500, field?: string) {
    super(message);
    this.name = 'CreateLineError';
    this.status = status;
    this.field = field;
  }
}

export interface EngineInstanceInfo {
  name: string;
  ownerDigits: string;
}

export interface CreateLineDeps {
  /** تكرار في hub.lines بالاسم أو الرقم، أو null. */
  findDbDuplicate(name: string, phoneE164: string): Promise<'name' | 'phone' | null>;
  listEngineInstances(): Promise<EngineInstanceInfo[]>;
  /** ينشئ الجلسة في المحرك؛ يعيد جسم الرد الخام لاستخراج QR/الإقران. */
  createInstance(line: ValidLine): Promise<unknown>;
  setWebhook(instanceName: string): Promise<void>;
  insertLine(line: ValidLine): Promise<{ id: string }>;
  deleteLine(id: string): Promise<void>;
  deleteInstance(instanceName: string): Promise<void>;
  audit(action: string, targetId: string, detail: Record<string, unknown>): Promise<void>;
}

export interface CreatedLine {
  id: string;
  instanceName: string;
  titleAr: string;
  phoneE164: string;
  status: 'disconnected';
  qrBase64: string | null;
  pairingCode: string | null;
}

function extractQr(raw: unknown): { qrBase64: string | null; pairingCode: string | null } {
  const d = (raw ?? {}) as Record<string, any>;
  const qr = d.qrcode ?? d.qrCode ?? {};
  const base64 =
    (typeof d.base64 === 'string' && d.base64) ||
    (typeof qr.base64 === 'string' && qr.base64) ||
    null;
  const pairing =
    (typeof d.pairingCode === 'string' && d.pairingCode) ||
    (typeof qr.pairingCode === 'string' && qr.pairingCode) ||
    null;
  return { qrBase64: base64, pairingCode: pairing };
}

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * التسلسل: منع تكرار (قاعدة ثم محرك) ← إنشاء جلسة ← تسجيل في
 * hub.lines ← ضبط خطاف الويب. فشل التسجيل يحذف الجلسة، وفشل خطاف
 * الويب يحذف السجل والجلسة؛ فشل التراجع نفسه يُدقَّق ولا يُخفى.
 */
export async function createWhatsAppLine(
  input: Partial<CreateLineInput>,
  deps: CreateLineDeps,
): Promise<CreatedLine> {
  const v = validateCreateLine(input);
  if (!v.ok) throw new CreateLineError(v.error, 400, v.field);
  const line = v.value;

  const dup = await deps.findDbDuplicate(line.instanceName, line.phoneE164);
  if (dup === 'name') {
    throw new CreateLineError('الاسم التقني مسجل مسبقاً في المنصة', 409, 'instanceName');
  }
  if (dup === 'phone') {
    throw new CreateLineError('الرقم مسجل مسبقاً على خط في المنصة', 409, 'phone');
  }

  const engine = await deps.listEngineInstances();
  const lower = line.instanceName.toLowerCase();
  if (engine.some((i) => i.name.toLowerCase() === lower)) {
    throw new CreateLineError('الاسم التقني موجود مسبقاً في محرك واتساب', 409, 'instanceName');
  }
  if (engine.some((i) => i.ownerDigits && i.ownerDigits === line.phoneDigits)) {
    throw new CreateLineError('الرقم مرتبط مسبقاً بجلسة في محرك واتساب', 409, 'phone');
  }

  let raw: unknown;
  try {
    raw = await deps.createInstance(line);
  } catch (e) {
    await deps.audit('lines.create_failed', line.instanceName, {
      stage: 'engine_create', error: msg(e),
    });
    throw new CreateLineError(`تعذر إنشاء الجلسة في المحرك: ${msg(e)}`, 502);
  }

  const rollbackInstance = async (stage: string) => {
    try {
      await deps.deleteInstance(line.instanceName);
    } catch (e) {
      await deps.audit('lines.create_rollback_failed', line.instanceName, {
        stage, error: msg(e),
      });
    }
  };

  let inserted: { id: string };
  try {
    inserted = await deps.insertLine(line);
  } catch (e) {
    await rollbackInstance('db_insert');
    await deps.audit('lines.create_failed', line.instanceName, {
      stage: 'db_insert', error: msg(e),
    });
    const dupDb = /unique|duplicate/i.test(msg(e));
    throw new CreateLineError(
      dupDb ? 'الاسم أو الرقم مسجل مسبقاً في المنصة' : `تعذر تسجيل الخط في القاعدة: ${msg(e)}`,
      dupDb ? 409 : 500,
    );
  }

  try {
    await deps.setWebhook(line.instanceName);
  } catch (e) {
    try {
      await deps.deleteLine(inserted.id);
    } catch (e2) {
      await deps.audit('lines.create_rollback_failed', inserted.id, {
        stage: 'webhook_delete_line', error: msg(e2),
      });
    }
    await rollbackInstance('webhook');
    await deps.audit('lines.create_failed', line.instanceName, {
      stage: 'webhook', error: msg(e),
    });
    throw new CreateLineError(`تعذر ضبط خطاف الويب للخط الجديد: ${msg(e)}`, 502);
  }

  await deps.audit('lines.create', inserted.id, {
    instance_name: line.instanceName,
    title_ar: line.titleAr,
    phone_e164: line.phoneE164,
    status: 'disconnected',
    webhook_events: [...LINE_WEBHOOK_EVENTS],
  });

  return {
    id: inserted.id,
    instanceName: line.instanceName,
    titleAr: line.titleAr,
    phoneE164: line.phoneE164,
    status: 'disconnected',
    ...extractQr(raw),
  };
}
