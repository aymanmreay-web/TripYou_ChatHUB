/**
 * @task مسار إدارة حسابات القنوات (البريد، الاجتماعات، GIF، تيليجرام) بعزل المستأجر وتشفير الاعتماديات (الحزمة 6/7)
 */
import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../../lib/pg';
import { requirePermission, requireStaff, writeAudit } from '../../../../lib/serverAuth';
import { resolveTenantForStaff } from '../../../../lib/tenant';
import { encryptSecret, maskSecret } from '../../../../lib/cryptoSecrets';

export const dynamic = 'force-dynamic';

const VALID_KINDS = new Set(['email_personal', 'email_shared', 'email_campaign', 'telegram', 'meeting', 'gif']);

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  const tenant = await resolveTenantForStaff(auth.staffId);
  const kind = new URL(req.url).searchParams.get('kind') || '';

  try {
    const params: any[] = [auth.staffId];
    let where = `where (channel_kind <> 'email_personal' or owner_staff_id = $1)`;
    if (tenant.tenantId) {
      params.push(tenant.tenantId);
      where += ` and (tenant_id is null or tenant_id = $${params.length})`;
    }
    if (kind && VALID_KINDS.has(kind)) {
      params.push(kind);
      where += ` and channel_kind = $${params.length}`;
    }
    const rows = await q<any>(
      `select id, channel_kind, provider_key, owner_staff_id, display_name, identifier,
              settings_json, is_enabled, health_status, last_tested_at, last_error, sort_order,
              (credentials_ciphertext is not null and credentials_ciphertext <> '') as has_secret,
              credentials_ciphertext
         from hub.channel_accounts
        ${where}
        order by sort_order asc, created_at desc`,
      params
    );
    const data = rows.map((r) => ({
      ...r,
      masked_secret: r.has_secret ? maskSecret('secret-stored') : '',
      credentials_ciphertext: undefined,
    }));
    return NextResponse.json({ data });
  } catch {
    return NextResponse.json({ data: [], pending_migration: true });
  }
}

export async function POST(req: NextRequest) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'بيانات الطلب غير صالحة' }, { status: 400 });
  }
  const kind = String(body?.channel_kind || '');
  if (!VALID_KINDS.has(kind)) {
    return NextResponse.json({ error: 'نوع القناة غير مدعوم' }, { status: 400 });
  }
  const auth = kind === 'email_personal' ? await requireStaff(req) : await requirePermission(req, 'admin.channels');
  if (auth instanceof NextResponse) return auth;

  const tenant = await resolveTenantForStaff(auth.staffId);
  const displayName = String(body?.display_name || '').trim();
  const providerKey = String(body?.provider_key || '').trim();
  if (!displayName || !providerKey) {
    return NextResponse.json({ error: 'الاسم والمزوّد مطلوبان' }, { status: 400 });
  }
  const secretRaw = typeof body?.secret === 'string' ? body.secret.trim() : '';
  const encrypted = secretRaw ? encryptSecret(secretRaw) : null;
  const identifier = typeof body?.identifier === 'string' ? body.identifier.trim() : null;
  const settingsJson = body?.settings_json && typeof body.settings_json === 'object' ? body.settings_json : {};

  try {
    const rows = await q<any>(
      `insert into hub.channel_accounts
         (tenant_id, channel_kind, provider_key, owner_staff_id, display_name, identifier, credentials_ciphertext, settings_json, health_status)
       values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, 'healthy')
       returning id, channel_kind, provider_key, display_name, identifier, is_enabled, health_status`,
      [
        tenant.tenantId,
        kind,
        providerKey,
        kind === 'email_personal' ? auth.staffId : null,
        displayName,
        identifier,
        encrypted,
        JSON.stringify(settingsJson),
      ]
    );
    await writeAudit(auth.staffId, 'channel.account.create', 'channel_account', rows[0]?.id || '', {
      channel_kind: kind,
      provider_key: providerKey,
    });
    return NextResponse.json({ data: rows[0] }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'تعذّر حفظ حساب القناة' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const id = new URL(req.url).searchParams.get('id') || '';
  if (!id) return NextResponse.json({ error: 'معرّف الحساب مطلوب' }, { status: 400 });
  const auth = await requirePermission(req, 'admin.channels');
  if (auth instanceof NextResponse) return auth;
  const tenant = await resolveTenantForStaff(auth.staffId);
  try {
    const params: any[] = [id];
    let sql = `delete from hub.channel_accounts where id = $1`;
    if (tenant.tenantId) {
      params.push(tenant.tenantId);
      sql += ` and (tenant_id is null or tenant_id = $2)`;
    }
    await q(sql, params);
    await writeAudit(auth.staffId, 'channel.account.delete', 'channel_account', id, {});
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: 'تعذّر حذف الحساب' }, { status: 500 });
  }
}
