/**
 * C-1 — مساعدات الحملات الخادمية: تحميل إعدادات الحماية، كشف قدرات
 * المخطط (الأعمدة/الجداول المقترحة غير المطبقة بعد)، جمع مدخلات صحة
 * الخطوط، حالات القواطع، وأحداث الخطوط. كل دالة تتدهور بأمان عند غياب
 * جدول/عمود (نمط HUB-103): تعيد الافتراضي أو «غير متاح» ولا ترمي.
 */
import { normalizeProtection, normalizeQuietHours, effectiveDailyCap, isInWarmup, lineAgeDays, warmupStageFor, PROTECTION_KEY, type QuietHours } from './protection';
import { computeLineHealth } from './health';
import { normalizeBreaker, type BreakerState } from './breaker';
import type { LineHealth, ProtectionSettings } from './types';

export type Q = <T = any>(sql: string, params?: any[]) => Promise<T[]>;

export const BREAKERS_KEY = 'campaign_breakers';

/** إعدادات الحماية من hub.app_settings — الافتراضي الآمن عند أي غياب */
export async function loadProtection(q: Q): Promise<ProtectionSettings> {
  try {
    const rows = await q<{ value: any }>(`select value from hub.app_settings where key = $1`, [PROTECTION_KEY]);
    return normalizeProtection(rows[0]?.value);
  } catch {
    return normalizeProtection(null);
  }
}

/** سياسة ساعات الهدوء الموحّدة وحدها (من إعدادات الحماية نفسها) — الافتراضي
 * المعتمد 22:00–08:00 Asia/Damascus عند غياب أي قيمة مخزّنة */
export async function loadQuietHours(q: Q): Promise<QuietHours> {
  return (await loadProtection(q)).quiet_hours;
}

/**
 * حفظ سياسة ساعات الهدوء داخل إعدادات الحماية نفسها (قراءة–تعديل–كتابة):
 * تُستبدل quiet_hours وحدها وتُحفَظ بقية حقول الحماية كما هي مخزّنة، فلا
 * يمسّ حفظ الهدوء سقوفاً أو قواطع مضبوطة من شاشة الحماية.
 */
export async function saveQuietHours(q: Q, quietHours: QuietHours): Promise<ProtectionSettings> {
  const current = await loadProtection(q);
  const next: ProtectionSettings = { ...current, quiet_hours: normalizeQuietHours(quietHours) };
  await q(
    `insert into hub.app_settings (key, value) values ($1, $2::jsonb)
     on conflict (key) do update set value = $2::jsonb, updated_at = now()`,
    [PROTECTION_KEY, JSON.stringify(next)]
  );
  return next;
}

export interface SchemaCaps {
  recipient_line: boolean;
  recipient_schedule: boolean;
  recipient_variant: boolean;
  saved_audiences: boolean;
  wa_checked_at: boolean;
  import_rows: boolean;
}

let capsCache: { at: number; caps: SchemaCaps } | null = null;
const CAPS_TTL_MS = 60_000;

/**
 * كشف قدرات المخطط الحي: أعمدة C-1 المقترحة على campaign_recipients
 * وجدول الجماهير المحفوظة، إضافة إلى عمود حداثة فحص واتساب
 * (hub.contact_phones.wa_checked_at) وجدول دفعات الاستيراد
 * (hub.import_rows) اللذين يقودان مرشحَين من مرشحات الجمهور. غيابها
 * لا يكسر شيئاً — يفعّل التدهور الموثق (تدوير حتمي قابل لإعادة
 * الاشتقاق، جدولة بالذاكرة، جماهير بلا حفظ، مرشحات معطّلة بإعلان
 * صريح)، وحضورها يفعّل المرشحات تلقائياً كما بُنيت أصلاً.
 */
export async function probeCapabilities(q: Q): Promise<SchemaCaps> {
  if (capsCache && Date.now() - capsCache.at < CAPS_TTL_MS) return capsCache.caps;
  const caps: SchemaCaps = { recipient_line: false, recipient_schedule: false, recipient_variant: false, saved_audiences: false, wa_checked_at: false, import_rows: false };
  try {
    const cols = await q<{ column_name: string }>(
      `select column_name from information_schema.columns
       where table_schema = 'public' and table_name = 'campaign_recipients'
         and column_name in ('line_instance', 'next_send_at', 'variant')`
    );
    for (const c of cols) {
      if (c.column_name === 'line_instance') caps.recipient_line = true;
      if (c.column_name === 'next_send_at') caps.recipient_schedule = true;
      if (c.column_name === 'variant') caps.recipient_variant = true;
    }
    const tbl = await q<{ ok: number }>(
      `select 1 as ok from information_schema.tables where table_schema = 'public' and table_name = 'saved_audiences'`
    );
    caps.saved_audiences = tbl.length > 0;
    const waCol = await q<{ ok: number }>(
      `select 1 as ok from information_schema.columns
       where table_schema = 'hub' and table_name = 'contact_phones' and column_name = 'wa_checked_at'`
    );
    caps.wa_checked_at = waCol.length > 0;
    const impTbl = await q<{ ok: number }>(
      `select 1 as ok from information_schema.tables where table_schema = 'hub' and table_name = 'import_rows'`
    );
    caps.import_rows = impTbl.length > 0;
  } catch {
    /* كشف فاشل = كل القدرات متوقفة، والسلوك الأساسي يعمل */
  }
  capsCache = { at: Date.now(), caps };
  return caps;
}

