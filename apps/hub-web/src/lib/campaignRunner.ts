// م5/م8: استيراد ديناميكي — instrumentation يُبنى أيضاً لحزمة edge
// والأستيراد الثابت لـ pg (يتطلب fs) يكسر بناء الـ edge، فنجلب المسارات وقت التشغيل فقط
let _q: typeof import('./pg')['q'] | null = null;
async function q<T = any>(sql: string, params?: any[]): Promise<T[]> {
  if (!_q) {
    const mod = await import('./pg');
    _q = mod.q;
  }
  return _q<T>(sql, params);
}
async function storeOutboundStaffMessage(opts: Parameters<typeof import('./webhookHandlers/storeMessage')['storeOutboundStaffMessage']>[0]): Promise<void> {
  const mod = await import('./webhookHandlers/storeMessage');
  return mod.storeOutboundStaffMessage(opts);
}
async function campLib() {
  return import('./campaigns/server');
}
async function campPure() {
  return {
    pacing: await import('./campaigns/pacing'),
    protection: await import('./campaigns/protection'),
    rotation: await import('./campaigns/rotation'),
    breaker: await import('./campaigns/breaker'),
    templates: await import('./campaigns/templates'),
    guard: await import('./campaigns/guard'),
  };
}

/**
 * محرك الحملات v2 (C-1) — فوق نظام v1 الحي نفسه (public.campaigns):
 * - إيقاع بشري: فواصل عشوائية ضمن نطاق + دفعات واستراحات (لا فاصل آلي ثابت)
 * - مجموعة خطوط لكل حملة مع تدوير (دوري/مرجّح بالصحة/عشوائي) ولاصق لكل مستهدف
 * - حارس مخاطر: قواطع دائرة لكل خط وللحملة (وراثة حارس الإرسال البشري)،
 *   سقوف يومية فعّالة بمنحنى التسخين، سقف تكرار عالمي، ساعات هدوء صلبة
 * - بوابة إطلاق: لا إرسال بلا موافقة campaigns.approve عند لزومها
 * - الحالة كلها في القاعدة فلا يُفقد تقدم عند إعادة التشغيل؛ الجدولة
 *   الدقيقة تُختم في next_send_at عند توفر العمود، وبدونه يعمل منسّق
 *   إيقاع بالذاكرة داخل العملية (تدهور موثّق في مقترح C-1)
 */

const EVOLUTION_URL = process.env.EVOLUTION_URL || 'https://evo.69.62.122.89.sslip.io';
const EVOLUTION_API_KEY = process.env.EVOLUTION_API_KEY || '';
const TICK_MS = 10_000;
const CLAIM_LIMIT = 300;
let timer: ReturnType<typeof setInterval> | null = null;
let ticking = false; // منع التداخل إذا تأخرت دورة سابقة

/** منسّق إيقاع بالذاكرة لكل (حملة، خط): لحظة الإرسال التالي المسموح + عدّاد الدفعة */
const linePacer = new Map<string, { nextAt: number; inBatch: number }>();

interface CampaignRow {
  id: string;
  title: string;
  line_instance: string;
  audience: any;
  text: string;
  media: any;
  throttle: any;
  stats: any;
  created_by: string | null;
}

interface RecipientRow {
  id: string;
  contact_id: string | null;
  phone_e164: string;
  display_name: string | null;
  line_instance?: string | null;
  variant?: string | null;
  city?: string | null;
  company?: string | null;
}

async function sendWhatsAppText(instance: string, number: string, text: string): Promise<{ ok: boolean; waId?: string; error?: string }> {
  try {
    const res = await fetch(`${EVOLUTION_URL}/message/sendText/${instance}`, {
      method: 'POST',
      headers: { apikey: EVOLUTION_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ number, text }),
      cache: 'no-store',
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      return { ok: false, error: `HTTP ${res.status}: ${detail.slice(0, 200)}` };
    }
    const data = await res.json().catch(() => ({}));
    const waId = data?.key?.id || data?.messageId || null;
    return { ok: true, waId: waId || undefined };
  } catch (e: any) {
    return { ok: false, error: e.message };
  }
}

