/**
 * R-1 — محرك التقارير: حساب عند الطلب من الجداول الحية بصيغ الدراسة.
 * كل استعلام مقيد بنطاق زمني أقصاه 366 يوماً (params.ts) وبنطاق رؤية
 * مفروض خادمياً (scope.ts). لا قراءة لأي جدول 0006 (نائم حتى R-2)،
 * ولا كتابة في أي جدول — المحرك قارئ فقط.
 */
import { q } from '../pg';
import { FIRST_RESPONSE_CTES } from './firstResponse';
import { EFFECTIVE_AT_SQL } from './waTime';
import { getFamily, type ReportDef } from './catalog';
import type { NormalizedParams } from './params';
import { GRANULARITY_STEP, REPORTS_TIMEZONE } from './params';
import type { ScopeContext } from './scope';
import { formatDurationSec, formatMinutes } from './settings';
import {
  SCOPE_LABELS,
  type ReportResult,
  type ReportKpi,
} from './types';

const TZ = REPORTS_TIMEZONE;
const ROW_LIMIT = 300;

class Bag {
  vals: any[] = [];
  add(v: any): string {
    this.vals.push(v);
    return `$${this.vals.length}`;
  }
}

interface Ctx {
  def: ReportDef;
  p: NormalizedParams;
  scope: ScopeContext;
  frtTargetSec: number;
  bag: Bag;
}

const local = (expr: string) => `(${expr} at time zone '${TZ}')`;

/** قيد النطاق الزمني على عمود لحظي، بالتوقيت المحلي */
function rangeOn(ctx: Ctx, expr: string): string {
  const { bag, p } = ctx;
  return `${local(expr)} >= ${bag.add(p.range.fromLocal)}::timestamp and ${local(expr)} < ${bag.add(p.range.toLocal)}::timestamp`;
}

/** قيد الخط: مرشح الواجهة مقصوصاً بخطوط القسم عند team */
function lineOn(ctx: Ctx, col: string): string {
  const { bag, p, scope } = ctx;
  let sql = '';
  if (scope.scope === 'team') sql += ` and ${col} = any(${bag.add(scope.teamLineIds ?? [])}::uuid[])`;
  if (p.lineId) sql += ` and ${col} = ${bag.add(p.lineId)}::uuid`;
  return sql;
}

/** قيد مجموعة موظفين على عمود staff */
function staffOn(ctx: Ctx, col: string): string {
  const { bag, p, scope } = ctx;
  let sql = '';
  if (scope.scope === 'team') sql += ` and ${col} = any(${bag.add(scope.teamStaffIds ?? [])}::uuid[])`;
  if (scope.scope === 'own') sql += ` and ${col} = ${bag.add(scope.staffId)}::uuid`;
  if (p.staffId) sql += ` and ${col} = ${bag.add(p.staffId)}::uuid`;
  return sql;
}

/** قيد محادثات الذات: المحادثات المسندة لي حالياً */
function ownConvOn(ctx: Ctx, convCol: string): string {
  const { bag, scope } = ctx;
  if (scope.scope !== 'own') return '';
  return ` and ${convCol} in (select id from hub.conversations where assigned_staff_id = ${bag.add(scope.staffId)}::uuid)`;
}

const BUCKET_FMT: Record<string, string> = {
  hour: 'DD/MM HH24:00',
  day: 'YYYY-MM-DD',
  week: 'YYYY-MM-DD',
  month: 'YYYY-MM',
};

/** سلسلة دلاء كاملة للنطاق (تُصفَّر الفجوات في SQL بالربط الأيسر) */
function bucketsCte(ctx: Ctx): string {
  const { bag, p } = ctx;
  return `buckets as (
    select generate_series(
      date_trunc('${p.granularity}', ${bag.add(p.range.fromLocal)}::timestamp),
      date_trunc('${p.granularity}', ${bag.add(p.range.toLocal)}::timestamp - interval '1 second'),
      '${GRANULARITY_STEP[p.granularity]}'::interval) as b
  )`;
}
const bucketLabel = (ctx: Ctx, col = 'b') =>
  `to_char(${col}, '${BUCKET_FMT[ctx.p.granularity]}')`;

function baseResult(ctx: Ctx, partial: Partial<ReportResult>): ReportResult {
  const { def, p, scope } = ctx;
  return {
    key: def.key,
    code: def.code,
    title: def.title,
    family: def.family,
    familyTitle: '',
    formula: def.formula,
    kind: def.kind,
    generatedAt: new Date().toISOString(),
    timezone: TZ,
    rangeLabel: def.ranged ? p.range.label : 'لقطة لحظية — الآن',
    ranged: def.ranged,
    scope: scope.scope,
    scopeLabel: SCOPE_LABELS[scope.scope] + (scope.degradedToOwn ? ' (لا قسم مسجل لك — عُرضت بياناتك)' : ''),
    kpis: [],
    columns: [],
    rows: [],
    ...partial,
  };
}

const num = (v: any): number => (v === null || v === undefined ? 0 : Number(v));
const pct = (a: number, b: number): string => (b > 0 ? `${Math.round((a / b) * 1000) / 10}٪` : '—');

/* ═══════════════ العائلة أ — عمليات الصندوق الوارد ═══════════════ */

async function rMsgTraffic(ctx: Ctx): Promise<ReportResult> {
  const { bag, p } = ctx;
  const groupJoin = p.group !== null ? `join hub.conversations gc on gc.id = m.conversation_id and gc.is_group = ${bag.add(p.group)}` : '';
  const rows = await q<any>(
    `with ${bucketsCte(ctx)},
     agg as (
       select date_trunc('${p.granularity}', ${local('m.created_at')}) as b,
              count(*) filter (where m.direction = 'in')::int as vin,
              count(*) filter (where m.direction = 'out' and coalesce(m.is_auto, false) = false)::int as vout,
              count(*) filter (where m.direction = 'out' and m.is_auto = true)::int as vauto
       from hub.messages m ${groupJoin}
       where ${rangeOn(ctx, 'm.created_at')} ${lineOn(ctx, 'm.line_id')} ${ownConvOn(ctx, 'm.conversation_id')}
       group by 1
     )
     select ${bucketLabel(ctx)} as label,
            coalesce(a.vin, 0) as vin, coalesce(a.vout, 0) as vout, coalesce(a.vauto, 0) as vauto
     from buckets bk left join agg a on a.b = bk.b
     order by bk.b`,
    bag.vals,
  );
  const series = [
    { name: 'وارد', points: rows.map((r) => ({ label: r.label, value: num(r.vin) })) },
    { name: 'صادر يدوي', points: rows.map((r) => ({ label: r.label, value: num(r.vout) })) },
    { name: 'صادر آلي', points: rows.map((r) => ({ label: r.label, value: num(r.vauto) })) },
  ];
  const tin = rows.reduce((s, r) => s + num(r.vin), 0);
  const tout = rows.reduce((s, r) => s + num(r.vout), 0);
  const tauto = rows.reduce((s, r) => s + num(r.vauto), 0);
  return baseResult(ctx, {
    series,
    kpis: [
      { key: 'in', label: 'رسائل واردة', value: String(tin) },
      { key: 'out', label: 'رسائل صادرة يدوية', value: String(tout) },
      { key: 'auto', label: 'ردود آلية', value: String(tauto), sub: `حصة الآلي من الصادر: ${pct(tauto, tout + tauto)}` },
    ],
    columns: [
      { key: 'label', label: 'الفترة' },
      { key: 'vin', label: 'وارد', numeric: true },
      { key: 'vout', label: 'صادر يدوي', numeric: true },
      { key: 'vauto', label: 'صادر آلي', numeric: true },
    ],
    rows: rows.map((r) => ({ label: r.label, vin: num(r.vin), vout: num(r.vout), vauto: num(r.vauto) })),
  });
}

/** CTEs أول رد مقيدة بمحادثات بدأت واردتها الأولى داخل النطاق ونطاق الرؤية */
function frtCtes(ctx: Ctx): string {
  const { bag, p } = ctx;
  return `${FIRST_RESPONSE_CTES},
  scoped as (
    select fi.conversation_id
    from first_in fi
    join hub.conversations c on c.id = fi.conversation_id
    where ${local('fi.at')} >= ${bag.add(p.range.fromLocal)}::timestamp
      and ${local('fi.at')} < ${bag.add(p.range.toLocal)}::timestamp
      ${lineOn(ctx, 'c.line_id')}
  ),
  frs as (
    select fr.staff_id, fr.conversation_id, fr.seconds, fi.at as first_in_at
    from fr join scoped s on s.conversation_id = fr.conversation_id
    join first_in fi on fi.conversation_id = fr.conversation_id
    where fr.seconds >= 0 and fr.seconds < 604800
  )`;
}

