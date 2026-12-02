import { q } from './pg';
import { Caller, can, writeAudit } from './serverAuth';

/**
 * ASSIGN-C (Q-024) — خدمة سياسات الصندوق (تدقيق الإسناد §12).
 *
 * «لا أثر بلا صف»: كل سياسة صندوق تُقرأ وتُكتب من hub.inbox_policies
 * (صف واحد لكل صندوق)، وكل تغيير سياسة وكل فعل آلي يُسجَّل في
 * hub.inbox_policy_events من اليوم الأول. غياب صف السياسة = الكل
 * معطّل = سلوك اليوم حرفياً — لا افتراضات مخترعة في أي مسار.
 *
 * قاعدة النطاق (§12.6، تُفرض هنا خادمياً في كل كتابة): غير المدير
 * الأعلى لا يكتب سياسة صندوق إلا إذا كان مشرفه المسجّل
 * (hub.inboxes.supervisor_id = هو) وحاملاً مفتاح عائلة السياسة.
 */

export const POLICY_DEFAULTS_KEY = 'inbox_policy_defaults';

/** أقسام السياسة ومفتاح العائلة الحاكم لكل قسم (§12.6) */
export const POLICY_SECTION_KEYS = {
  auto_assign: 'inbox.policy_auto_assign',
  auto_open: 'inbox.policy_auto_open',
  first_responder: 'inbox.policy_auto_open',
  visibility: 'inbox.policy_visibility',
} as const;

export type PolicySection = keyof typeof POLICY_SECTION_KEYS;

export interface VisibilityPolicy {
  /** وضع رؤية المحادثات المسندة للغير: مخفي (سلوك اليوم) أو ظاهر قراءة فقط */
  mode: 'hidden' | 'visible_readonly';
  /** مفتاح مستقل: إبقاء خيارات الطلبات (قراءة/مشاركة/نقل) رغم ظهور المحتوى */
  keep_request_options: boolean;
  learning: {
    /** تفعيل وضع التعلم لهذا الصندوق (يتجاوز الافتراضي العام عند ضبطه صراحة) */
    enabled?: boolean;
    /** متعلمون بأسمائهم زيادة على دور trainee */
    staff_ids: string[];
  };
}

export interface InboxPolicy {
  inbox_id: string;
  auto_assign: Record<string, any>;
  auto_assign_state: Record<string, any>;
  visibility: Partial<VisibilityPolicy> & Record<string, any>;
  first_responder: Record<string, any>;
  updated_by: string | null;
  updated_at: string | null;
}

export interface PolicyDefaults {
  /** الافتراضي العام لوضع التعلم (§12.10-3): مطفأ، بيد المدير الأعلى */
  learning_enabled: boolean;
}

const DEFAULTS_FALLBACK: PolicyDefaults = { learning_enabled: false };

function asObj(v: any): Record<string, any> {
  return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
}

/** تطبيع قسم الرؤية من jsonb مخزّن إلى شكل آمن للاستهلاك */
export function normalizeVisibility(raw: any): VisibilityPolicy {
  const v = asObj(raw);
  const learning = asObj(v.learning);
  return {
    mode: v.mode === 'visible_readonly' ? 'visible_readonly' : 'hidden',
    keep_request_options: v.keep_request_options !== false,
    learning: {
      enabled: typeof learning.enabled === 'boolean' ? learning.enabled : undefined,
      staff_ids: Array.isArray(learning.staff_ids) ? learning.staff_ids.filter((x: any) => typeof x === 'string') : [],
    },
  };
}

/** صف سياسة الصندوق كما هو مخزّن — null عند غيابه (= الكل معطّل) */
export async function getInboxPolicy(inboxId: string): Promise<InboxPolicy | null> {
  const rows = await q<any>(
    `select inbox_id, auto_assign, auto_assign_state, visibility, first_responder, updated_by, updated_at
     from hub.inbox_policies where inbox_id = $1::uuid limit 1`,
    [inboxId]
  );
  if (!rows[0]) return null;
  const r = rows[0];
  return {
    inbox_id: r.inbox_id,
    auto_assign: asObj(r.auto_assign),
    auto_assign_state: asObj(r.auto_assign_state),
    visibility: asObj(r.visibility),
    first_responder: asObj(r.first_responder),
    updated_by: r.updated_by ?? null,
    updated_at: r.updated_at ?? null,
  };
}

