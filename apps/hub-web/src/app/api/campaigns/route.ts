import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../lib/pg';
import { insertNotification } from '../../../lib/webhookHandlers/notify';

import { requirePermission, requireAny, denyUnless, writeAudit, type Caller } from '../../../lib/serverAuth';
import { loadProtection, probeCapabilities, staffIdsWithPermission, gatherLineDiagnostics, loadBreakers, saveBreakers } from '../../../lib/campaigns/server';
import { buildNetAudienceWhere, stripUnavailableFilters, unavailableFilterNotes, validateAudienceFilter, SqlParams } from '../../../lib/campaigns/audience';
import { normalizePacing, perLineRatePerMin } from '../../../lib/campaigns/pacing';
import { requiresApproval, isColdAudience } from '../../../lib/campaigns/protection';
import { assignLines } from '../../../lib/campaigns/rotation';
import { launchGate, normalizeApproval } from '../../../lib/campaigns/guard';
import { CAMPAIGN_MODES, ENGINE_SUPPORTED_MODES, type AudienceFilter, type CampaignMode, type RotationStrategy } from '../../../lib/campaigns/types';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * مسار الحملات v2 (C-1):
 * GET   /api/campaigns → قائمة الحملات بإحصائياتها
 * POST  /api/campaigns → إنشاء بجمهور v2 (مرشحات موسّعة/قائمة/محفوظ/يدوي) +
 *        مجموعة خطوط وتدوير + إيقاع v2 + قالب مكتبة + قرار موافقة إطلاق
 * PATCH /api/campaigns → pause|resume|cancel|send_now + submit|approve|reject
 * استبعادات الحماية القسرية (منسحب/رقم ميت/تكرار/تبريد) تُبنى دائماً في
 * استعلام الجمهور نفسه — لا طريق في الواجهة يتجاوزها.
 */

export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'campaigns.view');
  if (auth instanceof NextResponse) return auth;
  try {
    const rows = await q(
      `select c.id, c.title, c.description, c.status, c.line_instance, c.audience,
              c.text, c.media, c.throttle, c.scheduled_at, c.started_at, c.finished_at,
              c.stats, c.created_by, c.created_at,
              (select count(*)::int from public.campaign_recipients r where r.campaign_id = c.id) as recipients_count
       from public.campaigns c
       order by c.created_at desc
       limit 100`
    );
    return NextResponse.json({ data: rows });
  } catch (err: any) {
    console.error('[campaigns GET]', err?.message);
    return NextResponse.json({ error: err.message, data: [] }, { status: 500 });
  }
}

/** تحويل مرشح v1 الحر (وسم بالاسم...) إلى مرشح v2 بمعرفات — توافق خلفي */
async function resolveLegacyFilter(f: any): Promise<AudienceFilter> {
  const out: AudienceFilter = {};
  if (f.tag) {
    const tags = await q<{ id: string }>(
      `select id from public.hub_tags where name_ar = $1 or name = $1 limit 1`,
      [String(f.tag)]
    );
    if (tags.length > 0) out.tag_ids_any = [tags[0].id];
    else throw new Error(`الوسم «${f.tag}» غير موجود — اختر وسماً من قائمة الوسوم`);
  }
  if (f.city) out.cities = [String(f.city)];
  if (f.source) out.sources = [String(f.source)];
  if (f.country_code) out.country_codes = [String(f.country_code)];
  return out;
}

async function resolveAudienceFilter(body: any): Promise<AudienceFilter> {
  const audience = body.audience || {};
  if (audience.filter) {
    // شكل v1 القديم: مفاتيح مفردة نصية (tag/city/source/country_code)
    if (audience.filter.tag || audience.filter.city || audience.filter.source || audience.filter.country_code) {
      const hasV2 = audience.filter.tag_ids_any || audience.filter.entity_types || audience.filter.has_inbound !== undefined;
      if (!hasV2) return resolveLegacyFilter(audience.filter);
    }
    const v = validateAudienceFilter(audience.filter);
    if (!v.ok) throw new Error(v.error);
    return v.value;
  }
  if (audience.list_id) return { list_id: String(audience.list_id) };
  if (audience.contact_ids) {
    const v = validateAudienceFilter({ contact_ids: audience.contact_ids });
    if (!v.ok) throw new Error(v.error);
    return v.value;
  }
  if (audience.saved_id) {
    const caps = await probeCapabilities(q);
    if (!caps.saved_audiences) throw new Error('الجماهير المحفوظة غير متاحة بعد (بانتظار تطبيق مقترح قاعدة البيانات C-1)');
    const rows = await q<{ filter: any }>(`select filter from public.saved_audiences where id = $1`, [audience.saved_id]);
    if (rows.length === 0) throw new Error('الجمهور المحفوظ غير موجود');
    const v = validateAudienceFilter(rows[0].filter);
    if (!v.ok) throw new Error(v.error);
    return v.value;
  }
  throw new Error('audience requires filter | list_id | saved_id | contact_ids');
}

