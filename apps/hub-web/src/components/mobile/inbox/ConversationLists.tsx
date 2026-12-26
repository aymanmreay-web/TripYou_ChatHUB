/* نسخة شجرة الجوال المستقلة (المرحلة صفر): مطابقة سلوكياً لنسخة اللابتوب عند الفصل، وتتباعد لاحقاً بقياسات التخيلية. لا تستورد من شجرة اللابتوب. */
'use client';

/**
 * القوائم المخصصة (بند 5 — مطابقة واتساب): قوائم مسماة يجمع فيها
 * المدير/الموظفون محادثات بهوية المحادثة (chat_jid) ويُصفّى بها
 * الصندوق. تعيش بجانب الصناديق والوسوم ولا تمسّ الوسوم أبداً.
 * هذا الملف: خطاف الحالة + زر القائمة في صف الأدوات + حوار العضوية.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ListFilter, Pencil, Plus, Trash2, X } from 'lucide-react';
import { Button, IconButton } from '../../ui';
import { Menu } from '../../overlay/Menu';
import { Dialog } from '../../overlay/Dialog';
import { WindowHeader } from '../../overlay/WindowHeader';
import { useOverlay } from '../../overlay/OverlayProvider';
import { notify } from '../../overlay/notify';

export interface ConvList {
  id: string;
  name: string;
  created_by: string | null;
  item_count: number;
  can_manage: boolean;
  items: string[];
}

async function listsFetch(init?: RequestInit): Promise<any> {
  const res = await fetch('/api/conversation-lists', {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error || 'تعذّر تنفيذ العملية على القوائم');
  return json;
}

export function useConversationLists() {
  const [lists, setLists] = useState<ConvList[]>([]);
  const loadedRef = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const json = await listsFetch();
      setLists(Array.isArray(json?.lists) ? json.lists : []);
      loadedRef.current = true;
    } catch {
      /* القوائم ميزة إضافية — فشل جلبها لا يكسر الصندوق */
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const createList = useCallback(async (name: string): Promise<ConvList | null> => {
    const json = await listsFetch({
      method: 'POST',
      body: JSON.stringify({ action: 'create', name }),
    });
    await refresh();
    return json?.list ?? null;
  }, [refresh]);

  const renameList = useCallback(async (id: string, name: string) => {
    await listsFetch({ method: 'PATCH', body: JSON.stringify({ id, name }) });
    await refresh();
  }, [refresh]);

  const deleteList = useCallback(async (id: string) => {
    await listsFetch({ method: 'DELETE', body: JSON.stringify({ id }) });
    await refresh();
  }, [refresh]);

  const setMembership = useCallback(
    async (listId: string, chatJids: string[], add: boolean) => {
      await listsFetch({
        method: 'POST',
        body: JSON.stringify({
          action: add ? 'add_items' : 'remove_items',
          list_id: listId,
          chat_jids: chatJids,
        }),
      });
      await refresh();
    },
    [refresh]
  );

  return { lists, refresh, createList, renameList, deleteList, setMembership };
}

/* ─── زر القوائم في صف أدوات القائمة: تصفية + إدارة ─── */