/** الافتراضيات العامة للسياسات (hub.app_settings — نمط csat_templates) */
export async function getPolicyDefaults(): Promise<PolicyDefaults> {
  try {
    const rows = await q<{ value: any }>(
      `select value from hub.app_settings where key = $1 limit 1`,
      [POLICY_DEFAULTS_KEY]
    );
    const v = asObj(rows[0]?.value);
    return { learning_enabled: v.learning_enabled === true };
  } catch {
    return { ...DEFAULTS_FALLBACK };
  }
}

export async function setPolicyDefaults(caller: Caller, defaults: PolicyDefaults): Promise<void> {
  await q(
    `insert into hub.app_settings (key, value) values ($1, $2::jsonb)
     on conflict (key) do update set value = excluded.value`,
    [POLICY_DEFAULTS_KEY, JSON.stringify(defaults)]
  );
  await logPolicyEvent({
    inboxId: null,
    actor: caller.staffId,
    action: 'policy_change',
    details: { section: 'defaults', after: defaults },
  });
}

/**
 * هل وضع التعلم مفعّل فعلياً لهذا الصندوق؟ تفعيل الصندوق الصريح
 * (visibility.learning.enabled) يتجاوز الافتراضي العام؛ غيابه يرث العام.
 */
export function effectiveLearningEnabled(policy: InboxPolicy | null, defaults: PolicyDefaults): boolean {
  const explicit = policy ? normalizeVisibility(policy.visibility).learning.enabled : undefined;
  return explicit !== undefined ? explicit : defaults.learning_enabled;
}

/** مشرف الصندوق المسجّل — null إن لم يوجد الصندوق أو لا مشرف له */
export async function getInboxSupervisorId(inboxId: string): Promise<string | null | undefined> {
  const rows = await q<{ supervisor_id: string | null }>(
    `select supervisor_id from hub.inboxes where id = $1::uuid limit 1`,
    [inboxId]
  );
  if (!rows[0]) return undefined;
  return rows[0].supervisor_id ?? null;
}

/**
 * فرض نطاق الكتابة (§12.6): المدير الأعلى يكتب أي صندوق؛ غيره يحتاج
 * مفتاح العائلة + كونه المشرف المسجّل لهذا الصندوق بعينه.
 * يعيد سبب الرفض بالعربية أو null عند السماح.
 */
export function policyWriteDenial(
  caller: Caller,
  section: PolicySection,
  supervisorId: string | null | undefined
): string | null {
  if (supervisorId === undefined) return 'الصندوق غير موجود';
  if (caller.isSuper) return null;
  const key = POLICY_SECTION_KEYS[section];
  if (!can(caller, key)) return `صلاحية غير ممنوحة: ضبط هذا القسم يتطلب مفتاح ${key} في دورك`;
  if (supervisorId !== caller.staffId) {
    return 'يمكنك ضبط سياسات الصناديق التي تشرف عليها فقط — هذا الصندوق ليس من صناديقك';
  }
  return null;
}

/** هل يستطيع المتصل قراءة سياسة هذا الصندوق؟ (مشرفه، أو مدير أعلى، أو عضو فيه) */
export async function canReadPolicy(caller: Caller, inboxId: string): Promise<boolean> {
  if (caller.isSuper) return true;
  const sup = await getInboxSupervisorId(inboxId);
  if (sup === caller.staffId) return true;
  const rows = await q(
    `select 1 from hub.inbox_access where inbox_id = $1::uuid and staff_id = $2::uuid limit 1`,
    [inboxId, caller.staffId]
  );
  return rows.length > 0;
}