export async function POST(req: NextRequest) {
  const auth = await requireAny(req, ['campaigns.create', 'campaigns.manage']);
  if (auth instanceof NextResponse) return auth;
  const caller = auth as Caller;
  try {
    const body = await req.json();
    const { title } = body;
    if (!title || !String(title).trim()) {
      return NextResponse.json({ error: 'عنوان الحملة مطلوب' }, { status: 400 });
    }

    // النمط: الكلاسيكي يعمل كاملاً في C-1؛ بقية الأنماط محفوظة في النموذج وتُرفض عند الإنشاء بصدق حتى C-2
    const mode = (CAMPAIGN_MODES.includes(body.mode) ? body.mode : 'classic') as CampaignMode;
    if (!ENGINE_SUPPORTED_MODES.includes(mode)) {
      return NextResponse.json(
        { error: 'هذا النمط يصل مع حزمة التسلسلات C-2 — المتاح الآن: البث الكلاسيكي' },
        { status: 400 }
      );
    }

    // القالب من المكتبة (إن اختير) يزوّد النص والوسائط ويُحتسب استخدامه
    let text = body.text ? String(body.text) : '';
    let media = body.media || null;
    let templateId: string | null = null;
    if (body.template_id) {
      const tpl = await q<{ id: string; body: string; media: any }>(
        `select id, body, media from public.message_templates where id = $1 and is_active = true`,
        [body.template_id]
      );
      if (tpl.length === 0) return NextResponse.json({ error: 'القالب غير موجود أو غير نشط' }, { status: 404 });
      templateId = tpl[0].id;
      if (!text) text = tpl[0].body;
      if (!media && tpl[0].media && Object.keys(tpl[0].media).length > 0) media = tpl[0].media;
    }
    if (!text.trim()) {
      return NextResponse.json({ error: 'نص الرسالة مطلوب (اكتبه أو اختر قالباً من المكتبة)' }, { status: 400 });
    }

    // مجموعة الخطوط + التدوير
    const instances: string[] = Array.isArray(body.line_instances) && body.line_instances.length > 0
      ? body.line_instances.map(String)
      : body.line_instance
        ? [String(body.line_instance)]
        : [];
    if (instances.length === 0) {
      return NextResponse.json({ error: 'اختر خط إرسال واحداً على الأقل' }, { status: 400 });
    }
    const lineRows = await q<{ instance_name: string }>(
      `select instance_name from hub.lines where instance_name = any($1::text[])`,
      [instances]
    );
    if (lineRows.length !== instances.length) {
      return NextResponse.json({ error: 'أحد الخطوط المختارة غير موجود' }, { status: 404 });
    }
    const strategy: RotationStrategy = ['round_robin', 'health_weighted', 'random'].includes(body.strategy)
      ? body.strategy
      : 'round_robin';

    // بناء الجمهور الصافي (المرشح + استبعادات الحماية القسرية دائماً).
    // مرشحات تتطلب أعمدة/جداول غير مطبقة تُجرّد هنا وتُعلن في الاستجابة
    // بدل أن تنفجر داخل الاستعلام.
    const settings = await loadProtection(q);
    const caps = await probeCapabilities(q);
    const rawFilter = await resolveAudienceFilter(body);
    const audienceNotes = unavailableFilterNotes(rawFilter, caps);
    const filter = stripUnavailableFilters(rawFilter, caps);
    const params = new SqlParams();
    const where = buildNetAudienceWhere(filter, settings, params, caps);
    const limit = Math.min(filter.limit || 5000, 5000);
    params.list.push(limit);
    const contacts = await q<{ id: string; phone: string; name: string; has_inbound: boolean }>(
      `select ct.id, ct.primary_phone_e164 as phone, ct.full_name as name,
              exists (select 1 from hub.conversations cv join hub.messages m on m.conversation_id = cv.id
                      where cv.contact_id = ct.id and m.direction = 'in') as has_inbound
       from hub.contacts ct
       where ${where}
       order by ct.created_at desc
       limit $${params.list.length}`,
      params.list
    );
    if (contacts.length === 0) {
      return NextResponse.json(
        { error: 'لا يوجد مستلمون مطابقون بعد تطبيق استبعادات الحماية (منسحبون/أرقام ميتة/سقف تكرار)' },
        { status: 400 }
      );
    }
    const inboundShare = contacts.filter((c) => c.has_inbound).length / contacts.length;
    const cold = isColdAudience(inboundShare);
    const approvalDecision = requiresApproval(contacts.length, inboundShare, settings);
    const approval = approvalDecision.required
      ? { status: 'pending', reasons: approvalDecision.reasons, by: null, at: null, note: null }
      : { status: 'not_required', reasons: [], by: null, at: null, note: null };

    const pacing = normalizePacing(body.pacing || (body.throttle?.per_minute ? { preset: 'custom', delay_min_sec: Math.max(3, (60 / Number(body.throttle.per_minute)) * 0.8), delay_max_sec: (60 / Number(body.throttle.per_minute)) * 1.2, batch_size: 20, batch_pause_min: 0 } : undefined));
    const scheduledAt = body.scheduled_at ? new Date(body.scheduled_at) : null;
    const isScheduled = !!(scheduledAt && scheduledAt.getTime() > Date.now());
    const status = approvalDecision.required ? 'draft' : isScheduled ? 'scheduled' : 'draft';

    const throttle = {
      pacing,
      per_minute: Math.round(perLineRatePerMin(pacing)), // توافق خلفي لقرّاء v1
      line_set: { instances, strategy },
      mode,
      approval,
      cold,
      inbound_share: Math.round(inboundShare * 100) / 100,
      ...(Array.isArray(body.extra_texts) && body.extra_texts.length > 0 ? { extra_texts: body.extra_texts.slice(0, 3) } : {}),
      ...(body.send_window && (body.send_window.from != null || body.send_window.to != null) ? { send_window: body.send_window } : {}),
      ...(body.auto_tag_id ? { auto_tag_id: body.auto_tag_id } : {}),
      ...(templateId ? { template_id: templateId } : {}),
    };

    const campRows = await q<{ id: string }>(
      `insert into public.campaigns
         (title, description, status, line_instance, audience, text, media, throttle, scheduled_at, stats, created_by)
       values ($1, $2, $3, $4, $5::jsonb, $6, $7::jsonb, $8::jsonb, $9, $10::jsonb, $11)
       returning id`,
      [
        String(title).trim(),
        body.description || null,
        status,
        instances[0],
        JSON.stringify(body.audience),
        text,
        JSON.stringify(media),
        JSON.stringify(throttle),
        scheduledAt,
        JSON.stringify({ pending: contacts.length }),
        caller.staffId,
      ]
    );
    const campId = campRows[0].id;

    // ختم التوزيع اللاصق لكل مستلم عند توفر العمود (أوزان الصحة للمرجّح)
    let assignments: (string | null)[] = contacts.map(() => null);
    if (caps.recipient_line) {
      const diags = await Promise.all(
        instances.map(async (inst) => {
          const lr = await q<any>(`select * from hub.lines where instance_name = $1`, [inst]);
          return lr[0] ? gatherLineDiagnostics(q, lr[0], settings, caps, {}, new Date()) : null;
        })
      );
      const weights = instances.map((inst, i) => ({ instance: inst, weight: Math.max(1, diags[i]?.health.score ?? 50) }));
      assignments = assignLines(contacts.length, weights, strategy);
    }
    if (caps.recipient_line) {
      await q(
        `insert into public.campaign_recipients (campaign_id, contact_id, phone_e164, display_name, status, line_instance)
         select $1, x.cid, x.phone, x.name, 'pending', x.line
         from unnest($2::uuid[], $3::text[], $4::text[], $5::text[]) as x(cid, phone, name, line)`,
        [campId, contacts.map((c) => c.id), contacts.map((c) => c.phone), contacts.map((c) => c.name), assignments]
      );
    } else {
      await q(
        `insert into public.campaign_recipients (campaign_id, contact_id, phone_e164, display_name, status)
         select $1, x.cid, x.phone, x.name, 'pending'
         from unnest($2::uuid[], $3::text[], $4::text[]) as x(cid, phone, name)`,
        [campId, contacts.map((c) => c.id), contacts.map((c) => c.phone), contacts.map((c) => c.name)]
      );
    }

    if (body.auto_tag_id) {
      await q(
        `insert into hub.contact_tags (contact_id, tag_id)
         select x.cid, $2::uuid from unnest($1::uuid[]) as x(cid)
         on conflict (contact_id, tag_id) do nothing`,
        [contacts.map((c) => c.id), body.auto_tag_id]
      ).catch((e: Error) => console.warn('[campaign auto-tag] non-critical:', e.message));
    }
    if (templateId) {
      await q(`update public.message_templates set usage_count = usage_count + 1 where id = $1`, [templateId]).catch(() => {});
    }

    await writeAudit(caller.staffId, 'campaign.create', 'campaign', campId, {
      title: String(title).trim(),
      recipients: contacts.length,
      mode,
      lines: instances,
      strategy,
      approval_status: approval.status,
      cold,
    });

    await insertNotification({
      staffId: caller.staffId,
      kind: 'campaign',
      title: '📣 تم إنشاء حملة جديدة',
      body: approvalDecision.required
        ? `${title} — ${contacts.length} مستلماً — بانتظار موافقة الإطلاق`
        : `${title} — ${contacts.length} مستلماً على ${instances.length} خط`,
      link: '/module/campaigns',
    }).catch(() => {});

    if (approvalDecision.required) {
      const approvers = (await staffIdsWithPermission(q, 'campaigns.approve')).filter((s) => s !== caller.staffId);
      for (const sid of approvers) {
        await insertNotification({
          staffId: sid,
          kind: 'campaign',
          title: '🛂 حملة بانتظار موافقة الإطلاق',
          body: `${title} — ${contacts.length} مستلماً (${approvalDecision.reasons.join('؛ ')})`,
          link: '/module/campaigns',
        }).catch(() => {});
      }
    }

    const baseMessage = approvalDecision.required
      ? `أُنشئت الحملة (${contacts.length} مستلماً) وهي بانتظار موافقة الإطلاق: ${approvalDecision.reasons.join('؛ ')}`
      : isScheduled
        ? `حملة مجدولة — سيبدأ الإرسال تلقائياً في الموعد (${contacts.length} مستلم)`
        : `حملة مسودة — ${contacts.length} مستلماً جاهزاً، أرسلها من صفحة الحملات`;
    return NextResponse.json({
      success: true,
      id: campId,
      recipients: contacts.length,
      status,
      approval,
      cold,
      audience_notes: audienceNotes,
      message: audienceNotes.length > 0 ? `${baseMessage} — تنبيه: ${audienceNotes.join('؛ ')}` : baseMessage,
    });
  } catch (err: any) {
    console.error('[campaigns POST]', err?.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

async function setApproval(campaignId: string, approval: Record<string, unknown>): Promise<void> {
  await q(
    `update public.campaigns
     set throttle = jsonb_set(coalesce(throttle, '{}'::jsonb), '{approval}', $2::jsonb), updated_at = now()
     where id = $1`,
    [campaignId, JSON.stringify(approval)]
  );
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAny(req, ['campaigns.create', 'campaigns.manage', 'campaigns.approve']);
  if (auth instanceof NextResponse) return auth;
  const caller = auth as Caller;
  try {
    const body = await req.json();
    const { id, action } = body;
    const ACTIONS = ['pause', 'resume', 'cancel', 'send_now', 'submit', 'approve', 'reject'];
    if (!id || !ACTIONS.includes(action)) {
      return NextResponse.json({ error: `id and action(${ACTIONS.join('|')}) required` }, { status: 400 });
    }
    const rows = await q<{ id: string; title: string; status: string; throttle: any; scheduled_at: string | null; created_by: string | null }>(
      `select id, title, status, throttle, scheduled_at, created_by from public.campaigns where id = $1`,
      [id]
    );
    if (rows.length === 0) return NextResponse.json({ error: 'الحملة غير موجودة' }, { status: 404 });
    const camp = rows[0];
    const throttle = camp.throttle || {};
    const approval = normalizeApproval(throttle.approval);
    const mode = typeof throttle.mode === 'string' ? throttle.mode : 'classic';

    // ── قرارات الموافقة: لحاملي campaigns.approve فقط ──
    if (action === 'approve' || action === 'reject') {
      const denied = denyUnless(caller, 'campaigns.approve');
      if (denied) return denied;
      if (approval.status !== 'pending') {
        return NextResponse.json({ error: 'الحملة ليست بانتظار موافقة حالياً' }, { status: 400 });
      }
      const next = {
        ...approval,
        status: action === 'approve' ? 'approved' : 'rejected',
        by: caller.staffId,
        at: new Date().toISOString(),
        note: action === 'reject' ? String(body.note || '').slice(0, 500) || null : approval.note ?? null,
      };
      await setApproval(id, next);
      let newStatus = camp.status;
      if (action === 'approve' && camp.scheduled_at && new Date(camp.scheduled_at).getTime() > Date.now() && camp.status === 'draft') {
        await q(`update public.campaigns set status = 'scheduled', updated_at = now() where id = $1`, [id]);
        newStatus = 'scheduled';
      }
      await writeAudit(caller.staffId, `campaign.${action}`, 'campaign', id, { note: next.note });
      if (camp.created_by && camp.created_by !== caller.staffId) {
        await insertNotification({
          staffId: camp.created_by,
          kind: 'campaign',
          title: action === 'approve' ? '✅ اعتُمد إطلاق حملتك' : '🚫 رُفض إطلاق حملتك',
          body: action === 'approve' ? `«${camp.title}» جاهزة للإطلاق` : `«${camp.title}»${next.note ? ` — ${next.note}` : ''}`,
          link: '/module/campaigns',
        }).catch(() => {});
      }
      return NextResponse.json({ success: true, status: newStatus, approval: next });
    }

    // ── طلب الموافقة: منشئ الحملة أو مديرها ──
    if (action === 'submit') {
      const denied = denyUnless(caller, 'campaigns.create') && denyUnless(caller, 'campaigns.manage');
      if (denied) return denied;
      if (camp.status !== 'draft') return NextResponse.json({ error: 'تُقدَّم المسودات فقط لطلب الموافقة' }, { status: 400 });
      if (approval.status === 'pending') return NextResponse.json({ error: 'الحملة بانتظار الموافقة أصلاً' }, { status: 400 });
      const settings = await loadProtection(q);
      const cnt = await q<{ c: string }>(
        `select count(*)::text c from public.campaign_recipients where campaign_id = $1`,
        [id]
      );
      const decision = requiresApproval(Number(cnt[0]?.c || 0), Number(throttle.inbound_share ?? 1), settings);
      if (!decision.required) {
        return NextResponse.json({ error: 'هذه الحملة لا تحتاج موافقة إطلاق بحسب إعدادات الحماية الحالية' }, { status: 400 });
      }
      const next = { status: 'pending', reasons: decision.reasons, by: null, at: null, note: null };
      await setApproval(id, next);
      await writeAudit(caller.staffId, 'campaign.submit', 'campaign', id, { reasons: decision.reasons });
      const approvers = (await staffIdsWithPermission(q, 'campaigns.approve')).filter((s) => s !== caller.staffId);
      for (const sid of approvers) {
        await insertNotification({
          staffId: sid,
          kind: 'campaign',
          title: '🛂 حملة بانتظار موافقة الإطلاق',
          body: `«${camp.title}» — ${decision.reasons.join('؛ ')}`,
          link: '/module/campaigns',
        }).catch(() => {});
      }
      return NextResponse.json({ success: true, status: camp.status, approval: next });
    }

    // ── إجراءات التشغيل: campaigns.manage ──
    const denied = denyUnless(caller, 'campaigns.manage');
    if (denied) return denied;

    if (action === 'resume' || action === 'send_now') {
      const gate = launchGate({ mode, approval });
      if (!gate.allowed) {
        return NextResponse.json({ error: gate.reason }, { status: 403 });
      }
      // الاستئناف اليدوي يعيد ضبط قاطع الحملة ويعيد تخطيط الجدولة
      const breakers = await loadBreakers(q);
      if (breakers[`camp:${id}`]) {
        delete breakers[`camp:${id}`];
        await saveBreakers(q, breakers);
      }
      const caps = await probeCapabilities(q);
      if (caps.recipient_schedule) {
        await q(
          `update public.campaign_recipients set next_send_at = null where campaign_id = $1 and status = 'pending'`,
          [id]
        ).catch(() => {});
      }
    }

    let newStatus: string;
    switch (action) {
      case 'pause': newStatus = 'paused'; break;
      case 'cancel': newStatus = 'cancelled'; break;
      case 'resume':
      case 'send_now': newStatus = 'running'; break;
      default: newStatus = 'draft';
    }
    const upd = await q(
      `update public.campaigns
       set status = $2,
           started_at = case when $2 = 'running' and started_at is null then now() else started_at end,
           finished_at = case when $2 = 'cancelled' then now() else finished_at end,
           updated_at = now()
       where id = $1 and status not in ('done', 'cancelled')
       returning id, status`,
      [id, newStatus]
    );
    if (upd.length === 0) {
      return NextResponse.json({ error: 'الحملة غير موجودة أو منتهية' }, { status: 404 });
    }
    if (newStatus === 'cancelled') {
      await q(`delete from public.campaign_recipients where campaign_id = $1 and status = 'pending'`, [id])
        .catch((err: Error) => console.warn('[campaign cancel cleanup]', err.message));
    }
    await writeAudit(caller.staffId, `campaign.${action}`, 'campaign', id, { from: camp.status, to: newStatus });
    return NextResponse.json({ success: true, status: newStatus });
  } catch (err: any) {
    console.error('[campaigns PATCH]', err?.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
