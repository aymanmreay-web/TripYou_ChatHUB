import { NextResponse } from 'next/server';
import { requirePermission } from '../../../../../../lib/serverAuth';
import { denyLine, denyConversation } from '../../../../../../lib/access';
import { MSG_LOCKED_SEND, withheldByJidSafe } from '../../../../../../lib/inbox/locks';
import { crossLineSendDeny } from '../../../../../../lib/inbox/crossLineGuardServer';

export const dynamic = 'force-dynamic';

const EVOLUTION_URL = process.env.EVOLUTION_URL || 'https://evo.69.62.122.89.sslip.io';
const EVOLUTION_API_KEY = process.env.EVOLUTION_API_KEY || 'bc6075e9f95967407faae5d0fa9ac875a8d88a94782172db';

/**
 * إرسال الرسائل الغنية عبر Evolution API v2:
 *  - kind: 'sticker'  -> /message/sendSticker/{instance}
 *  - kind: 'location' -> /message/sendLocation/{instance}
 *  - kind: 'contact'  -> /message/sendContact/{instance}
 */
export async function POST(req: Request, { params }: { params: { name: string } }) {
  const auth = await requirePermission(req, 'inbox.reply');
  if (auth instanceof NextResponse) return auth;
  {
    const d = await denyLine(auth, params.name, 'send');
    if (d) return d;
  }

  try {
    const { name } = params;
    const body = await req.json();
    const { to, kind } = body;

    if (!to || !kind) {
      return NextResponse.json({ error: 'to and kind are required' }, { status: 400 });
    }

    {
      const d = await denyConversation(auth, String(to), name, 'send');
      if (d) return d;
    }

    if (await withheldByJidSafe(auth.staffId, String(to), name)) {
      return NextResponse.json({ error: MSG_LOCKED_SEND }, { status: 423 });
    }

    // حارس الرد عبر الخطوط (أمر المالك 2026-12-01 21:14) — كمسار النص تماماً.
    { const d = await crossLineSendDeny(auth, body, name, String(to)); if (d) return d; }

    const cleanNumber = String(to).trim();
    let endpoint = '';
    let payload: Record<string, any> = {};
    let storedBody = '';
    let storedMediaType = 'other';

    if (kind === 'sticker') {
      const sticker = body.sticker;
      if (!sticker) {
        return NextResponse.json({ error: 'sticker (URL or base64) is required' }, { status: 400 });
      }
      endpoint = `${EVOLUTION_URL}/message/sendSticker/${encodeURIComponent(name)}`;
      payload = { number: cleanNumber, sticker };
      storedMediaType = 'sticker';
      storedBody = '';
    } else if (kind === 'location') {
      const { latitude, longitude, name: locName, address } = body;
      if (typeof latitude !== 'number' || typeof longitude !== 'number') {
        return NextResponse.json({ error: 'latitude and longitude numbers are required' }, { status: 400 });
      }
      endpoint = `${EVOLUTION_URL}/message/sendLocation/${encodeURIComponent(name)}`;
      payload = {
        number: cleanNumber,
        name: locName || 'موقع مُشارك',
        address: address || '',
        latitude,
        longitude,
      };
      storedMediaType = 'location';
      storedBody = locName || address || 'موقع مُشارك';
    } else if (kind === 'contact') {
      const { fullName, phoneNumber, organization } = body;
      if (!fullName || !phoneNumber) {
        return NextResponse.json({ error: 'fullName and phoneNumber are required' }, { status: 400 });
      }
      const digits = String(phoneNumber).replace(/\D/g, '');
      endpoint = `${EVOLUTION_URL}/message/sendContact/${encodeURIComponent(name)}`;
      payload = {
        number: cleanNumber,
        contact: [
          {
            fullName: String(fullName),
            wuid: `${digits}@s.whatsapp.net`,
            phoneNumber: String(phoneNumber),
            ...(organization ? { organization: String(organization) } : {}),
          },
        ],
      };
      storedMediaType = 'contact';
      storedBody = String(fullName);
    } else {
      return NextResponse.json({ error: 'Unsupported kind' }, { status: 400 });
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { apikey: EVOLUTION_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      return NextResponse.json({ error: `Evolution ${kind} error: ${res.status}`, detail: detail.slice(0, 300) }, { status: res.status });
    }

    const data = await res.json();
    const waId = data?.key?.id;
    if (waId) {
      try {
        const { storeOutboundStaffMessage } = await import('../../../../../../lib/webhookHandlers/storeMessage');
        await storeOutboundStaffMessage({
          instance: name,
          chatJid: cleanNumber,
          waMessageId: waId,
          staffId: auth.staffId,
          body: storedBody,
          mediaType: storedMediaType,
          signature: null,
        });
      } catch (e: any) {
        console.warn('[rich store] non-critical:', e?.message);
      }
    }

    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