async function rFirstResponse(ctx: Ctx): Promise<ReportResult> {
  const { bag, p } = ctx;
  const totals = await q<any>(
    `with ${frtCtes(ctx)}
     select count(*)::int as n,
            (percentile_cont(0.5) within group (order by seconds))::float as med,
            (percentile_cont(0.9) within group (order by seconds))::float as p90,
            avg(seconds)::float as avg
     from frs`,
    bag.vals,
  );
  const t = totals[0] ?? { n: 0 };
  // الاتجاه: وسيط كل دلو
  const bag2 = new Bag();
  const ctx2: Ctx = { ...ctx, bag: bag2 };
  const trend = await q<any>(
    `with ${bucketsCte(ctx2)}, ${frtCtes(ctx2)}
     select ${bucketLabel(ctx2, 'bk.b')} as label,
            (percentile_cont(0.5) within group (order by f.seconds))::float as med
     from buckets bk
     left join frs f on date_trunc('${p.granularity}', ${local('f.first_in_at')}) = bk.b
     group by bk.b order by bk.b`,
    bag2.vals,
  );
  // صفوف الموظفين
  const bag3 = new Bag();
  const ctx3: Ctx = { ...ctx, bag: bag3 };
  const staffRows = await q<any>(
    `with ${frtCtes(ctx3)}
     select s.full_name as staff_name, count(*)::int as n,
            (percentile_cont(0.5) within group (order by f.seconds))::float as med,
            count(*) filter (where f.seconds <= coalesce(s.target_first_response_sec, ${bag3.add(ctx.frtTargetSec)}))::int as within_target
     from frs f join hub.staff s on s.id = f.staff_id
     ${ctx.scope.scope === 'own' ? `where f.staff_id = ${bag3.add(ctx.scope.staffId)}::uuid` : ''}
     group by s.full_name order by n desc limit ${ROW_LIMIT}`,
    bag3.vals,
  );
  const within = staffRows.reduce((s, r) => s + num(r.within_target), 0);
  return baseResult(ctx, {
    series: [{ name: 'وسيط أول رد (دقيقة)', points: trend.map((r) => ({ label: r.label, value: r.med === null ? 0 : Math.round((num(r.med) / 60) * 10) / 10 })) }],
    kpis: [
      { key: 'median', label: 'وسيط أول رد', value: formatDurationSec(t.med) },
      { key: 'p90', label: 'p90 أول رد', value: formatDurationSec(t.p90) },
      { key: 'n', label: 'محادثات محسوبة', value: String(num(t.n)), sub: 'أول رد منسوب لموظف (الرد من هاتف الخط بلا sent_by لا يُنسب)' },
      { key: 'compliance', label: 'ضمن الهدف', value: pct(within, num(t.n)), sub: `الهدف الافتراضي العام: ${formatDurationSec(ctx.frtTargetSec)} (يغلبه هدف الموظف الفردي)` },
    ],
    columns: [
      { key: 'staff_name', label: 'الموظف' },
      { key: 'n', label: 'محادثات', numeric: true },
      { key: 'median', label: 'وسيط أول رد' },
      { key: 'within', label: 'ضمن هدفه' },
    ],
    rows: staffRows.map((r) => ({
      staff_name: r.staff_name,
      n: num(r.n),
      median: formatDurationSec(r.med),
      within: pct(num(r.within_target), num(r.n)),
    })),
    note: 'الردود الصادرة من هاتف الخط مباشرة بلا موظف منسوب (sent_by فارغ) لا تدخل الحساب — الصيغة صحيحة والشحّ في النسبة مرئي في عدّاد «محادثات محسوبة».',
  });
}

async function rResolution(ctx: Ctx): Promise<ReportResult> {
  const { bag, p } = ctx;
  const rows = await q<any>(
    `with ${bucketsCte(ctx)},
     created as (
       select date_trunc('${p.granularity}', ${local('c.created_at')}) as b, count(*)::int as n
       from hub.conversations c
       where ${rangeOn(ctx, 'c.created_at')} ${lineOn(ctx, 'c.line_id')}
       group by 1
     ),
     resolved as (
       select date_trunc('${p.granularity}', ${local('c.resolved_at')}) as b, count(*)::int as n
       from hub.conversations c
       where c.resolved_at is not null and ${rangeOn(ctx, 'c.resolved_at')} ${lineOn(ctx, 'c.line_id')}
       group by 1
     )
     select ${bucketLabel(ctx)} as label, coalesce(cr.n, 0) as created_n, coalesce(rs.n, 0) as resolved_n
     from buckets bk left join created cr on cr.b = bk.b left join resolved rs on rs.b = bk.b
     order by bk.b`,
    bag.vals,
  );
  const bag2 = new Bag();
  const ctx2: Ctx = { ...ctx, bag: bag2 };
  const [dur] = await q<any>(
    `select count(*)::int as n,
            (percentile_cont(0.5) within group (order by extract(epoch from (c.resolved_at - c.created_at)) / 60))::float as med_min,
            (percentile_cont(0.9) within group (order by extract(epoch from (c.resolved_at - c.created_at)) / 60))::float as p90_min
     from hub.conversations c
     where c.resolved_at is not null and ${rangeOn(ctx2, 'c.resolved_at')} ${lineOn(ctx2, 'c.line_id')}`,
    bag2.vals,
  );
  const created = rows.reduce((s, r) => s + num(r.created_n), 0);
  const resolved = rows.reduce((s, r) => s + num(r.resolved_n), 0);
  return baseResult(ctx, {
    series: [
      { name: 'جديدة', points: rows.map((r) => ({ label: r.label, value: num(r.created_n) })) },
      { name: 'محلولة', points: rows.map((r) => ({ label: r.label, value: num(r.resolved_n) })) },
    ],
    kpis: [
      { key: 'created', label: 'محادثات جديدة', value: String(created) },
      { key: 'resolved', label: 'محادثات محلولة', value: String(resolved), sub: `نسبة الحل إلى الجديد: ${pct(resolved, created)}` },
      { key: 'med', label: 'وسيط زمن الحل', value: formatMinutes(dur?.med_min) },
      { key: 'p90', label: 'p90 زمن الحل', value: formatMinutes(dur?.p90_min) },
    ],
    columns: [
      { key: 'label', label: 'الفترة' },
      { key: 'created_n', label: 'جديدة', numeric: true },
      { key: 'resolved_n', label: 'محلولة', numeric: true },
    ],
    rows: rows.map((r) => ({ label: r.label, created_n: num(r.created_n), resolved_n: num(r.resolved_n) })),
    note: 'زمن الحل للمحادثات المحلولة حالياً فقط: إعادة فتح محادثة محلولة لا تُحفظ كحدث بعد (فجوة G-2 — كاتب conversation_events مبني في R-0 وينتظر تطبيق Q-025).',
  });
}

async function rAbandoned(ctx: Ctx): Promise<ReportResult> {
  const { bag } = ctx;
  const rows = await q<any>(
    `select c.title, c.is_group, l.title_ar as line_title, s.full_name as assignee_name,
            c.status, c.last_customer_message_at,
            round((extract(epoch from (now() - c.last_customer_message_at)) / 60)::numeric, 0) as waiting_min
     from hub.conversations c
     left join hub.lines l on l.id = c.line_id
     left join hub.staff s on s.id = c.assigned_staff_id
     where c.status in ('open', 'in_progress', 'pending', 'escalated')
       and c.last_customer_message_at is not null
       and not exists (
         select 1 from hub.messages m
         where m.conversation_id = c.id and m.direction = 'out'
           and m.created_at > c.last_customer_message_at
       )
       ${lineOn(ctx, 'c.line_id')} ${ownConvOn(ctx, 'c.id')}
     order by c.last_customer_message_at asc
     limit 200`,
    bag.vals,
  );
  const over2h = rows.filter((r) => num(r.waiting_min) >= 120).length;
  return baseResult(ctx, {
    kpis: [
      { key: 'waiting', label: 'محادثات تنتظر رداً', value: String(rows.length), sub: rows.length >= 200 ? 'يُعرض أقدم 200 فقط' : undefined },
      { key: 'over2h', label: 'تنتظر أكثر من ساعتين', value: String(over2h) },
      { key: 'oldest', label: 'أقدم انتظار', value: rows[0] ? formatMinutes(num(rows[0].waiting_min)) : '—' },
    ],
    columns: [
      { key: 'title', label: 'المحادثة' },
      { key: 'line_title', label: 'الخط' },
      { key: 'assignee_name', label: 'المسنَد إليه' },
      { key: 'waiting', label: 'مدة الانتظار' },
    ],
    rows: rows.map((r) => ({
      title: r.title || (r.is_group ? 'مجموعة' : 'محادثة'),
      line_title: r.line_title || '—',
      assignee_name: r.assignee_name || 'غير مسندة',
      waiting: formatMinutes(num(r.waiting_min)),
    })),
    totalRows: rows.length,
  });
}

async function rSlaBreaches(ctx: Ctx): Promise<ReportResult> {
  const { bag } = ctx;
  const rows = await q<any>(
    `select c.title, c.is_group, l.title_ar as line_title, s.full_name as assignee_name,
            sd.title_ar as status_title, sd.sla_minutes,
            round((extract(epoch from (now() - c.updated_at)) / 60)::numeric, 0) as age_min
     from hub.conversations c
     join hub.status_definitions sd on sd.code = c.status and sd.sla_minutes is not null
     left join hub.lines l on l.id = c.line_id
     left join hub.staff s on s.id = c.assigned_staff_id
     where c.status not in ('resolved')
       and extract(epoch from (now() - c.updated_at)) / 60 > sd.sla_minutes
       ${lineOn(ctx, 'c.line_id')} ${ownConvOn(ctx, 'c.id')}
     order by age_min desc
     limit 200`,
    bag.vals,
  );
  return baseResult(ctx, {
    kpis: [
      { key: 'breaches', label: 'محادثات خارقة لحد SLA الآن', value: String(rows.length), sub: rows.length >= 200 ? 'يُعرض أطول 200 بقاءً' : undefined },
    ],
    columns: [
      { key: 'title', label: 'المحادثة' },
      { key: 'status_title', label: 'الحالة' },
      { key: 'line_title', label: 'الخط' },
      { key: 'assignee_name', label: 'المسنَد إليه' },
      { key: 'age', label: 'البقاء في الحالة' },
      { key: 'limit', label: 'الحد' },
    ],
    rows: rows.map((r) => ({
      title: r.title || (r.is_group ? 'مجموعة' : 'محادثة'),
      status_title: r.status_title || r.status,
      line_title: r.line_title || '—',
      assignee_name: r.assignee_name || 'غير مسندة',
      age: formatMinutes(num(r.age_min)),
      limit: formatMinutes(num(r.sla_minutes)),
    })),
    note: 'زمن البقاء في الحالة مقدَّر من آخر تحديث للمحادثة — لا يوجد سجل انتقالات حالات بعد (فجوة G-2).',
    totalRows: rows.length,
  });
}

