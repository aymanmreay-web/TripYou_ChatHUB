'use client';

/**
 * WP9 (G29): نافذة «محادثة جديدة» بثلاث خطوات كما في لوحة NewChat:
 *   ١) جهة محفوظة أو رقم جديد ← ٢) خط يملك الموظف صلاحيته + فحص وجود
 *   الرقم على واتساب ← ٣) الحارسان (الهدوء/قاطع الدائرة) + تنبيه المراسلة
 *   الباردة + الرسالة الأولى.
 * الفحص هنا للعرض المبكر؛ مسار البدء يعيد الفحص خادمياً قبل إنشاء أي صف
 * (لا محادثة مختلقة). الإرسال نفسه يتم في الأب عبر مسار الإرسال القائم.
 * الحالة كلها داخلية وتُصفَّر عند كل فتح — لا بقايا من محاولة سابقة.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, Loader2, MessageSquarePlus, Search, XCircle } from 'lucide-react';
import { AR } from '../../../lib/i18n/ar';
import { phoneToJid } from '../../../lib/inbox/newChat';
import { Button, Segmented } from '../../ui';
import { Dialog } from '../../overlay/Dialog';
import { WindowHeader } from '../../overlay/WindowHeader';

export interface NewChatLineOption {
  name: string;
  title: string;
  allowed: boolean;
  reason?: string;
}

export interface NewChatStartPayload {
  /** الرقم بأرقام دولية فقط */
  phone: string;
  contactName?: string;
  instance: string;
  text: string;
  /** P8: المستخدم أكّد الإرسال أثناء الهدوء في هذا الحوار — تجاوز صريح للحارس الخادمي */
  quietConfirmed?: boolean;
}

interface NewChatDialogProps {
  open: boolean;
  onClose: () => void;
  lines: NewChatLineOption[];
  defaultLine?: string;
  isQuietHoursActive: boolean;
  breakerTripped: boolean;
  onStart: (payload: NewChatStartPayload) => Promise<void>;
}

interface ContactHit {
  id: string;
  name: string;
  phone: string;
}

type CheckState = 'idle' | 'checking' | 'exists' | 'missing' | 'failed';

