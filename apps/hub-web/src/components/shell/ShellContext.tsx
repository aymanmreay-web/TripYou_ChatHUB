'use client';

/**
 * سياق هيكل المظلة (الهيكلية 1.3): المنظور (مدير/مشرف/موظف) وحارس
 * التغييرات غير المحفوظة ولوحة الأوامر — طبقة واحدة تركّبها AppShell
 * داخل OverlayProvider (لأن الحارس يسأل بـask() الموحّد).
 *
 * كشف المشرف: الدور sales_lead أو إشراف فعلي على صندوق
 * (supervisor_id في GET /api/inboxes) أو صلاحية inbox.approve_access.
 * فشل الجلب لا يرفع المنظور أبداً (يبقى على الدور وحده).
 *
 * الحارس: النماذج تسجّل نفسها (isDirty/save/discard بلقطة أولية)،
 * وأي تنقّل عبر guardNavigate (تبويب/قسم/عودة/فرع/لوحة أوامر) يمرّ
 * بسؤال «حفظ / تجاهل التغييرات / البقاء» قبل المغادرة.
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useRouter } from 'next/navigation';
import { useApp } from '../../context/AppContext';
import { useOverlay } from '../overlay/OverlayProvider';
import {
  resolvePerspective,
  resolveGuardedLeave,
  umbrellaName,
  visibleSectionKeys,
  type GuardChoice,
  type Perspective,
} from '../../lib/navigation/shell';
import { fetchInboxesAdmin } from '../settings/inboxes/inboxAdminShared';

export interface GuardedForm {
  id: string;
  isDirty: () => boolean;
  /** true عند نجاح الحفظ — الفشل يُبقي المستخدم مكانه. */
  save: () => Promise<boolean>;
  /** استرجاع اللقطة الأولية كاملة (incl. اختيارات الوسوم/الرضا). */
  discard: () => void;
}

interface ShellContextValue {
  perspective: Perspective;
  umbrella: string;
  /** مفاتيح أقسام المظلة الظاهرة لهذا المنظور. */
  sectionKeys: string[];
  registerForm: (form: GuardedForm) => () => void;
  /** تنقّل محروس: يسأل عند وجود تغييرات غير محفوظة قبل المغادرة. */
  guardNavigate: (href: string) => Promise<void>;
  /** فحص المغادرة وحده (تبديل فرع/تبويب داخلي بلا تغيير مسار). */
  guardLeave: () => Promise<boolean>;
  paletteOpen: boolean;
  setPaletteOpen: (open: boolean) => void;
}

const ShellContext = createContext<ShellContextValue | null>(null);

export function ShellProvider({ children }: { children: React.ReactNode }) {
  const { user, accessibleModules } = useApp();
  const { ask } = useOverlay();
  const router = useRouter();
  const [supervisesInbox, setSupervisesInbox] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const formsRef = useRef(new Map<string, GuardedForm>());

  const role = user?.role || '';
  const userId = user?.id || '';

  // كشف الإشراف الفعلي مرة عند معرفة المستخدم (لغير المديرين فقط —
  // منظورهم محسوم بالدور ولا حاجة لطلب إضافي).
  useEffect(() => {
    if (!userId || role === 'super_admin' || role === 'admin') return;
    let cancelled = false;
    fetchInboxesAdmin()
      .then((inboxes) => {
        if (!cancelled) {
          setSupervisesInbox(inboxes.some((ib) => ib.supervisor_id === userId));
        }
      })
      .catch(() => { /* يبقى المنظور على الدور وحده */ });
    return () => { cancelled = true; };
  }, [userId, role]);

  const perspective = useMemo(
    () =>
      resolvePerspective({
        role,
        supervisesInbox,
        permissions: user?.permissions || [],
      }),
    [role, supervisesInbox, user?.permissions],
  );

  const sectionKeys = useMemo(
    () => visibleSectionKeys(perspective, accessibleModules.map((m) => m.key)),
    [perspective, accessibleModules],
  );

  const registerForm = useCallback((form: GuardedForm) => {
    formsRef.current.set(form.id, form);
    return () => {
      if (formsRef.current.get(form.id) === form) formsRef.current.delete(form.id);
    };
  }, []);

  const guardLeave = useCallback(async (): Promise<boolean> => {
    const dirtyForms = Array.from(formsRef.current.values()).filter((f) => {
      try { return f.isDirty(); } catch { return false; }
    });
    if (dirtyForms.length === 0) return true;
    return resolveGuardedLeave({
      dirty: true,
      askChoice: async (): Promise<GuardChoice> => {
        const res = await ask({
          title: 'تغييرات غير محفوظة',
          body: 'لديك تعديلات لم تُحفظ بعد. احفظها قبل المغادرة، أو تجاهلها واسترجع القيم الأصلية، أو ابقَ هنا.',
          confirmLabel: 'حفظ',
          extraLabel: 'تجاهل التغييرات',
          cancelLabel: 'البقاء',
        });
        if (res.confirmed) return 'save';
        return res.reason === 'extra' ? 'discard' : 'stay';
      },
      save: async () => {
        for (const f of dirtyForms) {
          if (!(await f.save())) return false;
        }
        return true;
      },
      discard: () => dirtyForms.forEach((f) => f.discard()),
    });
  }, [ask]);

  const guardNavigate = useCallback(
    async (href: string) => {
      if (await guardLeave()) router.push(href);
    },
    [guardLeave, router],
  );

  // تحذير إغلاق/تحديث التبويب مع تغييرات غير محفوظة (رسالة المتصفح
  // الأصلية هنا وحدها — لا بديل لها عند إغلاق النافذة).
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const dirty = Array.from(formsRef.current.values()).some((f) => {
        try { return f.isDirty(); } catch { return false; }
      });
      if (dirty) e.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  // لوحة الأوامر: Ctrl+K / Cmd+K من أي مكان في المنصة.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const value = useMemo<ShellContextValue>(
    () => ({
      perspective,
      umbrella: umbrellaName(perspective),
      sectionKeys,
      registerForm,
      guardNavigate,
      guardLeave,
      paletteOpen,
      setPaletteOpen,
    }),
    [perspective, sectionKeys, registerForm, guardNavigate, guardLeave, paletteOpen],
  );

  return <ShellContext.Provider value={value}>{children}</ShellContext.Provider>;
}

export function useShell(): ShellContextValue {
  const ctx = useContext(ShellContext);
  if (!ctx) throw new Error('useShell must be used within a ShellProvider');
  return ctx;
}

/**
 * تسجيل نموذج في الحارس طوال عمره — تُستدعى من النماذج المستضافة في
 * الهيكل مع لقطتها الأولية ودالتي الحفظ والاسترجاع.
 */
export function useGuardedForm(form: GuardedForm): void {
  const { registerForm } = useShell();
  const ref = useRef(form);
  ref.current = form;
  useEffect(
    () =>
      registerForm({
        id: form.id,
        isDirty: () => ref.current.isDirty(),
        save: () => ref.current.save(),
        discard: () => ref.current.discard(),
      }),
    [registerForm, form.id],
  );
}

/** مؤشر هادئ «تغييرات غير محفوظة» بجانب زر الحفظ (اللوحة). */
export function DirtyIndicator({ dirty }: { dirty: boolean }) {
  if (!dirty) return null;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)]" role="status">
      <span className="h-1.5 w-1.5 rounded-full bg-[var(--warn,#f59e0b)]" aria-hidden />
      تغييرات غير محفوظة
    </span>
  );
}
