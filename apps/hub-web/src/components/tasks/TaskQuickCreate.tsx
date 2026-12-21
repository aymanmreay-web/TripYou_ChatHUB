'use client';

import React, { useState } from 'react';
import { Plus, Loader2 } from 'lucide-react';
import { tasksApi } from '../../lib/tasks/tasksApi';
import { parseSmartDue, stripDueWords } from '../../lib/tasks/dates';
import { toast } from '../common/Toaster';

/**
 * إنشاء سريع بسطر واحد: «متابعة حجز العميل غداً 10:30»
 * يفهم الموعد الذكي (اليوم/غداً/بعد غد/تاريخ) بمنطقة المستخدم، ويمكن ربطه بمحادثة/جهة اتصال.
 * قابل للتضمين في لوحة معلومات المحادثة و«مساحتي» دون اعتماد على صفحة المهام.
 */
export function TaskQuickCreate({
  conversationId = null,
  contactId = null,
  timeZone,
  onCreated,
}: {
  conversationId?: string | null;
  contactId?: string | null;
  /** منطقة المستخدم؛ الافتراضي منطقة المتصفح */
  timeZone?: string;
  onCreated?: () => void;
}) {
  const tz = timeZone || (typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'UTC');
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async (raw: string) => {
    const due = parseSmartDue(raw, tz);
    const title = stripDueWords(raw) || raw.trim();
    if (!title) {
      setError('اكتب عنوان المهمة أولاً');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await tasksApi.create({
        title,
        due_at: due,
        conversation_id: conversationId,
        contact_id: contactId,
      });
      setText('');
      toast({ title: 'أُنشئت المهمة', kind: 'success' });
      onCreated?.();
    } catch (e: any) {
      setError(e?.message || 'تعذر إنشاء المهمة');
    } finally {
      setSaving(false);
    }
  };

  return (
    // كتلة واحدة مركّبة داخل بطاقتها: الإدخال والرقاقات معاً، بعرض
    // محكوم بالكامل (min-w-0 على الحقول المرنة) فلا يتجاوز شيء حدّ
    // البطاقة على عرض الهاتف.
    <div className="w-full min-w-0 rounded-xl border p-2" style={{ borderColor: 'var(--card-border)', backgroundColor: 'var(--card-bg)' }}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          create(text);
        }}
        className="flex w-full min-w-0 items-center gap-2"
      >
        <label htmlFor="quick-task" className="sr-only">إنشاء مهمة سريعة</label>
        <input
          id="quick-task"
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="min-h-[44px] w-full min-w-0 flex-1 rounded-lg border px-3 text-sm"
          style={{ backgroundColor: 'var(--card-bg)', borderColor: 'var(--card-border)', color: 'var(--text-main)' }}
          placeholder="مهمة جديدة… مثال: متابعة الحجز غداً"
        />
        <button
          type="submit"
          disabled={saving || !text.trim()}
          aria-label="إضافة المهمة"
          className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg disabled:opacity-50"
          style={{ backgroundColor: 'var(--accent)', color: 'var(--bubble-user-text)' }}
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />}
        </button>
      </form>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {['اليوم', 'غداً'].map((label) => (
          <button
            key={label}
            type="button"
            disabled={!text.trim() || saving}
            onClick={() => create(`${text} ${label}`)}
            className="min-h-[32px] rounded-full border px-3 text-[11px] disabled:opacity-50"
            style={{ borderColor: 'var(--card-border)', color: 'var(--text-muted)' }}
          >
            موعدها {label}
          </button>
        ))}
      </div>
      {error && (
        <p className="mt-1 text-xs" style={{ color: 'var(--bad)' }} role="alert">{error}</p>
      )}
    </div>
  );
}
