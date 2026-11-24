'use client';

/**
 * بطاقة جهة الاتصال العائمة — WP7 (إضافة المالك على صفحة الرؤية).
 *
 * نافذة واحدة مشتركة تفتح من ترويسة المحادثة (WP5) ومن لوحة المعلومات
 * (WP7): «قراءة سريعة» لملخّص الجهة، و«تعديل مباشر» لحقولها ووسومها
 * ونجمتها — والحفظ عبر واجهات الجهات القائمة (/api/contacts) فينعكس
 * فوراً في اللوحة والترويسة عبر onChanged.
 *
 * لجهة المحادثات المشفّرة (@lid) يعرض المسار الرقم المحلول من بيانات
 * الأعضاء (resolved_phone القادم من /api/contacts/check — G26) بدل
 * أرقام المعرّف المشفّر.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2, Copy, Mail, MapPin, NotebookPen, Phone, Save, UserRound,
} from 'lucide-react';
import { Dialog } from '../overlay/Dialog';
import { Avatar, Button, FavoriteStar, IconButton, TagChip } from '../ui';
import { TagPicker } from '../tags/TagPicker';
import type { CategorizedTag, TagCategoryDef } from '../../lib/tags/grouping';
import { fetchTags } from '../../lib/hubDb';
import { notify } from '../overlay/notify';
import { AR } from '../../lib/i18n/ar';

export interface ContactCardContact {
  id: string;
  display_name: string;
  entity_type?: string | null;
  primary_phone_e164?: string | null;
  primary_phone?: string | null;
  avatar_url?: string | null;
  company?: string | null;
  city?: string | null;
  district?: string | null;
  email?: string | null;
  notes?: string | null;
  is_favorite?: boolean | null;
  wa_jid?: string | null;
}

export interface ContactCardChange {
  saved: boolean;
  contact: ContactCardContact | null;
  resolvedPhone: string | null;
}

interface ContactCardProps {
  open: boolean;
  onClose: () => void;
  /** معرّف واتساب للمحادثة/الجهة (قد يكون @lid أو @g.us) */
  jid: string;
  /** الرقم كما يظهر في المحادثة (قد يكون المعرّف المشفّر نفسه) */
  phoneOrJid?: string;
  /** الاسم الظاهر في المحادثة — تراجع عند غياب سجلّ محفوظ */
  fallbackName?: string;
  avatarUrl?: string | null;
  isGroup?: boolean;
  onChanged?: (change: ContactCardChange) => void;
  /** عرض البطاقة: حوار عائم (الافتراضي — سطح المكتب) أو ورقة من
      الأسفل (تجربة الجوال وفق FOUNDATIONS W-04.4). */
  presentation?: 'dialog' | 'sheet';
}

const T = AR.infoPanel;

const inputCls =
  'w-full min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-3 py-2 text-sm text-[var(--text-main)] outline-none placeholder:text-[var(--text-muted)]';

function DetailRow({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 border-t border-[var(--border-subtle)] first:border-t-0">
      <span className="flex items-center gap-2 text-meta font-semibold text-[var(--text-muted)] shrink-0">
        {icon}
        {label}
      </span>
      <span className="text-list text-[var(--text-main)] font-medium truncate">{children}</span>
    </div>
  );
}

