'use client';

/**
 * نافذة «ملفي» للجوال (W-13 + بطاقة التوقيع W-13.1) — نفس بطاقات
 * صفحة الملف على سطح المكتب مكدّسة عمودياً: الهوية (محرر الصورة
 * نفسه AvatarEditor)، توقيعي MySignatureCard، منطقتي الزمنية،
 * مهامي القادمة، بطاقات «مساحتي»، والصلاحيات الفعّالة.
 */
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Camera, Mail, Phone, Clock, Radio, Bell, Search, Key, Check, Sparkles } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Avatar } from '../ui/Avatar';
import { AvatarEditor } from '../profile/AvatarEditor';
import { MySignatureCard } from '../signatures/MySignatureCard';
import { MyTimezoneCard } from '../attendance/MyTimezoneCard';
import { MyLockSecurityCard } from '../profile/MyLockSecurityCard';
import { UpcomingTasksCard } from '../tasks/UpcomingTasksCard';
import { gamificationApi } from '../../lib/trash/trashApi';
import { DEFAULT_GAMIFICATION, type GamificationSettings } from '../../lib/settings/gamification';
import { buildMySpaceCards, canCreateMyTask, canSeeMyTasks } from '../../lib/profile/mySpace';
import { MobileScreen } from './MobileScreen';

export function MobileProfile() {
  const { user, selectedLine, refreshAuth } = useApp();
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [filterQuery, setFilterQuery] = useState('');
  const [gamification, setGamification] = useState<GamificationSettings>(DEFAULT_GAMIFICATION);

  useEffect(() => {
    (async () => {
      try {
        const res = await gamificationApi.get();
        setGamification(res.data);
      } catch { /* تبقى المفاتيح مطفأة — لا بطاقات */ }
    })();
  }, []);

  if (!user) return null;

  const filteredPermissions = user.permissions.filter((p) =>
    p.toLowerCase().includes(filterQuery.toLowerCase())
  );
  const mySpaceCards = buildMySpaceCards(gamification);
  const showMyTasks = canSeeMyTasks(user.permissions);

  const detailRow = (icon: React.ReactNode, label: string, value: React.ReactNode) => (
    <div className="flex items-center gap-2 py-2.5 text-[13px]">
      <span className="shrink-0 text-[var(--text-muted)]">{icon}</span>
      <span className="text-[var(--text-muted)]">{label}</span>
      <span className="mr-auto min-w-0 truncate font-semibold text-[var(--text-main)]">{value}</span>
    </div>
  );

  return (
    <MobileScreen title="ملفي" subtitle={user.role_title_ar}>
      <div className="space-y-3 px-3 pt-3" dir="rtl">
        {/* الهوية */}
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-4">
          <div className="flex flex-col items-center gap-2 text-center">
            <div className="relative">
              <Avatar name={user.full_name} src={user.avatar_url || undefined} size={84} />
              <button
                type="button"
                onClick={() => setAvatarOpen(true)}
                aria-label="تغيير الصورة الشخصية"
                className="absolute -bottom-1 -left-1 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-[var(--accent)] text-[var(--on-accent)] shadow-lg"
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <h2 className="text-[17px] font-bold text-[var(--text-main)]">{user.full_name}</h2>
            <p className="text-[13px] font-medium text-[var(--accent)]">{user.role_title_ar}</p>
            <span className="rounded-full bg-[var(--ok)]/15 px-2.5 py-0.5 text-[11px] font-bold text-[var(--ok)]">نشط الآن</span>
          </div>
          <div className="mt-3 divide-y divide-[var(--border-subtle)]">
            {detailRow(<Mail className="h-4 w-4" aria-hidden="true" />, 'البريد الإلكتروني:', <bdi dir="ltr">{user.email_masked}</bdi>)}
            {detailRow(<Phone className="h-4 w-4" aria-hidden="true" />, 'رقم الهاتف:', <bdi dir="ltr">{user.phone_masked}</bdi>)}
            {detailRow(<Clock className="h-4 w-4" aria-hidden="true" />, 'ساعات العمل:', user.working_hours || '09:00 ص - 05:00 م')}
            {detailRow(<Radio className="h-4 w-4" aria-hidden="true" />, 'الخط الافتراضي:', selectedLine.title_ar)}
          </div>
          <Link
            href="/module/notifications"
            className="mt-3 flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[var(--card-surface)] text-sm font-semibold text-[var(--text-main)]"
          >
            <Bell className="h-4 w-4" aria-hidden="true" />
            إشعاراتي
          </Link>
        </section>

        <AvatarEditor
          open={avatarOpen}
          onClose={() => setAvatarOpen(false)}
          staffId={user.id}
          onSaved={() => refreshAuth()}
        />

        {/* توقيعي — W-13.1 */}
        <MySignatureCard />

        <MyTimezoneCard />

        {/* قفل المحادثات والبصمة — LOCK-DB (نفس بطاقة سطح المكتب) */}
        <MyLockSecurityCard />

        {showMyTasks && <UpcomingTasksCard canCreate={canCreateMyTask(user.permissions)} />}

        {mySpaceCards.length > 0 && (
          <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-4">
            <h2 className="mb-3 flex items-center gap-2 text-[15px] font-bold text-[var(--text-main)]">
              <Sparkles className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
              مساحتي
            </h2>
            <div className="space-y-2">
              {mySpaceCards.map((card) => (
                <div key={card.key} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--card-surface)] p-3 text-center">
                  <b className="block text-sm text-[var(--text-main)]">{card.title}</b>
                  <span className="mt-1 block text-xs text-[var(--text-muted)]">لا بيانات بعد</span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* الصلاحيات الفعّالة */}
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-4">
          <h2 className="text-[15px] font-bold text-[var(--text-main)]">الصلاحيات الفعّالة</h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">يملك هذا الحساب {user.permissions.length} صلاحية</p>
          <div className="mt-3 flex min-h-[48px] items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--card-surface)] px-3">
            <Search className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
            <input
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder="بحث في الصلاحيات…"
              className="min-w-0 flex-1 bg-transparent text-sm text-[var(--text-main)] outline-none"
              aria-label="بحث في الصلاحيات"
            />
          </div>
          <div className="mt-3 space-y-1.5">
            {filteredPermissions.map((perm) => (
              <div key={perm} className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--card-surface)] p-2.5 text-xs text-[var(--text-main)]">
                <Key className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
                <code className="truncate font-mono text-[11px]">{perm}</code>
                <Check className="mr-auto h-3.5 w-3.5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
              </div>
            ))}
            {filteredPermissions.length === 0 && (
              <p className="py-4 text-center text-xs text-[var(--text-muted)]">لا توجد نتائج مطابقة لبحثك</p>
            )}
          </div>
        </section>
      </div>
    </MobileScreen>
  );
}
