/**
 * R-1 — كتالوج قسم التقارير (دراسة قسم التقارير، القسم 2): ثماني عائلات.
 * تعريفات نقية بلا أي IO: كل تقرير يعلن صيغته («كيف يُحسب؟») ومصدره ونطاق
 * رؤيته ومرشحاته، وما كان غير قابل للحساب اليوم بصدق يعلن فجوته باسمها
 * (لا أرقام مخترعة — قاعدة الدراسة الحاكمة).
 *
 * ملاحظة عدّ موثّقة: جداول عائلات الدراسة تجمع 36 تقريراً (أ7+ب6+ج4+د4+
 * هـ5+و4+ز3+ح3) بينما يقول عنوانها 33 — بُنيت الجداول كما هي.
 * القابل للحساب اليوم من الجداول الحية: 34. المصرّح بفجوته: هـ-5 (G-6)
 * وح-3 (أحداث LiveKit).
 */

export type ReportScope = 'all' | 'team' | 'own';
export type ReportKind = 'series' | 'table' | 'heatmap' | 'snapshot';

export interface ReportGap {
  /** عنوان الفجوة كما يظهر للمستخدم */
  title: string;
  /** شرح صادق: ما الناقص، ومتى يبدأ القياس */
  detail: string;
}

export interface ReportDef {
  key: string;
  code: string;
  family: string;
  title: string;
  /** صيغة الحساب بعبارة يفهمها القارئ — تظهر في الواجهة وفي التصدير */
  formula: string;
  kind: ReportKind;
  /** صلاحية إضافية فوق صلاحيات نطاق الرؤية (reports.view_*) */
  minPermission: string | null;
  /** النطاقات التي يدعمها التقرير */
  scopes: ReportScope[];
  /** هل يستخدم النطاق الزمني؟ (false = لقطة لحظية) */
  ranged: boolean;
  filters: Array<'line' | 'staff' | 'group'>;
  /** يظهر في «تقاريري» بنطاق الذات */
  mine: boolean;
  gap?: ReportGap;
}

export interface ReportFamily {
  key: string;
  code: string;
  title: string;
  source: string;
}

export const REPORT_FAMILIES: ReportFamily[] = [
  { key: 'ops', code: 'أ', title: 'عمليات الصندوق الوارد وأداء المحادثات', source: 'hub.messages + hub.conversations' },
  { key: 'staff', code: 'ب', title: 'أداء الموظفين', source: 'hub.messages + hub.conversations + hub.tasks' },
  { key: 'tasks', code: 'ج', title: 'المهام', source: 'hub.tasks + hub.task_events' },
  { key: 'customers', code: 'د', title: 'العملاء وجهات الاتصال', source: 'hub.contacts + hub.conversations' },
  { key: 'lines', code: 'هـ', title: 'صحة الخطوط والقنوات', source: 'hub.lines + hub.messages' },
  { key: 'audit', code: 'و', title: 'الأمن والتدقيق', source: 'hub.audit_log' },
  { key: 'system', code: 'ز', title: 'استخدام النظام والوحدات', source: 'نشاط مشتق + الإشعارات + hub.feature_modules' },
  { key: 'meetings', code: 'ح', title: 'الاجتماعات', source: 'hub.meetings + hub.meeting_deliveries' },
];

const ALL: ReportScope[] = ['all', 'team', 'own'];
const MGR: ReportScope[] = ['all', 'team'];

