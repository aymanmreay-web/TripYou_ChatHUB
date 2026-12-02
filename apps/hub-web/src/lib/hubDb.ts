import { supabase } from './supabase';

/**
 * طبقة الوصول لبيانات الإدارة (الصناديق، هوية الشركة، الوسوم، الحالات).
 * كل دالة ترمي Error برسالة واضحة عند أي فشل — لا يُبتلع أي خطأ.
 */

const errMsg = (e: any): string => (e?.message as string) || 'تعذّر الاتصال بقاعدة البيانات';

function check<T>(res: { data: T | null; error: any }): T {
  if (res.error) throw new Error(errMsg(res.error));
  return res.data as T;
}

/* ───────────────────────── الخطوط ───────────────────────── */

export interface LineOption {
  id: string;
  name: string;
}

export async function fetchLines(): Promise<LineOption[]> {
  const rows = check(
    await supabase.from('lines').select('id, instance_name, title_ar').order('created_at')
  ) as any[];
  return (rows ?? []).map((l) => ({ id: l.id, name: l.title_ar || l.instance_name }));
}

/* ───────────────────────── الصناديق ───────────────────────── */

export interface InboxRow {
  id: string;
  name_ar: string;
  description: string;
  color_hex: string;
  filter_type: 'all' | 'dm' | 'groups' | 'tags';
  line_ids: string[];
  /** وسوم الصندوق (hub.inbox_tags، ترحيل 0025) — نوع فقط في المرحلة 1:
   *  القراءة/الكتابة عبر API الصناديق الجديد، وsaveInbox لا يزامنها بعد */
  tag_ids?: string[];
  staff_count: number;
  /** مشرف الصندوق المسجل (ASSIGN-FIX) — undefined = لا تلمسه عند الحفظ */
  supervisor_id?: string | null;
}

export async function fetchInboxes(): Promise<InboxRow[]> {
  const [ib, il, ia] = await Promise.all([
    supabase.from('inboxes').select('*').order('sort_order').order('created_at'),
    supabase.from('inbox_lines').select('inbox_id, line_id'),
    supabase.from('inbox_access').select('inbox_id'),
  ]);
  const inboxes = check(ib) as any[];
  const links = check(il) as any[];
  const access = check(ia) as any[];

  return (inboxes ?? []).map((r) => ({
    id: r.id,
    name_ar: r.name_ar,
    description: r.description || '',
    color_hex: r.color || '#8b5cf6',
    filter_type: (r.filter_type || 'all') as InboxRow['filter_type'],
    line_ids: (links ?? []).filter((x) => x.inbox_id === r.id).map((x) => x.line_id),
    staff_count: (access ?? []).filter((x) => x.inbox_id === r.id).length,
    supervisor_id: r.supervisor_id ?? null,
  }));
}

export async function saveInbox(inbox: InboxRow, isNew: boolean, nextSortOrder = 0): Promise<void> {
  const payload: Record<string, any> = {
    name_ar: inbox.name_ar.trim(),
    description: inbox.description,
    color: inbox.color_hex,
    filter_type: inbox.filter_type,
  };
  // الحفاظ على مشرف الصندوق عند أي حفظ (ASSIGN-FIX) — يُضمَّن فقط إن حُمل فعلاً
  if (inbox.supervisor_id !== undefined) payload.supervisor_id = inbox.supervisor_id;

  let inboxId = inbox.id;
  if (isNew) {
    const row = check(
      await supabase
        .from('inboxes')
        .insert({ ...payload, key: `inbox_${Date.now().toString(36)}`, sort_order: nextSortOrder })
        .select('id')
        .single()
    ) as any;
    inboxId = row.id;
  } else {
    const rows = check(
      await supabase.from('inboxes').update(payload).eq('id', inbox.id).select('id')
    ) as any[];
    if (!rows || rows.length === 0) throw new Error('لم يتم العثور على الصندوق أو لا تملك صلاحية تعديله');
  }

  // مزامنة الخطوط التابعة
  check(await supabase.from('inbox_lines').delete().eq('inbox_id', inboxId).select('inbox_id'));
  if (inbox.line_ids.length > 0) {
    check(
      await supabase
        .from('inbox_lines')
        .insert(inbox.line_ids.map((line_id) => ({ inbox_id: inboxId, line_id })))
        .select('inbox_id')
    );
  }
}

