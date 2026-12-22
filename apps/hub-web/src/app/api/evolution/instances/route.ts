import { NextResponse } from 'next/server';

import { denyUnless, requireAny, requirePermission, writeAudit } from '../../../../lib/serverAuth';
import { digitsOnly, evoFetch } from '../../../../lib/evolution';
import { q } from '../../../../lib/pg';
import {
  CreateLineError,
  LINE_WEBHOOK_EVENTS,
  createWhatsAppLine,
  type EngineInstanceInfo,
} from '../../../../lib/lines/createLine';
const EVOLUTION_URL = process.env.EVOLUTION_URL || 'https://evo.69.62.122.89.sslip.io';
const EVOLUTION_API_KEY = process.env.EVOLUTION_API_KEY || 'bc6075e9f95967407faae5d0fa9ac875a8d88a94782172db';

export async function GET(req: Request) {
  const auth = await requireAny(req, ['lines.view', 'inbox.view']);
  if (auth instanceof NextResponse) return auth;
  try {
    const res = await fetch(`${EVOLUTION_URL}/instance/fetchInstances`, {
      headers: { 'apikey': EVOLUTION_API_KEY },
      cache: 'no-store',
    });
    if (!res.ok) {
      const text = await res.text();
      return NextResponse.json({ error: `Evolution API error: ${res.status}`, detail: text }, { status: res.status });
    }
    const data = await res.json();
    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

/**
 * @task POST /api/evolution/instances — إنشاء خط واتس جديد من داخل
 * المنصة (طارئ 2026-12-22): صلاحية مزدوجة صارمة خادمياً
 * (lines.create + lines.manage)، إنشاء جلسة Evolution بمفاتيح البيئة
 * الخادمية فقط عبر lib/evolution، تسجيل في hub.lines بحالة غير متصل،
 * ضبط خطاف الويب على عنوان المنصة الحي، تدقيق كامل وتراجع نظيف —
 * المنطق كله في lib/lines/createLine.
 */
export const dynamic = 'force-dynamic';

/** عنوان المنصة الحي لخطاف الويب: بيئة خادمية أو المضيف الحي المعروف. */
function webhookUrl(): string {
  const base = (process.env.HUB_PUBLIC_URL || 'https://hub.69.62.122.89.sslip.io').replace(/\/+$/, '');
  return `${base}/api/evolution/webhooks`;
}

function engineInfo(raw: unknown): EngineInstanceInfo[] {
  const list = Array.isArray(raw) ? raw : [];
  return list.map((i: any) => ({
    name: String(i?.name ?? i?.instance?.instanceName ?? i?.instanceName ?? ''),
    ownerDigits: digitsOnly(i?.ownerJid ?? i?.owner ?? i?.instance?.owner ?? ''),
  })).filter((i) => i.name);
}

export async function POST(req: Request) {
  const auth = await requirePermission(req, 'lines.create');
  if (auth instanceof NextResponse) return auth;
  const denied = denyUnless(auth, 'lines.manage');
  if (denied) return denied;
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }
  try {
    const line = await createWhatsAppLine(
      { instanceName: body?.instanceName, titleAr: body?.titleAr, phone: body?.phone },
      {
        findDbDuplicate: async (name, phoneE164) => {
          const rows = await q<{ instance_name: string; phone_e164: string | null }>(
            `select instance_name, phone_e164 from hub.lines
              where lower(instance_name) = lower($1) or phone_e164 = $2 limit 1`,
            [name, phoneE164],
          );
          if (!rows[0]) return null;
          return rows[0].instance_name.toLowerCase() === name.toLowerCase() ? 'name' : 'phone';
        },
        listEngineInstances: async () =>
          engineInfo(await evoFetch('/instance/fetchInstances')),
        createInstance: (l) =>
          evoFetch('/instance/create', {
            method: 'POST',
            body: {
              instanceName: l.instanceName,
              integration: 'WHATSAPP-BAILEYS',
              qrcode: true,
              number: l.phoneDigits,
            },
          }),
        setWebhook: async (name) => {
          const secret = process.env.EVOLUTION_WEBHOOK_SECRET;
          await evoFetch(`/webhook/set/${encodeURIComponent(name)}`, {
            method: 'POST',
            body: {
              webhook: {
                enabled: true,
                url: webhookUrl(),
                webhookByEvents: false,
                webhookBase64: false,
                events: [...LINE_WEBHOOK_EVENTS],
                ...(secret ? { headers: { apikey: secret } } : {}),
              },
            },
          });
        },
        insertLine: async (l) => {
          const rows = await q<{ id: string }>(
            `insert into hub.lines (instance_name, title_ar, phone_e164, kind, status)
             values ($1, $2, $3, 'main', 'disconnected') returning id`,
            [l.instanceName, l.titleAr, l.phoneE164],
          );
          return { id: rows[0].id };
        },
        deleteLine: async (id) => {
          await q(`delete from hub.lines where id = $1::uuid`, [id]);
        },
        deleteInstance: async (name) => {
          await evoFetch(`/instance/delete/${encodeURIComponent(name)}`, { method: 'DELETE' });
        },
        audit: (action, targetId, detail) =>
          writeAudit(auth.staffId, action, 'line', targetId, detail),
      },
    );
    return NextResponse.json({ success: true, line }, { status: 201 });
  } catch (err: any) {
    if (err instanceof CreateLineError) {
      return NextResponse.json({ error: err.message, field: err.field ?? null }, { status: err.status });
    }
    console.error('[lines create]', err?.message);
    return NextResponse.json({ error: err?.message || 'تعذر إنشاء الخط' }, { status: 500 });
  }
}
