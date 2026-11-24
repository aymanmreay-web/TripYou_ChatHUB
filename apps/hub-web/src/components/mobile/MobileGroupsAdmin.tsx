'use client';

/**
 * إدارة المجموعات للجوال (W-23) — تصميم المعتمد: عدّاد في
 * الترويسة، بحث، وصفوف crow (صورة المجموعة + الاسم + سطر الأعضاء
 * والخطوط)، والنقر يفتح ورقة المجموعة ببياناتها الحقيقية (الأعضاء،
 * خطوطنا العضو وشارات الأدمن، الوصف، القيود). البيانات من
 * /api/groups (hub.whatsapp_groups) نفسها في صفحة سطح المكتب،
 * وزر المزامنة يضرب /api/groups/sync نفسه. طلبات الانضمام تُدار
 * من بطاقات القرار في الإشعارات كما في التصميم.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Crown, RefreshCw } from 'lucide-react';
import type { GroupItem } from '../../components/groups/groupsApi';
import { Avatar } from '../ui';
import { notify } from '../overlay/notify';
import { MobileScreen } from './MobileScreen';
import { MobileSheet } from './MobileSheet';
import { CrowRow, CsChip, KvRow, LoadNote, SearchBar } from './adminKit';

export function MobileGroupsAdmin() {
  const router = useRouter();
  const [groups, setGroups] = useState<GroupItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<GroupItem | null>(null);
  const [syncing, setSyncing] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/groups', { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || 'تعذر تحميل المجموعات');
      setGroups(Array.isArray(json.groups) ? json.groups : []);
    } catch (e: any) {
      setError(e?.message || 'تعذر تحميل المجموعات');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const sync = async () => {
    setSyncing(true);
    try {
      const res = await fetch('/api/groups/sync', { method: 'POST' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || 'فشلت المزامنة');
      notify({
        title: `تمت المزامنة: ${json.groups} مجموعة و${json.members} سجل عضو`,
        kind: 'success',
      });
      await load();
    } catch (e: any) {
      notify({ title: e?.message || 'فشلت المزامنة', kind: 'error' });
    } finally {
      setSyncing(false);
    }
  };

  const filtered = useMemo(() => {
    if (!groups) return [];
    const q = query.trim();
    if (!q) return groups;
    return groups.filter(
      (g) =>
        g.subject.includes(q) ||
        (g.display_name || '').includes(q) ||
        g.group_jid.includes(q)
    );
  }, [groups, query]);

  const nameOf = (g: GroupItem) => g.display_name || g.subject;

  return (
    <MobileScreen
      title="إدارة المجموعات"
      onBack={() => router.back()}
      actions={
        <span className="flex shrink-0 items-center gap-2">
          {groups && <span className="text-[12px] font-bold text-[var(--accent)]">{groups.length} مجموعات</span>}
          <button
            type="button"
            onClick={() => void sync()}
            disabled={syncing}
            aria-label="مزامنة المجموعات"
            className="flex h-11 w-11 items-center justify-center rounded-full text-[var(--text-main)] disabled:opacity-50"
          >
            <RefreshCw className={`h-5 w-5 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>
        </span>
      }
    >
      <div dir="rtl">
        <SearchBar value={query} onChange={setQuery} placeholder="بحث في المجموعات…" ariaLabel="بحث في المجموعات" />
        <div className="px-3.5 pb-5">
          {!groups ? (
            <LoadNote error={error} />
          ) : filtered.length === 0 ? (
            <LoadNote empty="لا توجد مجموعات مطابقة" />
          ) : (
            filtered.map((g) => (
              <CrowRow
                key={g.group_jid}
                leading={
                  <Avatar
                    name={nameOf(g)}
                    seed={g.group_jid}
                    size={48}
                    src={g.picture_url || g.avatar_url || undefined}
                  />
                }
                title={nameOf(g)}
                sub={
                  <>
                    <bdi>{g.participant_count}</bdi> عضو
                    {g.our_lines.length > 0
                      ? ` · ${g.our_lines.map((l) => l.line_title).join('، ')}`
                      : ''}
                  </>
                }
                onClick={() => setOpen(g)}
              />
            ))
          )}
        </div>
      </div>

      <MobileSheet
        open={!!open}
        onClose={() => setOpen(null)}
        title={open ? nameOf(open) : ''}
        ariaLabel="بيانات المجموعة"
      >
        {open && (
          <div className="px-4 pb-6" dir="rtl">
            <div className="flex flex-col items-center pb-2 pt-1 text-center">
              <Avatar
                name={nameOf(open)}
                seed={open.group_jid}
                size={72}
                src={open.picture_url || open.avatar_url || undefined}
              />
              <div className="mt-2 text-[16px] font-bold text-[var(--text-main)]">{nameOf(open)}</div>
              <div className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                <bdi>{open.participant_count}</bdi> عضو
              </div>
            </div>
            <KvRow k="خطوطنا العضو">
              {open.our_lines.length
                ? open.our_lines.map((l) => (
                    <span key={l.instance_name} className="ms-1 inline-flex items-center gap-1">
                      {l.line_title}
                      {(l.is_admin || l.is_super_admin) && (
                        <Crown className="h-3.5 w-3.5 text-[var(--warn)]" aria-label="أدمن" />
                      )}
                    </span>
                  ))
                : 'لا خطوط عضو'}
            </KvRow>
            {open.description && <KvRow k="الوصف">{open.description}</KvRow>}
            <KvRow k="نوع المجموعة">
              <span className="flex gap-1.5">
                {open.announcement && <CsChip tone="hold">إعلانات فقط</CsChip>}
                {open.restricted && <CsChip tone="draft">مقيدة التحرير</CsChip>}
                {!open.announcement && !open.restricted && 'مفتوحة'}
              </span>
            </KvRow>
            {open.pending_join > 0 && (
              <KvRow k="طلبات انضمام معلّقة">
                <bdi>{open.pending_join}</bdi> — تُدار من الإشعارات
              </KvRow>
            )}
          </div>
        )}
      </MobileSheet>
    </MobileScreen>
  );
}