async function rPeakHours(ctx: Ctx): Promise<ReportResult> {
  const { bag } = ctx;
  const rows = await q<any>(
    `select extract(isodow from ${local('m.created_at')})::int as dow,
            extract(hour from ${local('m.created_at')})::int as hr,
            count(*)::int as n
     from hub.messages m
     where m.direction = 'in' and ${rangeOn(ctx, 'm.created_at')} ${lineOn(ctx, 'm.line_id')}
     group by 1, 2`,
    bag.vals,
  );
  const dowLabels = ['الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت', 'الأحد'];
  const cells: number[][] = Array.from({ length: 7 }, () => Array(24).fill(0));
  let total = 0;
  for (const r of rows) {
    cells[num(r.dow) - 1][num(r.hr)] = num(r.n);
    total += num(r.n);
  }
  return baseResult(ctx, {
    heatmap: {
      rowLabels: dowLabels,
      colLabels: Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, '0')}`),
      cells,
    },
    kpis: [{ key: 'total', label: 'إجمالي الوارد في الفترة', value: String(total) }],
    columns: [],
    rows: [],
  });
}

async function rStatusTagsMix(ctx: Ctx): Promise<ReportResult> {
  const { bag, p } = ctx;
  const statusRows = await q<any>(
    `select coalesce(sd.title_ar, c.status) as name, count(*)::int as n
     from hub.conversations c
     left join hub.status_definitions sd on sd.code = c.status
     where true ${lineOn(ctx, 'c.line_id')}
     group by 1 order by n desc`,
    bag.vals,
  );
  const total = statusRows.reduce((s, r) => s + num(r.n), 0);
  const bag2 = new Bag();
  const ctx2: Ctx = { ...ctx, bag: bag2 };
  const tagRows = await q<any>(
    `select t as name, count(*)::int as n
     from hub.conversations c, unnest(coalesce(c.tags, '{}'::text[])) as t
     where true ${lineOn(ctx2, 'c.line_id')}
     group by 1 order by n desc limit 15`,
    bag2.vals,
  );
  const bag3 = new Bag();
  const ctx3: Ctx = { ...ctx, bag: bag3 };
  const trend = await q<any>(
    `with ${bucketsCte(ctx3)}
     select ${bucketLabel(ctx3)} as label, count(c.id)::int as n
     from buckets bk
     left join hub.conversations c
       on date_trunc('${p.granularity}', ${local('c.created_at')}) = bk.b
       ${lineOn(ctx3, 'c.line_id').replaceAll(' and ', ' and ')}
     group by bk.b order by bk.b`,
    bag3.vals,
  );
  return baseResult(ctx, {
    series: [{ name: 'محادثات جديدة', points: trend.map((r) => ({ label: r.label, value: num(r.n) })) }],
    kpis: [{ key: 'total', label: 'إجمالي المحادثات', value: String(total) }],
    columns: [
      { key: 'kind', label: 'النوع' },
      { key: 'name', label: 'الاسم' },
      { key: 'n', label: 'العدد', numeric: true },
      { key: 'share', label: 'الحصة' },
    ],
    rows: [
      ...statusRows.map((r) => ({ kind: 'حالة', name: r.name, n: num(r.n), share: pct(num(r.n), total) })),
      ...tagRows.map((r) => ({ kind: 'وسم', name: r.name, n: num(r.n), share: pct(num(r.n), total) })),
    ],
  });
}

/* ═══════════════ العائلة ب — أداء الموظفين ═══════════════ */

/** الموظف المستهدف لبطاقة الأداء: مرشح الواجهة أو المشاهد نفسه في نطاق الذات */
function targetStaffId(ctx: Ctx): string {
  if (ctx.scope.scope === 'own') return ctx.scope.staffId;
  return ctx.p.staffId || ctx.scope.staffId;
}

async function rMyCard(ctx: Ctx): Promise<ReportResult> {
  const { bag, p } = ctx;
  const staffId = targetStaffId(ctx);
  const sid = bag.add(staffId);
  const [card] = await q<any>(
    `select
       (select full_name from hub.staff where id = ${sid}::uuid) as staff_name,
       (select count(*)::int from hub.messages m where m.sent_by = ${sid}::uuid and m.direction = 'out' and ${rangeOn(ctx, 'm.created_at')}) as msgs_out,
       (select count(*)::int from hub.conversations c where c.assigned_staff_id = ${sid}::uuid and ${rangeOn(ctx, 'c.created_at')}) as assigned_n,
       (select count(*)::int from hub.conversations c where c.assigned_staff_id = ${sid}::uuid and c.resolved_at is not null and ${rangeOn(ctx, 'c.resolved_at')}) as resolved_n,
       (select count(*)::int from hub.task_events te join hub.tasks t on t.id = te.task_id
         where te.event = 'completed' and t.assignee_id = ${sid}::uuid and ${rangeOn(ctx, 'te.at')}) as tasks_done`,
    bag.vals,
  );
  const bag2 = new Bag();
  const ctx2: Ctx = { ...ctx, bag: bag2 };
  const sid2 = bag2.add(staffId);
  const trend = await q<any>(
    `with ${bucketsCte(ctx2)}
     select ${bucketLabel(ctx2)} as label,
            (select count(*)::int from hub.messages m where m.sent_by = ${sid2}::uuid and m.direction = 'out'
               and date_trunc('${p.granularity}', ${local('m.created_at')}) = bk.b) as out_n,
            (select count(*)::int from hub.conversations c where c.assigned_staff_id = ${sid2}::uuid and c.resolved_at is not null
               and date_trunc('${p.granularity}', ${local('c.resolved_at')}) = bk.b) as resolved_n
     from buckets bk order by bk.b`,
    bag2.vals,
  );
  // وسيط أول رد الموظف (من محرك أول الرد نفسه مقيداً به)
  const bag3 = new Bag();
  const ctx3: Ctx = { ...ctx, bag: bag3 };
  const [fr] = await q<any>(
    `with ${frtCtes(ctx3)}
     select count(*)::int as n, (percentile_cont(0.5) within group (order by seconds))::float as med
     from frs where staff_id = ${bag3.add(staffId)}::uuid`,
    bag3.vals,
  );
  return baseResult(ctx, {
    series: [
      { name: 'رسائل صادرة', points: trend.map((r) => ({ label: r.label, value: num(r.out_n) })) },
      { name: 'محادثات محلولة', points: trend.map((r) => ({ label: r.label, value: num(r.resolved_n) })) },
    ],
    kpis: [
      { key: 'staff', label: 'الموظف', value: card?.staff_name || '—' },
      { key: 'out', label: 'رسائل صادرة', value: String(num(card?.msgs_out)) },
      { key: 'assigned', label: 'محادثات مسندة (جديدة بالفترة)', value: String(num(card?.assigned_n)) },
      { key: 'resolved', label: 'محادثات محلولة', value: String(num(card?.resolved_n)) },
      { key: 'frt', label: 'وسيط أول رد', value: formatDurationSec(fr?.med), sub: `${num(fr?.n)} محادثة محسوبة` },
      { key: 'tasks', label: 'مهام منجزة', value: String(num(card?.tasks_done)) },
    ],
    columns: [
      { key: 'label', label: 'الفترة' },
      { key: 'out_n', label: 'صادرة', numeric: true },
      { key: 'resolved_n', label: 'محلولة', numeric: true },
    ],
    rows: trend.map((r) => ({ label: r.label, out_n: num(r.out_n), resolved_n: num(r.resolved_n) })),
    note: '«محلولة» تُنسب للمسنَد الحالي للمحادثة وقت الحل — لا يوجد سجل إسناد تاريخي كامل بعد (فجوة G-2).',
  });
}

async function staffMetricsRows(ctx: Ctx): Promise<any[]> {
  const { bag } = ctx;
  return q<any>(
    `select s.id, s.full_name as staff_name,
            count(distinct m.id) filter (where m.direction = 'out')::int as msgs_out,
            count(distinct c.id) filter (where c.created_at is not null)::int as assigned_n,
            count(distinct c.id) filter (where c.resolved_at is not null)::int as resolved_n
     from hub.staff s
     left join hub.messages m on m.sent_by = s.id and ${rangeOn(ctx, 'm.created_at')}
     left join hub.conversations c on c.assigned_staff_id = s.id
       and ((${rangeOn(ctx, 'c.created_at')}) or (c.resolved_at is not null and ${rangeOn(ctx, 'c.resolved_at')}))
     where s.status = 'active' ${staffOn(ctx, 's.id')}
     group by s.id, s.full_name
     order by msgs_out desc`,
    bag.vals,
  );
}

async function rTeamCompare(ctx: Ctx): Promise<ReportResult> {
  const rows = await staffMetricsRows(ctx);
  // وسيط أول رد لكل موظف
  const bag2 = new Bag();
  const ctx2: Ctx = { ...ctx, bag: bag2 };
  const fr = await q<any>(
    `with ${frtCtes(ctx2)}
     select staff_id, (percentile_cont(0.5) within group (order by seconds))::float as med, count(*)::int as n
     from frs group by staff_id`,
    bag2.vals,
  );
  const frMap = new Map(fr.map((r) => [r.staff_id, r]));
  const out = rows.map((r) => ({
    staff_name: r.staff_name,
    msgs_out: num(r.msgs_out),
    assigned_n: num(r.assigned_n),
    resolved_n: num(r.resolved_n),
    frt: formatDurationSec(frMap.get(r.id)?.med),
  }));
  const avgOut = rows.length ? Math.round((rows.reduce((s, r) => s + num(r.msgs_out), 0) / rows.length) * 10) / 10 : 0;
  const avgRes = rows.length ? Math.round((rows.reduce((s, r) => s + num(r.resolved_n), 0) / rows.length) * 10) / 10 : 0;
  return baseResult(ctx, {
    kpis: [
      { key: 'members', label: 'أعضاء النطاق', value: String(rows.length) },
      { key: 'avg_out', label: 'متوسط الصادر للفرد', value: String(avgOut) },
      { key: 'avg_res', label: 'متوسط المحلولة للفرد', value: String(avgRes) },
    ],
    columns: [
      { key: 'staff_name', label: 'الموظف' },
      { key: 'msgs_out', label: 'رسائل صادرة', numeric: true },
      { key: 'assigned_n', label: 'مسندة', numeric: true },
      { key: 'resolved_n', label: 'محلولة', numeric: true },
      { key: 'frt', label: 'وسيط أول رد' },
    ],
    rows: out,
  });
}

async function rLoadDistribution(ctx: Ctx): Promise<ReportResult> {
  const { bag } = ctx;
  const rows = await q<any>(
    `select s.full_name as staff_name,
            count(c.id) filter (where c.status in ('open', 'in_progress', 'pending'))::int as open_n,
            count(c.id) filter (where c.status = 'escalated')::int as escalated_n
     from hub.staff s
     left join hub.conversations c on c.assigned_staff_id = s.id
     where s.status = 'active' ${staffOn(ctx, 's.id')}
     group by s.full_name
     order by open_n desc`,
    bag.vals,
  );
  const [un] = await q<any>(
    `select count(*)::int as n from hub.conversations c
     where c.assigned_staff_id is null and c.status in ('open', 'in_progress', 'pending', 'escalated')
     ${lineOn(ctx, 'c.line_id')}`,
    bag.vals,
  );
  const totalOpen = rows.reduce((s, r) => s + num(r.open_n) + num(r.escalated_n), 0);
  return baseResult(ctx, {
    kpis: [
      { key: 'open', label: 'محادثات مفتوحة مسندة', value: String(totalOpen) },
      { key: 'unassigned', label: 'مفتوحة بلا إسناد', value: String(num(un?.n)) },
    ],
    columns: [
      { key: 'staff_name', label: 'الموظف' },
      { key: 'open_n', label: 'مفتوحة لديه', numeric: true },
      { key: 'escalated_n', label: 'مصعّدة', numeric: true },
    ],
    rows: rows.map((r) => ({ staff_name: r.staff_name, open_n: num(r.open_n), escalated_n: num(r.escalated_n) })),
  });
}

async function rFrtCompliance(ctx: Ctx): Promise<ReportResult> {
  const { bag } = ctx;
  const rows = await q<any>(
    `with ${frtCtes(ctx)}
     select s.full_name as staff_name, count(*)::int as n,
            count(*) filter (where f.seconds <= coalesce(s.target_first_response_sec, ${bag.add(ctx.frtTargetSec)}))::int as within_n,
            coalesce(s.target_first_response_sec, ${bag.add(ctx.frtTargetSec)})::int as target_sec
     from frs f join hub.staff s on s.id = f.staff_id
     where true ${staffOn(ctx, 'f.staff_id')}
     group by s.full_name, target_sec order by n desc limit ${ROW_LIMIT}`,
    bag.vals,
  );
  const totalN = rows.reduce((s, r) => s + num(r.n), 0);
  const totalW = rows.reduce((s, r) => s + num(r.within_n), 0);
  return baseResult(ctx, {
    kpis: [
      { key: 'compliance', label: 'الالتزام الكلي', value: pct(totalW, totalN) },
      { key: 'target', label: 'الهدف الافتراضي العام', value: formatDurationSec(ctx.frtTargetSec), sub: 'من إعدادات التقارير — يغلبه هدف الموظف الفردي' },
    ],
    columns: [
      { key: 'staff_name', label: 'الموظف' },
      { key: 'n', label: 'محادثات', numeric: true },
      { key: 'within_n', label: 'ضمن الهدف', numeric: true },
      { key: 'rate', label: 'الالتزام' },
      { key: 'target', label: 'هدفه' },
    ],
    rows: rows.map((r) => ({
      staff_name: r.staff_name,
      n: num(r.n),
      within_n: num(r.within_n),
      rate: pct(num(r.within_n), num(r.n)),
      target: formatDurationSec(num(r.target_sec)),
    })),
  });
}

async function rStaffActivityHours(ctx: Ctx): Promise<ReportResult> {
  const { bag } = ctx;
  const rows = await q<any>(
    `select extract(isodow from ${local('m.created_at')})::int as dow,
            extract(hour from ${local('m.created_at')})::int as hr,
            count(*)::int as n
     from hub.messages m
     where m.direction = 'out' and m.sent_by is not null and ${rangeOn(ctx, 'm.created_at')} ${staffOn(ctx, 'm.sent_by')}
     group by 1, 2`,
    bag.vals,
  );
  const dowLabels = ['الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت', 'الأحد'];
  const cells: number[][] = Array.from({ length: 7 }, () => Array(24).fill(0));
  let total = 0;
  for (const r of rows) {
    cells[num(r.dow) - 1][num(r.hr)] = num(r.n);
    total += num(r.n);
  }
  return baseResult(ctx, {
    heatmap: { rowLabels: dowLabels, colLabels: Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0')), cells },
    kpis: [{ key: 'total', label: 'رسائل صادرة منسوبة في الفترة', value: String(total) }],
    columns: [],
    rows: [],
    note: 'يقيس مخرجات مسجلة (رسائل مرسلة) لا حضوراً أمام الشاشة — تقارير الدوام والحضور مسار مستقل (ATT-1).',
  });
}

async function rAutoVsHuman(ctx: Ctx): Promise<ReportResult> {
  const { bag, p } = ctx;
  const rows = await q<any>(
    `with ${bucketsCte(ctx)},
     agg as (
       select date_trunc('${p.granularity}', ${local('m.created_at')}) as b,
              count(*) filter (where m.is_auto = true)::int as vauto,
              count(*) filter (where coalesce(m.is_auto, false) = false)::int as vhuman
       from hub.messages m
       where m.direction = 'out' and ${rangeOn(ctx, 'm.created_at')} ${lineOn(ctx, 'm.line_id')}
       group by 1
     )
     select ${bucketLabel(ctx)} as label, coalesce(a.vauto, 0) as vauto, coalesce(a.vhuman, 0) as vhuman
     from buckets bk left join agg a on a.b = bk.b order by bk.b`,
    bag.vals,
  );
  const bag2 = new Bag();
  const ctx2: Ctx = { ...ctx, bag: bag2 };
  const perLine = await q<any>(
    `select coalesce(l.title_ar, 'خط محذوف') as line_title,
            count(*) filter (where m.is_auto = true)::int as vauto,
            count(*) filter (where coalesce(m.is_auto, false) = false)::int as vhuman
     from hub.messages m left join hub.lines l on l.id = m.line_id
     where m.direction = 'out' and ${rangeOn(ctx2, 'm.created_at')} ${lineOn(ctx2, 'm.line_id')}
     group by 1 order by vauto + vhuman desc`,
    bag2.vals,
  );
  const ta = rows.reduce((s, r) => s + num(r.vauto), 0);
  const th = rows.reduce((s, r) => s + num(r.vhuman), 0);
  return baseResult(ctx, {
    series: [
      { name: 'آلي', points: rows.map((r) => ({ label: r.label, value: num(r.vauto) })) },
      { name: 'بشري', points: rows.map((r) => ({ label: r.label, value: num(r.vhuman) })) },
    ],
    kpis: [
      { key: 'auto', label: 'صادر آلي', value: String(ta), sub: `حصة الآلي: ${pct(ta, ta + th)}` },
      { key: 'human', label: 'صادر بشري', value: String(th) },
    ],
    columns: [
      { key: 'line_title', label: 'الخط' },
      { key: 'vauto', label: 'آلي', numeric: true },
      { key: 'vhuman', label: 'بشري', numeric: true },
      { key: 'share', label: 'حصة الآلي' },
    ],
    rows: perLine.map((r) => ({
      line_title: r.line_title,
      vauto: num(r.vauto),
      vhuman: num(r.vhuman),
      share: pct(num(r.vauto), num(r.vauto) + num(r.vhuman)),
    })),
  });
}

/* ═══════════════ العائلة ج — المهام ═══════════════ */

function taskScopeOn(ctx: Ctx, assigneeCol: string): string {
  return staffOn(ctx, assigneeCol);
}

async function rTasksThroughput(ctx: Ctx): Promise<ReportResult> {
  const { bag, p } = ctx;
  const rows = await q<any>(
    `with ${bucketsCte(ctx)},
     ev as (
       select date_trunc('${p.granularity}', ${local('te.at')}) as b,
              count(*) filter (where te.event = 'created')::int as created_n,
              count(*) filter (where te.event = 'completed')::int as completed_n,
              count(*) filter (where te.event = 'status_changed' and te.detail->>'to' = 'cancelled')::int as cancelled_n
       from hub.task_events te
       join hub.tasks t on t.id = te.task_id
       where ${rangeOn(ctx, 'te.at')} ${taskScopeOn(ctx, 't.assignee_id')}
       group by 1
     )
     select ${bucketLabel(ctx)} as label,
            coalesce(e.created_n, 0) as created_n, coalesce(e.completed_n, 0) as completed_n, coalesce(e.cancelled_n, 0) as cancelled_n
     from buckets bk left join ev e on e.b = bk.b order by bk.b`,
    bag.vals,
  );
  const created = rows.reduce((s, r) => s + num(r.created_n), 0);
  const completed = rows.reduce((s, r) => s + num(r.completed_n), 0);
  const cancelled = rows.reduce((s, r) => s + num(r.cancelled_n), 0);
  return baseResult(ctx, {
    series: [
      { name: 'منشأة', points: rows.map((r) => ({ label: r.label, value: num(r.created_n) })) },
      { name: 'منجزة', points: rows.map((r) => ({ label: r.label, value: num(r.completed_n) })) },
    ],
    kpis: [
      { key: 'created', label: 'مهام منشأة', value: String(created) },
      { key: 'completed', label: 'مهام منجزة', value: String(completed), sub: `معدل الإنجاز: ${pct(completed, created)}` },
      { key: 'cancelled', label: 'مهام ملغاة', value: String(cancelled) },
    ],
    columns: [
      { key: 'label', label: 'الفترة' },
      { key: 'created_n', label: 'منشأة', numeric: true },
      { key: 'completed_n', label: 'منجزة', numeric: true },
      { key: 'cancelled_n', label: 'ملغاة', numeric: true },
    ],
    rows: rows.map((r) => ({ label: r.label, created_n: num(r.created_n), completed_n: num(r.completed_n), cancelled_n: num(r.cancelled_n) })),
  });
}

async function rTasksDuration(ctx: Ctx): Promise<ReportResult> {
  const { bag } = ctx;
  const rows = await q<any>(
    `with pairs as (
       select t.priority,
              extract(epoch from (done.at - crt.at)) / 60 as dur_min
       from hub.tasks t
       join hub.task_events crt on crt.task_id = t.id and crt.event = 'created'
       join hub.task_events done on done.task_id = t.id and done.event = 'completed'
       where ${rangeOn(ctx, 'done.at')} ${taskScopeOn(ctx, 't.assignee_id')}
     )
     select coalesce(priority, 'normal') as priority, count(*)::int as n,
            (percentile_cont(0.5) within group (order by dur_min))::float as med,
            (percentile_cont(0.9) within group (order by dur_min))::float as p90
     from pairs group by 1 order by n desc`,
    bag.vals,
  );
  const total = rows.reduce((s, r) => s + num(r.n), 0);
  return baseResult(ctx, {
    kpis: [{ key: 'n', label: 'مهام منجزة محسوبة', value: String(total) }],
    columns: [
      { key: 'priority', label: 'الأولوية' },
      { key: 'n', label: 'مهام', numeric: true },
      { key: 'med', label: 'وسيط زمن الإنجاز' },
      { key: 'p90', label: 'p90' },
    ],
    rows: rows.map((r) => ({ priority: r.priority, n: num(r.n), med: formatMinutes(r.med), p90: formatMinutes(r.p90) })),
  });
}

async function rTasksOverdue(ctx: Ctx): Promise<ReportResult> {
  const { bag } = ctx;
  const rows = await q<any>(
    `select t.title, t.status, t.priority, s.full_name as assignee_name, t.due_at,
            round((extract(epoch from (now() - t.due_at)) / 60)::numeric, 0) as overdue_min,
            round((extract(epoch from (now() - t.created_at)) / 60)::numeric, 0) as age_min
     from hub.tasks t
     left join hub.staff s on s.id = t.assignee_id
     where t.status in ('open', 'in_progress', 'blocked')
       and ((t.due_at is not null and t.due_at < now()) or t.status = 'blocked')
       ${taskScopeOn(ctx, 't.assignee_id')}
     order by t.due_at asc nulls last
     limit 200`,
    bag.vals,
  );
  const overdue = rows.filter((r) => r.due_at && num(r.overdue_min) > 0).length;
  const blocked = rows.filter((r) => r.status === 'blocked').length;
  return baseResult(ctx, {
    kpis: [
      { key: 'overdue', label: 'مهام متأخرة', value: String(overdue) },
      { key: 'blocked', label: 'مهام محظورة', value: String(blocked) },
    ],
    columns: [
      { key: 'title', label: 'المهمة' },
      { key: 'assignee_name', label: 'المسنَد إليه' },
      { key: 'priority', label: 'الأولوية' },
      { key: 'state', label: 'الحالة' },
      { key: 'age', label: 'العمر' },
    ],
    rows: rows.map((r) => ({
      title: r.title,
      assignee_name: r.assignee_name || 'غير مسندة',
      priority: r.priority || '—',
      state: r.status === 'blocked' ? 'محظورة' : 'متأخرة',
      age: formatMinutes(num(r.age_min)),
    })),
    totalRows: rows.length,
  });
}

async function rTasksProductivity(ctx: Ctx): Promise<ReportResult> {
  const { bag } = ctx;
  const rows = await q<any>(
    `select s.full_name as staff_name,
            (select count(*)::int from hub.task_events te join hub.tasks t2 on t2.id = te.task_id
              where te.event = 'completed' and t2.assignee_id = s.id and ${rangeOn(ctx, 'te.at')}) as done_n,
            (select count(*)::int from hub.tasks t3
              where t3.assignee_id = s.id and t3.status in ('open', 'in_progress', 'blocked')) as open_n,
            (select count(*)::int from hub.tasks t4
              where t4.assignee_id = s.id and t4.status in ('open', 'in_progress', 'blocked')
                and t4.due_at is not null and t4.due_at < now()) as overdue_n,
            (select count(*)::int from hub.task_comments tc where tc.author_id = s.id and ${rangeOn(ctx, 'tc.created_at')}) as comments_n,
            (select count(*)::int from hub.task_checklist cl join hub.tasks t5 on t5.id = cl.task_id
              where t5.assignee_id = s.id and cl.done = true) as checklist_n
     from hub.staff s
     where s.status = 'active' ${staffOn(ctx, 's.id')}
     order by done_n desc`,
    bag.vals,
  );
  return baseResult(ctx, {
    columns: [
      { key: 'staff_name', label: 'الموظف' },
      { key: 'done_n', label: 'منجزة (الفترة)', numeric: true },
      { key: 'open_n', label: 'مفتوحة الآن', numeric: true },
      { key: 'overdue_n', label: 'متأخرة الآن', numeric: true },
      { key: 'comments_n', label: 'تعليقات (الفترة)', numeric: true },
      { key: 'checklist_n', label: 'عناصر تحقق مكتملة', numeric: true },
    ],
    rows: rows.map((r) => ({
      staff_name: r.staff_name,
      done_n: num(r.done_n),
      open_n: num(r.open_n),
      overdue_n: num(r.overdue_n),
      comments_n: num(r.comments_n),
      checklist_n: num(r.checklist_n),
    })),
  });
}

/* ═══════════════ العائلة د — العملاء ═══════════════ */

async function rCustomersGrowth(ctx: Ctx): Promise<ReportResult> {
  const { bag, p } = ctx;
  const rows = await q<any>(
    `with ${bucketsCte(ctx)},
     agg as (
       select date_trunc('${p.granularity}', ${local('ct.created_at')}) as b, count(*)::int as n
       from hub.contacts ct where ${rangeOn(ctx, 'ct.created_at')} group by 1
     )
     select ${bucketLabel(ctx)} as label, coalesce(a.n, 0) as n
     from buckets bk left join agg a on a.b = bk.b order by bk.b`,
    bag.vals,
  );
  const bag2 = new Bag();
  const ctx2: Ctx = { ...ctx, bag: bag2 };
  const sources = await q<any>(
    `select coalesce(nullif(ct.source, ''), 'غير محدد') as source, count(*)::int as n
     from hub.contacts ct where ${rangeOn(ctx2, 'ct.created_at')}
     group by 1 order by n desc limit 15`,
    bag2.vals,
  );
  const bag3 = new Bag();
  const ctx3: Ctx = { ...ctx, bag: bag3 };
  const [wa] = await q<any>(
    `select count(distinct ct.id)::int as total,
            count(distinct ct.id) filter (where exists (
              select 1 from hub.contact_phones ph where ph.contact_id = ct.id and ph.wa_status = 'yes'))::int as verified
     from hub.contacts ct where ${rangeOn(ctx3, 'ct.created_at')}`,
    bag3.vals,
  );
  const total = rows.reduce((s, r) => s + num(r.n), 0);
  return baseResult(ctx, {
    series: [{ name: 'جهات جديدة', points: rows.map((r) => ({ label: r.label, value: num(r.n) })) }],
    kpis: [
      { key: 'new', label: 'جهات جديدة في الفترة', value: String(total) },
      { key: 'wa', label: 'أرقام موثقة واتساب', value: pct(num(wa?.verified), num(wa?.total)), sub: `${num(wa?.verified)} من ${num(wa?.total)} جهة جديدة` },
    ],
    columns: [
      { key: 'source', label: 'المصدر' },
      { key: 'n', label: 'جهات جديدة', numeric: true },
    ],
    rows: sources.map((r) => ({ source: r.source, n: num(r.n) })),
  });
}

async function rCustomersActivity(ctx: Ctx): Promise<ReportResult> {
  const { bag } = ctx;
  const rows = await q<any>(
    `with per_contact as (
       select c.contact_id, count(*)::int as conv_n, max(c.last_message_at) as last_at
       from hub.conversations c
       where c.contact_id is not null and ${rangeOn(ctx, 'c.last_message_at')} ${lineOn(ctx, 'c.line_id')}
       group by c.contact_id
     )
     select ct.display_name, ct.full_name, ct.primary_phone_e164, pc.conv_n,
            pc.last_at,
            case when pc.last_at >= now() - interval '30 days' then 'نشط'
                 when pc.last_at >= now() - interval '90 days' then 'هادئ'
                 else 'خامل' end as segment
     from per_contact pc join hub.contacts ct on ct.id = pc.contact_id
     order by pc.conv_n desc, pc.last_at desc
     limit 200`,
    bag.vals,
  );
  const bag2 = new Bag();
  const ctx2: Ctx = { ...ctx, bag: bag2 };
  const [agg] = await q<any>(
    `with per_contact as (
       select c.contact_id, count(*)::int as conv_n, max(c.last_message_at) as last_at
       from hub.conversations c
       where c.contact_id is not null and ${rangeOn(ctx2, 'c.last_message_at')} ${lineOn(ctx2, 'c.line_id')}
       group by c.contact_id
     )
     select count(*)::int as active_customers,
            count(*) filter (where conv_n > 1)::int as repeat_customers,
            count(*) filter (where last_at >= now() - interval '30 days')::int as seg_active,
            count(*) filter (where last_at < now() - interval '30 days' and last_at >= now() - interval '90 days')::int as seg_quiet,
            count(*) filter (where last_at < now() - interval '90 days')::int as seg_dormant
     from per_contact`,
    bag2.vals,
  );
  return baseResult(ctx, {
    kpis: [
      { key: 'active', label: 'عملاء بمحادثات في الفترة', value: String(num(agg?.active_customers)) },
      { key: 'repeat', label: 'عملاء متكررون', value: String(num(agg?.repeat_customers)) },
      { key: 'seg', label: 'الشرائح (نشط/هادئ/خامل)', value: `${num(agg?.seg_active)} / ${num(agg?.seg_quiet)} / ${num(agg?.seg_dormant)}` },
    ],
    columns: [
      { key: 'name', label: 'العميل' },
      { key: 'phone', label: 'الهاتف' },
      { key: 'conv_n', label: 'محادثات (الفترة)', numeric: true },
      { key: 'segment', label: 'الشريحة' },
      { key: 'last_at', label: 'آخر تفاعل' },
    ],
    rows: rows.map((r) => ({
      name: r.display_name || r.full_name || '—',
      phone: r.primary_phone_e164 || '—',
      conv_n: num(r.conv_n),
      segment: r.segment,
      last_at: r.last_at ? new Date(r.last_at).toISOString().slice(0, 10) : '—',
    })),
    totalRows: rows.length,
    note: 'يُعرض أعلى 200 عميل بمحادثات الفترة — التصدير يحمل نفس الصفوف المعروضة.',
  });
}

async function rCustomersQuality(ctx: Ctx): Promise<ReportResult> {
  const { bag } = ctx;
  const [r] = await q<any>(
    `select
       (select count(*)::int from hub.contacts) as total,
       (select count(*)::int from hub.contacts where coalesce(nullif(trim(full_name), ''), nullif(trim(display_name), '')) is null) as no_name,
       (select count(*)::int from hub.contacts where coalesce(nullif(trim(company), ''), nullif(trim(organization), '')) is null) as no_company,
       (select count(*)::int from hub.contact_phones where wa_status is distinct from 'yes') as phones_unverified,
       (select count(*)::int from (select normalized_phone from hub.contacts where normalized_phone is not null group by normalized_phone having count(*) > 1) d) as dup_groups`,
    bag.vals,
  );
  const total = num(r?.total);
  const row = (label: string, n: number) => ({ label, n, share: pct(n, total) });
  return baseResult(ctx, {
    kpis: [
      { key: 'total', label: 'إجمالي جهات الاتصال', value: String(total) },
      { key: 'dup', label: 'مجموعات أرقام مكررة', value: String(num(r?.dup_groups)) },
    ],
    columns: [
      { key: 'label', label: 'مؤشر الجودة' },
      { key: 'n', label: 'العدد', numeric: true },
      { key: 'share', label: 'من الإجمالي' },
    ],
    rows: [
      row('جهات بلا اسم', num(r?.no_name)),
      row('جهات بلا شركة', num(r?.no_company)),
      row('أرقام لم تُوثَّق واتساب', num(r?.phones_unverified)),
      row('مجموعات أرقام مكررة (نفس الرقم لأكثر من جهة)', num(r?.dup_groups)),
    ],
    note: 'لا توجد جداول دفعات استيراد في القاعدة الحية، فنتائج الاستيراد (أُنشئ/دُمج/خطأ لكل دفعة) غير قابلة للعرض حتى تُسجل الدفعات.',
  });
}

async function rCustomersTop(ctx: Ctx): Promise<ReportResult> {
  const { bag } = ctx;
  const rows = await q<any>(
    `select ct.display_name, ct.full_name, ct.primary_phone_e164,
            count(distinct c.id)::int as conv_n,
            count(m.id) filter (where m.direction = 'in')::int as in_msgs,
            max(c.last_message_at) as last_at
     from hub.conversations c
     join hub.contacts ct on ct.id = c.contact_id
     left join hub.messages m on m.conversation_id = c.id and ${rangeOn(ctx, 'm.created_at')}
     where c.contact_id is not null and ${rangeOn(ctx, 'c.last_message_at')} ${lineOn(ctx, 'c.line_id')}
     group by ct.id, ct.display_name, ct.full_name, ct.primary_phone_e164
     order by in_msgs desc, conv_n desc
     limit 200`,
    bag.vals,
  );
  return baseResult(ctx, {
    columns: [
      { key: 'name', label: 'العميل' },
      { key: 'phone', label: 'الهاتف' },
      { key: 'conv_n', label: 'محادثات', numeric: true },
      { key: 'in_msgs', label: 'رسائل واردة (الفترة)', numeric: true },
      { key: 'last_at', label: 'آخر تفاعل' },
    ],
    rows: rows.map((r) => ({
      name: r.display_name || r.full_name || '—',
      phone: r.primary_phone_e164 || '—',
      conv_n: num(r.conv_n),
      in_msgs: num(r.in_msgs),
      last_at: r.last_at ? new Date(r.last_at).toISOString().slice(0, 10) : '—',
    })),
    totalRows: rows.length,
  });
}

/* ═══════════════ العائلة هـ — الخطوط ═══════════════ */

async function rLinesCards(ctx: Ctx): Promise<ReportResult> {
  const { bag } = ctx;
  const rows = await q<any>(
    `select l.title_ar as line_title, l.status,
            count(m.id) filter (where m.direction = 'in')::int as vin,
            count(m.id) filter (where m.direction = 'out')::int as vout,
            (select count(*)::int from hub.conversations c where c.line_id = l.id and c.status in ('open', 'in_progress', 'pending', 'escalated')) as open_n
     from hub.lines l
     left join hub.messages m on m.line_id = l.id and ${rangeOn(ctx, 'm.created_at')}
     group by l.id, l.title_ar, l.status
     order by vin + vout desc`,
    bag.vals,
  );
  const totalTraffic = rows.reduce((s, r) => s + num(r.vin) + num(r.vout), 0);
  return baseResult(ctx, {
    kpis: [{ key: 'lines', label: 'عدد الخطوط', value: String(rows.length) }],
    columns: [
      { key: 'line_title', label: 'الخط' },
      { key: 'status', label: 'الحالة' },
      { key: 'vin', label: 'وارد', numeric: true },
      { key: 'vout', label: 'صادر', numeric: true },
      { key: 'share', label: 'حصة الحركة' },
      { key: 'open_n', label: 'محادثات مفتوحة', numeric: true },
    ],
    rows: rows.map((r) => ({
      line_title: r.line_title || '—',
      status: r.status || '—',
      vin: num(r.vin),
      vout: num(r.vout),
      share: pct(num(r.vin) + num(r.vout), totalTraffic),
      open_n: num(r.open_n),
    })),
  });
}

async function rLinesDailyCap(ctx: Ctx): Promise<ReportResult> {
  const { bag } = ctx;
  const rows = await q<any>(
    `select l.title_ar as line_title, l.daily_cap,
            count(m.id)::int as sent_today
     from hub.lines l
     left join hub.messages m on m.line_id = l.id and m.direction = 'out'
       and ${local('m.created_at')} >= ${bag.add(ctx.p.range.fromLocal)}::timestamp
       and ${local('m.created_at')} < (${bag.add(ctx.p.range.fromLocal)}::timestamp + interval '1 day')
     group by l.id, l.title_ar, l.daily_cap
     order by sent_today desc`,
    bag.vals,
  );
  return baseResult(ctx, {
    columns: [
      { key: 'line_title', label: 'الخط' },
      { key: 'sent_today', label: 'أُرسل اليوم', numeric: true },
      { key: 'cap', label: 'السقف اليومي' },
      { key: 'usage', label: 'الاستهلاك' },
      { key: 'alert', label: 'التنبيه' },
    ],
    rows: rows.map((r) => {
      const cap = r.daily_cap === null ? null : num(r.daily_cap);
      const sent = num(r.sent_today);
      const usage = cap ? pct(sent, cap) : 'بلا سقف';
      const alert = !cap ? '—' : sent >= cap ? 'بلغ السقف' : sent >= cap * 0.8 ? 'اقترب من السقف (80٪+)' : 'ضمن الحد';
      return { line_title: r.line_title || '—', sent_today: sent, cap: cap === null ? 'بلا سقف' : String(cap), usage, alert };
    }),
    note: '«اليوم» بتوقيت دمشق، والسقف هو daily_cap المسجل على الخط نفسه.',
  });
}

async function rLinesFailures(ctx: Ctx): Promise<ReportResult> {
  const { bag, p } = ctx;
  const rows = await q<any>(
    `with ${bucketsCte(ctx)},
     agg as (
       select date_trunc('${p.granularity}', ${local('m.created_at')}) as b,
              count(*)::int as total_out,
              count(*) filter (where m.status = 'failed')::int as failed_n
       from hub.messages m
       where m.direction = 'out' and ${rangeOn(ctx, 'm.created_at')} ${lineOn(ctx, 'm.line_id')}
       group by 1
     )
     select ${bucketLabel(ctx)} as label, coalesce(a.total_out, 0) as total_out, coalesce(a.failed_n, 0) as failed_n
     from buckets bk left join agg a on a.b = bk.b order by bk.b`,
    bag.vals,
  );
  const bag2 = new Bag();
  const ctx2: Ctx = { ...ctx, bag: bag2 };
  const perLine = await q<any>(
    `select coalesce(l.title_ar, 'خط محذوف') as line_title,
            count(*)::int as total_out,
            count(*) filter (where m.status = 'failed')::int as failed_n
     from hub.messages m left join hub.lines l on l.id = m.line_id
     where m.direction = 'out' and ${rangeOn(ctx2, 'm.created_at')} ${lineOn(ctx2, 'm.line_id')}
     group by 1 order by failed_n desc`,
    bag2.vals,
  );
  const tf = rows.reduce((s, r) => s + num(r.failed_n), 0);
  const tt = rows.reduce((s, r) => s + num(r.total_out), 0);
  return baseResult(ctx, {
    series: [
      { name: 'فشل الإرسال', points: rows.map((r) => ({ label: r.label, value: num(r.failed_n) })) },
      { name: 'كل الصادر', points: rows.map((r) => ({ label: r.label, value: num(r.total_out) })) },
    ],
    kpis: [
      { key: 'failed', label: 'رسائل فاشلة', value: String(tf), sub: `نسبة الفشل: ${pct(tf, tt)}` },
      { key: 'total', label: 'كل الصادر', value: String(tt) },
    ],
    columns: [
      { key: 'line_title', label: 'الخط' },
      { key: 'total_out', label: 'الصادر', numeric: true },
      { key: 'failed_n', label: 'الفاشل', numeric: true },
      { key: 'rate', label: 'نسبة الفشل' },
    ],
    rows: perLine.map((r) => ({
      line_title: r.line_title,
      total_out: num(r.total_out),
      failed_n: num(r.failed_n),
      rate: pct(num(r.failed_n), num(r.total_out)),
    })),
  });
}

async function rLinesDelivery(ctx: Ctx): Promise<ReportResult> {
  const { bag } = ctx;
  const rows = await q<any>(
    `select coalesce(m.status, 'unknown') as status, count(*)::int as n
     from hub.messages m
     where m.direction = 'out' and ${rangeOn(ctx, 'm.created_at')} ${lineOn(ctx, 'm.line_id')}
     group by 1 order by n desc`,
    bag.vals,
  );
  const total = rows.reduce((s, r) => s + num(r.n), 0);
  const labelOf: Record<string, string> = { sent: 'أُرسلت', delivered: 'سُلّمت', read: 'قُرئت', failed: 'فشلت', pending: 'قيد الإرسال', unknown: 'غير معروفة' };
  return baseResult(ctx, {
    kpis: [{ key: 'total', label: 'صادر الفترة', value: String(total) }],
    columns: [
      { key: 'status', label: 'الحالة الحالية' },
      { key: 'n', label: 'العدد', numeric: true },
      { key: 'share', label: 'الحصة' },
    ],
    rows: rows.map((r) => ({ status: labelOf[r.status] || r.status, n: num(r.n), share: pct(num(r.n), total) })),
    note: 'لقطة لحظية: حالة الرسالة تُحدَّث في مكانها عند وصول تحديثات واتساب، ولا تُحفظ تواريخ الانتقال بين الحالات بعد — أزمنة التسليم/القراءة تبدأ من تفعيل G-1 (مقترح Q-025).',
  });
}

/* ═══════════════ العائلة و — الأمن والتدقيق ═══════════════ */

async function rAuditActivity(ctx: Ctx): Promise<ReportResult> {
  const { bag, p } = ctx;
  const qFilter = p.q
    ? ` and (a.action ilike ${bag.add(`%${p.q}%`)} or coalesce(s.full_name, '') ilike ${bag.add(`%${p.q}%`)})`
    : '';
  const rows = await q<any>(
    `select a.at, coalesce(s.full_name, 'نظام') as actor_name, a.action, a.target_type, a.ip
     from hub.audit_log a
     left join hub.staff s on s.id = a.actor_id
     where ${rangeOn(ctx, 'a.at')} ${qFilter}
     order by a.at desc
     limit ${ROW_LIMIT}`,
    bag.vals,
  );
  const bag2 = new Bag();
  const ctx2: Ctx = { ...ctx, bag: bag2 };
  const [tot] = await q<any>(
    `select count(*)::int as n from hub.audit_log a where ${rangeOn(ctx2, 'a.at')}`,
    bag2.vals,
  );
  return baseResult(ctx, {
    kpis: [
      { key: 'total', label: 'أحداث في الفترة', value: String(num(tot?.n)) },
      { key: 'shown', label: 'معروض', value: String(rows.length), sub: `أحدث ${ROW_LIMIT} حدثاً` },
    ],
    columns: [
      { key: 'at', label: 'الوقت' },
      { key: 'actor_name', label: 'الفاعل' },
      { key: 'action', label: 'الفعل' },
      { key: 'target_type', label: 'الهدف' },
      { key: 'ip', label: 'IP' },
    ],
    rows: rows.map((r) => ({
      at: new Date(r.at).toISOString().replace('T', ' ').slice(0, 16),
      actor_name: r.actor_name,
      action: r.action,
      target_type: r.target_type || '—',
      ip: r.ip || '—',
    })),
    totalRows: num(tot?.n),
    note: 'التغطية مصرّح بها: يُسجَّل ما يمر بـwriteAudit من المسارات (بيان تغطية R-0) — ليست كل أفعال النظام مدققة بعد.',
  });
}

async function rAuditPermissions(ctx: Ctx): Promise<ReportResult> {
  const { bag } = ctx;
  const events = await q<any>(
    `select a.at, coalesce(s.full_name, 'نظام') as actor_name, a.action, a.target_type
     from hub.audit_log a left join hub.staff s on s.id = a.actor_id
     where ${rangeOn(ctx, 'a.at')}
       and (a.action ilike '%permission%' or a.action ilike '%role%' or a.action ilike '%grant%')
     order by a.at desc limit 150`,
    bag.vals,
  );
  const bag2 = new Bag();
  const overrides = await q<any>(
    `select st.full_name as staff_name, o.permission_key, o.effect, o.reason,
            coalesce(by_staff.full_name, '—') as set_by_name, o.created_at
     from hub.staff_permission_overrides o
     join hub.staff st on st.id = o.staff_id
     left join hub.staff by_staff on by_staff.id = o.set_by
     order by o.created_at desc limit 150`,
    bag2.vals,
  );
  return baseResult(ctx, {
    kpis: [
      { key: 'events', label: 'أحداث أذونات/أدوار في الفترة', value: String(events.length) },
      { key: 'overrides', label: 'تجاوزات فردية نشطة', value: String(overrides.length) },
    ],
    columns: [
      { key: 'kind', label: 'النوع' },
      { key: 'at', label: 'الوقت' },
      { key: 'actor_name', label: 'الفاعل/الموظف' },
      { key: 'action', label: 'التفصيل' },
      { key: 'target_type', label: 'الأثر/السبب' },
    ],
    rows: [
      ...events.map((r) => ({
        kind: 'حدث تدقيق',
        at: new Date(r.at).toISOString().replace('T', ' ').slice(0, 16),
        actor_name: r.actor_name,
        action: r.action,
        target_type: r.target_type || '—',
      })),
      ...overrides.map((r) => ({
        kind: 'تجاوز فردي نشط',
        at: new Date(r.created_at).toISOString().replace('T', ' ').slice(0, 16),
        actor_name: r.staff_name,
        action: `${r.permission_key} — ${r.effect === 'allow' ? 'سماح' : 'منع'} (بواسطة ${r.set_by_name})`,
        target_type: r.reason || 'بلا سبب مسجل',
      })),
    ],
  });
}

async function rAuditTrash(ctx: Ctx): Promise<ReportResult> {
  const { bag } = ctx;
  const rows = await q<any>(
    `select a.at, coalesce(s.full_name, 'نظام') as actor_name, a.action, a.target_type
     from hub.audit_log a left join hub.staff s on s.id = a.actor_id
     where ${rangeOn(ctx, 'a.at')}
       and (a.action ilike '%trash%' or a.action ilike '%delete%' or a.action ilike '%purge%' or a.action ilike '%restore%')
     order by a.at desc limit ${ROW_LIMIT}`,
    bag.vals,
  );
  return baseResult(ctx, {
    kpis: [{ key: 'n', label: 'أحداث حذف/استعادة/تطهير', value: String(rows.length) }],
    columns: [
      { key: 'at', label: 'الوقت' },
      { key: 'actor_name', label: 'الفاعل' },
      { key: 'action', label: 'الفعل' },
      { key: 'target_type', label: 'الهدف' },
    ],
    rows: rows.map((r) => ({
      at: new Date(r.at).toISOString().replace('T', ' ').slice(0, 16),
      actor_name: r.actor_name,
      action: r.action,
      target_type: r.target_type || '—',
    })),
  });
}

async function rAuditAccessRequests(ctx: Ctx): Promise<ReportResult> {
  const { bag } = ctx;
  const rows = await q<any>(
    `select r.created_at, req.full_name as requester_name, l.title_ar as line_title,
            r.type, r.status, dec.full_name as decider_name, r.decided_at,
            case when r.decided_at is not null
                 then round((extract(epoch from (r.decided_at - r.created_at)) / 60)::numeric, 0)
                 else null end as decision_min
     from hub.line_send_requests r
     left join hub.staff req on req.id = r.staff_id
     left join hub.staff dec on dec.id = r.decided_by
     left join hub.lines l on l.id = r.line_id
     where ${rangeOn(ctx, 'r.created_at')}
     order by r.created_at desc
     limit ${ROW_LIMIT}`,
    bag.vals,
  );
  const decided = rows.filter((r) => r.decided_at);
  const statusLabel: Record<string, string> = { pending: 'معلق', approved: 'مقبول', rejected: 'مرفوض' };
  const typeLabel: Record<string, string> = {
    read: 'قراءة', read_write: 'قراءة ورد', assignment: 'إسناد', participate: 'مشاركة',
    transfer: 'نقل إسناد', line_reply: 'رد على خط', group_join: 'انضمام لمجموعة',
  };
  return baseResult(ctx, {
    kpis: [
      { key: 'n', label: 'طلبات في الفترة', value: String(rows.length) },
      { key: 'decided', label: 'بُتّ فيها', value: String(decided.length) },
      { key: 'pending', label: 'ما زالت معلقة', value: String(rows.length - decided.length) },
    ],
    columns: [
      { key: 'at', label: 'أُنشئ' },
      { key: 'requester_name', label: 'المقدِّم' },
      { key: 'type', label: 'النوع' },
      { key: 'line_title', label: 'الخط' },
      { key: 'status', label: 'الحالة' },
      { key: 'decider_name', label: 'قرّرها' },
      { key: 'decision', label: 'زمن القرار' },
    ],
    rows: rows.map((r) => ({
      at: new Date(r.created_at).toISOString().replace('T', ' ').slice(0, 16),
      requester_name: r.requester_name || '—',
      type: typeLabel[r.type] || r.type || '—',
      line_title: r.line_title || '—',
      status: statusLabel[r.status] || r.status,
      decider_name: r.decider_name || '—',
      decision: r.decision_min === null ? '—' : formatMinutes(num(r.decision_min)),
    })),
    totalRows: rows.length,
  });
}

/* ═══════════════ العائلة ز — استخدام النظام ═══════════════ */

async function rSystemAdoption(ctx: Ctx): Promise<ReportResult> {
  const { bag } = ctx;
  const [r] = await q<any>(
    `select
       (select count(*)::int from hub.staff where status = 'active') as staff_total,
       (select count(distinct x.staff_id)::int from (
          select m.sent_by as staff_id from hub.messages m where m.sent_by is not null and ${rangeOn(ctx, 'm.created_at')}
          union
          select te.actor_id from hub.task_events te where te.actor_id is not null and ${rangeOn(ctx, 'te.at')}
          union
          select a.actor_id from hub.audit_log a where a.actor_id is not null and ${rangeOn(ctx, 'a.at')}
        ) x) as staff_active,
       (select count(*)::int from hub.messages m where m.sent_by is not null and ${rangeOn(ctx, 'm.created_at')}) as msg_actions,
       (select count(*)::int from hub.task_events te where ${rangeOn(ctx, 'te.at')}) as task_actions,
       (select count(*)::int from hub.audit_log a where ${rangeOn(ctx, 'a.at')}) as audit_actions`,
    bag.vals,
  );
  const total = num(r?.staff_total);
  const active = num(r?.staff_active);
  return baseResult(ctx, {
    kpis: [
      { key: 'active', label: 'موظفون نشطون', value: String(active), sub: `من ${total} فعّالاً — التبنّي ${pct(active, total)}` },
    ],
    columns: [
      { key: 'area', label: 'الوحدة التشغيلية' },
      { key: 'n', label: 'أفعال مسجلة في الفترة', numeric: true },
    ],
    rows: [
      { area: 'الصندوق الوارد (رسائل مرسلة منسوبة)', n: num(r?.msg_actions) },
      { area: 'المهام (أحداث)', n: num(r?.task_actions) },
      { area: 'الإدارة والتدقيق (أفعال مدققة)', n: num(r?.audit_actions) },
    ],
    note: 'النشاط مشتق من أفعال مسجلة لا من فتح الصفحات — لا توجد أحداث استخدام واجهات في النظام.',
  });
}

async function rSystemNotifications(ctx: Ctx): Promise<ReportResult> {
  const { bag } = ctx;
  const rows = await q<any>(
    `select coalesce(n.kind, 'other') as kind, count(*)::int as n,
            count(*) filter (where n.read_at is not null)::int as read_n
     from public.notifications n
     where ${rangeOn(ctx, 'n.created_at')}
     group by 1 order by n desc`,
    bag.vals,
  );
  const [push] = await q<any>(`select count(*)::int as n, count(distinct staff_id)::int as staff_n from hub.push_subscriptions`, bag.vals);
  const total = rows.reduce((s, r) => s + num(r.n), 0);
  const read = rows.reduce((s, r) => s + num(r.read_n), 0);
  return baseResult(ctx, {
    kpis: [
      { key: 'total', label: 'إشعارات في الفترة', value: String(total), sub: `نسبة القراءة: ${pct(read, total)}` },
      { key: 'push', label: 'اشتراكات Push مسجلة', value: String(num(push?.n)), sub: `${num(push?.staff_n)} موظفاً` },
    ],
    columns: [
      { key: 'kind', label: 'النوع' },
      { key: 'n', label: 'العدد', numeric: true },
      { key: 'read_rate', label: 'نسبة القراءة' },
    ],
    rows: rows.map((r) => ({ kind: r.kind, n: num(r.n), read_rate: pct(num(r.read_n), num(r.n)) })),
    note: 'المصدر هو public.notifications — الجدول الحي الذي يكتب فيه النظام فعلياً (hub.notifications فارغ).',
  });
}

async function rSystemModules(ctx: Ctx): Promise<ReportResult> {
  const { bag } = ctx;
  const rows = await q<any>(
    `select title_ar, key, status, required_permission
     from hub.feature_modules order by sort asc`,
    bag.vals,
  );
  const statusLabel: Record<string, string> = { live: 'حية', beta: 'تجريبية', coming_soon: 'قريباً' };
  return baseResult(ctx, {
    kpis: [{ key: 'n', label: 'وحدات مسجلة في القاعدة', value: String(rows.length) }],
    columns: [
      { key: 'title_ar', label: 'الوحدة' },
      { key: 'status', label: 'الحالة' },
      { key: 'required_permission', label: 'الصلاحية المطلوبة' },
    ],
    rows: rows.map((r) => ({
      title_ar: r.title_ar || r.key,
      status: statusLabel[r.status] || r.status,
      required_permission: r.required_permission || '—',
    })),
    note: 'هذه خريطة القاعدة (hub.feature_modules). كتالوج الواجهة الفعلي RAW_MODULES قد يختلف عدده — تباين موثّق في تدقيق التكرار (D-06).',
  });
}

/* ═══════════════ العائلة ح — الاجتماعات ═══════════════ */

async function rMeetingsActivity(ctx: Ctx): Promise<ReportResult> {
  const { bag } = ctx;
  const rows = await q<any>(
    `select s.full_name as organizer_name, count(*)::int as n,
            count(*) filter (where mt.contact_id is not null)::int as client_n,
            count(*) filter (where mt.starts_at >= now())::int as upcoming_n
     from hub.meetings mt
     left join hub.staff s on s.id = mt.organizer_id
     where ${rangeOn(ctx, 'mt.starts_at')}
     group by s.full_name order by n desc`,
    bag.vals,
  );
  const total = rows.reduce((s, r) => s + num(r.n), 0);
  const clients = rows.reduce((s, r) => s + num(r.client_n), 0);
  const upcoming = rows.reduce((s, r) => s + num(r.upcoming_n), 0);
  return baseResult(ctx, {
    kpis: [
      { key: 'total', label: 'اجتماعات مجدولة في الفترة', value: String(total) },
      { key: 'clients', label: 'مرتبطة بعملاء', value: String(clients) },
      { key: 'upcoming', label: 'ما زالت قادمة', value: String(upcoming) },
    ],
    columns: [
      { key: 'organizer_name', label: 'المنظم' },
      { key: 'n', label: 'اجتماعات', numeric: true },
      { key: 'client_n', label: 'مع عملاء', numeric: true },
      { key: 'upcoming_n', label: 'قادمة', numeric: true },
    ],
    rows: rows.map((r) => ({
      organizer_name: r.organizer_name || '—',
      n: num(r.n),
      client_n: num(r.client_n),
      upcoming_n: num(r.upcoming_n),
    })),
    note: 'لا حالة انعقاد فعلية في البيانات — الاجتماع يُقاس كموعد مجدول ورابط مُرسل حتى تُسجَّل أحداث LiveKit.',
  });
}

async function rMeetingsDelivery(ctx: Ctx): Promise<ReportResult> {
  const { bag } = ctx;
  const rows = await q<any>(
    `select d.channel, d.status, count(*)::int as n
     from hub.meeting_deliveries d
     join hub.meetings mt on mt.id = d.meeting_id
     where ${rangeOn(ctx, 'mt.starts_at')}
     group by 1, 2 order by n desc`,
    bag.vals,
  );
  const total = rows.reduce((s, r) => s + num(r.n), 0);
  const sent = rows.filter((r) => r.status === 'sent').reduce((s, r) => s + num(r.n), 0);
  return baseResult(ctx, {
    kpis: [
      { key: 'sent', label: 'روابط مُرسلة بنجاح', value: String(sent), sub: `نسبة النجاح: ${pct(sent, total)}` },
      { key: 'total', label: 'محاولات تسليم', value: String(total) },
    ],
    columns: [
      { key: 'channel', label: 'القناة' },
      { key: 'status', label: 'الحالة' },
      { key: 'n', label: 'العدد', numeric: true },
    ],
    rows: rows.map((r) => ({ channel: r.channel || '—', status: r.status, n: num(r.n) })),
  });
}

/* ═══════════════ الموزّع ═══════════════ */

const BUILDERS: Record<string, (ctx: Ctx) => Promise<ReportResult>> = {
  msg_traffic: rMsgTraffic,
  first_response: rFirstResponse,
  resolution: rResolution,
  abandoned: rAbandoned,
  sla_breaches: rSlaBreaches,
  peak_hours: rPeakHours,
  status_tags_mix: rStatusTagsMix,
  my_card: rMyCard,
  team_compare: rTeamCompare,
  load_distribution: rLoadDistribution,
  frt_compliance: rFrtCompliance,
  staff_activity_hours: rStaffActivityHours,
  auto_vs_human: rAutoVsHuman,
  tasks_throughput: rTasksThroughput,
  tasks_duration: rTasksDuration,
  tasks_overdue: rTasksOverdue,
  tasks_productivity: rTasksProductivity,
  customers_growth: rCustomersGrowth,
  customers_activity: rCustomersActivity,
  customers_quality: rCustomersQuality,
  customers_top: rCustomersTop,
  lines_cards: rLinesCards,
  lines_daily_cap: rLinesDailyCap,
  lines_failures: rLinesFailures,
  lines_delivery: rLinesDelivery,
  audit_activity: rAuditActivity,
  audit_permissions: rAuditPermissions,
  audit_trash: rAuditTrash,
  audit_access_requests: rAuditAccessRequests,
  system_adoption: rSystemAdoption,
  system_notifications: rSystemNotifications,
  system_modules: rSystemModules,
  meetings_activity: rMeetingsActivity,
  meetings_delivery: rMeetingsDelivery,
};

export async function runReport(
  def: ReportDef,
  params: NormalizedParams,
  scope: ScopeContext,
  frtTargetSec: number,
): Promise<ReportResult> {
  const builder = BUILDERS[def.key];
  if (!builder) throw new Error(`no builder for report ${def.key}`);
  const ctx: Ctx = { def, p: params, scope, frtTargetSec, bag: new Bag() };
  const result = await builder(ctx);
  result.familyTitle = getFamily(def.family)?.title || def.family;
  return result;
}