export function ListsMenuButton({
  lists,
  activeListId,
  onSelect,
  onCreate,
  onRename,
  onDelete,
}: {
  lists: ConvList[];
  activeListId: string | null;
  onSelect: (id: string | null) => void;
  onCreate: (name: string) => Promise<ConvList | null>;
  onRename: (id: string, name: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const { ask } = useOverlay();
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const [nameDialog, setNameDialog] = useState<{ mode: 'create' } | { mode: 'rename'; id: string } | null>(null);
  const [nameValue, setNameValue] = useState('');
  const [busy, setBusy] = useState(false);

  const submitName = async () => {
    const name = nameValue.trim();
    if (!name || busy) return;
    setBusy(true);
    try {
      if (nameDialog?.mode === 'create') {
        const created = await onCreate(name);
        if (created) onSelect(created.id);
      } else if (nameDialog?.mode === 'rename') {
        await onRename(nameDialog.id, name);
      }
      setNameDialog(null);
      setNameValue('');
    } catch (e: any) {
      notify({ title: e?.message || 'تعذّر حفظ القائمة', kind: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const menuBtn =
    'w-full h-auto justify-start gap-2 px-3 py-2 text-right text-xs font-semibold text-[var(--text-muted)] hover:bg-[var(--card-elevated)] hover:text-[var(--text-main)]';

  return (
    <>
      <IconButton
        ref={btnRef}
        onClick={() => setOpen((v) => !v)}
        aria-label="القوائم المخصصة"
        title="القوائم المخصصة — تصفية وإدارة"
        className={`h-8 w-8 rounded-xl border transition-all ${
          activeListId
            ? 'border-[var(--border-glow)] bg-[var(--accent-soft)] text-[var(--primary)]'
            : 'border-[var(--border-subtle)] bg-[var(--card-elevated)] text-[var(--text-muted)] hover:text-[var(--text-main)]'
        }`}
        icon={<ListFilter className="h-4 w-4" />}
      />
      <Menu open={open} onClose={() => setOpen(false)} ariaLabel="القوائم المخصصة" anchored="bottom" anchorRef={btnRef} className="w-64">
        <p className="px-3 pb-1 pt-2 text-[11px] font-bold text-[var(--text-muted)]">التصفية بقائمة</p>
        <Button
          variant="ghost"
          className={menuBtn}
          onClick={() => { setOpen(false); onSelect(null); }}
        >
          <span className="flex-1">كل المحادثات</span>
          {!activeListId && <Check className="h-4 w-4 text-[var(--accent)]" />}
        </Button>
        {lists.map((l) => (
          <div key={l.id} className="group flex items-center">
            <Button
              variant="ghost"
              className={`${menuBtn} flex-1`}
              onClick={() => { setOpen(false); onSelect(l.id); }}
            >
              <span className="flex-1 truncate">{l.name}</span>
              <span className="text-[10px] text-[var(--text-muted)]">{l.item_count}</span>
              {activeListId === l.id && <Check className="h-4 w-4 text-[var(--accent)]" />}
            </Button>
            {l.can_manage && (
              <>
                <IconButton
                  aria-label={`إعادة تسمية ${l.name}`}
                  className="h-8 w-8 shrink-0 text-[var(--text-muted)] hover:text-[var(--text-main)]"
                  icon={<Pencil className="h-3.5 w-3.5" />}
                  onClick={() => {
                    setOpen(false);
                    setNameValue(l.name);
                    setNameDialog({ mode: 'rename', id: l.id });
                  }}
                />
                <IconButton
                  aria-label={`حذف قائمة ${l.name}`}
                  className="h-8 w-8 shrink-0 text-[var(--text-muted)] hover:text-rose-300"
                  icon={<Trash2 className="h-3.5 w-3.5" />}
                  onClick={async () => {
                    setOpen(false);
                    const res = await ask({
                      title: `حذف قائمة «${l.name}»؟`,
                      body: 'تُحذف القائمة وعضوياتها فقط — المحادثات نفسها لا تتأثر.',
                      confirmLabel: 'حذف القائمة',
                      danger: true,
                    });
                    if (!res.confirmed) return;
                    try {
                      await onDelete(l.id);
                      if (activeListId === l.id) onSelect(null);
                      notify({ title: 'حُذفت القائمة', kind: 'success' });
                    } catch (e: any) {
                      notify({ title: e?.message || 'تعذّر حذف القائمة', kind: 'error' });
                    }
                  }}
                />
              </>
            )}
          </div>
        ))}
        <div className="my-1 border-t border-[var(--border-subtle)]" />
        <Button
          variant="ghost"
          className={menuBtn}
          onClick={() => {
            setOpen(false);
            setNameValue('');
            setNameDialog({ mode: 'create' });
          }}
        >
          <Plus className="h-4 w-4" />
          <span className="flex-1">قائمة جديدة</span>
        </Button>
      </Menu>

      <Dialog
        open={!!nameDialog}
        onClose={() => setNameDialog(null)}
        ariaLabel={nameDialog?.mode === 'rename' ? 'إعادة تسمية القائمة' : 'قائمة جديدة'}
        panelClassName="max-w-sm rounded-3xl p-0 overflow-hidden"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3"><h3 className="text-sm font-bold text-[var(--text-main)]">{nameDialog?.mode === 'rename' ? 'إعادة تسمية القائمة' : 'قائمة جديدة'}</h3><button type="button" aria-label="إغلاق" onClick={() => setNameDialog(null)} className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] hover:text-[var(--text-main)]"><X className="h-4 w-4" /></button></div>
        <div className="space-y-3 p-4">
          <input
            value={nameValue}
            onChange={(e) => setNameValue(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') void submitName(); }}
            placeholder="اسم القائمة — مثال: حجوزات مؤكدة"
            autoFocus
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-surface)] px-3 py-2.5 text-sm text-[var(--text-main)] outline-none focus:border-[var(--border-glow)]"
          />
          <Button variant="primary" className="w-full" disabled={!nameValue.trim() || busy} onClick={() => void submitName()}>
            {busy ? 'جارٍ الحفظ…' : 'حفظ'}
          </Button>
        </div>
      </Dialog>
    </>
  );
}

/* ─── حوار عضوية محادثة في القوائم (من قائمة الصف) ─── */

export function ListMembershipDialog({
  open,
  onClose,
  convTitle,
  lists,
  onToggle,
  onCreate,
}: {
  open: boolean;
  onClose: () => void;
  convTitle: string;
  lists: ConvList[];
  onToggle: (listId: string, add: boolean) => Promise<void>;
  onCreate: (name: string) => Promise<ConvList | null>;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [newName, setNewName] = useState('');

  return (
    <Dialog open={open} onClose={onClose} ariaLabel="قوائم المحادثة" panelClassName="max-w-sm rounded-3xl p-0 overflow-hidden">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3"><h3 className="text-sm font-bold text-[var(--text-main)]">{`قوائم «${convTitle}»`}</h3><button type="button" aria-label="إغلاق" onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] hover:text-[var(--text-main)]"><X className="h-4 w-4" /></button></div>
      <div className="max-h-[50vh] space-y-1 overflow-y-auto p-3">
        {lists.length === 0 && (
          <p className="px-1 py-2 text-xs text-[var(--text-muted)]">لا قوائم بعد — أنشئ أول قائمة بالأسفل.</p>
        )}
        {lists.map((l) => (
          <MembershipRow key={l.id} list={l} busy={busyId === l.id} onToggle={async (add) => {
            setBusyId(l.id);
            try { await onToggle(l.id, add); } finally { setBusyId(null); }
          }} />
        ))}
      </div>
      <div className="flex items-center gap-2 border-t border-[var(--border-subtle)] p-3">
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="اسم قائمة جديدة"
          className="min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--card-surface)] px-3 py-2 text-sm text-[var(--text-main)] outline-none focus:border-[var(--border-glow)]"
        />
        <Button
          variant="primary"
          disabled={!newName.trim()}
          onClick={async () => {
            const created = await onCreate(newName.trim());
            if (created) {
              setNewName('');
              await onToggle(created.id, true);
            }
          }}
        >
          إنشاء وإضافة
        </Button>
      </div>
    </Dialog>
  );
}

function MembershipRow({
  list,
  busy,
  onToggle,
}: {
  list: ConvList & { member?: boolean };
  busy: boolean;
  onToggle: (add: boolean) => Promise<void>;
}) {
  const member = !!list.member;
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => void onToggle(!member)}
      className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-right text-sm text-[var(--text-main)] transition-colors hover:bg-[var(--card-elevated)] disabled:opacity-60"
    >
      <span
        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
          member ? 'border-[var(--accent)] bg-[var(--accent)] text-white' : 'border-[var(--border-subtle)]'
        }`}
      >
        {member && <Check className="h-3.5 w-3.5" />}
      </span>
      <span className="flex-1 truncate">{list.name}</span>
      <span className="text-[11px] text-[var(--text-muted)]">{list.item_count} محادثة</span>
    </button>
  );
}