/** إرسال وسائط (صورة/فيديو/مستند) عبر Evolution — مسار كان غائباً في v1 رغم وجود حقل media */
async function sendWhatsAppMedia(
  instance: string,
  number: string,
  media: any,
  caption: string
): Promise<{ ok: boolean; waId?: string; error?: string }> {
  const type = String(media?.type || 'image');
  const mediatype = type === 'video' ? 'video' : type === 'document' ? 'document' : 'image';
  const mediaUrl = media?.url || media?.dataUrl;
  if (!mediaUrl) return { ok: false, error: 'media without url/dataUrl' };
  try {
    const res = await fetch(`${EVOLUTION_URL}/message/sendMedia/${instance}`, {
      method: 'POST',
      headers: { apikey: EVOLUTION_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        number,
        mediatype,
        media: mediaUrl,
        caption,
        fileName: media?.fileName || undefined,
      }),
      cache: 'no-store',
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      return { ok: false, error: `HTTP ${res.status}: ${detail.slice(0, 200)}` };
    }
    const data = await res.json().catch(() => ({}));
    const waId = data?.key?.id || data?.messageId || null;
    return { ok: true, waId: waId || undefined };
  } catch (e: any) {
    return { ok: false, error: e.message };
  }
}

function hasMedia(media: any): boolean {
  return !!(media && (media.url || media.dataUrl));
}

async function notifyStaff(staffIds: string[], kind: string, title: string, body: string, link = '/module/campaigns'): Promise<void> {
  for (const sid of staffIds) {
    await q(
      `insert into public.notifications (staff_id, kind, title, body, link) values ($1, $2, $3, $4, $5)`,
      [sid, kind, title, body, link]
    ).catch(() => {});
  }
}

function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

