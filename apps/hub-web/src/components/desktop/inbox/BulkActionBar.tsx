'use client';

/**
 * WP9 (G27): شريط وضع التحديد الجماعي — يحل محل كتلة البحث/التبويبات في
 * عمود القائمة أثناء التحديد (نمط واتساب): عدّاد التحديد + تحديد الكل
 * الظاهر + إلغاء، وصف إجراءات: تثبيت، أرشفة، كتم بمدة، مقروء/غير مقروء،
 * إسناد، حالة، وسم، مهمة من المحادثة — والقفل الجماعي والنقل إلى السلة
 * للمدير الأعلى فقط (لا يُرسما لغيره أصلاً؛ والسلة تفرضه خادمياً أيضاً).
 * التنفيذ الفعلي في الأب عبر lib/inbox/bulkActions؛ هذا المكوّن عرضي
 * ويحمل حالات قوائمه الداخلية فقط (مسودة الوسوم تُبنى هنا وتُسلَّم عند
 * الحفظ، وإغلاق النافذة يعيد فتحها نظيفة — قاعدة TAGS-V3).
 */
import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  BellOff,
  Check,
  Eraser,
  ListTodo,
  Lock,
  Mail,
  MailOpen,
  Pin,
  PinOff,
  Star,
  Tag,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { AR } from '../../../lib/i18n/ar';
import type { MuteDuration } from '../../../lib/inbox/personalLists';
import { TagPicker } from '../../tags/TagPicker';
import type { CategorizedTag, TagCategoryDef } from '../../../lib/tags/grouping';
import { Button, Segmented } from '../../ui';
import { useWheelScrollX } from '../../../lib/pwa/useWheelScrollX';
import { Dialog } from '../../overlay/Dialog';
import { WindowHeader } from '../../overlay/WindowHeader';

export interface BulkStatusOption {
  key: string;
  label: string;
}

export interface BulkStaffOption {
  id: string;
  name: string;
}

interface BulkActionBarProps {
  count: number;
  busy: boolean;
  isManager: boolean;
  isSuperAdmin: boolean;
  /** صلاحية حذف المحادثات (inbox.delete) — تحكم زر السلة وحده؛ القفل يبقى للمدير الأعلى */
  canTrash?: boolean;
  /** كل المحدد مثبّت؟ عندها زر التثبيت يصير «إلغاء التثبيت» */
  allPinned: boolean;
  /** كل المحدد مؤرشف؟ عندها زر الأرشفة يصير «إخراج من الأرشيف» */
  allArchived: boolean;
  statusOptions: BulkStatusOption[];
  staffOptions: BulkStaffOption[];
  tags: CategorizedTag[];
  tagCategories: TagCategoryDef[];
  onExit: () => void;
  onSelectAllVisible: () => void;
  onClear: () => void;
  onPinToggle: () => void;
  onArchiveToggle: () => void;
  onMute: (d: MuteDuration) => void;
  onUnmute: () => void;
  onMarkRead: () => void;
  onMarkUnread: () => void;
  onAssign: (staffId: string | null) => void;
  onStatus: (key: string) => void;
  onTags: (tagIds: string[], mode: 'add' | 'remove') => void;
  onTask: (title: string) => void;
  onLock: () => void;
  onTrash: () => void;
  /** بند 7: إضافة جماعية للمفضلة بهوية الجهة — اختياري */
  onFavorite?: () => void;
  /** بند 7: مسح جماعي لمحتوى المحادثات — يظهر مع canTrash فقط
   *  (نفس صلاحية inbox.delete كالمسح الفردي) وبحضور هذا المعالج */
  onClearChats?: () => void;
}

type MenuKind = 'mute' | 'assign' | 'status' | null;