/**
 * كتابة قسم من سياسة الصندوق (upsert على صف الصندوق الواحد) + تسجيل
 * حدث policy_change بالقيمة قبل/بعد في نفس المسار. يفترض أن المستدعي
 * فرض النطاق عبر policyWriteDenial أولاً.
 */
export async function writePolicySection(p: {
  inboxId: string;
  section: PolicySection;
  value: Record<string, any> | null;
  actorId: string;
}): Promise<InboxPolicy> {
  const before = await getInboxPolicy(p.inboxId);
  const column = p.section; // أسماء الأقسام هي أسماء الأعمدة نفسها
  await q(
    `insert into hub.inbox_policies (inbox_id, ${column}, updated_by, updated_at)
     values ($1::uuid, $2::jsonb, $3::uuid, now())
     on conflict (inbox_id) do update
       set ${column} = excluded.${column}, updated_by = excluded.updated_by, updated_at = now()`,
    // إعادة التعيين (value=null) تُخزَّن {} — الأعمدة NOT NULL، و{} هي
    // «يرث الافتراضي العام» في المُحلّل والتطبيع معاً
    [p.inboxId, p.value === null ? '{}' : JSON.stringify(p.value), p.actorId]
  );
  await logPolicyEvent({
    inboxId: p.inboxId,
    actor: p.actorId,
    action: 'policy_change',
    details: {
      section: p.section,
      before: before ? (before as any)[p.section] ?? {} : null,
      after: p.value,
    },
  });
  const after = await getInboxPolicy(p.inboxId);
  return after as InboxPolicy;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * فاعل حدث السياسة بصيغة تناسب hub.audit_log.actor_id (uuid أو NULL):
 * فاعل أحداث السياسات TEXT وقد يكون نصاً حراً لأحداث المحرك (مثل
 * 'system') — الـuuid وحده يمرّ كما هو، وغيره يُكتب NULL في سجل التدقيق
 * العام (العمود قابل للـNULL) بينما يبقى النص الأصلي في سجل أحداث السياسات.
 */
export function policyEventAuditActor(actor: string): string | null {
  return UUID_RE.test(String(actor ?? '')) ? String(actor) : null;
}

/**
 * سجل أحداث السياسات (§12.8-4): كل تغيير سياسة وكل فعل آلي يمرّ هنا.
 * لا يرمي أبداً — فشل التسجيل يُدوَّن في السجلّ ولا يُفشل العملية الأصلية.
 *
 * كتابة مزدوجة (إعادة هيكلة إدارة الصناديق، قرار المالك 2026-12-02):
 * كل حدث يُكتب أيضاً في السجل العام hub.audit_log عبر writeAudit باسم
 * `inbox.policy.<action>` — الهدف 'inbox' بمعرّف الصندوق، أو 'settings'
 * عند غياب الصندوق (أحداث عامة). writeAudit نفسه لا يرمي أبداً، والكتابة
 * الثانية محروسة أيضاً حتى لا يُفشل أيٌّ منهما الآخر أو العملية الأصلية.
 */
export async function logPolicyEvent(p: {
  inboxId?: string | null;
  ruleId?: string | null;
  chatJid?: string | null;
  actor: string;
  action: string;
  details?: Record<string, any>;
}): Promise<void> {
  try {
    await q(
      `insert into hub.inbox_policy_events (inbox_id, rule_id, chat_jid, actor, action, details)
       values ($1, $2, $3, $4, $5, $6::jsonb)`,
      [p.inboxId ?? null, p.ruleId ?? null, p.chatJid ?? null, p.actor, p.action, JSON.stringify(p.details ?? {})]
    );
  } catch (e: any) {
    console.error('[policy event]', e?.message);
  }
  try {
    await writeAudit(
      policyEventAuditActor(p.actor),
      `inbox.policy.${p.action}`,
      p.inboxId ? 'inbox' : 'settings',
      p.inboxId ?? 'inbox_policy',
      {
        action: p.action,
        actor: p.actor,
        rule_id: p.ruleId ?? null,
        chat_jid: p.chatJid ?? null,
        ...(p.details ?? {}),
      }
    );
  } catch (e: any) {
    console.error('[policy event audit]', e?.message);
  }
}

const AUTO_OPEN_MODES = ['read', 'participate', 'participate_reply'];
const AUTO_OPEN_AUDIENCE_TYPES = ['all', 'roles', 'staff', 'trainees'];

/**
 * التحقق الشكلي من جسم قاعدة استجابة (منح وصول تلقائي) — يعيد سبب الرفض أو null.
 * يعيش هنا لا في route.ts: ‏Next.js يرفض أي تصدير إضافي من ملف مسار،
 * ومسار [ruleId] يحتاج الدالة نفسها (نُقلت في المرحلة 5 بعد أن كشف بناء
 * الإنتاج رفض المسار لها).
 */
export function validateRuleBody(body: any): string | null {
  if (!body || typeof body !== 'object') return 'جسم القاعدة مطلوب';
  if (typeof body.name !== 'string' || body.name.trim() === '') return 'اسم القاعدة مطلوب';
  if (body.mode !== undefined && !AUTO_OPEN_MODES.includes(body.mode)) return 'أثر القاعدة غير صالح — القيم: read / participate / participate_reply';
  if (body.audience !== undefined) {
    const a = body.audience;
    if (!a || typeof a !== 'object' || !AUTO_OPEN_AUDIENCE_TYPES.includes(a.type)) return 'نوع جمهور القاعدة غير صالح';
    if (a.type === 'roles' && !Array.isArray(a.role_keys)) return 'جمهور الأدوار يتطلب role_keys';
    if (a.type === 'staff' && !Array.isArray(a.staff_ids)) return 'جمهور الموظفين يتطلب staff_ids';
  }
  if (body.filters !== undefined && (typeof body.filters !== 'object' || Array.isArray(body.filters))) return 'مرشحات القاعدة غير صالحة';
  if (body.schedule !== undefined && (typeof body.schedule !== 'object' || Array.isArray(body.schedule))) return 'جدولة القاعدة غير صالحة';
  if (body.grant_ttl_hours !== undefined && body.grant_ttl_hours !== null && (!Number.isInteger(body.grant_ttl_hours) || body.grant_ttl_hours < 1)) {
    return 'مدة المنح بالساعات يجب أن تكون عدداً صحيحاً موجباً أو فارغة (حتى الحل)';
  }
  if (body.priority !== undefined && !Number.isInteger(body.priority)) return 'أولوية القاعدة يجب أن تكون عدداً صحيحاً';
  return null;
}

/** التحقق الشكلي الخفيف من قسم سياسة قبل كتابته — يعيد سبب الرفض أو null */
export function validatePolicySection(section: PolicySection, value: any): string | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return 'قيمة القسم يجب أن تكون كائن إعدادات';
  }
  if (section === 'visibility') {
    if (value.mode !== undefined && !['hidden', 'visible_readonly'].includes(value.mode)) {
      return 'وضع الرؤية غير صالح — القيم المقبولة: hidden أو visible_readonly';
    }
    if (value.keep_request_options !== undefined && typeof value.keep_request_options !== 'boolean') {
      return 'خيار إبقاء خيارات الطلبات يجب أن يكون قيمة منطقية';
    }
    const learning = value.learning;
    if (learning !== undefined) {
      if (!learning || typeof learning !== 'object' || Array.isArray(learning)) return 'إعدادات وضع التعلم غير صالحة';
      if (learning.enabled !== undefined && typeof learning.enabled !== 'boolean') return 'تفعيل وضع التعلم يجب أن يكون قيمة منطقية';
      if (learning.staff_ids !== undefined && !Array.isArray(learning.staff_ids)) return 'قائمة المتعلمين يجب أن تكون مصفوفة معرفات';
    }
  }
  return null;
}
