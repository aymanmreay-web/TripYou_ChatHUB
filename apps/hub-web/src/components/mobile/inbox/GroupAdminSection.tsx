/* نسخة شجرة الجوال المستقلة (المرحلة صفر): مطابقة سلوكياً لنسخة اللابتوب عند الفصل، وتتباعد لاحقاً بقياسات التخيلية. لا تستورد من شجرة اللابتوب. */
'use client';

/**
 * إدارة المجموعة من داخل المحادثة (مطابقة واتساب — بندا 2 و8):
 * الاسم والوصف، من يرسل ومن يعدّل (إعدادات Evolution: إعلانات/
 * مقيّدة)، الرسائل ذاتية الاختفاء (للمجموعات فقط — groupToggleEphemeral
 * مُتحقق حياً)، رابط الدعوة (نسخ/مشاركة/QR/إعادة تعيين)، إضافة
 * أعضاء، ومغادرة المجموعة بتنبيه صارم. كل التنفيذ عبر مسار
 * /api/groups/manage القائم بحسم النسخة خادمياً — لا اسم خط يُعرَض.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Copy, Link2, LogOut, Pencil, QrCode, RefreshCw, Share2, Timer, UserPlus, Users,
} from 'lucide-react';
import QRCode from 'qrcode';
import { Button } from '../../ui';
import { Dialog } from '../../overlay/Dialog';
import { WindowHeader } from '../../overlay/WindowHeader';
import { notify } from '../../overlay/notify';
import { useOverlay } from '../../overlay/OverlayProvider';
import { manageGroup } from '../../groups/groupsApi';

interface GroupInfo {
  subject: string | null;
  description: string | null;
  announcement: boolean;
  restricted: boolean;
  invite_code: string | null;
  invite_url: string | null;
  ephemeral_expiration: number;
}

const EPHEMERAL_OPTIONS = [
  { value: 0, label: 'إيقاف' },
  { value: 86400, label: '24 ساعة' },
  { value: 604800, label: '7 أيام' },
  { value: 7776000, label: '90 يوماً' },
];

export function GroupAdminSection({
  chatJid,
  canManage,
  onMembersChanged,
}: {
  chatJid: string;
  canManage: boolean;
  onMembersChanged?: () => void;
}) {
  const { ask } = useOverlay();
  const [info, setInfo] = useState<GroupInfo | null>(null);
  const [weAdmin, setWeAdmin] = useState(false);
  const [state, setState] = useState<'loading' | 'error' | 'done'>('loading');
  const [busy, setBusy] = useState(false);
  const [subjectDraft, setSubjectDraft] = useState('');
  const [descDraft, setDescDraft] = useState('');
  const [editingSubject, setEditingSubject] = useState(false);
  const [editingDesc, setEditingDesc] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [addText, setAddText] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const requestedFor = useRef<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/groups/info?group_jid=${encodeURIComponent(chatJid)}`, { cache: 'no-store' });
      const json = res.ok ? await res.json() : null;
      if (json?.success) {
        setInfo(json.group as GroupInfo | null);
        setWeAdmin(!!json.we_are_admin);
        setState('done');
      } else {
        setState('error');
      }
    } catch {
      setState('error');
    }
  }, [chatJid]);

  useEffect(() => {
    if (requestedFor.current === chatJid) return;
    requestedFor.current = chatJid;
    setState('loading');
    void load();
  }, [chatJid, load]);

  useEffect(() => {
    setSubjectDraft(info?.subject || '');
    setDescDraft(info?.description || '');
    setEditingSubject(false);
    setEditingDesc(false);
  }, [info?.subject, info?.description]);

  const inviteUrl = info?.invite_url || (info?.invite_code ? `https://chat.whatsapp.com/${info.invite_code}` : null);

  useEffect(() => {
    if (!inviteUrl) {
      setQrDataUrl(null);
      return;
    }
    let alive = true;
    QRCode.toDataURL(inviteUrl, { width: 180, margin: 1 })
      .then((url) => { if (alive) setQrDataUrl(url); })
      .catch(() => { if (alive) setQrDataUrl(null); });
    return () => { alive = false; };
  }, [inviteUrl]);

  const run = async (fn: () => Promise<void>, okMsg: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      notify({ title: okMsg, kind: 'success' });
      await load();
    } catch (e: any) {
      notify({ title: 'تعذّر تنفيذ العملية', body: e?.message || undefined, kind: 'error' });
    } finally {
      setBusy(false);
    }
  };

  if (state === 'loading') {
    return (
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-3.5 py-4">
        <p className="text-meta text-[var(--text-muted)] text-center">جارٍ تحميل إعدادات المجموعة…</p>
      </section>
    );
  }
  if (state === 'error' || !info) {
    return (
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-3.5 py-4">
        <p className="text-meta text-[var(--text-muted)] text-center">تعذّر تحميل إعدادات المجموعة</p>
      </section>
    );
  }

  const selectCls =
    'h-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--card-surface)] px-2 text-list text-[var(--text-main)] outline-none focus:border-[var(--primary)]';
  const inputCls =
    'w-full h-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--card-surface)] px-2.5 text-list text-[var(--text-main)] outline-none focus:border-[var(--primary)]';
  const rowLabel = 'text-meta font-semibold text-[var(--text-muted)]';

  return (
    <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-3.5 pt-3 pb-1">
        <h3 className="flex items-center gap-1.5 text-list font-bold text-[var(--text-main)]">
          <span className="text-[var(--text-muted)]"><Users className="w-4 h-4" /></span>
          إدارة المجموعة
        </h3>
        {!weAdmin && (
          <span className="text-meta text-[var(--text-muted)]">خطّنا ليس مشرفاً — بعض الإجراءات قد يرفضها واتساب</span>
        )}
      </div>
      <div className="px-3.5 pb-3 pt-1 space-y-3">
        {/* الاسم */}
        <div>
          <span className={rowLabel}>اسم المجموعة</span>
          {editingSubject ? (
            <div className="mt-1 flex items-center gap-2">
              <input value={subjectDraft} onChange={(e) => setSubjectDraft(e.target.value)} className={inputCls} maxLength={100} />
              <Button
                variant="primary" size="sm" disabled={busy || !subjectDraft.trim()}
                onClick={() => void run(async () => {
                  await manageGroup({ action: 'subject', group_jid: chatJid, subject: subjectDraft.trim() });
                  setEditingSubject(false);
                }, 'حُدّث اسم المجموعة')}
              >
                حفظ
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setEditingSubject(false)}>إلغاء</Button>
            </div>
          ) : (
            <div className="mt-1 flex items-center gap-2">
              <span className="flex-1 truncate text-list font-medium text-[var(--text-main)]">{info.subject || '—'}</span>
              {canManage && (
                <Button variant="ghost" size="sm" onClick={() => setEditingSubject(true)} className="gap-1">
                  <Pencil className="w-3.5 h-3.5" /> تعديل
                </Button>
              )}
            </div>
          )}
        </div>

        {/* الوصف */}
        <div>
          <span className={rowLabel}>وصف المجموعة</span>
          {editingDesc ? (
            <div className="mt-1 space-y-2">
              <textarea
                value={descDraft}
                onChange={(e) => setDescDraft(e.target.value)}
                rows={3}
                maxLength={512}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-surface)] px-2.5 py-2 text-list text-[var(--text-main)] outline-none focus:border-[var(--primary)]"
              />
              <div className="flex items-center gap-2">
                <Button
                  variant="primary" size="sm" disabled={busy}
                  onClick={() => void run(async () => {
                    await manageGroup({ action: 'description', group_jid: chatJid, description: descDraft });
                    setEditingDesc(false);
                  }, 'حُدّث وصف المجموعة')}
                >
                  حفظ
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setEditingDesc(false)}>إلغاء</Button>
              </div>
            </div>
          ) : (
            <div className="mt-1 flex items-start gap-2">
              <p className="flex-1 text-list text-[var(--text-main)] whitespace-pre-wrap">{info.description || 'لا وصف بعد'}</p>
              {canManage && (
                <Button variant="ghost" size="sm" onClick={() => setEditingDesc(true)} className="gap-1 shrink-0">
                  <Pencil className="w-3.5 h-3.5" /> تعديل
                </Button>
              )}
            </div>
          )}
        </div>

        {canManage && (
          <>
            {/* من يرسل / من يعدّل */}
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1">
                <span className={rowLabel}>من يرسل الرسائل</span>
                <select
                  className={selectCls}
                  disabled={busy}
                  value={info.announcement ? 'admins' : 'all'}
                  onChange={(e) => {
                    const admins = e.target.value === 'admins';
                    void run(
                      () => manageGroup({ action: 'setting', group_jid: chatJid, setting: 'announcement', on: admins }),
                      admins ? 'صار الإرسال للمشرفين فقط' : 'صار الإرسال للجميع'
                    );
                  }}
                >
                  <option value="all">الجميع</option>
                  <option value="admins">المشرفون فقط</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className={rowLabel}>من يعدّل معلومات المجموعة</span>
                <select
                  className={selectCls}
                  disabled={busy}
                  value={info.restricted ? 'admins' : 'all'}
                  onChange={(e) => {
                    const admins = e.target.value === 'admins';
                    void run(
                      () => manageGroup({ action: 'setting', group_jid: chatJid, setting: 'locked', on: admins }),
                      admins ? 'صار التعديل للمشرفين فقط' : 'صار التعديل للجميع'
                    );
                  }}
                >
                  <option value="all">الجميع</option>
                  <option value="admins">المشرفون فقط</option>
                </select>
              </label>
            </div>

            {/* الرسائل ذاتية الاختفاء — للمجموعات */}
            <label className="flex flex-col gap-1">
              <span className={`${rowLabel} flex items-center gap-1`}>
                <Timer className="w-3.5 h-3.5" /> الرسائل ذاتية الاختفاء
              </span>
              <select
                className={selectCls}
                disabled={busy}
                value={info.ephemeral_expiration || 0}
                onChange={(e) => {
                  const expiration = Number(e.target.value);
                  void run(
                    () => manageGroup({ action: 'ephemeral', group_jid: chatJid, expiration }),
                    expiration === 0 ? 'أُوقفت الرسائل ذاتية الاختفاء' : 'فُعّلت الرسائل ذاتية الاختفاء'
                  );
                }}
              >
                {EPHEMERAL_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </label>

            {/* إضافة أعضاء */}
            <Button
              variant="secondary"
              className="w-full min-h-[44px]"
              disabled={busy}
              onClick={() => { setAddText(''); setAddOpen(true); }}
            >
              <UserPlus className="w-4 h-4" /> إضافة أعضاء
            </Button>

            {/* رابط الدعوة */}
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--card-surface)] px-2.5 py-2.5 space-y-2">
              <span className={`${rowLabel} flex items-center gap-1`}>
                <Link2 className="w-3.5 h-3.5" /> رابط دعوة المجموعة
              </span>
              {inviteUrl ? (
                <>
                  <p className="truncate text-meta text-[var(--primary)]"><bdi dir="ltr">{inviteUrl}</bdi></p>
                  <div className="flex items-center gap-2 flex-wrap">
                    <Button
                      variant="secondary" size="sm" className="gap-1"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(inviteUrl);
                          notify({ title: 'نُسخ الرابط', kind: 'success' });
                        } catch {
                          notify({ title: 'تعذّر النسخ', kind: 'error' });
                        }
                      }}
                    >
                      <Copy className="w-3.5 h-3.5" /> نسخ
                    </Button>
                    <Button
                      variant="secondary" size="sm" className="gap-1"
                      onClick={async () => {
                        try {
                          if (navigator.share) await navigator.share({ url: inviteUrl, title: info.subject || 'دعوة مجموعة' });
                          else {
                            await navigator.clipboard.writeText(inviteUrl);
                            notify({ title: 'المشاركة غير متاحة هنا — نُسخ الرابط بدلاً منها', kind: 'success' });
                          }
                        } catch { /* إلغاء المستخدم */ }
                      }}
                    >
                      <Share2 className="w-3.5 h-3.5" /> مشاركة
                    </Button>
                    <Button
                      variant="ghost" size="sm" className="gap-1 text-rose-300"
                      disabled={busy}
                      onClick={async () => {
                        const res = await ask({
                          title: 'إعادة تعيين رابط الدعوة؟',
                          body: 'الرابط الحالي سيتوقف عن العمل فوراً، وسيُنشأ رابط جديد.',
                          confirmLabel: 'إعادة تعيين',
                          danger: true,
                        });
                        if (!res.confirmed) return;
                        void run(
                          () => manageGroup({ action: 'invite_revoke', group_jid: chatJid }),
                          'أُعيد تعيين الرابط — اجلبه من جديد'
                        );
                      }}
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> إعادة تعيين
                    </Button>
                  </div>
                  {qrDataUrl && (
                    <div className="flex flex-col items-center gap-1 pt-1">
                      <img src={qrDataUrl} alt="رمز QR لرابط الدعوة" className="rounded-lg bg-white p-1" width={140} height={140} />
                      <span className="flex items-center gap-1 text-meta text-[var(--text-muted)]">
                        <QrCode className="w-3.5 h-3.5" /> امسحه للانضمام
                      </span>
                    </div>
                  )}
                </>
              ) : (
                <Button
                  variant="secondary" size="sm" disabled={busy}
                  onClick={() => void run(
                    () => manageGroup({ action: 'invite_code', group_jid: chatJid }),
                    'أُنشئ رابط الدعوة'
                  )}
                >
                  إنشاء رابط الدعوة
                </Button>
              )}
              <p className="text-meta leading-relaxed text-[var(--text-muted)]">
                موافقة المشرف على طلبات الانضمام لا يعرّضها خادم واتساب المتصل بنا في نسخته الحالية — تُدار من تطبيق واتساب نفسه.
              </p>
            </div>

            {/* مغادرة المجموعة */}
            <Button
              variant="ghost"
              className="w-full min-h-[44px] text-rose-300 border border-rose-500/30 hover:bg-rose-600/10"
              disabled={busy}
              onClick={async () => {
                const res = await ask({
                  title: 'مغادرة المجموعة؟',
                  body: 'تنبيه صارم: المغادرة تُخرج خطّنا نفسه من هذه المجموعة على واتساب — ستتوقف رسائلها عن الوصول إلينا نهائياً حتى يعيدنا أحد الأعضاء. هذا الإجراء لا يمكن التراجع عنه من المنصة.',
                  confirmLabel: 'مغادرة المجموعة',
                  danger: true,
                });
                if (!res.confirmed) return;
                void run(async () => {
                  await manageGroup({ action: 'leave', group_jid: chatJid });
                  onMembersChanged?.();
                }, 'غادر خطّنا المجموعة');
              }}
            >
              <LogOut className="w-4 h-4" /> مغادرة المجموعة
            </Button>
          </>
        )}
      </div>

      {/* حوار إضافة أعضاء */}
      <Dialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        contained
        ariaLabel="إضافة أعضاء للمجموعة"
        panelClassName="max-w-md rounded-3xl p-4"
        title={<WindowHeader title="إضافة أعضاء للمجموعة" />}
      >
        <div className="mt-2 flex flex-col">
          <label className="mb-1 block text-meta text-[var(--text-muted)]">
            أرقام الهواتف بصيغة دولية — رقم في كل سطر أو مفصولة بفواصل
          </label>
          <textarea
            dir="ltr"
            rows={4}
            value={addText}
            onChange={(e) => setAddText(e.target.value)}
            placeholder={'9665xxxxxxxx\n9639xxxxxxxx'}
            className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-3 py-2 text-list text-[var(--text-main)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]"
          />
          <div className="mt-3 flex items-center gap-2">
            <Button
              variant="primary"
              disabled={busy || !addText.trim()}
              onClick={async () => {
                const numbers = addText.split(/[\s,;]+/).map((s) => s.replace(/\D/g, '')).filter(Boolean);
                if (numbers.length === 0) return;
                setAddOpen(false);
                void run(async () => {
                  await manageGroup({ action: 'participants', op: 'add', group_jid: chatJid, numbers });
                  onMembersChanged?.();
                }, `أُضيف ${numbers.length} عضواً`);
              }}
              className="h-10 flex-1 text-meta font-bold"
            >
              إضافة
            </Button>
            <Button variant="secondary" onClick={() => setAddOpen(false)} className="h-10 px-4 text-meta">
              إلغاء
            </Button>
          </div>
        </div>
      </Dialog>
    </section>
  );
}
