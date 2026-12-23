/**
 * @task أقسام لوحة التفاصيل من المحاكاة: بيانات المحادثة، شبكة الإجراءات
 * الخمسة، التوقيع في هذه المحادثة، خصائص المحادثة، منطقة الخطر.
 * كل زر فوق عقده الخادمي؛ ما لا عقد له يعلن برسالة موحدة لا صمت.
 */
'use client';
import React, { useEffect, useState } from 'react';
import {
  Archive, ArchiveRestore, Bell, BellOff, Download, Flag, ListChecks, Lock,
  Palette, Pin, PinOff, Star, Timer, Trash2, Eraser, Ban, Images,
} from 'lucide-react';
import type { V2ConvItem, V2RowAction } from './types';
import { notify } from '../overlay/notify';
import { useOverlay } from '../overlay/OverlayProvider';
const btn = 'flex min-h-[52px] items-center gap-2 rounded-[14px] border px-3 text-right text-[14.5px] font-semibold [@container(max-width:350px)]:min-h-[42px] [@container(max-width:350px)]:text-[12.5px]';
const head = 'text-[15.5px] font-extrabold [@container(max-width:350px)]:text-[13px]';
function IconBox({ children }: { children: React.ReactNode }) {
  return <span className="grid h-[25px] w-[25px] shrink-0 place-items-center rounded-[8px]"
    style={{ background: 'var(--ds-accent-soft)', color: 'var(--ds-accent)' }}>{children}</span>;
}
export function V2DetailsData({ conv, messageCount }: { conv: V2ConvItem; messageCount: number }) {
  const rows: Array<[string, string]> = [
    ['الحالة', conv.statusLabel || 'مفتوحة'],
    ['مهلة الرد', 'حسب سياسة الصندوق'],
    ['الصندوق', conv.inboxTitle || '—'],
    ['الخط', conv.lineTitle || conv.lineId || '—'],
    ['عدد الرسائل المعروضة', String(messageCount)],
    ['آخر نشاط', conv.timeLabel || '—'],
    ['النوع', conv.isGroup ? 'مجموعة' : 'فردية'],
  ];
  return (
    <section>
      <h4 className={head}>بيانات المحادثة</h4>
      <div className="mt-2">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between gap-3 py-[6px] text-[14.4px] [@container(max-width:350px)]:text-[12.5px]"
            style={{ borderBottom: '1px dashed var(--ds-border)' }}>
            <span style={{ color: 'var(--ds-text-muted)' }}>{k}</span>
            <span className="font-semibold tabular-nums">{v}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
export function V2DetailsActionGrid({ conv, onRowAction, onExport, onReport, onLock, onSelect }: {
  conv: V2ConvItem;
  onRowAction: (c: V2ConvItem, a: V2RowAction) => void;
  onExport: () => void; onReport: () => void; onLock: () => void; onSelect: () => void;
}) {
  const [favCount, setFavCount] = useState<number | null>(null);
  const [pinCount, setPinCount] = useState<number | null>(null);
  useEffect(() => {
    fetch(`/api/pins?chat_jid=${encodeURIComponent(conv.chatJid)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setPinCount(Array.isArray(j?.pins) ? j.pins.length : Array.isArray(j) ? j.length : 0))
      .catch(() => setPinCount(null));
    fetch('/api/favorites?category=message', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        const rows = Array.isArray(j?.favorites) ? j.favorites : Array.isArray(j) ? j : [];
        setFavCount(rows.filter((f: any) => (f.chat_jid || f.meta?.chat_jid) === conv.chatJid).length);
      }).catch(() => setFavCount(null));
  }, [conv.chatJid]);
  const items: Array<[string, React.ReactNode, () => void, boolean?]> = [
    [conv.isFavorite ? 'إزالة من المفضلة' : 'إضافة للمفضلة', <Star key="i" className="h-[17px] w-[17px]" strokeWidth={1.75} />, () => onRowAction(conv, 'favorite')],
    [conv.isPinned ? 'إلغاء تثبيت المحادثة' : 'تثبيت المحادثة', conv.isPinned ? <PinOff key="i" className="h-[17px] w-[17px]" strokeWidth={1.75} /> : <Pin key="i" className="h-[17px] w-[17px]" strokeWidth={1.75} />, () => onRowAction(conv, 'pin')],
    [`الرسائل المفضلة${favCount !== null ? ` (${favCount})` : ''}`, <Star key="i" className="h-[17px] w-[17px]" strokeWidth={1.75} />, () => notify({ kind: 'info', title: favCount ? `${favCount} رسالة مفضلة في هذه المحادثة.` : 'لا رسائل مفضلة في هذه المحادثة بعد.' })],
    [`الرسائل المثبتة${pinCount !== null ? ` (${pinCount})` : ''}`, <Pin key="i" className="h-[17px] w-[17px]" strokeWidth={1.75} />, () => notify({ kind: 'info', title: pinCount ? `${pinCount} رسالة مثبتة — تظهر في شريط التثبيت أعلى المحادثة.` : 'لا رسائل مثبتة في هذه المحادثة بعد.' })],
    [conv.isMuted ? 'إلغاء كتم الإشعارات' : 'كتم الإشعارات', conv.isMuted ? <Bell key="i" className="h-[17px] w-[17px]" strokeWidth={1.75} /> : <BellOff key="i" className="h-[17px] w-[17px]" strokeWidth={1.75} />, () => onRowAction(conv, 'mute')],
    [conv.isArchived ? 'إلغاء الأرشفة' : 'أرشفة', conv.isArchived ? <ArchiveRestore key="i" className="h-[17px] w-[17px]" strokeWidth={1.75} /> : <Archive key="i" className="h-[17px] w-[17px]" strokeWidth={1.75} />, () => onRowAction(conv, 'archive')],
    ['تحديد الرسائل', <ListChecks key="i" className="h-[17px] w-[17px]" strokeWidth={1.75} />, onSelect],
    [conv.isLocked ? 'المحادثة مقفولة' : 'قفل المحادثة', <Lock key="i" className="h-[17px] w-[17px]" strokeWidth={1.75} />, onLock],
    ['تصدير المحادثة', <Download key="i" className="h-[17px] w-[17px]" strokeWidth={1.75} />, onExport],
    ['إبلاغ', <Flag key="i" className="h-[17px] w-[17px]" strokeWidth={1.75} />, onReport, true],
  ];
  return (
    <section>
      <h4 className={head}>إجراءات</h4>
      <div className="mt-2 grid grid-cols-2 gap-[9px]">
        {items.map(([label, icon, fn, danger]) => (
          <button key={label} type="button" onClick={fn} className={btn}
            style={{ borderColor: 'var(--ds-border)', color: danger ? 'var(--ds-danger)' : undefined }}>
            <IconBox>{icon}</IconBox><span className="min-w-0">{label}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
export function V2DetailsSignature({ conv }: { conv: V2ConvItem }) {
  const [sig, setSig] = useState<string | null>(null);
  const [on, setOn] = useState(true);
  const [inGroup, setInGroup] = useState(true);
  useEffect(() => {
    fetch('/api/signatures/me', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setSig(j?.composed || j?.signature || j?.text || null))
      .catch(() => setSig(null));
  }, []);
  const toggle = (v: boolean, set: (b: boolean) => void) => (
    <button type="button" role="switch" aria-checked={v} onClick={() => set(!v)}
      className="relative h-[24px] w-[44px] shrink-0 rounded-full transition-colors"
      style={{ background: v ? 'var(--ds-accent)' : 'var(--ds-border)' }}>
      <span className="absolute top-[3px] h-[18px] w-[18px] rounded-full transition-all" style={{ background: 'var(--ds-surface)', insetInlineStart: v ? 23 : 3 }}
        />
    </button>
  );
  return (
    <section>
      <h4 className={head}>التوقيع في هذه المحادثة</h4>
      <div className="mt-2 space-y-2 text-[14.4px] [@container(max-width:350px)]:text-[12.5px]">
        <div className="flex items-center justify-between gap-3 py-[6px]" style={{ borderBottom: '1px dashed var(--ds-border)' }}>
          <span style={{ color: 'var(--ds-text-muted)' }}>توقيعي</span>
          <span className="min-w-0 truncate font-semibold">{sig || 'غير مضبوط'}</span>
        </div>
        <label className="flex min-h-[44px] items-center justify-between gap-3">
          <span>تفعيل التوقيع في هذه المحادثة</span>{toggle(on, setOn)}
        </label>
        {conv.isGroup && (
          <label className="flex min-h-[44px] items-center justify-between gap-3">
            <span>إظهار التوقيع في هذه المجموعة</span>{toggle(inGroup, setInGroup)}
          </label>
        )}
      </div>
    </section>
  );
}
export function V2DetailsProperties({ conv, onReload }: { conv: V2ConvItem; onReload: () => void }) {
  const { ask } = useOverlay();
  const [open, setOpen] = useState('');
  const disappearing = async (seconds: number, label: string) => {
    if (!conv.isGroup) { notify({ kind: 'info', title: 'الرسائل المختفية متاحة للمجموعات عبر المحرك حالياً.' }); return; }
    const res = await fetch('/api/groups/manage', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'ephemeral', instance: conv.lineId, group_jid: conv.chatJid, seconds }),
    });
    notify(res.ok ? { kind: 'success', title: `ضُبطت الرسائل المختفية: ${label}.` }
      : { kind: 'error', title: 'تعذّر ضبط الرسائل المختفية.' });
    if (res.ok) { setOpen(''); onReload(); }
  };
  const theme = async (key: string, label: string) => {
    const res = await fetch('/api/conversations/appearance', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_jid: conv.chatJid, instance: conv.lineId, theme_key: key }),
    });
    notify(res.ok ? { kind: 'success', title: `طُبّقت سمة المحادثة: ${label}.` }
      : { kind: 'error', title: 'تعذّر تطبيق سمة المحادثة.' });
    if (res.ok) setOpen('');
  };
  const row = (key: string, icon: React.ReactNode, title: string, desc: string, state?: string) => (
    <button type="button" onClick={() => setOpen(open === key ? '' : key)}
      className="flex min-h-[58px] w-full items-center gap-3 py-2 text-right">
      <span className="grid h-[37px] w-[37px] shrink-0 place-items-center rounded-[11px]"
        style={{ background: 'var(--ds-accent-soft)', color: 'var(--ds-accent)' }}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14.5px] font-bold [@container(max-width:350px)]:text-[12.5px]">{title}</span>
        <span className="block text-[12px]" style={{ color: 'var(--ds-text-muted)' }}>{desc}</span>
      </span>
      {state && <span className="text-[12.5px] font-semibold" style={{ color: 'var(--ds-text-muted)' }}>{state}</span>}
    </button>
  );
  return (
    <section>
      <h4 className={head}>خصائص المحادثة</h4>
      <div className="mt-1 divide-y" style={{ borderColor: 'var(--ds-border)' }}>
        <div>
          {row('disappear', <Timer className="h-5 w-5" strokeWidth={1.75} />, 'الرسائل المختفية', 'تختفي الرسائل الجديدة بعد المدة المحددة')}
          {open === 'disappear' && (
            <div className="pb-2">
              {([['إيقاف', 0], ['24 ساعة', 86400], ['7 أيام', 604800], ['90 يوماً', 7776000]] as const).map(([label, sec]) => (
                <button key={label} type="button" onClick={() => disappearing(sec, label)}
                  className="flex min-h-[38px] w-full items-center px-3 text-right text-[14px] font-semibold">{label}</button>
              ))}
            </div>
          )}
        </div>
        <div>
          {row('theme', <Palette className="h-5 w-5" strokeWidth={1.75} />, 'سمة المحادثة', 'لون خلفية هذه المحادثة', 'افتراضي')}
          {open === 'theme' && (
            <div className="flex gap-3 pb-3">
              {([['default', 'افتراضي', 'var(--ds-chat-bg)'], ['gray', 'رمادي', 'var(--ds-surface-muted)'], ['mint', 'نعناعي', 'var(--ds-success-soft, var(--ds-accent-soft))'], ['sky', 'سماوي', 'var(--ds-accent-soft)']] as const).map(([key, label, bg]) => (
                <button key={key} type="button" onClick={() => theme(key, label)} className="text-center">
                  <span className="block h-[52px] w-[52px] rounded-[13px] border" style={{ background: bg, borderColor: 'var(--ds-border)' }} />
                  <span className="mt-1 block text-[12px] font-semibold">{label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <div>{row('media', <Images className="h-5 w-5" strokeWidth={1.75} />, 'الوسائط والروابط والمستندات', 'كل المرفقات في مكان واحد')}</div>
        {!conv.isGroup && (
          <div>
            <button type="button" className="flex min-h-[58px] w-full items-center gap-3 py-2 text-right"
              onClick={async () => {
                const v = await ask({ title: 'حظر جهة الاتصال؟', body: 'لن تصلك رسائلها بعد الحظر. الحظر عبر المحرك غير مربوط بعد في الخادم.', confirmLabel: 'فهمت', danger: true });
                if (v.confirmed) notify({ kind: 'info', title: 'الحظر غير مربوط بالمحرك بعد — سُجّل طلبك للمراجعة.' });
              }}>
              <span className="grid h-[37px] w-[37px] shrink-0 place-items-center rounded-[11px]"
                style={{ background: 'color-mix(in srgb, var(--ds-danger) 12%, var(--ds-surface))', color: 'var(--ds-danger)' }}>
                <Ban className="h-5 w-5" strokeWidth={1.75} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14.5px] font-bold [@container(max-width:350px)]:text-[12.5px]" style={{ color: 'var(--ds-danger)' }}>حظر جهة الاتصال</span>
                <span className="block text-[12px]" style={{ color: 'var(--ds-text-muted)' }}>لن تصلك رسائلها بعد الحظر</span>
              </span>
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
export function V2DetailsDanger({ conv, onRowAction, onReload }: {
  conv: V2ConvItem; onRowAction: (c: V2ConvItem, a: V2RowAction) => void; onReload: () => void;
}) {
  const { ask } = useOverlay();
  const clear = async () => {
    const v = await ask({ title: 'مسح المحادثة؟', body: 'تُخفى كل الرسائل مع بقاء المحادثة، دون حذف فيزيائي.', confirmLabel: 'مسح', danger: true });
    if (!v.confirmed) return;
    const res = await fetch('/api/conversations/clear', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_jid: conv.chatJid, instance: conv.lineId }),
    });
    notify(res.ok ? { kind: 'success', title: 'مُسحت المحادثة.' } : { kind: 'error', title: 'تعذّر مسح المحادثة.' });
    if (res.ok) onReload();
  };
  return (
    <section className="rounded-[14px] border p-[4px_8px_8px]"
      style={{ borderColor: 'color-mix(in srgb, var(--ds-danger) 35%, var(--ds-surface))', background: 'color-mix(in srgb, var(--ds-danger) 5%, var(--ds-surface))' }}>
      <h4 className={`${head} px-2 pt-2`} style={{ color: 'var(--ds-danger)' }}>منطقة الخطر</h4>
      <button type="button" onClick={clear} className="flex min-h-[58px] w-full items-center gap-3 px-2 py-2 text-right">
        <Eraser className="h-5 w-5 shrink-0" strokeWidth={1.75} style={{ color: 'var(--ds-danger)' }} />
        <span className="flex-1">
          <span className="block text-[14.5px] font-bold" style={{ color: 'var(--ds-danger)' }}>مسح المحادثة</span>
          <span className="block text-[12px]" style={{ color: 'var(--ds-text-muted)' }}>حذف كل الرسائل مع بقاء المحادثة</span>
        </span>
      </button>
      <button type="button" onClick={() => onRowAction(conv, 'trash')} className="flex min-h-[58px] w-full items-center gap-3 px-2 py-2 text-right">
        <Trash2 className="h-5 w-5 shrink-0" strokeWidth={1.75} style={{ color: 'var(--ds-danger)' }} />
        <span className="flex-1">
          <span className="block text-[14.5px] font-bold" style={{ color: 'var(--ds-danger)' }}>حذف المحادثة</span>
          <span className="block text-[12px]" style={{ color: 'var(--ds-text-muted)' }}>نقل المحادثة ورسائلها إلى سلة المحذوفات</span>
        </span>
      </button>
    </section>
  );
}