export async function deleteInbox(id: string): Promise<void> {
  check(await supabase.from('inboxes').delete().eq('id', id).select('id'));
}

/* ───────────────────────── هوية الشركة ───────────────────────── */

export interface CompanyRow {
  company_name: string;
  platform_title: string;
  logo_url: string | null;
  support_email: string;
  support_phone: string;
}

export async function fetchCompany(): Promise<CompanyRow | null> {
  const r = check(await supabase.from('company_settings').select('*').eq('id', 1).maybeSingle()) as any;
  if (!r) return null;
  return {
    company_name: r.company_name || '',
    platform_title: r.platform_name || '',
    logo_url: r.logo_url || null,
    support_email: r.contact_email || '',
    support_phone: r.contact_phone || '',
  };
}

/**
 * @deprecated FIX-INBOX-2: عميل المتصفح (anon) لا يملك تحديث
 * hub.company_settings في RLS — هذا المسار يصيب صفر صفوف دائماً.
 * الحفظ الرسمي عبر POST /api/settings/company (الخادم + settings.manage).
 * تبقى الدالة للقراءة التاريخية فقط؛ لا تستخدمها في مسارات جديدة.
 */
export async function saveCompany(c: CompanyRow): Promise<void> {
  const rows = check(
    await supabase
      .from('company_settings')
      .update({
        company_name: c.company_name,
        platform_name: c.platform_title,
        logo_url: c.logo_url,
        contact_email: c.support_email,
        contact_phone: c.support_phone,
      })
      .eq('id', 1)
      .select('id')
  ) as any[];
  if (!rows || rows.length === 0) throw new Error('تعذّر حفظ إعدادات الشركة');
}

export async function uploadLogo(file: File): Promise<string> {
  const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '');
  const path = `logo-${Date.now()}.${ext || 'png'}`;
  const { error } = await supabase.storage
    .from('branding')
    .upload(path, file, { upsert: true, contentType: file.type || undefined });
  if (error) throw new Error(errMsg(error));
  return supabase.storage.from('branding').getPublicUrl(path).data.publicUrl;
}

/* ───────────────────────── الوسوم ───────────────────────── */

export interface TagRow {
  id: string;
  name: string;
  hex_color: string;
  count: number;
  /** نطاق التطبيق: contact | conversation | both (م8: الوسوم الموسعة) */
  scope?: 'contact' | 'conversation' | 'both';
  /** تصنيف الوسم (FIX-TAGS) — null قبل تطبيق مقترح التصنيفات أو بلا تصنيف صريح ⇒ «عام» */
  category_key?: string | null;
  /** وصف الوسم (FIX-TAGS) — يأتي مع مقترح التصنيفات؛ قبله null */
  description?: string | null;
  /** نشط/مؤرشف — عمود حي في hub_tags؛ المؤرشف لا يظهر في المنتقيات */
  is_active: boolean;
  /** TAGS-V3: عدّادات استخدام منفصلة لكل سطح (count = مجموعها) */
  conv_count?: number;
  contact_count?: number;
  campaign_count?: number;
  task_count?: number;
}

export async function fetchTags(): Promise<TagRow[]> {
  const [tg, ct] = await Promise.all([
    supabase.from('hub_tags').select('*').neq('kind', 'whatsapp').order('sort_order').order('created_at'),
    supabase.from('conversation_tags').select('tag_id'),
  ]);
  const tags = check(tg) as any[];
  const usedConv = (ct.data ?? []) as any[]; // صامت إن لم يكن الجدول موجوداً

  // جلب contact_tags بشكل مستقل (قد لا يكون الجدول موجوداً حتى تُنفَّذ migration)
  let usedContact: any[] = [];
  try {
    const ctt = await supabase.from('contact_tags').select('tag_id');
    usedContact = (ctt.data ?? []) as any[];
  } catch { /* contact_tags غير موجود بعد — يُعاد بعد المايقريشن */ }

  // TAGS-V3: روابط الحملات والمهام (جدولا hub.campaign_tags / hub.task_tags)
  let usedCampaign: any[] = [];
  let usedTask: any[] = [];
  try {
    const cpt = await supabase.from('campaign_tags').select('tag_id');
    usedCampaign = (cpt.data ?? []) as any[];
  } catch { /* الجدول غير موجود — العدّاد صفر */ }
  try {
    const tst = await supabase.from('task_tags').select('tag_id');
    usedTask = (tst.data ?? []) as any[];
  } catch { /* الجدول غير موجود — العدّاد صفر */ }

  const countFor = (rows: any[], id: string) => rows.filter((u) => u.tag_id === id).length;

  return (tags ?? []).map((t) => {
    const conv = countFor(usedConv ?? [], t.id);
    const contact = countFor(usedContact, t.id);
    const campaign = countFor(usedCampaign, t.id);
    const task = countFor(usedTask, t.id);
    return {
      id: t.id,
      name: t.name_ar || t.name || t.key || '',
      hex_color: t.color || t.hex_color || '#8b5cf6',
      scope: (t.scope as TagRow['scope']) || 'both',
      // select * يعيد category_key/description عبر العرض المُصلَح (TAGS-V3)؛ قبلها undefined ⇒ null
      category_key: (t.category_key as string | null | undefined) ?? null,
      description: (t.description as string | null | undefined) ?? null,
      is_active: t.is_active !== false,
      conv_count: conv,
      contact_count: contact,
      campaign_count: campaign,
      task_count: task,
      count: conv + contact + campaign + task,
    };
  });
}