export function NewChatDialog({
  open,
  onClose,
  lines,
  defaultLine,
  isQuietHoursActive,
  breakerTripped,
  onStart,
}: NewChatDialogProps) {
  const [step, setStep] = useState(1);
  const [mode, setMode] = useState<'contact' | 'number'>('contact');
  const [contactQuery, setContactQuery] = useState('');
  const [contacts, setContacts] = useState<ContactHit[]>([]);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [picked, setPicked] = useState<ContactHit | null>(null);
  const [phoneInput, setPhoneInput] = useState('');
  const [line, setLine] = useState('');
  const [check, setCheck] = useState<CheckState>('idle');
  const [message, setMessage] = useState('');
  const [quietConfirmed, setQuietConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // تصفير كامل عند كل فتح (لا حالة معلّقة من محاولة سابقة)
  useEffect(() => {
    if (!open) return;
    setStep(1);
    setMode('contact');
    setContactQuery('');
    setContacts([]);
    setPicked(null);
    setPhoneInput('');
    setLine(defaultLine || lines.find((l) => l.allowed)?.name || '');
    setCheck('idle');
    setMessage('');
    setQuietConfirmed(false);
    setSubmitting(false);
    setError(null);
  }, [open, defaultLine, lines]);

  // بحث جهات الاتصال (خادمي عبر /api/contacts) — أفراد بأرقام حقيقية فقط
  useEffect(() => {
    if (!open || mode !== 'contact') return;
    const query = contactQuery.trim();
    if (query.length < 2) {
      setContacts([]);
      return;
    }
    let alive = true;
    setContactsLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/contacts?q=${encodeURIComponent(query)}&limit=15&offset=0`);
        if (!res.ok) return;
        const data = await res.json();
        if (!alive) return;
        const hits: ContactHit[] = (data.contacts || [])
          .filter((c: any) => c.entity_type === 'individual')
          .map((c: any) => {
            const fromJid =
              typeof c.wa_jid === 'string' && c.wa_jid.endsWith('@s.whatsapp.net')
                ? c.wa_jid.split('@')[0]
                : '';
            const phone = String(c.primary_phone_e164 || fromJid || '').replace(/\D/g, '');
            return phone
              ? { id: c.id, name: c.display_name || c.full_name || phone, phone }
              : null;
          })
          .filter(Boolean)
          .slice(0, 10);
        setContacts(hits);
      } catch {
        /* صامت: البحث مساعد لا حاكم */
      } finally {
        if (alive) setContactsLoading(false);
      }
    }, 300);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [open, mode, contactQuery]);

  const target = useMemo(() => {
    if (mode === 'contact') {
      return picked ? { phone: picked.phone, name: picked.name } : null;
    }
    const parsed = phoneToJid(phoneInput);
    return parsed.ok ? { phone: parsed.digits, name: undefined as string | undefined } : null;
  }, [mode, picked, phoneInput]);

  const phoneError = useMemo(() => {
    if (mode !== 'number' || !phoneInput.trim()) return null;
    const parsed = phoneToJid(phoneInput);
    return parsed.ok ? null : parsed.error;
  }, [mode, phoneInput]);

  const selectedLine = lines.find((l) => l.name === line);

  const runCheck = async () => {
    if (!target || !line) return;
    setCheck('checking');
    setError(null);
    try {
      const res = await fetch(`/api/evolution/instances/${encodeURIComponent(line)}/check-number`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ number: target.phone }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCheck('failed');
        setError(data.error || AR.newChat.checkFailed);
        return;
      }
      setCheck(data.exists ? 'exists' : 'missing');
    } catch {
      setCheck('failed');
      setError(AR.newChat.checkFailed);
    }
  };

  // عند دخول الخطوة ٢ بهدف وخط صالحين: افحص تلقائياً مرة واحدة لكل تركيبة
  const checkKey = target && line ? `${target.phone}|${line}` : '';
  const [autoCheckedKey, setAutoCheckedKey] = useState('');
  useEffect(() => {
    if (step === 2 && checkKey && autoCheckedKey !== checkKey && check === 'idle') {
      setAutoCheckedKey(checkKey);
      void runCheck();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, checkKey]);

  // تغيير الهدف أو الخط يُبطل الفحص السابق
  useEffect(() => {
    setCheck('idle');
    setAutoCheckedKey('');
  }, [checkKey]);

  const canNext1 = !!target && !phoneError;
  const canNext2 = !!selectedLine?.allowed && check === 'exists';
  const canStart =
    canNext2 &&
    message.trim().length > 0 &&
    !breakerTripped &&
    (!isQuietHoursActive || quietConfirmed) &&
    !submitting;

  const submit = async () => {
    if (!target || !selectedLine || !canStart) return;
    setSubmitting(true);
    setError(null);
    try {
      await onStart({
        phone: target.phone,
        contactName: target.name,
        instance: selectedLine.name,
        text: message.trim(),
        quietConfirmed,
      });
      onClose();
    } catch (e: any) {
      setError(e?.message || AR.newChat.startFailed);
    } finally {
      setSubmitting(false);
    }
  };

  const stepChip = (n: number, label: string) => (
    <span
      className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-micro font-bold ${
        step === n
          ? 'bg-[var(--accent)] text-[var(--ds-on-accent)]'
          : step > n
            ? 'bg-[var(--accent)]/15 text-[var(--accent)]'
            : 'bg-[var(--card-elevated)] text-[var(--text-muted)]'
      }`}
    >
      <span>{n}</span>
      <span>{label}</span>
    </span>
  );

  return (
    <Dialog
      open={open}
      onClose={onClose}
      contained
      ariaLabel={AR.newChat.title}
      panelClassName="max-w-lg rounded-3xl p-5"
      title={
        <div className="flex items-center justify-between gap-3">
          <WindowHeader icon={<MessageSquarePlus className="h-5 w-5" />} title={AR.newChat.title} />
          <div className="flex items-center gap-1.5">
            {stepChip(1, AR.newChat.stepContact)}
            {stepChip(2, AR.newChat.stepLine)}
            {stepChip(3, AR.newChat.stepMessage)}
          </div>
        </div>
      }
    >
     <div className="mt-3 flex flex-col">

      {step === 1 && (
        <div className="space-y-3">
          <Segmented
            options={[
              { value: 'contact', label: AR.newChat.savedContact },
              { value: 'number', label: AR.newChat.newNumber },
            ]}
            value={mode}
            onChange={(v) => setMode(v as 'contact' | 'number')}
            block
          />
          {mode === 'contact' ? (
            <>
              <div className="relative">
                <Search className="absolute right-3 top-3 h-4 w-4 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={contactQuery}
                  onChange={(e) => {
                    setContactQuery(e.target.value);
                    setPicked(null);
                  }}
                  placeholder={AR.newChat.searchContactPlaceholder}
                  className="h-11 w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] py-2 pl-3 pr-9 text-list text-[var(--text-main)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]"
                />
              </div>
              <div className="max-h-64 space-y-1 overflow-y-auto">
                {contactsLoading && (
                  <p className="flex items-center gap-2 p-2 text-meta text-[var(--text-muted)]">
                    <Loader2 className="h-4 w-4 animate-spin" /> جارٍ البحث…
                  </p>
                )}
                {!contactsLoading && contactQuery.trim().length >= 2 && contacts.length === 0 && (
                  <p className="p-2 text-meta text-[var(--text-muted)]">{AR.newChat.noContacts}</p>
                )}
                {contacts.map((c) => (
                  <Button
                    key={c.id}
                    variant="ghost"
                    onClick={() => setPicked(c)}
                    aria-pressed={picked?.id === c.id}
                    className={`h-auto w-full justify-start px-3 py-2 text-right ${
                      picked?.id === c.id ? 'bg-[var(--accent)]/10 ring-1 ring-[var(--accent)]' : ''
                    }`}
                  >
                    <span className="flex w-full items-center justify-between gap-2">
                      <span className="min-w-0">
                        <span className="block truncate text-list font-semibold text-[var(--text-main)]">{c.name}</span>
                        <span className="block text-meta text-[var(--text-muted)]">
                          <bdi dir="ltr">+{c.phone}</bdi>
                        </span>
                      </span>
                      {picked?.id === c.id && <CheckCircle2 className="h-[18px] w-[18px] shrink-0 text-[var(--accent)]" />}
                    </span>
                  </Button>
                ))}
              </div>
            </>
          ) : (
            <div>
              <label className="mb-1 block text-meta font-semibold text-[var(--text-main)]">
                {AR.newChat.phoneLabel}
              </label>
              <input
                type="tel"
                dir="ltr"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder={AR.newChat.phonePlaceholder}
                className="h-11 w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-3 text-left text-list text-[var(--text-main)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]"
              />
              {phoneError ? (
                <p className="mt-1 text-meta font-semibold text-[var(--bad)]">{phoneError}</p>
              ) : (
                <p className="mt-1 text-meta text-[var(--text-muted)]">{AR.newChat.phoneHint}</p>
              )}
            </div>
          )}
        </div>
      )}

      {step === 2 && (
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-meta font-semibold text-[var(--text-main)]">
              {AR.newChat.lineLabel}
            </label>
            <div className="space-y-1">
              {lines.map((l) => (
                <Button
                  key={l.name}
                  variant="ghost"
                  disabled={!l.allowed}
                  onClick={() => setLine(l.name)}
                  aria-pressed={line === l.name}
                  className={`h-auto w-full justify-start px-3 py-2 text-right ${
                    line === l.name ? 'bg-[var(--accent)]/10 ring-1 ring-[var(--accent)]' : ''
                  } ${!l.allowed ? 'opacity-50' : ''}`}
                >
                  <span className="flex w-full items-center justify-between gap-2">
                    <span className="text-list font-semibold text-[var(--text-main)]">{l.title}</span>
                    {!l.allowed && (
                      <span className="text-micro text-[var(--bad)]">{l.reason || AR.newChat.lineNotAllowed}</span>
                    )}
                  </span>
                </Button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] p-3">
            <p className="mb-2 text-meta text-[var(--text-muted)]">
              الرقم: <bdi dir="ltr" className="font-bold text-[var(--text-main)]">+{target?.phone}</bdi>
              {target?.name ? ` — ${target.name}` : ''}
            </p>
            {check === 'checking' && (
              <p className="flex items-center gap-2 text-meta font-semibold text-[var(--text-main)]">
                <Loader2 className="h-4 w-4 animate-spin" /> {AR.newChat.checking}
              </p>
            )}
            {check === 'exists' && (
              <p className="flex items-center gap-2 text-meta font-bold text-[var(--ok)]">
                <CheckCircle2 className="h-[18px] w-[18px]" /> {AR.newChat.numberExists}
              </p>
            )}
            {check === 'missing' && (
              <p className="flex items-center gap-2 text-meta font-bold text-[var(--bad)]">
                <XCircle className="h-[18px] w-[18px]" /> {AR.newChat.numberMissing}
              </p>
            )}
            {check === 'failed' && (
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-2 text-meta font-bold text-[var(--bad)]">
                  <XCircle className="h-[18px] w-[18px]" /> {error || AR.newChat.checkFailed}
                </p>
                <Button variant="secondary" size="sm" onClick={runCheck} className="shrink-0">
                  {AR.newChat.recheck}
                </Button>
              </div>
            )}
            {check === 'idle' && (
              <Button variant="secondary" size="sm" onClick={runCheck} disabled={!selectedLine?.allowed}>
                {AR.newChat.checkNumber}
              </Button>
            )}
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-3">
          <div className="flex items-start gap-2 rounded-2xl border border-[color-mix(in_srgb,var(--warn)_40%,transparent)] bg-[color-mix(in_srgb,var(--warn)_10%,transparent)] p-3">
            <AlertTriangle className="mt-0.5 h-[18px] w-[18px] shrink-0 text-[var(--warn)]" />
            <p className="text-meta leading-relaxed text-[var(--text-main)]">{AR.newChat.coldWarning}</p>
          </div>
          <p className="text-meta text-[var(--text-muted)]">{AR.newChat.existingNote}</p>
          <div>
            <label className="mb-1 block text-meta font-semibold text-[var(--text-main)]">
              {AR.newChat.messageLabel}
            </label>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={AR.newChat.messagePlaceholder}
              rows={4}
              className="w-full resize-none rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-3 py-2 text-list text-[var(--text-main)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]"
            />
          </div>
          {breakerTripped && (
            <p className="flex items-start gap-2 rounded-2xl border border-[var(--bad)]/40 bg-[var(--bad)]/10 p-3 text-meta font-semibold text-[var(--bad)]">
              <AlertTriangle className="mt-0.5 h-[18px] w-[18px] shrink-0" /> {AR.newChat.breakerBlocked}
            </p>
          )}
          {isQuietHoursActive && !breakerTripped && (
            <div className="rounded-2xl border border-[color-mix(in_srgb,var(--warn)_40%,transparent)] bg-[color-mix(in_srgb,var(--warn)_10%,transparent)] p-3">
              <p className="mb-2 flex items-start gap-2 text-meta font-semibold text-[var(--text-main)]">
                <AlertTriangle className="mt-0.5 h-[18px] w-[18px] shrink-0 text-[var(--warn)]" />
                {AR.newChat.quietWarning}
              </p>
              <Button
                variant={quietConfirmed ? 'primary' : 'secondary'}
                size="sm"
                aria-pressed={quietConfirmed}
                onClick={() => setQuietConfirmed((v) => !v)}
              >
                {AR.newChat.quietConfirm}
              </Button>
            </div>
          )}
          {error && <p className="text-meta font-bold text-[var(--bad)]">{error}</p>}
        </div>
      )}

      {/* تنقّل الخطوات */}
      <div className="mt-4 flex items-center gap-2">
        {step > 1 && (
          <Button
            variant="secondary"
            onClick={() => setStep(step - 1)}
            className="h-10 px-3 text-meta font-bold"
          >
            <ArrowRight className="h-4 w-4" />
            {AR.newChat.back}
          </Button>
        )}
        <span className="flex-1" />
        {step < 3 ? (
          <Button
            variant="primary"
            disabled={step === 1 ? !canNext1 : !canNext2}
            onClick={() => setStep(step + 1)}
            className="h-10 px-4 text-meta font-bold"
          >
            {AR.newChat.next}
            <ArrowLeft className="h-4 w-4" />
          </Button>
        ) : (
          <Button
            variant="primary"
            disabled={!canStart}
            onClick={submit}
            className="h-10 px-4 text-meta font-bold"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> {AR.newChat.starting}
              </>
            ) : (
              AR.newChat.start
            )}
          </Button>
        )}
      </div>
     </div>
    </Dialog>
  );
}