export function ContactCard({
  open, onClose, jid, phoneOrJid, fallbackName, avatarUrl, isGroup = false, onChanged, presentation = 'dialog',
}: ContactCardProps) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<'read' | 'edit'>('read');
  const [contact, setContact] = useState<ContactCardContact | null>(null);
  const [resolvedPhone, setResolvedPhone] = useState<string | null>(null);
  const [contactTags, setContactTags] = useState<CategorizedTag[]>([]);
  // حالة نموذج التعديل
  const [form, setForm] = useState({ display_name: '', primary_phone_e164: '', company: '', city: '', district: '', email: '', notes: '' });
  const [formFav, setFormFav] = useState(false);
  const [formTagIds, setFormTagIds] = useState<string[]>([]);
  const [allTags, setAllTags] = useState<CategorizedTag[]>([]);
  const [categories, setCategories] = useState<TagCategoryDef[]>([]);

  const isLid = jid.endsWith('@lid');
  const displayPhone = contact?.primary_phone_e164 || contact?.primary_phone || resolvedPhone || (isLid ? null : phoneOrJid || null);
  const displayName = contact?.display_name || fallbackName || '';

  const load = useCallback(async () => {
    if (!jid) return;
    setLoading(true);
    setMode('read');
    try {
      const chk = await fetch(
        `/api/contacts/check?jid=${encodeURIComponent(jid)}&phone=${encodeURIComponent(phoneOrJid || '')}`,
        { cache: 'no-store' }
      ).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      setResolvedPhone(chk?.resolved_phone || null);
      if (chk?.saved && chk?.contact?.id) {
        const full = await fetch(`/api/contacts/${chk.contact.id}`, { cache: 'no-store' })
          .then((r) => (r.ok ? r.json() : null)).catch(() => null);
        const c: ContactCardContact | null = full?.contact || chk.contact;
        setContact(c);
        const tg = await fetch(`/api/contacts/${chk.contact.id}/tags`, { cache: 'no-store' })
          .then((r) => (r.ok ? r.json() : null)).catch(() => null);
        setContactTags(
          (tg?.tags || []).map((t: any) => ({
            id: t.id, name: t.name_ar, color: t.color, scope: t.scope,
          }))
        );
      } else {
        setContact(null);
        setContactTags([]);
      }
    } finally {
      setLoading(false);
    }
  }, [jid, phoneOrJid]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const copyPhone = useCallback(async () => {
    if (!displayPhone) return;
    try {
      await navigator.clipboard.writeText(displayPhone);
      notify({ title: T.numberCopied, kind: 'success' });
    } catch {
      notify({ title: T.copyFailed, kind: 'error' });
    }
  }, [displayPhone]);

  const toggleFavoriteQuick = useCallback(async () => {
    if (!contact) return;
    const next = !contact.is_favorite;
    try {
      const res = await fetch(`/api/contacts/${contact.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_favorite: next }),
      });
      if (!res.ok) throw new Error('put failed');
      const json = await res.json();
      const updated: ContactCardContact = json.contact || { ...contact, is_favorite: next };
      setContact(updated);
      onChanged?.({ saved: true, contact: updated, resolvedPhone });
    } catch {
      notify({ title: T.saveFailed, kind: 'error' });
    }
  }, [contact, onChanged, resolvedPhone]);

  const quickSave = useCallback(async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/contacts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          display_name: fallbackName || displayName,
          primary_phone: isGroup ? jid : resolvedPhone || phoneOrJid || jid,
          wa_jid: jid,
          entity_type: isGroup ? 'group' : 'individual',
          commercial_role: isGroup ? 'b2b' : 'b2c',
          source: 'evolution',
          source_detail: 'inbox:contact-card',
          tags: isGroup ? ['مجموعة واتساب'] : [],
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || 'save failed');
      notify({ title: json?.is_merged ? T.saveMerged : T.saveDone, kind: 'success' });
      await load();
      if (json?.contact) {
        onChanged?.({ saved: true, contact: json.contact, resolvedPhone });
      }
    } catch {
      notify({ title: T.saveFailed, kind: 'error' });
    } finally {
      setSaving(false);
    }
  }, [displayName, fallbackName, isGroup, jid, load, onChanged, phoneOrJid, resolvedPhone]);

  const startEdit = useCallback(async () => {
    if (!contact) return;
    setForm({
      display_name: contact.display_name || '',
      primary_phone_e164: contact.primary_phone_e164 || contact.primary_phone || resolvedPhone || '',
      company: contact.company || '',
      city: contact.city || '',
      district: contact.district || '',
      email: contact.email || '',
      notes: contact.notes || '',
    });
    setFormFav(!!contact.is_favorite);
    setFormTagIds(contactTags.map((t) => t.id));
    setMode('edit');
    // منتقي الوسوم المصنّف — نفس مصادر صفحة الجهات (FIX-TAGS)
    try {
      const [rows, catRes] = await Promise.all([
        fetchTags(),
        fetch('/api/tags/categories', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      ]);
      setAllTags(
        rows
          .filter((t) => t.is_active !== false)
          .map((t) => ({ id: t.id, name: t.name, color: t.hex_color, scope: t.scope, category_key: t.category_key ?? null, count: t.count }))
      );
      setCategories(catRes?.categories || []);
    } catch { /* يبقى المنتقي فارغاً بلا كسر */ }
  }, [contact, contactTags, resolvedPhone]);

  const saveEdit = useCallback(async () => {
    if (!contact) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/contacts/${contact.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          display_name: form.display_name.trim(),
          primary_phone_e164: form.primary_phone_e164.trim() || null,
          company: form.company.trim() || null,
          city: form.city.trim() || null,
          district: form.district.trim() || null,
          email: form.email.trim() || null,
          notes: form.notes.trim() || null,
          is_favorite: formFav,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || 'put failed');
      // فروق الوسوم عبر مسار وسوم الجهة القائم
      const before = new Set(contactTags.map((t) => t.id));
      const after = new Set(formTagIds);
      for (const id of Array.from(after)) {
        if (!before.has(id)) {
          await fetch(`/api/contacts/${contact.id}/tags`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ tag_id: id, action: 'add' }),
          }).catch(() => {});
        }
      }
      for (const id of Array.from(before)) {
        if (!after.has(id)) {
          await fetch(`/api/contacts/${contact.id}/tags`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ tag_id: id, action: 'remove' }),
          }).catch(() => {});
        }
      }
      const updated: ContactCardContact = json.contact || contact;
      setContact(updated);
      setContactTags(allTags.filter((t) => after.has(t.id)));
      setMode('read');
      notify({ title: T.saveDone, kind: 'success' });
      onChanged?.({ saved: true, contact: updated, resolvedPhone });
    } catch {
      notify({ title: T.saveFailed, kind: 'error' });
    } finally {
      setSaving(false);
    }
  }, [allTags, contact, contactTags, form, formFav, formTagIds, onChanged, resolvedPhone]);

  const hasDetails = useMemo(
    () => !!(contact && (contact.company || contact.city || contact.district || contact.email || contact.notes)),
    [contact]
  );

  if (!open) return null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      ariaLabel={T.cardTitle}
      placement={presentation === 'sheet' ? 'bottom' : 'center'}
      panelClassName={
        presentation === 'sheet'
          ? 'w-full max-w-none rounded-b-none rounded-t-[20px] border-x-0 border-b-0 border-t border-[var(--border-subtle)] p-5 pb-[calc(20px+env(safe-area-inset-bottom))]'
          : 'max-w-md rounded-3xl border border-[var(--border-subtle)] p-5'
      }
      title={
        <div className="flex items-center gap-2 text-list font-bold text-[var(--text-main)]">
          <UserRound className="w-5 h-5 text-[var(--text-muted)]" aria-hidden />
          {mode === 'edit' ? T.editDirect : T.cardTitle}
        </div>
      }
    >
      {loading ? (
        <p className="py-10 text-center text-sm text-[var(--text-muted)]">{T.loading}</p>
      ) : mode === 'edit' && contact ? (
        <div className="flex flex-col gap-3 pt-1">
          <label className="flex flex-col gap-1 text-meta font-semibold text-[var(--text-muted)]">
            {T.name}
            <input className={inputCls} value={form.display_name} onChange={(e) => setForm((f) => ({ ...f, display_name: e.target.value }))} />
          </label>
          <label className="flex flex-col gap-1 text-meta font-semibold text-[var(--text-muted)]">
            {T.phone}
            <input className={inputCls} dir="ltr" value={form.primary_phone_e164} onChange={(e) => setForm((f) => ({ ...f, primary_phone_e164: e.target.value }))} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-meta font-semibold text-[var(--text-muted)]">
              {T.company}
              <input className={inputCls} value={form.company} onChange={(e) => setForm((f) => ({ ...f, company: e.target.value }))} />
            </label>
            <label className="flex flex-col gap-1 text-meta font-semibold text-[var(--text-muted)]">
              {T.city}
              <input className={inputCls} value={form.city} onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))} />
            </label>
            <label className="flex flex-col gap-1 text-meta font-semibold text-[var(--text-muted)]">
              {T.district}
              <input className={inputCls} value={form.district} onChange={(e) => setForm((f) => ({ ...f, district: e.target.value }))} />
            </label>
            <label className="flex flex-col gap-1 text-meta font-semibold text-[var(--text-muted)]">
              {T.email}
              <input className={inputCls} dir="ltr" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
            </label>
          </div>
          <label className="flex flex-col gap-1 text-meta font-semibold text-[var(--text-muted)]">
            {T.notes}
            <textarea className={`${inputCls} min-h-[72px] resize-y`} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
          </label>
          <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-3 py-2">
            <span className="text-meta font-semibold text-[var(--text-muted)]">{T.favorite}</span>
            <FavoriteStar active={formFav} onToggle={() => setFormFav((v) => !v)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-meta font-semibold text-[var(--text-muted)]">{T.contactTags}</span>
            <TagPicker
              tags={allTags}
              categories={categories}
              selectedIds={formTagIds}
              onToggle={(tag) => setFormTagIds((ids) => (ids.includes(tag.id) ? ids.filter((x) => x !== tag.id) : [...ids, tag.id]))}
              scope="contact"
            />
          </div>
          <div className="flex items-center gap-2 pt-1">
            <Button variant="primary" onClick={() => void saveEdit()} disabled={saving} className="flex-1 min-h-[44px]">
              <Save className="w-4 h-4" aria-hidden />
              {T.save}
            </Button>
            <Button variant="secondary" onClick={() => setMode('read')} disabled={saving} className="min-h-[44px]">
              {T.cancel}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3 pt-1">
          {/* الترويسة: الصورة والاسم والرقم */}
          <div className="flex flex-col items-center text-center gap-1.5">
            <Avatar name={displayName || T.contactFallbackName} src={contact?.avatar_url || avatarUrl || undefined} size={64} />
            <b className="text-base text-[var(--text-main)] leading-snug">{displayName || T.contactFallbackName}</b>
            {displayPhone ? (
              <span className="flex items-center gap-1 text-list text-[var(--text-muted)]">
                <bdi dir="ltr" className="font-mono">{displayPhone}</bdi>
                <IconButton
                  aria-label={T.copyNumber}
                  onClick={() => void copyPhone()}
                  className="min-h-[44px] min-w-[44px]"
                  icon={<Copy className="w-4 h-4" />}
                />
              </span>
            ) : (
              <span className="text-meta text-[var(--text-muted)]">{T.lidUnresolved}</span>
            )}
            <span className="flex items-center gap-2">
              <span className="text-meta px-2 py-0.5 rounded-full font-semibold bg-[var(--card-surface)] text-[var(--text-muted)]">
                {contact ? T.savedBadge : T.unsavedBadge}
              </span>
              {contact && (
                <FavoriteStar active={!!contact.is_favorite} onToggle={() => void toggleFavoriteQuick()} />
              )}
            </span>
          </div>

          {!contact && (
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-3.5 py-3 text-center">
              <p className="text-meta leading-relaxed text-[var(--text-muted)]">{T.unsavedHint}</p>
              <Button variant="primary" onClick={() => void quickSave()} disabled={saving} className="mt-2 min-h-[44px] w-full">
                <Save className="w-4 h-4" aria-hidden />
                {T.saveContact}
              </Button>
            </div>
          )}

          {contact && hasDetails && (
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] overflow-hidden">
              {contact.company && (
                <DetailRow icon={<Building2 className="w-3.5 h-3.5" />} label={T.company}>{contact.company}</DetailRow>
              )}
              {contact.city && (
                <DetailRow icon={<MapPin className="w-3.5 h-3.5" />} label={T.city}>{contact.city}</DetailRow>
              )}
              {contact.district && (
                <DetailRow icon={<MapPin className="w-3.5 h-3.5" />} label={T.district}>{contact.district}</DetailRow>
              )}
              {contact.email && (
                <DetailRow icon={<Mail className="w-3.5 h-3.5" />} label={T.email}><bdi dir="ltr">{contact.email}</bdi></DetailRow>
              )}
              {contact.notes && (
                <DetailRow icon={<NotebookPen className="w-3.5 h-3.5" />} label={T.notes}>{contact.notes}</DetailRow>
              )}
            </div>
          )}

          {contact && contactTags.length > 0 && (
            <div className="flex gap-1.5 flex-wrap">
              {contactTags.map((t) => (
                <TagChip key={t.id} name={t.name} color={t.color || ''} />
              ))}
            </div>
          )}

          {contact && (
            <Button variant="secondary" onClick={() => void startEdit()} className="min-h-[44px] w-full">
              {T.editDirect}
            </Button>
          )}
          {!contact && resolvedPhone && (
            <p className="flex items-center justify-center gap-1.5 text-meta text-[var(--text-muted)]">
              <Phone className="w-3.5 h-3.5" aria-hidden />
              {T.resolvedViaMembers}
            </p>
          )}
        </div>
      )}
    </Dialog>
  );
}