export async function createTag(
  name: string,
  hex: string,
  sortOrder = 0,
  scope: 'contact' | 'conversation' | 'both' = 'both',
  categoryKey?: string | null,
  description?: string | null
): Promise<void> {
  const payload: Record<string, any> = {
    key: `tag_${Date.now().toString(36)}`,
    name_ar: name.trim(),
    color: hex,
    kind: 'custom',
    sort_order: sortOrder,
    scope,
  };
  // لا نرسل category_key/description إلا عندما يمرّرهما المستدعي صراحة (التصنيفات مفعّلة)
  if (categoryKey !== undefined) payload.category_key = categoryKey;
  if (description !== undefined) payload.description = description;
  check(
    await supabase
      .from('hub_tags')
      .insert(payload)
      .select('id')
  );
}

export async function updateTag(
  id: string,
  name: string,
  hex: string,
  scope?: 'contact' | 'conversation' | 'both',
  categoryKey?: string | null,
  opts?: { description?: string | null; isActive?: boolean }
): Promise<void> {
  const payload: Record<string, any> = { name_ar: name.trim(), color: hex };
  if (scope) payload.scope = scope;
  if (categoryKey !== undefined) payload.category_key = categoryKey;
  if (opts?.description !== undefined) payload.description = opts.description;
  // is_active عمود حي — الأرشفة/الاستعادة تعمل قبل مقترح التصنيفات وبعده
  if (opts?.isActive !== undefined) payload.is_active = opts.isActive;
  const rows = check(
    await supabase.from('hub_tags').update(payload).eq('id', id).select('id')
  ) as any[];
  if (!rows || rows.length === 0) throw new Error('الوسم غير موجود');
}

/** أرشفة وسم أو استعادته (FIX-TAGS) — بديل الحذف الآمن: الارتباطات تبقى */
export async function setTagActive(id: string, isActive: boolean): Promise<void> {
  const rows = check(
    await supabase.from('hub_tags').update({ is_active: isActive }).eq('id', id).select('id')
  ) as any[];
  if (!rows || rows.length === 0) throw new Error('الوسم غير موجود');
}

export async function deleteTag(id: string): Promise<void> {
  check(await supabase.from('hub_tags').delete().eq('id', id).select('id'));
}

/* ───────────────────────── الحالات ───────────────────────── */

export interface StatusRow {
  key: string; // code بحروف صغيرة
  title_ar: string;
  title_en: string; // code
  description_ar: string;
  hex_color: string;
  sla_max_minutes: number;
  ordinal: number;
  is_custom: boolean;
}

