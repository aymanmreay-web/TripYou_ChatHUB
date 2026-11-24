'use client';

/**
 * بطاقة جهة الاتصال العائمة (WP5 — G15) — مكوّن واحد مشترك: تفتح من
 * ترويسة المحادثة (WP5) وستستهلكها لوحة المعلومات (WP7) كما هي.
 *
 * وضعان: «قراءة سريعة» (ملخص: صورة، اسم، هاتف، شركة، مدينة، بريد،
 * مصدر، وسوم، ملاحظات، حالة الحفظ) و«تعديل مباشر» (حقول قابلة للتحرير
 * تُحفظ عبر PUT /api/contacts/[id] القائم؛ أي رفض خادم — كغياب صلاحية
 * contacts.manage — يظهر كما هو ولا يُدّعى نجاح وهمي). جهة غير محفوظة
 * تعرض ملخص المحادثة وزر «حفظ كجهة اتصال» عبر مسار الحفظ القائم في
 * الأب. نجاح الحفظ يُمرَّر للأب (onUpdated) فينعكس فوراً في الترويسة
 * والقائمة واللوحة.
 */
import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2, CheckCircle2, Eye, Mail, MapPin, Pencil, Phone,
  Sparkles, Star, StickyNote, UserPlus, X,
} from 'lucide-react';
import type { ConversationItem } from '../../types';
import { AR } from '../../lib/i18n/ar';
import { Avatar, Button, IconButton } from '../ui';
import { toast } from '../common/Toaster';

interface ContactRow {
  id: string;
  display_name?: string | null;
  full_name?: string | null;
  company?: string | null;
  email?: string | null;
  city?: string | null;
  notes?: string | null;
  source?: string | null;
  primary_phone?: string | null;
  primary_phone_e164?: string | null;
  avatar_url?: string | null;
  is_favorite?: boolean | null;
  tags?: unknown;
}

export interface ContactCardProps {
  conversation: ConversationItem;
  onClose: () => void;
  /** مسار الحفظ السريع القائم في الأب (POST /api/contacts) لجهة غير محفوظة */
  onQuickSaveContact: () => void;
  /** حالة الحفظ المعروفة لدى الأب — بداية سريعة قبل وصول فحص الخادم */
  isContactSaved: boolean;
  /** يُستدعى بعد حفظ ناجح لتنعكس البيانات في الترويسة/القائمة/اللوحة فوراً */
  onUpdated?: (patch: Partial<ConversationItem>) => void;
}

const inputCls =
  'w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-3 py-2 text-sm text-[var(--text-main)] outline-none focus:border-[var(--border-glow)]';
const labelCls = 'mb-1 block text-[11px] font-semibold text-[var(--text-muted)]';