export const REPORTS: ReportDef[] = [
  // ─── العائلة أ — عمليات الصندوق الوارد ─────────────────────────────────
  {
    key: 'msg_traffic', code: 'أ-1', family: 'ops', title: 'حركة الرسائل',
    formula: 'عدد رسائل hub.messages مجزأة بالاتجاه (وارد/صادر) وبين يدوي وآلي (is_auto)، مجمّعة بحبيبية الفترة وبتوقيت دمشق.',
    kind: 'series', minPermission: null, scopes: ALL, ranged: true,
    filters: ['line', 'group'], mine: false,
  },
  {
    key: 'first_response', code: 'أ-2', family: 'ops', title: 'زمن أول رد',
    formula: 'لكل محادثة فيها وارد وصادر منسوب لموظف: أول صادرة لاحقة لأول واردة (بأوقات واتساب الفعلية حيثما وُجدت في raw_payload)؛ يُعرض الوسيط وp90 ونسبة الالتزام بهدف أول الرد (هدف الموظف الفردي، وإلا الافتراضي العام).',
    kind: 'series', minPermission: null, scopes: ALL, ranged: true,
    filters: ['line'], mine: true,
  },
  {
    key: 'resolution', code: 'أ-3', family: 'ops', title: 'زمن الحل والإغلاق',
    formula: 'للمحادثات المحلولة في الفترة: resolved_at − created_at (وسيط وp90)، مع عدد الجديدة مقابل المحلولة لكل فترة جزئية.',
    kind: 'series', minPermission: null, scopes: MGR, ranged: true,
    filters: ['line'], mine: false,
  },
  {
    key: 'abandoned', code: 'أ-4', family: 'ops', title: 'المحادثات المتروكة والانتظار',
    formula: 'لقطة لحظية: محادثات مفتوحة آخر رسالة فيها من العميل ولم يصلها أي رد صادر بعدها، مرتبة بأقدم انتظار — نفس منطق لوحة الإدارة.',
    kind: 'snapshot', minPermission: null, scopes: MGR, ranged: false,
    filters: ['line'], mine: false,
  },
  {
    key: 'sla_breaches', code: 'أ-5', family: 'ops', title: 'خرق SLA',
    formula: 'لقطة لحظية: محادثات مفتوحة تجاوز بقاؤها في حالتها الحالية حد sla_minutes المعرف لحالتها في status_definitions. زمن البقاء في الحالة يُقدَّر من آخر تحديث للمحادثة (updated_at) — تقدير مصرّح به لا سجل حالات.',
    kind: 'snapshot', minPermission: null, scopes: MGR, ranged: false,
    filters: ['line'], mine: false,
  },
  {
    key: 'peak_hours', code: 'أ-6', family: 'ops', title: 'فترات الذروة',
    formula: 'عدد الرسائل الواردة في الفترة موزعة على ساعة اليوم × يوم الأسبوع بتوقيت دمشق.',
    kind: 'heatmap', minPermission: null, scopes: MGR, ranged: true,
    filters: ['line'], mine: false,
  },
  {
    key: 'status_tags_mix', code: 'أ-7', family: 'ops', title: 'توزيع الحالات والوسوم',
    formula: 'لقطة لحظية: حصص حالات المحادثات الحالية ووسومها الأكثر استعمالاً (من مصفوفة tags على المحادثة)، مع سلسلة المحادثات الجديدة بحسب حالتها الحالية.',
    kind: 'series', minPermission: null, scopes: MGR, ranged: true,
    filters: ['line'], mine: false,
  },

  // ─── العائلة ب — أداء الموظفين ────────────────────────────────────────
  {
    key: 'my_card', code: 'ب-1', family: 'staff', title: 'بطاقة أداء الموظف',
    formula: 'أرقام موظف واحد في الفترة: رسائله الصادرة، محادثاته المسندة والمحلولة، وسيط أول رده، مهامه المنجزة — نفس صيغ العائلتين أ وج مقيدة بهذا الموظف.',
    kind: 'series', minPermission: null, scopes: ALL, ranged: true,
    filters: ['staff'], mine: true,
  },
  {
    key: 'team_compare', code: 'ب-2', family: 'staff', title: 'مقارنة الفريق',
    formula: 'مقاييس بطاقة الأداء نفسها لكل موظف في النطاق، مع صف متوسط الفريق للمقارنة.',
    kind: 'table', minPermission: null, scopes: MGR, ranged: true,
    filters: [], mine: false,
  },
  {
    key: 'load_distribution', code: 'ب-3', family: 'staff', title: 'توزيع الحمل',
    formula: 'لقطة لحظية: المحادثات المفتوحة المسندة حالياً لكل موظف، وعدد غير المسندة — لكشف الاختناق والفراغ.',
    kind: 'snapshot', minPermission: null, scopes: MGR, ranged: false,
    filters: [], mine: false,
  },
  {
    key: 'frt_compliance', code: 'ب-4', family: 'staff', title: 'الالتزام بهدف أول الرد',
    formula: 'لكل موظف: نسبة محادثاته التي جاء أول ردها ضمن هدفه (target_first_response_sec الفردي، وإلا الافتراضي العام من إعدادات التقارير).',
    kind: 'table', minPermission: null, scopes: ALL, ranged: true,
    filters: ['staff'], mine: true,
  },
  {
    key: 'staff_activity_hours', code: 'ب-5', family: 'staff', title: 'النشاط الزمني للموظف',
    formula: 'توزيع الرسائل الصادرة المنسوبة للموظفين على ساعة اليوم × يوم الأسبوع في الفترة — نمط عمل مسجل لا مراقبة لحظية.',
    kind: 'heatmap', minPermission: null, scopes: MGR, ranged: true,
    filters: ['staff'], mine: false,
  },
  {
    key: 'auto_vs_human', code: 'ب-6', family: 'staff', title: 'الردود الآلية مقابل البشرية',
    formula: 'من الرسائل الصادرة في الفترة: حصة الآلية (is_auto = true) مقابل البشرية، لكل خط.',
    kind: 'series', minPermission: null, scopes: ['all'], ranged: true,
    filters: ['line'], mine: false,
  },

  // ─── العائلة ج — المهام ───────────────────────────────────────────────
  {
    key: 'tasks_throughput', code: 'ج-1', family: 'tasks', title: 'إنجاز المهام',
    formula: 'من أحداث hub.task_events في الفترة: المنشأة (created) والمنجزة (completed) والملغاة (انتقال إلى cancelled)؛ معدل الإنجاز = منجزة ÷ منشأة.',
    kind: 'series', minPermission: null, scopes: ALL, ranged: true,
    filters: ['staff'], mine: true,
  },
  {
    key: 'tasks_duration', code: 'ج-2', family: 'tasks', title: 'زمن إنجاز المهمة',
    formula: 'لكل مهمة منجزة في الفترة: زمن حدث الإتمام − زمن حدث الإنشاء من task_events؛ وسيط وp90 مجزأة بالأولوية.',
    kind: 'table', minPermission: null, scopes: MGR, ranged: true,
    filters: [], mine: false,
  },
  {
    key: 'tasks_overdue', code: 'ج-3', family: 'tasks', title: 'التأخر والاختناق',
    formula: 'لقطة لحظية: مهام مفتوحة تجاوزت due_at (متأخرة) ومهام محظورة (blocked) مع أعمارها ومسنَديها.',
    kind: 'snapshot', minPermission: null, scopes: ALL, ranged: false,
    filters: ['staff'], mine: true,
  },
  {
    key: 'tasks_productivity', code: 'ج-4', family: 'tasks', title: 'إنتاجية المهام للموظف',
    formula: 'لكل مسنَد إليه في الفترة: مهام منجزة (من حدث الإتمام) ومفتوحة ومتأخرة حالياً، وتعليقاته وعناصر قوائم التحقق المكتملة.',
    kind: 'table', minPermission: null, scopes: ALL, ranged: true,
    filters: ['staff'], mine: true,
  },

  // ─── العائلة د — العملاء ──────────────────────────────────────────────
  {
    key: 'customers_growth', code: 'د-1', family: 'customers', title: 'نمو قاعدة العملاء',
    formula: 'جهات اتصال جديدة (contacts.created_at) في الفترة، بمصادرها (source)، ونسبة أرقامها الموثقة واتساب من contact_phones.wa_status.',
    kind: 'series', minPermission: null, scopes: ['all'], ranged: true,
    filters: [], mine: false,
  },
  {
    key: 'customers_activity', code: 'د-2', family: 'customers', title: 'نشاط العملاء',
    formula: 'عملاء لهم محادثات في الفترة، والمتكررون (أكثر من محادثة)، وشرائح النشاط من آخر تفاعل (آخر last_message_at لمحادثات العميل): نشط ≤ 30 يوماً، هادئ ≤ 90، خامل أكثر.',
    kind: 'table', minPermission: null, scopes: MGR, ranged: true,
    filters: [], mine: false,
  },
  {
    key: 'customers_quality', code: 'د-3', family: 'customers', title: 'جودة بيانات الاتصال',
    formula: 'اكتمال البيانات على hub.contacts: بلا اسم، بلا شركة، أرقام لم تُفحص واتساب (contact_phones)، ومجموعات أرقام مكررة (نفس normalized_phone لأكثر من جهة). لا توجد جداول دفعات استيراد في القاعدة الحية، فنتائج الاستيراد ليست جزءاً من هذا التقرير.',
    kind: 'table', minPermission: null, scopes: ['all'], ranged: false,
    filters: [], mine: false,
  },
  {
    key: 'customers_top', code: 'د-4', family: 'customers', title: 'أكثر العملاء تفاعلاً',
    formula: 'لكل عميل في الفترة: عدد محادثاته ورسائله الواردة (رسائل محادثاته الواردة) وآخر تفاعل.',
    kind: 'table', minPermission: null, scopes: MGR, ranged: true,
    filters: [], mine: false,
  },

  // ─── العائلة هـ — الخطوط ──────────────────────────────────────────────
  {
    key: 'lines_cards', code: 'هـ-1', family: 'lines', title: 'بطاقة كل خط',
    formula: 'لكل خط: حالته الحالية من hub.lines، وارد/صادر الفترة، حصته من الحركة، وعدد محادثاته المفتوحة الآن.',
    kind: 'table', minPermission: null, scopes: ['all'], ranged: true,
    filters: [], mine: false,
  },
  {
    key: 'lines_daily_cap', code: 'هـ-2', family: 'lines', title: 'استهلاك السقف اليومي',
    formula: 'لقطة اليوم (دمشق): صادر اليوم لكل خط ÷ سقفه daily_cap، مع تنبيه عند 80٪ و100٪. خط بلا سقف معلن يظهر «بلا سقف».',
    kind: 'snapshot', minPermission: null, scopes: ['all'], ranged: false,
    filters: [], mine: false,
  },
  {
    key: 'lines_failures', code: 'هـ-3', family: 'lines', title: 'فشل الإرسال',
    formula: 'رسائل صادرة حالتها failed ونسبتها من كل الصادر، مجزأة بالخط والزمن.',
    kind: 'series', minPermission: null, scopes: ['all'], ranged: true,
    filters: ['line'], mine: false,
  },
  {
    key: 'lines_delivery', code: 'هـ-4', family: 'lines', title: 'التسليم والقراءة (لحظي)',
    formula: 'التوزيع الحالي لحالات الصادر في الفترة (أُرسلت/سُلّمت/قُرئت/فشلت) من messages.status — لقطة لحظية لا سلسلة زمنية: الحالات تُحدَّث في مكانها ولا تُحفظ تواريخ انتقالاتها بعد.',
    kind: 'table', minPermission: null, scopes: ['all'], ranged: true,
    filters: ['line'], mine: false,
  },
  {
    key: 'lines_outages', code: 'هـ-5', family: 'lines', title: 'انقطاعات الخطوط',
    formula: '', kind: 'table', minPermission: null, scopes: ['all'], ranged: true,
    filters: [], mine: false,
    gap: {
      title: 'يبدأ القياس من تفعيل كاتب أحداث الخطوط',
      detail: 'مدد توقف الخطوط تُشتق من جدول hub.line_events، وهو غير موجود في القاعدة الحية بعد. كاتب الأحداث مبني في الكود (R-0، من أحداث اتصال Evolution) ويبدأ الكتابة فور تطبيق مقترح SQL ‏Q-025 المعروض على المالك — وحتى ذلك اليوم لا يوجد تاريخ انقطاعات يمكن عرضه بصدق (فجوة G-6 في دراسة التقارير).',
    },
  },

  // ─── العائلة و — الأمن والتدقيق ───────────────────────────────────────
  {
    key: 'audit_activity', code: 'و-1', family: 'audit', title: 'نشاط التدقيق',
    formula: 'أحداث hub.audit_log في الفترة بالفاعل والفعل والهدف وعنوان IP. التغطية مصرّح بها: تسجل المسارات التي تستدعي writeAudit (بيان تغطية R-0) لا كل فعل في النظام.',
    kind: 'table', minPermission: 'audit.view', scopes: ['all'], ranged: true,
    filters: [], mine: false,
  },
  {
    key: 'audit_permissions', code: 'و-2', family: 'audit', title: 'تغييرات الصلاحيات والأدوار',
    formula: 'أحداث التدقيق المتعلقة بالأذونات والأدوار في الفترة، وتجاوزات الصلاحيات الفردية النشطة حالياً (staff_permission_overrides) بمن وضعها وسببها.',
    kind: 'table', minPermission: 'audit.view', scopes: ['all'], ranged: true,
    filters: [], mine: false,
  },
  {
    key: 'audit_trash', code: 'و-3', family: 'audit', title: 'الحذف والتطهير',
    formula: 'أحداث التدقيق المتعلقة بالحذف والاستعادة والتطهير النهائي في الفترة، بفاعليها وأهدافها.',
    kind: 'table', minPermission: 'audit.view', scopes: ['all'], ranged: true,
    filters: [], mine: false,
  },
  {
    key: 'audit_access_requests', code: 'و-4', family: 'audit', title: 'محاولات وطلبات الوصول',
    formula: 'طلبات الوصول والإسناد في hub.line_send_requests: حالتها وقراراتها (decided_by/decided_at) وزمن القرار من الإنشاء.',
    kind: 'table', minPermission: 'audit.view', scopes: ['all'], ranged: true,
    filters: [], mine: false,
  },

  // ─── العائلة ز — استخدام النظام ───────────────────────────────────────
  {
    key: 'system_adoption', code: 'ز-1', family: 'system', title: 'تبنّي المنصة',
    formula: 'موظفون نشطون في الفترة (أي نشاط مسجل: رسالة صادرة منسوبة، أو حدث مهمة، أو فعل مدقق) ÷ الموظفين الفعّالين، مع توزيع النشاط على الوحدات التشغيلية.',
    kind: 'table', minPermission: null, scopes: ['all'], ranged: true,
    filters: [], mine: false,
  },
  {
    key: 'system_notifications', code: 'ز-2', family: 'system', title: 'الإشعارات',
    formula: 'إشعارات public.notifications (الجدول الحي الذي يكتب فيه النظام) في الفترة بأنواعها ونسبة قراءتها (read_at)، وعدد اشتراكات Push المسجلة.',
    kind: 'table', minPermission: null, scopes: ['all'], ranged: true,
    filters: [], mine: false,
  },
  {
    key: 'system_modules', code: 'ز-3', family: 'system', title: 'خريطة الوحدات',
    formula: 'حالة وحدات hub.feature_modules كما هي مسجلة في القاعدة (حية/تجريبية/قريباً) وصلاحية كل وحدة — تقرير حالة منتج لا استخدام.',
    kind: 'table', minPermission: null, scopes: ['all'], ranged: false,
    filters: [], mine: false,
  },

  // ─── العائلة ح — الاجتماعات ───────────────────────────────────────────
  {
    key: 'meetings_activity', code: 'ح-1', family: 'meetings', title: 'نشاط الاجتماعات',
    formula: 'اجتماعات hub.meetings المجدولة في الفترة (starts_at): قادمة مقابل انقضى وقتها، داخلية مقابل مرتبطة بعميل (contact_id)، ولكل منظم. لا توجد حالة حضور فعلية — «انقضى وقتها» لا تعني «انعقدت».',
    kind: 'table', minPermission: null, scopes: ['all'], ranged: true,
    filters: [], mine: false,
  },
  {
    key: 'meetings_delivery', code: 'ح-2', family: 'meetings', title: 'تسليم روابط العملاء',
    formula: 'من hub.meeting_deliveries: نسبة المرسلة بنجاح (status = sent)، وأخطاء الإرسال، لكل قناة.',
    kind: 'table', minPermission: null, scopes: ['all'], ranged: true,
    filters: [], mine: false,
  },
  {
    key: 'meetings_attendance', code: 'ح-3', family: 'meetings', title: 'الحضور الفعلي والمدد',
    formula: '', kind: 'table', minPermission: null, scopes: ['all'], ranged: true,
    filters: [], mine: false,
    gap: {
      title: 'يبدأ القياس من تسجيل أحداث LiveKit',
      detail: 'الحضور الفعلي يحتاج أحداث انضمام/مغادرة من LiveKit (من انضم وكم بقي). المكتب الصوتي VO-1 حيّ، لكن أحداث الانضمام لا تُحفظ في قاعدة البيانات بعد — تُبنى مع VO-2. حتى ذلك اليوم لا يوجد مصدر صادق لهذا التقرير.',
    },
  },
];