export async function fetchStatuses(): Promise<StatusRow[]> {
  // FIX-TAGS + تنسيق DB-FIX: عند الفحص الحي الأخير (2026-11-24) أعمدة
  // status_definitions الحية هي: code, title_ar, description, color,
  // sla_minutes, sort_order, is_system, is_active — بلا ordinal.
  // الترتيب القديم بـ .order('ordinal') كان يولّد خطأ SQL
  // "column status_definitions.ordinal does not exist" ويُسقط تحميل الصفحة.
  // التصميم الآمن في العالمين: لا نطلب ordinal في استعلام الترتيب أبداً
  // (نرتّب بـ sort_order + created_at)، لكن إن أضاف DB-FIX عمود ordinal
  // وعبّأه، تفضّله قيمة ordinal هنا ويُعاد الفرز محلياً على القيمة الفعّالة
  // (ordinal ?? sort_order) — شبكة أمان تعمل قبل إضافة العمود وبعدها.
  const rows = check(await supabase.from('status_definitions').select('*').order('sort_order').order('created_at')) as any[];
  return (rows ?? []).map((s) => ({
    key: String(s.code || '').toLowerCase(),
    title_ar: s.title_ar || '',
    title_en: s.code || '',
    description_ar: s.description || '',
    hex_color: s.color || '#64748b',
    sla_max_minutes: s.sla_minutes ?? 0,
    ordinal: s.ordinal ?? s.sort_order ?? 0,
    is_custom: s.is_system === false,
  })).filter((s) => s.key) // استبعاد الصفوف الفارغة
    .sort((a, b) => a.ordinal - b.ordinal);
}

export async function saveStatus(s: StatusRow, isNew: boolean): Promise<void> {
  const code = s.key.toUpperCase();
  const payload = {
    title_ar: s.title_ar.trim(),
    description: s.description_ar,
    color: s.hex_color,
    sla_minutes: s.sla_max_minutes > 0 ? s.sla_max_minutes : null,
    sort_order: s.ordinal,
  };
  // FIX-TAGS (تدقيق انحراف المخطط + تنسيق DB-FIX): حُذفت مسارات الرجوع
  // القديمة — كانت ترجع إلى عمودَي key و is_custom غير الموجودَين في
  // المخطط الحي عند فحصَين حيَّين (2026-11-23 و2026-11-24؛ بقايا الشكل
  // القديم في db/supabase_master_setup.sql)، فلا تنفجر إلا بعد فشل المسار
  // الأساسي أصلاً، وحينها تُخفي الخطأ الحقيقي بخطأ عمود وهمي. منطقها كان
  // خاطئاً حتى لو وُجد العمودان (إعادة محاولة عند أي خطأ يحوي "code"،
  // وإخفاء أخطاء التحديث الحقيقية). الكود هنا لا يلمس العمودَين إطلاقاً،
  // فيبقى صحيحاً إن أضافهما DB-FIX لاحقاً أو لم يفعل. المسار الأساسي
  // يستخدم الأعمدة الحية فقط، وأي خطأ فيه يظهر كما هو.
  if (isNew) {
    // إنشاء حالة مخصصة جديدة
    check(
      await supabase.from('status_definitions').insert({
        ...payload,
        code,
        is_system: false,
      }).select('id')
    );
  } else {
    // تحديث موجود — بمطابقة code فقط (العمود الحي الوحيد للمفتاح)
    const rows = check(
      await supabase.from('status_definitions').update(payload).eq('code', code).select('id')
    ) as any[];
    if (!rows || rows.length === 0) throw new Error('الحالة غير موجودة أو لا توجد صلاحية للتعديل');
  }
}

export async function deleteStatus(key: string): Promise<void> {
  check(
    await supabase.from('status_definitions').delete().eq('code', key.toUpperCase()).eq('is_system', false).select('id')
  );
}

export async function reorderStatuses(list: StatusRow[]): Promise<void> {
  const results = await Promise.all(
    list.map((s) =>
      supabase.from('status_definitions').update({ sort_order: s.ordinal }).eq('code', s.key.toUpperCase())
    )
  );
  const failed = results.find((r) => r.error);
  if (failed) throw new Error(errMsg(failed.error));
}

/* ───────────────────────── الموظفون والأدوار ───────────────────────── */

export interface RoleRow {
  id: string;
  key: string;
  title_ar: string;
}

export interface StaffRow {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: string;
  role_title_ar: string;
  status: 'active' | 'suspended' | 'pending';
  line_ids: string[];
  inbox_ids: string[];
  can_lock_conversations: boolean;
  department_id: string | null;
  permissions_count: number;
}

export async function fetchRoles(): Promise<RoleRow[]> {
  const rows = check(await supabase.from('roles').select('id, key, title_ar').order('created_at')) as any[];
  return rows ?? [];
}