async function processCampaign(camp: CampaignRow, ctx: {
  settings: any;
  caps: any;
  breakers: Record<string, any>;
  breakersDirty: () => void;
}): Promise<void> {
  const pure = await campPure();
  const server = await campLib();
  const { settings, caps, breakers } = ctx;
  const throttle = camp.throttle || {};
  const now = new Date();

  // ── بوابة الإطلاق: النمط + الموافقة (لا طريق يلتفّ عليها) ──
  const mode: string = typeof throttle.mode === 'string' ? throttle.mode : 'classic';
  const gate = pure.guard.launchGate({ mode, approval: throttle.approval });
  if (!gate.allowed) {
    await q(`update public.campaigns set status = 'paused', updated_at = now() where id = $1 and status = 'running'`, [camp.id]);
    const targets = new Set<string>();
    if (camp.created_by) targets.add(camp.created_by);
    (await server.staffIdsWithPermission(q, 'campaigns.manage')).forEach((s) => targets.add(s));
    await notifyStaff(Array.from(targets), 'campaign', `⏸ أُوقفت حملة «${camp.title}» عند بوابة الإطلاق`, gate.reason || '');
    console.warn(`[campaignRunner] gate blocked campaign ${camp.id}: ${gate.reason}`);
    return;
  }

  // ── ساعات الهدوء (حظر صلب من إعدادات الحماية) + نافذة الحملة الخاصة ──
  const qh = settings.quiet_hours;
  if (qh?.enabled && pure.pacing.inSendWindow(now, qh.from_hour, qh.to_hour, qh.timezone || 'Asia/Damascus')) {
    return; // داخل ساعات الهدوء — لا إرسال حملات إطلاقاً
  }
  const win = throttle.send_window || throttle.pacing_window;
  if (win && (win.from != null || win.to != null)) {
    const inWin = pure.pacing.inSendWindow(now, Number(win.from ?? 0), Number(win.to ?? 24), win.timezone || 'Asia/Damascus');
    if (!inWin) return;
  }

  // ── إعدادات الإيقاع (v2) أو خريطة توافقية من per_minute القديم ──
  let pacing: any;
  if (throttle.pacing) {
    pacing = pure.pacing.normalizePacing(throttle.pacing);
  } else {
    const pm = Math.max(1, Number(throttle.per_minute ?? 20));
    const avg = 60 / pm;
    pacing = pure.pacing.normalizePacing({
      preset: 'custom',
      delay_min_sec: Math.max(3, avg * 0.8),
      delay_max_sec: avg * 1.2,
      batch_size: Math.min(20, Math.max(1, Math.round(pm / 6))),
      batch_pause_min: 0,
      campaign_daily_cap: null,
    });
  }

  // ── قاطع مستوى الحملة (معدل الانسحاب) ──
  const campBreakerKey = `camp:${camp.id}`;
  const totals = await q<{ sent: string; optouts: string }>(
    `select count(*) filter (where status = 'sent')::text as sent,
            count(*) filter (where status = 'skipped' and skip_reason = 'opt_out')::text as optouts
     from public.campaign_recipients where campaign_id = $1`,
    [camp.id]
  );
  const campCheck = pure.breaker.campaignBreakerCheck(Number(totals[0]?.sent || 0), Number(totals[0]?.optouts || 0), settings);
  const campBreaker = breakers[campBreakerKey];
  if (campCheck.tripped && !campBreaker?.tripped) {
    breakers[campBreakerKey] = {
      tripped: true,
      tripped_at: now.toISOString(),
      reason: campCheck.reason,
      consecutive_failures: 0,
      window_sent: Number(totals[0]?.sent || 0),
      window_failed: 0,
      window_optouts: Number(totals[0]?.optouts || 0),
    };
    ctx.breakersDirty();
    await q(`update public.campaigns set status = 'paused', updated_at = now() where id = $1 and status = 'running'`, [camp.id]);
    const targets = new Set<string>();
    if (camp.created_by) targets.add(camp.created_by);
    (await server.staffIdsWithPermission(q, 'campaigns.manage')).forEach((s) => targets.add(s));
    await notifyStaff(Array.from(targets), 'campaign', `🛑 قاطع حماية أوقف حملة «${camp.title}»`, campCheck.reason || '');
    return;
  }
  if (campBreaker?.tripped) return; // ما زال متعثّراً — الاستئناف اليدوي وحده يعيد الضبط

  // ── مجموعة الخطوط وأهليتها (صحة + سقف فعّال + قاطع) ──
  const lineSet = throttle.line_set && Array.isArray(throttle.line_set.instances) && throttle.line_set.instances.length > 0
    ? throttle.line_set
    : { instances: [camp.line_instance], strategy: 'round_robin' };
  const lineRows = await q<any>(
    `select id, instance_name, title_ar, kind, status, daily_cap, warmup_until, created_at
     from hub.lines where instance_name = any($1::text[])`,
    [lineSet.instances]
  );
  const lineByInstance = new Map<string, any>(lineRows.map((l: any) => [l.instance_name, l]));
  const diagByInstance = new Map<string, any>();
  for (const inst of lineSet.instances) {
    const lr = lineByInstance.get(inst);
    if (!lr) continue;
    diagByInstance.set(inst, await server.gatherLineDiagnostics(q, lr, settings, caps, breakers, now));
  }
  const eligible = lineSet.instances.filter((inst: string) => {
    const d = diagByInstance.get(inst);
    if (!d) return false;
    if (!d.health.eligible_for_campaign) return false;
    if (breakers[inst]?.tripped) return false;
    if (d.caps.remaining_today != null && d.caps.remaining_today <= 0) return false;
    return true;
  });

  // ── سقف الحملة اليومي الكلي ──
  if (pacing.campaign_daily_cap) {
    const sentTodayRows = await q<{ c: string }>(
      `select count(*)::text c from public.campaign_recipients
       where campaign_id = $1 and status = 'sent' and sent_at >= date_trunc('day', now())`,
      [camp.id]
    );
    if (Number(sentTodayRows[0]?.c || 0) >= pacing.campaign_daily_cap) return;
  }

  // ── ختم الجدولة والتوزيع للمستلمين غير المختمين (عند توفر الأعمدة) ──
  const pendingCountRows = await q<{ c: string }>(
    `select count(*)::text c from public.campaign_recipients where campaign_id = $1 and status = 'pending'`,
    [camp.id]
  );
  const pendingTotal = Number(pendingCountRows[0]?.c || 0);
  if (pendingTotal === 0) {
    const sendingLeft = await q<{ c: string }>(
      `select count(*)::text c from public.campaign_recipients where campaign_id = $1 and status = 'sending'`,
      [camp.id]
    );
    if (Number(sendingLeft[0]?.c || 0) === 0) {
      await q(
        `update public.campaigns set status = 'done', finished_at = now(), updated_at = now() where id = $1 and status = 'running'`,
        [camp.id]
      );
    }
    return;
  }

  // ترتيب المستلمين الكلي (لاشتقاق التوزيع الحتمي عند غياب عمود الخط)
  const allIds = await q<{ id: string }>(
    `select id from public.campaign_recipients where campaign_id = $1 order by created_at`,
    [camp.id]
  );
  const indexOf = new Map<string, number>(allIds.map((r, i) => [r.id, i]));
  const rotationLines = lineSet.instances.map((inst: string) => ({
    instance: inst,
    weight: Math.max(1, diagByInstance.get(inst)?.health.score ?? 50),
  }));
  const derivedAssignments = pure.rotation.assignLines(
    allIds.length,
    rotationLines,
    lineSet.strategy === 'random' && caps.recipient_line ? 'random' : lineSet.strategy === 'random' ? 'round_robin' : lineSet.strategy,
    pure.pacing.seededRng(hashSeed(camp.id))
  );
  const assignedLineOf = (r: RecipientRow): string => {
    if (caps.recipient_line && r.line_instance) return r.line_instance;
    const idx = indexOf.get(r.id);
    return (idx != null && derivedAssignments[idx]) || camp.line_instance;
  };

  if (caps.recipient_schedule || caps.recipient_line) {
    const unstampedCond = caps.recipient_schedule
      ? ' and next_send_at is null'
      : ' and line_instance is null';
    const unstamped = await q<RecipientRow>(
      `select id, contact_id, phone_e164, display_name${caps.recipient_line ? ', line_instance' : ''}
       from public.campaign_recipients
       where campaign_id = $1 and status = 'pending'${unstampedCond}
       order by created_at`,
      [camp.id]
    );
    if (unstamped.length > 0) {
      // جدولة لكل خط من الآن (أو من بداية النافذة التالية إن كنا خارجها)
      const byLine = new Map<string, RecipientRow[]>();
      for (const r of unstamped) {
        const inst = assignedLineOf(r);
        if (!byLine.has(inst)) byLine.set(inst, []);
        byLine.get(inst)!.push(r);
      }
      for (const [inst, rows] of Array.from(byLine)) {
        const offsets = pure.pacing.planSchedule(rows.length, pacing, pure.pacing.seededRng(hashSeed(camp.id + inst)));
        for (let i = 0; i < rows.length; i++) {
          const sets: string[] = [];
          const params: any[] = [rows[i].id];
          if (caps.recipient_line) {
            params.push(inst);
            sets.push(`line_instance = $${params.length}`);
          }
          if (caps.recipient_schedule) {
            params.push(new Date(Date.now() + offsets[i] * 1000).toISOString());
            sets.push(`next_send_at = $${params.length}`);
          }
          if (sets.length > 0) {
            await q(`update public.campaign_recipients set ${sets.join(', ')} where id = $1`, params).catch(() => {});
          }
        }
      }
    }
  }

  if (eligible.length === 0) return; // كل الخطوط مستنفدة/متعثّرة اليوم — تُستأنف تلقائياً لاحقاً

  // ── مطالبة ذرّية بدفعة مستحقة ──
  const dueFilter = caps.recipient_schedule ? `and (next_send_at is null or next_send_at <= now())` : '';
  const candidates = await q<RecipientRow>(
    `select r.id, r.contact_id, r.phone_e164, r.display_name${caps.recipient_line ? ', r.line_instance' : ''}${caps.recipient_variant ? ', r.variant' : ''},
            ct.city, ct.company
     from public.campaign_recipients r
     left join hub.contacts ct on ct.id = r.contact_id
     where r.campaign_id = $1 and r.status = 'pending' ${dueFilter}
     order by r.created_at
     limit $2`,
    [camp.id, CLAIM_LIMIT]
  );
  const claimable = candidates.filter((r) => eligible.includes(assignedLineOf(r)));
  if (claimable.length === 0) return;
  const claimed = await q<RecipientRow>(
    `update public.campaign_recipients set status = 'sending'
     where id = any($1::uuid[]) and status = 'pending'
     returning id, contact_id, phone_e164, display_name`,
    [claimable.map((r) => r.id)]
  );
  const claimedById = new Map(claimable.map((r) => [r.id, r]));
  const rows = claimed.map((c) => ({ ...claimedById.get(c.id)!, ...c }));

  // فحوص الحماية الجماعية: انسحاب + سقف تكرار لكل جهة
  const contactIds = rows.map((r) => r.contact_id).filter(Boolean) as string[];
  const optOutSet = new Set<string>();
  const freqMap = new Map<string, { d: number; w: number }>();
  if (contactIds.length > 0) {
    const optRows = await q<{ id: string }>(`select id from hub.contacts where opt_out = true and id = any($1::uuid[])`, [contactIds]);
    optRows.forEach((r) => optOutSet.add(r.id));
    const freqRows = await q<{ contact_id: string; d: string; w: string }>(
      `select contact_id,
              count(*) filter (where sent_at >= now() - interval '24 hours')::text as d,
              count(*) filter (where sent_at >= now() - interval '7 days')::text as w
       from public.campaign_recipients
       where contact_id = any($1::uuid[]) and status = 'sent'
       group by contact_id`,
      [contactIds]
    );
    freqRows.forEach((r) => freqMap.set(r.contact_id, { d: Number(r.d), w: Number(r.w) }));
  }

  const variants = pure.templates.buildVariants(camp.text, throttle.extra_texts);
  const isCold = throttle.cold === true;
  const byLine = new Map<string, RecipientRow[]>();
  for (const r of rows) {
    const inst = assignedLineOf(r);
    if (!byLine.has(inst)) byLine.set(inst, []);
    byLine.get(inst)!.push(r);
  }

  const attempted = new Set<string>();

  for (const [inst, lineRowsForSend] of Array.from(byLine)) {
    const pacerKey = `${camp.id}:${inst}`;
    let pacer = linePacer.get(pacerKey) || { nextAt: 0, inBatch: 0 };
    const lineBreakerState = () => pure.breaker.normalizeBreaker(breakers[inst]);
    for (const r of lineRowsForSend) {
      // منسّق الإيقاع: لم يحن وقت هذا الخط بعد أو انتهت دفعته
      if (Date.now() < pacer.nextAt) break;
      if (breakers[inst]?.tripped) break;
      attempted.add(r.id);

      if (r.contact_id && optOutSet.has(r.contact_id)) {
        await q(`update public.campaign_recipients set status = 'skipped', skip_reason = 'opt_out' where id = $1`, [r.id]);
        const rec = pure.breaker.recordOutcome(lineBreakerState(), 'optout', settings, new Date());
        breakers[inst] = rec.state;
        ctx.breakersDirty();
        continue;
      }
      if (r.contact_id) {
        const f = freqMap.get(r.contact_id) || { d: 0, w: 0 };
        const fa = pure.protection.frequencyAllowed(f.d, f.w, settings);
        if (!fa.allowed) {
          await q(`update public.campaign_recipients set status = 'skipped', skip_reason = $2 where id = $1`, [r.id, fa.reason]);
          continue;
        }
      }

      const variant = pure.templates.pickVariant(variants);
      let text = pure.templates.expandTemplate(variant.text, {
        name: r.display_name,
        city: (r as any).city,
        company: (r as any).company,
        campaign: camp.title,
      });
      text = pure.templates.appendOptOutLine(text, { cold: isCold, forced: settings.forced_optout_line_cold });

      const result = hasMedia(camp.media)
        ? await sendWhatsAppMedia(inst, r.phone_e164, camp.media, text)
        : await sendWhatsAppText(inst, r.phone_e164, text);

      if (result.ok) {
        await q(
          `update public.campaign_recipients set status = 'sent', wa_message_id = $2, sent_at = now()${caps.recipient_variant ? ', variant = $3' : ''} where id = $1`,
          caps.recipient_variant ? [r.id, result.waId || null, variant.label] : [r.id, result.waId || null]
        );
        storeOutboundStaffMessage({
          instance: inst,
          chatJid: `${r.phone_e164.replace(/\D/g, '')}@s.whatsapp.net`,
          waMessageId: result.waId || `camp_${camp.id}_${r.id}`,
          staffId: null,
          body: text,
          isAuto: true,
        }).catch(() => {});
        const rec = pure.breaker.recordOutcome(lineBreakerState(), 'sent', settings, new Date());
        breakers[inst] = rec.state;
        ctx.breakersDirty();
      } else {
        await q(`update public.campaign_recipients set status = 'failed', error = $2 where id = $1`, [
          r.id,
          (result.error || 'unknown').slice(0, 500),
        ]);
        const rec = pure.breaker.recordOutcome(lineBreakerState(), 'failed', settings, new Date());
        breakers[inst] = rec.state;
        ctx.breakersDirty();
        if (rec.just_tripped) {
          const lr = lineByInstance.get(inst);
          if (lr) {
            await server.logLineEvent(q, lr.id, 'campaign_breaker_trip', {
              campaign_id: camp.id,
              reason: rec.trip_reason,
              consecutive_failures: rec.state.consecutive_failures,
            });
          }
          const targets = new Set<string>();
          if (camp.created_by) targets.add(camp.created_by);
          (await server.staffIdsWithPermission(q, 'campaigns.manage')).forEach((s) => targets.add(s));
          await notifyStaff(
            Array.from(targets),
            'campaign',
            `🛑 قاطع حماية عطّل خط ${inst} في حملة «${camp.title}»`,
            `${rec.trip_reason}. أُوقف الإرسال من هذا الخط حتى يعيد مدير ضبط القاطع من تشخيص الخطوط.`
          );
        }
      }

      // تقدّم منسّق الإيقاع: فاصل عشوائي، واستراحة بعد اكتمال الدفعة
      pacer.inBatch += 1;
      let waitSec = pure.pacing.randomDelaySec(pacing);
      if (pacer.inBatch >= pacing.batch_size) {
        waitSec += pacing.batch_pause_min * 60;
        pacer.inBatch = 0;
      }
      pacer.nextAt = Date.now() + waitSec * 1000;
      linePacer.set(pacerKey, pacer);
    }
  }

  // إطلاق من لم يُحاوَل هذه الدورة (بقي معلّقاً لإيقاع/قاطع) إلى pending
  const unattempted = rows.filter((r) => !attempted.has(r.id)).map((r) => r.id);
  if (unattempted.length > 0) {
    await q(`update public.campaign_recipients set status = 'pending' where id = any($1::uuid[]) and status = 'sending'`, [unattempted]);
  }

  // تحديث إحصائيات الحملة
  const statRows = await q<{ status: string; c: string }>(
    `select status, count(*)::text c from public.campaign_recipients where campaign_id = $1 group by status`,
    [camp.id]
  );
  const stats: Record<string, number> = {};
  statRows.forEach((t) => { stats[t.status] = Number(t.c); });
  await q(`update public.campaigns set stats = $2::jsonb, updated_at = now() where id = $1`, [camp.id, JSON.stringify(stats)]);
}