export function BulkActionBar(props: BulkActionBarProps) {
  const {
    count, busy, isManager, isSuperAdmin, canTrash, allPinned, allArchived,
    statusOptions, staffOptions, tags, tagCategories,
    onExit, onSelectAllVisible, onClear,
    onPinToggle, onArchiveToggle, onMute, onUnmute, onMarkRead, onMarkUnread,
    onAssign, onStatus, onTags, onTask, onLock, onTrash, onFavorite, onClearChats,
  } = props;
  // WP12 (ب-8): تمرير صف الإجراءات بعجلة الفأرة
  const actionRowRef = useWheelScrollX<HTMLDivElement>();
  const [menu, setMenu] = useState<MenuKind>(null);
  const [tagOpen, setTagOpen] = useState(false);
  const [tagMode, setTagMode] = useState<'add' | 'remove'>('add');
  const [tagDraft, setTagDraft] = useState<string[]>([]);
  const [taskOpen, setTaskOpen] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');

  const act = (fn: () => void) => () => {
    setMenu(null);
    fn();
  };

  const menuPanel = (children: React.ReactNode) => (
    <div className="absolute left-0 top-full z-30 mt-1.5 max-h-[min(18rem,calc(100dvh-var(--bottom-inset)-180px))] w-60 overflow-y-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-1.5 shadow-2xl">
      {children}
    </div>
  );

  const menuItem = (label: string, fn: () => void, hint?: string) => (
    <Button
      key={label}
      variant="ghost"
      disabled={busy}
      onClick={act(fn)}
      className="h-auto w-full justify-start px-2.5 py-2 text-right text-meta font-medium text-[var(--text-main)]"
    >
      <span className="flex w-full items-center justify-between gap-2">
        <span>{label}</span>
        {hint && <span className="text-micro text-[var(--text-muted)]">{hint}</span>}
      </span>
    </Button>
  );

  const actionBtn = (
    icon: React.ReactNode,
    label: string,
    fn: () => void,
    opts?: { active?: boolean; danger?: boolean }
  ) => (
    <button
      type="button"
      disabled={busy}
      onClick={fn}
      aria-pressed={opts?.active}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11.5px] font-semibold leading-none transition-colors disabled:opacity-45 whitespace-nowrap ${
        opts?.danger
          ? 'border-[color-mix(in_srgb,var(--bad)_35%,transparent)] bg-[color-mix(in_srgb,var(--bad)_10%,var(--card-bg))] text-[var(--bad)] hover:bg-[color-mix(in_srgb,var(--bad)_18%,var(--card-bg))]'
          : opts?.active
            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
            : 'border-[var(--border-subtle)] bg-[var(--card-bg)] text-[var(--text-main)] hover:border-[var(--accent)]/50 hover:bg-[var(--accent-soft)]/50'
      }`}
    >
      <span className="shrink-0">{icon}</span>
      <span>{label}</span>
    </button>
  );

  const tagDraftTags = useMemo(
    () => tags.filter((t) => tagDraft.includes(t.id)),
    [tags, tagDraft]
  );

  return (
    <div dir="rtl" className="relative border-b border-[var(--border-subtle)] bg-[var(--card-elevated)] px-3 py-2.5">
      {/* صف العدّاد والتحكم بالتحديد — نظيف وعصري */}
      <div className="mb-2 flex items-center gap-2">
        <button
          type="button"
          onClick={onExit}
          aria-label={AR.select.exit}
          title={AR.select.exit}
          className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-[var(--border-subtle)] bg-[var(--card-bg)] text-[var(--text-muted)] transition-colors hover:border-[var(--bad)] hover:text-[var(--bad)]"
        >
          <X className="h-4 w-4" />
        </button>
        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-2.5 py-0.5 text-[11.5px] font-bold text-[var(--ds-on-accent)]">
          <bdi dir="ltr">{count}</bdi>
          <span>محددة</span>
        </span>
        <span className="flex-1" />
        <button
          type="button"
          disabled={busy}
          onClick={onSelectAllVisible}
          className="rounded-lg px-2 py-1 text-[11.5px] font-bold text-[var(--accent)] transition-colors hover:bg-[var(--accent-soft)] disabled:opacity-45"
        >
          {AR.select.selectAllVisible}
        </button>
        <button
          type="button"
          disabled={busy || count === 0}
          onClick={onClear}
          className="rounded-lg px-2 py-1 text-[11.5px] font-semibold text-[var(--text-muted)] transition-colors hover:bg-[var(--card-bg)] disabled:opacity-40"
        >
          {AR.select.clear}
        </button>
      </div>

      {/* صف الإجراءات — أزرار كبسولة أنيقة ملتفة بسلاسة بلا ازدحام */}
      <div ref={actionRowRef} className="flex flex-wrap items-center gap-1.5" dir="rtl">
        {actionBtn(
          allPinned ? <PinOff className="h-[18px] w-[18px]" /> : <Pin className="h-[18px] w-[18px]" />,
          allPinned ? AR.select.unpin : AR.select.pin,
          act(onPinToggle)
        )}
        {actionBtn(
          allArchived ? <ArchiveRestore className="h-[18px] w-[18px]" /> : <Archive className="h-[18px] w-[18px]" />,
          allArchived ? AR.select.unarchive : AR.select.archive,
          act(onArchiveToggle)
        )}

        {/* كتم بمدة */}
        <div className="relative shrink-0">
          {actionBtn(<BellOff className="h-[18px] w-[18px]" />, AR.select.mute, () =>
            setMenu(menu === 'mute' ? null : 'mute')
          )}
          {menu === 'mute' &&
            menuPanel(
              <>
                {menuItem(AR.select.mute8h, () => onMute('8h'))}
                {menuItem(AR.select.muteWeek, () => onMute('week'))}
                {menuItem(AR.select.muteAlways, () => onMute('always'))}
                {menuItem(AR.select.unmute, onUnmute)}
              </>
            )}
        </div>

        {actionBtn(<MailOpen className="h-[18px] w-[18px]" />, AR.select.markRead, act(onMarkRead))}
        {actionBtn(<Mail className="h-[18px] w-[18px]" />, AR.select.markUnread, act(onMarkUnread))}

        {/* إسناد — للمدير/المشرف في الواجهة، والخادم يفرض inbox.assign لكل عنصر */}
        {isManager && (
          <div className="relative shrink-0">
            {actionBtn(<UserPlus className="h-[18px] w-[18px]" />, AR.select.assign, () =>
              setMenu(menu === 'assign' ? null : 'assign')
            )}
            {menu === 'assign' &&
              menuPanel(
                <>
                  {menuItem(AR.select.unassign, () => onAssign(null))}
                  {staffOptions.map((s) => menuItem(s.name, () => onAssign(s.id)))}
                </>
              )}
          </div>
        )}

        {/* حالة — بلا «محلولة» (CSAT: الحلّ بطلب اعتماد لكل محادثة) */}
        <div className="relative shrink-0">
          {actionBtn(<Check className="h-[18px] w-[18px]" />, AR.select.status, () =>
            setMenu(menu === 'status' ? null : 'status')
          )}
          {menu === 'status' &&
            menuPanel(
              <>
                {statusOptions.map((s) => menuItem(s.label, () => onStatus(s.key)))}
                <p className="px-2.5 py-2 text-micro leading-relaxed text-[var(--text-muted)]">
                  {AR.select.statusResolvedNote}
                </p>
              </>
            )}
        </div>

        {actionBtn(<Tag className="h-[18px] w-[18px]" />, AR.select.tag, () => {
          setTagDraft([]);
          setTagMode('add');
          setTagOpen(true);
        })}
        {actionBtn(<ListTodo className="h-[18px] w-[18px]" />, AR.select.task, () => {
          setTaskTitle('');
          setTaskOpen(true);
        })}

        {/* بند 7: المفضلة الجماعية (بهوية الجهة) ومسح المحتوى الجماعي */}
        {onFavorite &&
          actionBtn(<Star className="h-[18px] w-[18px]" />, 'المفضلة', act(onFavorite))}
        {(canTrash ?? isSuperAdmin) && onClearChats &&
          actionBtn(<Eraser className="h-[15px] w-[15px]" />, 'مسح الرسائل', act(onClearChats), { danger: true })}

        {/* القفل للمدير الأعلى فقط؛ السلة بصلاحية inbox.delete (افتراضياً المدير الأعلى) */}
        {isSuperAdmin &&
          actionBtn(<Lock className="h-[15px] w-[15px]" />, AR.select.lock, act(onLock))}
        {(canTrash ?? isSuperAdmin) &&
          actionBtn(<Trash2 className="h-[15px] w-[15px]" />, AR.select.trash, act(onTrash), { danger: true })}
      </div>

      {busy && (
        <p className="mt-1 text-center text-micro font-semibold text-[var(--accent)]">
          {AR.select.busy}
        </p>
      )}

      {/* نافذة الوسوم الجماعية: منتقي الفئات نفسه + وضع إضافة/إزالة */}
      <Dialog
        open={tagOpen}
        onClose={() => setTagOpen(false)}
        contained
        ariaLabel={AR.select.tag}
        panelClassName="max-w-md rounded-3xl p-4"
        title={<WindowHeader title={AR.select.tag} />}
      >
       <div className="mt-2 flex flex-col">
        <Segmented
          options={[
            { value: 'add', label: AR.select.tagAdd },
            { value: 'remove', label: AR.select.tagRemove },
          ]}
          value={tagMode}
          onChange={(v) => setTagMode(v as 'add' | 'remove')}
        />
        <div className="mt-2 max-h-[50vh] overflow-y-auto">
          <TagPicker
            tags={tags}
            categories={tagCategories}
            selectedIds={tagDraft}
            onToggle={(t) =>
              setTagDraft((prev) =>
                prev.includes(t.id) ? prev.filter((x) => x !== t.id) : [...prev, t.id]
              )
            }
            scope="conversation"
          />
        </div>
        <div className="mt-3 flex items-center gap-2">
          <Button
            variant="primary"
            disabled={busy || tagDraftTags.length === 0}
            onClick={() => {
              setTagOpen(false);
              onTags(tagDraft, tagMode);
            }}
            className="h-10 flex-1 text-meta font-bold"
          >
            {tagMode === 'add' ? AR.select.tagAdd : AR.select.tagRemove}
            {tagDraft.length > 0 ? ` (${tagDraft.length})` : ''}
          </Button>
          <Button variant="secondary" onClick={() => setTagOpen(false)} className="h-10 px-4 text-meta">
            {AR.common.cancel}
          </Button>
        </div>
       </div>
      </Dialog>

      {/* نافذة المهمة من المحادثة */}
      <Dialog
        open={taskOpen}
        onClose={() => setTaskOpen(false)}
        contained
        ariaLabel={AR.select.task}
        panelClassName="max-w-md rounded-3xl p-4"
        title={<WindowHeader title={AR.select.task} />}
      >
       <div className="mt-2 flex flex-col">
        <label className="mb-1 block text-meta text-[var(--text-muted)]">{AR.select.taskTitleLabel}</label>
        <input
          type="text"
          value={taskTitle}
          onChange={(e) => setTaskTitle(e.target.value)}
          placeholder={AR.select.taskTitlePlaceholder}
          className="h-11 w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-3 text-list text-[var(--text-main)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]"
        />
        <p className="mt-2 text-micro leading-relaxed text-[var(--text-muted)]">
          ستُنشأ مهمة مستقلة لكل محادثة محددة مرتبطة بها ({count}).
        </p>
        <div className="mt-3 flex items-center gap-2">
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => {
              setTaskOpen(false);
              onTask(taskTitle.trim());
            }}
            className="h-10 flex-1 text-meta font-bold"
          >
            {AR.select.task}
          </Button>
          <Button variant="secondary" onClick={() => setTaskOpen(false)} className="h-10 px-4 text-meta">
            {AR.common.cancel}
          </Button>
        </div>
       </div>
      </Dialog>
    </div>
  );
}