export async function fetchStaffAll(): Promise<StaffRow[]> {
  const [st, rl, rp, la, ia] = await Promise.all([
    supabase.from('staff').select('id, full_name, email, phone, status, role_id, can_lock_conversations, department_id').order('created_at'),
    supabase.from('roles').select('id, key, title_ar'),
    supabase.from('role_permissions').select('role_id'),
    supabase.from('line_access').select('staff_id, line_id'),
    supabase.from('inbox_access').select('staff_id, inbox_id'),
  ]);
  const staff = check(st) as any[];
  const roles = (check(rl) as any[]) ?? [];
  const perms = (check(rp) as any[]) ?? [];
  const lines = (check(la) as any[]) ?? [];
  const inboxes = (check(ia) as any[]) ?? [];
  return (staff ?? []).map((s) => {
    const role = roles.find((r) => r.id === s.role_id);
    return {
      id: s.id,
      name: s.full_name || s.email?.split('@')[0] || 'موظف',
      email: s.email || '',
      phone: s.phone || '',
      role: role?.key || 'observer',
      role_title_ar: role?.title_ar || '',
      status: (s.status === 'active' || s.status === 'pending' ? s.status : 'suspended') as StaffRow['status'],
      line_ids: lines.filter((x) => x.staff_id === s.id).map((x) => x.line_id),
      inbox_ids: inboxes.filter((x) => x.staff_id === s.id).map((x) => x.inbox_id),
      can_lock_conversations: !!s.can_lock_conversations,
      department_id: s.department_id || null,
      permissions_count: perms.filter((p) => p.role_id === s.role_id).length,
    };
  });
}

export async function setStaffStatus(id: string, status: StaffRow['status']): Promise<void> {
  const rows = check(await supabase.from('staff').update({ status }).eq('id', id).select('id')) as any[];
  if (!rows || rows.length === 0) throw new Error('لم يتم تحديث الموظف');
}

export async function saveStaffMember(m: StaffRow, isNew: boolean): Promise<void> {
  const roles = await fetchRoles();
  const role = roles.find((r) => r.key === m.role);
  if (!role) throw new Error('الدور غير موجود');
  const payload = {
    email: m.email.trim(),
    full_name: m.name.trim(),
    phone: m.phone || null,
    status: m.status,
    role_id: role.id,
    can_lock_conversations: m.can_lock_conversations,
      department_id: (m as any).department_id || null,
  };
  let id = m.id;
  if (isNew) {
    const row = check(await supabase.from('staff').insert(payload).select('id').single()) as any;
    id = row.id;
  } else {
    const rows = check(await supabase.from('staff').update(payload).eq('id', id).select('id')) as any[];
    if (!rows || rows.length === 0) throw new Error('لم يتم العثور على الموظف');
  }
  // ─── مزامنة آمنة للصلاحيات: upsert بدل حذف-شامل-ثم-إدراج ───
  // الحفظ المزدوج (نقرة ثانية أثناء الحفظ) كان يسبب:
  // "duplicate key value violates unique constraint line_access_pkey"
  // لأن حذفي النداءين يُنفذان قبل إدراجيهما. upsert يجعل الحفظ idempotent.
  // 1) حذف الأسطر المُلغاة فقط (ما كان مسنداً ولم يعد في القائمة الجديدة)
  if (m.line_ids.length > 0) {
    check(
      await supabase.from('line_access').delete().eq('staff_id', id).not('line_id', 'in', `(${m.line_ids.join(',')})`).select('staff_id')
    );
  } else {
    check(await supabase.from('line_access').delete().eq('staff_id', id).select('staff_id'));
  }
  // 2) إدراج/تحديث الأسطر الحالية — onConflict يبتلع التكرار بأمان
  if (m.line_ids.length > 0) {
    check(
      await supabase
        .from('line_access')
        .upsert(
          m.line_ids.map((line_id) => ({ staff_id: id, line_id, can_read: true, can_send: true })),
          { onConflict: 'staff_id,line_id' }
        )
        .select('staff_id')
    );
  }
  // 3) نفس المنطق لصناديق الوارد
  if (m.inbox_ids.length > 0) {
    check(
      await supabase.from('inbox_access').delete().eq('staff_id', id).not('inbox_id', 'in', `(${m.inbox_ids.join(',')})`).select('staff_id')
    );
  } else {
    check(await supabase.from('inbox_access').delete().eq('staff_id', id).select('staff_id'));
  }
  if (m.inbox_ids.length > 0) {
    check(
      await supabase
        .from('inbox_access')
        .upsert(
          m.inbox_ids.map((inbox_id) => ({ staff_id: id, inbox_id, can_reply: true, can_assign: false })),
          { onConflict: 'inbox_id,staff_id' }
        )
        .select('staff_id')
    );
  }
}