function SummaryRow({
  icon, label, value, ltr,
}: {
  icon: React.ReactNode;
  label: string;
  value?: string | null;
  ltr?: boolean;
}) {
  if (!value) return null;
  return (
    <div className="flex items-start gap-2.5 py-1.5">
      <span className="mt-0.5 text-[var(--text-muted)]">{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="text-[10px] font-semibold text-[var(--text-muted)]">{label}</div>
        <div className="truncate text-sm text-[var(--text-main)]" dir={ltr ? 'ltr' : 'auto'}>
          {value}
        </div>
      </div>
    </div>
  );
}

export function ContactCard({
  conversation, onClose, onQuickSaveContact, isContactSaved, onUpdated,
}: ContactCardProps) {
  const [mode, setMode] = useState<'read' | 'edit'>('read');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<boolean>(isContactSaved);
  const [contact, setContact] = useState<ContactRow | null>(null);
  const [form, setForm] = useState({ name: '', company: '', email: '', city: '', notes: '', favorite: false });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const jid = encodeURIComponent(conversation.chat_jid || '');
      const phone = encodeURIComponent(conversation.phone_or_jid || '');
      const chk = await fetch(`/api/contacts/check?jid=${jid}&phone=${phone}`);
      if (!chk.ok) throw new Error('check');
      const data = await chk.json();
      setSaved(!!data?.saved);
      if (data?.saved && data?.contact?.id) {
        const res = await fetch(`/api/contacts/${data.contact.id}`);
        if (res.ok) {
          const full = await res.json();
          const row: ContactRow = full?.contact ?? full;
          setContact(row);
          setForm({
            name: row.display_name || row.full_name || '',
            company: row.company || '',
            email: row.email || '',
            city: row.city || '',
            notes: row.notes || '',
            favorite: !!row.is_favorite,
          });
        } else {
          setContact(data.contact as ContactRow);
        }
      } else {
        setContact(null);
      }
    } catch {
      // بيئة بلا جلسة (المعاينة) أو فشل شبكة: نبقى على ملخص المحادثة
      setSaved(isContactSaved);
      setContact(null);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversation.id, conversation.chat_jid, conversation.phone_or_jid]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const phone = contact?.primary_phone_e164 || contact?.primary_phone || conversation.phone_or_jid || conversation.chat_jid;
  const displayName = contact?.display_name || contact?.full_name || conversation.title;
  const tagList: string[] = Array.isArray(contact?.tags)
    ? (contact!.tags as unknown[]).map((t) => String((t as any)?.name ?? t)).filter(Boolean)
    : [];

  const handleSave = async () => {
    if (!contact?.id) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/contacts/${contact.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          display_name: form.name.trim(),
          full_name: form.name.trim(),
          company: form.company.trim(),
          email: form.email.trim(),
          city: form.city.trim(),
          notes: form.notes,
          is_favorite: form.favorite,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: data?.error || AR.chat.cardSaveFailed, kind: 'error' });
        return;
      }
      const row: ContactRow = data?.contact ?? { ...contact, display_name: form.name, company: form.company, email: form.email, city: form.city, notes: form.notes, is_favorite: form.favorite };
      setContact(row);
      setMode('read');
      toast({ title: AR.chat.cardSavedOk, kind: 'success' });
      onUpdated?.({
        title: row.display_name || row.full_name || conversation.title,
        avatar_url: row.avatar_url || conversation.avatar_url,
      });
    } catch {
      toast({ title: AR.chat.cardSaveFailed, kind: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={AR.chat.cardTitle}>
      <div className="absolute inset-0 bg-black/55 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative max-h-[86vh] w-full max-w-md overflow-y-auto rounded-3xl border border-[var(--border-subtle)] bg-[var(--card-bg)] shadow-2xl">
        {/* الترويسة */}
        <div className="flex items-start gap-3 border-b border-[var(--border-subtle)] p-4">
          <Avatar
            name={displayName}
            size={52}
            src={contact?.avatar_url || conversation.avatar_url || undefined}
            shape="circle"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <h3 className="truncate text-base font-bold text-[var(--text-main)]">{displayName}</h3>
              {contact?.is_favorite && <Star className="h-4 w-4 shrink-0 fill-amber-400 text-amber-400" />}
            </div>
            <div className="truncate text-xs text-[var(--text-muted)]" dir="ltr">
              {phone}
            </div>
            <div className="mt-1.5">
              {saved ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" />
                  {AR.chat.cardSaved}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--card-elevated)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
                  {AR.chat.cardNotSaved}
                </span>
              )}
            </div>
          </div>
          <IconButton
            aria-label={AR.common.close}
            icon={<X className="h-5 w-5" />}
            onClick={onClose}
            className="shrink-0"
          />
        </div>

        {/* مبدّل الوضع */}
        <div className="flex gap-2 px-4 pt-3">
          <Button
            variant={mode === 'read' ? 'primary' : 'ghost'}
            onClick={() => setMode('read')}
            className="h-9 flex-1 gap-1.5 rounded-xl text-xs font-bold"
          >
            <Eye className="h-3.5 w-3.5" />
            {AR.chat.cardQuickRead}
          </Button>
          <Button
            variant={mode === 'edit' ? 'primary' : 'ghost'}
            onClick={() => saved && setMode('edit')}
            disabled={!saved}
            title={!saved ? AR.chat.cardNotSaved : undefined}
            className="h-9 flex-1 gap-1.5 rounded-xl text-xs font-bold disabled:opacity-50"
          >
            <Pencil className="h-3.5 w-3.5" />
            {AR.chat.cardEditDirect}
          </Button>
        </div>

        <div className="p-4 pt-2">
          {loading ? (
            <div className="py-8 text-center text-xs text-[var(--text-muted)]">{AR.common.loading}…</div>
          ) : mode === 'edit' && contact ? (
            <div className="space-y-3 pt-1">
              <div>
                <label className={labelCls}>{AR.chat.cardName}</label>
                <input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div>
                <label className={labelCls}>{AR.chat.cardCompany}</label>
                <input className={inputCls} value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>{AR.chat.cardEmail}</label>
                  <input className={inputCls} dir="ltr" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                </div>
                <div>
                  <label className={labelCls}>{AR.chat.cardCity}</label>
                  <input className={inputCls} value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
                </div>
              </div>
              <div>
                <label className={labelCls}>{AR.chat.cardNotes}</label>
                <textarea className={`${inputCls} min-h-[72px] resize-y`} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-sm text-[var(--text-main)]">
                <input
                  type="checkbox"
                  checked={form.favorite}
                  onChange={(e) => setForm({ ...form, favorite: e.target.checked })}
                  className="h-4 w-4 accent-[var(--primary)]"
                />
                {AR.chat.cardFavorite}
              </label>
              <div className="flex gap-2 pt-1">
                <Button variant="primary" onClick={handleSave} disabled={saving} className="h-10 flex-1 rounded-xl text-sm font-bold">
                  {saving ? `${AR.common.loading}…` : AR.common.save}
                </Button>
                <Button variant="ghost" onClick={() => setMode('read')} className="h-10 rounded-xl px-4 text-sm">
                  {AR.common.cancel}
                </Button>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]/60">
              <SummaryRow icon={<Phone className="h-4 w-4" />} label={AR.chat.cardPhone} value={phone} ltr />
              <SummaryRow icon={<Building2 className="h-4 w-4" />} label={AR.chat.cardCompany} value={contact?.company} />
              <SummaryRow icon={<Mail className="h-4 w-4" />} label={AR.chat.cardEmail} value={contact?.email} ltr />
              <SummaryRow icon={<MapPin className="h-4 w-4" />} label={AR.chat.cardCity} value={contact?.city} />
              <SummaryRow icon={<Sparkles className="h-4 w-4" />} label={AR.chat.cardSource} value={contact?.source} />
              <SummaryRow icon={<StickyNote className="h-4 w-4" />} label={AR.chat.cardNotes} value={contact?.notes} />
              {tagList.length > 0 && (
                <div className="flex flex-wrap gap-1.5 py-2.5">
                  {tagList.map((t) => (
                    <span key={t} className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--primary)]">
                      {t}
                    </span>
                  ))}
                </div>
              )}
              {!saved && (
                <div className="pt-3">
                  <Button
                    variant="primary"
                    onClick={() => {
                      onQuickSaveContact();
                      window.setTimeout(load, 900);
                    }}
                    className="h-10 w-full gap-2 rounded-xl text-sm font-bold"
                  >
                    <UserPlus className="h-4 w-4" />
                    {AR.chat.cardSaveContact}
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