export interface LineRow {
  id: string;
  instance_name: string;
  title_ar: string;
  kind: string;
  status: string;
  daily_cap: number | null;
  warmup_until: string | null;
  created_at: string;
}

/** رسائل الخط الصادرة اليوم (نفس مقياس v1: كل الصادر لا الحملات فقط) */
export async function sentTodayOnLine(q: Q, instance: string): Promise<number> {
  const rows = await q<{ c: string }>(
    `select count(*)::text c
     from hub.messages m
     join hub.lines l on l.id = m.line_id
     where l.instance_name = $1 and m.direction = 'out' and m.created_at >= date_trunc('day', now())`,
    [instance]
  );
  return Number(rows[0]?.c || 0);
}

export interface LineDiagnosticsData {
  line: LineRow;
  health: LineHealth;
  caps: {
    manual_daily_cap: number | null;
    warmup_stage_cap: number | null;
    effective_daily_cap: number | null;
    sent_today: number;
    remaining_today: number | null;
  };
  warmup: { in_warmup: boolean; until: string | null; age_days: number; stage_label: string | null };
  rates: { failure_7d: number; optout_7d: number; reply_ratio_7d: number; sent_7d: number };
  breaker: BreakerState;
  recent_events: { event: string; detail: any; at: string }[];
}

/** تجميع تشخيص خط واحد كاملاً (صحة + سقوف + تسخين + قاطع + أحداث) */
export async function gatherLineDiagnostics(
  q: Q,
  line: LineRow,
  settings: ProtectionSettings,
  caps: SchemaCaps,
  breakers: Record<string, BreakerState>,
  now: Date
): Promise<LineDiagnosticsData> {
  const lineAttr = caps.recipient_line ? `coalesce(r.line_instance, c.line_instance)` : `c.line_instance`;
  const agg = await q<{ sent7: string; failed7: string; optout7: string }>(
    `select
       count(*) filter (where r.status = 'sent' and coalesce(r.sent_at, r.created_at) >= now() - interval '7 days')::text as sent7,
       count(*) filter (where r.status = 'failed' and r.created_at >= now() - interval '7 days')::text as failed7,
       count(*) filter (where r.status = 'skipped' and r.skip_reason = 'opt_out' and r.created_at >= now() - interval '7 days')::text as optout7
     from public.campaign_recipients r
     join public.campaigns c on c.id = r.campaign_id
     where ${lineAttr} = $1`,
    [line.instance_name]
  ).catch(() => [{ sent7: '0', failed7: '0', optout7: '0' }]);
  const sent7 = Number(agg[0]?.sent7 || 0);
  const failed7 = Number(agg[0]?.failed7 || 0);
  const optout7 = Number(agg[0]?.optout7 || 0);
  const attempts = sent7 + failed7;
  const failureRate = attempts > 0 ? failed7 / attempts : 0;
  const optoutRate = sent7 > 0 ? optout7 / sent7 : 0;

  const msgAgg = await q<{ in7: string; out7: string }>(
    `select
       count(*) filter (where direction = 'in')::text as in7,
       count(*) filter (where direction = 'out')::text as out7
     from hub.messages where line_id = $1 and created_at >= now() - interval '7 days'`,
    [line.id]
  ).catch(() => [{ in7: '0', out7: '0' }]);
  const in7 = Number(msgAgg[0]?.in7 || 0);
  const out7 = Number(msgAgg[0]?.out7 || 0);
  const replyRatio = out7 > 0 ? in7 / out7 : 0;

  const neg = await q<{ c: string }>(
    `select count(*)::text c from hub.line_events
     where line_id = $1 and at >= now() - interval '7 days'
       and (event ilike '%ban%' or event ilike '%disconnect%' or event ilike '%closed%')`,
    [line.id]
  ).catch(() => [{ c: '0' }]);

  const inWarmup = isInWarmup(line.warmup_until, now);
  const health = computeLineHealth(
    {
      status: line.status,
      in_warmup: inWarmup,
      failure_rate_7d: failureRate,
      optout_rate_7d: optoutRate,
      reply_ratio_7d: replyRatio,
      negative_events_7d: Number(neg[0]?.c || 0),
    },
    settings.min_health_for_campaign
  );

  const ageDays = lineAgeDays(line.created_at, now);
  const stage = inWarmup ? warmupStageFor(ageDays, settings.warmup_curve) : null;
  const effective = effectiveDailyCap({
    daily_cap: line.daily_cap,
    warmup_until: line.warmup_until,
    created_at: line.created_at,
    settings,
    now,
  });
  const sentToday = await sentTodayOnLine(q, line.instance_name).catch(() => 0);

  const events = await q<{ event: string; detail: any; at: string }>(
    `select event, detail, at from hub.line_events where line_id = $1 order by at desc limit 8`,
    [line.id]
  ).catch(() => [] as { event: string; detail: any; at: string }[]);

  return {
    line,
    health,
    caps: {
      manual_daily_cap: line.daily_cap,
      warmup_stage_cap: stage ? stage.cap : null,
      effective_daily_cap: effective,
      sent_today: sentToday,
      remaining_today: effective != null ? Math.max(0, effective - sentToday) : null,
    },
    warmup: {
      in_warmup: inWarmup,
      until: line.warmup_until,
      age_days: ageDays,
      stage_label: stage ? `حتى اليوم ${stage.up_to_days} — سقف ${stage.cap}/يوم` : null,
    },
    rates: { failure_7d: failureRate, optout_7d: optoutRate, reply_ratio_7d: replyRatio, sent_7d: sent7 },
    breaker: breakers[line.instance_name] || normalizeBreaker(null),
    recent_events: events,
  };
}