async function tick(): Promise<void> {
  if (ticking) return;
  ticking = true;
  try {
    // ─── C4/م8: تصعيد الطلبات المعلقة — المشرف لم يرد خلال 10 دقائق → المدير ───
    const escalated = await q<{ id: string; staff_name: string; type: string }>(
      `update hub.line_send_requests
       set escalated = true
       where status = 'pending' and escalated = false
         and created_at < now() - interval '10 minutes'
       returning id,
                (select full_name from hub.staff s where s.id = staff_id) as staff_name,
                type`
    );
    if (escalated.length > 0) {
      for (const r of escalated) {
        await q(
          `insert into public.notifications (staff_id, kind, title, body, link)
           select s.id, 'permission_escalation', $2, $3, '/admin_dashboard?approvals=1'
           from hub.staff s join hub.roles ro on ro.id = s.role_id
           where ro.key = 'super_admin' and s.status = 'active'`,
          [
            `⏰ طلب متأخر أكثر من 10 دقائق — صعد للمدير`,
            `طلب ${r.staff_name} (${r.type}) لم يُقرر خلال المهلة — يحتاج قرارك`,
          ]
        ).catch(() => {});
      }
    }

    // 1) الحملات المجدولة المستحقة → running
    await q(
      `update public.campaigns
       set status = 'running', started_at = now(), updated_at = now()
       where status = 'scheduled' and scheduled_at is not null and scheduled_at <= now()`
    );

    // 2) سياق الحماية المشترك لكل الدورة
    const server = await campLib();
    const settings = await server.loadProtection(q);
    const caps = await server.probeCapabilities(q);
    const breakers = await server.loadBreakers(q);
    let breakersDirtyFlag = false;
    const ctx = { settings, caps, breakers, breakersDirty: () => { breakersDirtyFlag = true; } };

    // 3) معالجة كل حملة running (بالتوازي المحدود)
    const running: CampaignRow[] = await q(
      `select id, title, line_instance, audience, text, media, throttle, stats, created_by
       from public.campaigns
       where status = 'running'
       order by created_at
       limit 5`
    );
    await Promise.allSettled(running.map((c) => processCampaign(c, ctx)));

    if (breakersDirtyFlag) await server.saveBreakers(q, breakers);
  } catch (err) {
    console.warn('[campaignRunner] tick error:', (err as Error).message);
  } finally {
    ticking = false;
  }
}

/** يُستدعى مرة واحدة من instrumentation.ts عند إقلاع السيرفر */
export function startCampaignRunner(): void {
  if (timer) return;
  console.log('[campaignRunner] started — tick every 10s');
  timer = setInterval(tick, TICK_MS);
  // دورة أولى بعد 5 ثوانٍ من الإقلاع
  setTimeout(tick, 5000);
}