export function getReportDef(key: string): ReportDef | undefined {
  return REPORTS.find((r) => r.key === key);
}

export function getFamily(key: string): ReportFamily | undefined {
  return REPORT_FAMILIES.find((f) => f.key === key);
}

/** أعلى نطاق يسمح به حامل الصلاحيات: view_all ← الكل، view_team ← الفريق، view_own ← الذات */
export function maxScopeFor(perms: { viewAll: boolean; viewTeam: boolean; viewOwn: boolean }): ReportScope | null {
  if (perms.viewAll) return 'all';
  if (perms.viewTeam) return 'team';
  if (perms.viewOwn) return 'own';
  return null;
}

const SCOPE_RANK: Record<ReportScope, number> = { own: 0, team: 1, all: 2 };

/**
 * حسم النطاق الفعّال: المطلوب مقصوصاً بسقف صلاحية المشاهد وبما يدعمه
 * التقرير نفسه. يعيد null إن كان التقرير لا يدعم أي نطاق متاح للمشاهد.
 */
export function resolveScope(
  def: ReportDef,
  maxScope: ReportScope,
  requested?: string | null,
): ReportScope | null {
  const supported = def.scopes.filter((s) => SCOPE_RANK[s] <= SCOPE_RANK[maxScope]);
  if (supported.length === 0) return null;
  if (requested && (requested === 'all' || requested === 'team' || requested === 'own')) {
    if (supported.includes(requested)) return requested;
  }
  // الافتراضي: أعلى نطاق مدعوم
  return supported.sort((a, b) => SCOPE_RANK[b] - SCOPE_RANK[a])[0];
}