/** كل الخطوط المتصلة مع تشخيصها (لشاشة التشخيص ومنتقي خطوط الحملات) */
export async function gatherAllDiagnostics(q: Q, settings: ProtectionSettings): Promise<LineDiagnosticsData[]> {
  const lines = await q<LineRow>(
    `select id, instance_name, title_ar, kind, status, daily_cap, warmup_until, created_at
     from hub.lines order by instance_name`
  );
  const caps = await probeCapabilities(q);
  const breakers = await loadBreakers(q);
  const now = new Date();
  const out: LineDiagnosticsData[] = [];
  for (const line of lines) {
    out.push(await gatherLineDiagnostics(q, line, settings, caps, breakers, now));
  }
  return out;
}

/** حالات قواطع الدائرة لكل الخطوط من hub.app_settings */
export async function loadBreakers(q: Q): Promise<Record<string, BreakerState>> {
  try {
    const rows = await q<{ value: any }>(`select value from hub.app_settings where key = $1`, [BREAKERS_KEY]);
    const raw = rows[0]?.value;
    if (!raw || typeof raw !== 'object') return {};
    const out: Record<string, BreakerState> = {};
    for (const [k, v] of Object.entries(raw)) out[k] = normalizeBreaker(v);
    return out;
  } catch {
    return {};
  }
}

export async function saveBreakers(q: Q, breakers: Record<string, BreakerState>): Promise<void> {
  try {
    await q(
      `insert into hub.app_settings (key, value) values ($1, $2::jsonb)
       on conflict (key) do update set value = $2::jsonb, updated_at = now()`,
      [BREAKERS_KEY, JSON.stringify(breakers)]
    );
  } catch (e: any) {
    console.warn('[campaigns] saveBreakers failed:', e?.message);
  }
}

/** تسجيل حدث في سجل أحداث الخط (حظر/تعثّر قاطع/استبعاد...) — لا يُفشل المرسل أبداً */
export async function logLineEvent(q: Q, lineId: string, event: string, detail: Record<string, unknown>): Promise<void> {
  try {
    await q(`insert into hub.line_events (line_id, event, detail) values ($1, $2, $3::jsonb)`, [
      lineId,
      event,
      JSON.stringify(detail),
    ]);
  } catch (e: any) {
    console.warn('[campaigns] logLineEvent failed:', e?.message);
  }
}

/** معرفات الموظفين النشطين الحاملين لصلاحية (لإشعارات الموافقة والتعثّر) */
export async function staffIdsWithPermission(q: Q, permission: string): Promise<string[]> {
  const rows = await q<{ id: string }>(
    `select distinct s.id
     from hub.staff s
     where s.status = 'active' and (
       exists (select 1 from hub.roles r where r.id = s.role_id and r.key = 'super_admin')
       or exists (select 1 from hub.role_permissions rp where rp.role_id = s.role_id and rp.permission_key = $1)
       or exists (select 1 from hub.staff_permission_overrides o where o.staff_id = s.id and o.permission_key = $1 and o.effect = 'allow')
     )
     and not exists (select 1 from hub.staff_permission_overrides o where o.staff_id = s.id and o.permission_key = $1 and o.effect = 'deny')`,
    [permission]
  ).catch(() => [] as { id: string }[]);
  return rows.map((r) => r.id);
}
