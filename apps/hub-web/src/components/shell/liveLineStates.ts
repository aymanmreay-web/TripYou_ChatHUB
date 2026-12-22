/**
 * @task جلب الحالة الحية لخطوط واتساب من Evolution API للشريط الجانبي (بدل حالة DB القديمة)
 */
import type { WhatsAppLine } from '../../types';

export type LiveLineState = 'online' | 'warning' | 'offline';

export async function fetchLiveLineStates(): Promise<Record<string, LiveLineState>> {
  const res = await fetch('/api/evolution/instances', { cache: 'no-store' });
  const json = await res.json().catch(() => ({}));
  const list = Array.isArray(json.instances) ? json.instances : [];
  const map: Record<string, LiveLineState> = {};
  for (const inst of list) {
    const st = String(inst.connectionStatus || inst.status || '').toLowerCase();
    const val: LiveLineState = st === 'open' || st === 'connected' ? 'online' : st === 'connecting' ? 'warning' : 'offline';
    if (inst.name) map[String(inst.name)] = val;
    if (inst.ownerJid) map[String(inst.ownerJid).split('@')[0]] = val;
  }
  return map;
}

export function resolveSidebarLineStatus(l: WhatsAppLine, liveMap: Record<string, LiveLineState>): LiveLineState {
  const digits = (l.phone_masked || '').replace(/\D/g, '');
  if (digits && liveMap[digits]) return liveMap[digits];
  return l.status === 'online' ? 'online' : l.status === 'warning' ? 'warning' : 'offline';
}
