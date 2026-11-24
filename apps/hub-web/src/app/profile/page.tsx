'use client';

/**
 * «ملفي / مساحتي» (المرحلة 10): بطاقة الهوية مع رفع وقصّ الصورة،
 * توقيعي (HUB-102 — بلا أي واجهة توقيع مكررة)، مهامي، وبطاقات
 * «مساحتي» المشروطة بمفاتيح المدير الأعلى (9ب — بلا أرقام مختلقة)،
 * ثم الصلاحيات الفعّالة. الألوان من متغيرات الثيم فقط.
 * ATT-1: بطاقة منطقتي الزمنية (تجاوز شخصي يغلب افتراضي النظام) وعدّاد دوام اليوم.
 */
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Phone, Mail, Clock, Shield, Check, Search, Radio, Key, Camera, Bell, Sparkles } from 'lucide-react';
import { MySignatureCard } from '../../components/signatures/MySignatureCard';
import { MyTimezoneCard } from '../../components/attendance/MyTimezoneCard';
import { MyLockSecurityCard } from '../../components/profile/MyLockSecurityCard';
import { AvatarEditor } from '../../components/profile/AvatarEditor';
import { UpcomingTasksCard } from '../../components/tasks/UpcomingTasksCard';
import { useApp } from '../../context/AppContext';
import { AppShell } from '../../components/layout/AppShell';
import { PhoneSwitch } from '../../components/mobile/PhoneSwitch';
import { MobileProfile } from '../../components/mobile/MobileProfile';
import { Card, Avatar, Badge, Input } from '@tripyou/ui';
import { gamificationApi } from '../../lib/trash/trashApi';
import { DEFAULT_GAMIFICATION, type GamificationSettings } from '../../lib/settings/gamification';
import { buildMySpaceCards, canCreateMyTask, canSeeMyTasks } from '../../lib/profile/mySpace';

function ProfilePageContent() {
  const { user, selectedLine, refreshAuth } = useApp();
  const [filterQuery, setFilterQuery] = useState('');
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [gamification, setGamification] = useState<GamificationSettings>(DEFAULT_GAMIFICATION);

  // مفاتيح «مساحتي» يقرأها أي موظف مسجّل (الحفظ للمدير الأعلى في الخادم)
  useEffect(() => {
    (async () => {
      try {
        const res = await gamificationApi.get();
        setGamification(res.data);
      } catch {
        // عند أي فشل تبقى المفاتيح مطفأة — لا بطاقات
      }
    })();
  }, []);

  const filteredPermissions = user.permissions.filter((p) =>
    p.toLowerCase().includes(filterQuery.toLowerCase())
  );

  const mySpaceCards = buildMySpaceCards(gamification);
  const showMyTasks = canSeeMyTasks(user.permissions);

  const detailCls = 'flex items-center gap-2 p-2.5 rounded-xl bg-[var(--card-surface)] border border-[var(--border-subtle)]';
  const detailLabelCls = 'text-[var(--text-muted)]';
  const detailIconCls = 'w-4 h-4 text-[var(--text-muted)] shrink-0';

  return (
    <AppShell>
      <div className="max-w-4xl mx-auto py-6 px-2 sm:px-4 space-y-6">
        {/* Profile Hero Card */}
        <Card variant="glass" className="p-6 sm:p-8">
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5 text-center sm:text-right">
            <div className="relative shrink-0">
              <Avatar name={user.full_name} src={user.avatar_url || undefined} size="xl" status="online" className="shadow-xl" />
              <button
                type="button"
                onClick={() => setAvatarOpen(true)}
                aria-label="تغيير الصورة الشخصية"
                className="absolute -bottom-1 -left-1 flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-[var(--accent)] text-white shadow-lg"
              >
                <Camera className="w-4 h-4" aria-hidden />
              </button>
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 mb-1.5">
                <h1 className="text-2xl font-bold text-[var(--text-main)]">{user.full_name}</h1>
                <Badge variant="live" size="md">
                  نشط الآن
                </Badge>
              </div>

              <p className="text-sm text-[var(--accent)] font-medium mb-4">
                {user.role_title_ar}
              </p>

              {/* Grid of details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-[var(--text-main)]">
                <div className={detailCls}>
                  <Mail className={detailIconCls} />
                  <span className={detailLabelCls}>البريد الإلكتروني:</span>
                  <span className="font-mono text-[var(--text-main)] mr-auto">{user.email_masked}</span>
                </div>

                <div className={detailCls}>
                  <Phone className={detailIconCls} />
                  <span className={detailLabelCls}>رقم الهاتف:</span>
                  <span className="font-mono text-[var(--text-main)] mr-auto">{user.phone_masked}</span>
                </div>

                <div className={detailCls}>
                  <Clock className={detailIconCls} />
                  <span className={detailLabelCls}>ساعات العمل:</span>
                  <span className="text-[var(--text-main)] mr-auto">{user.working_hours || '09:00 ص - 05:00 م'}</span>
                </div>

                <div className={detailCls}>
                  <Radio className="w-4 h-4 text-[var(--accent)] shrink-0" />
                  <span className={detailLabelCls}>الخط الافتراضي:</span>
                  <span className="text-[var(--text-main)] mr-auto font-medium">{selectedLine.title_ar}</span>
                </div>
              </div>

              <Link
                href="/module/notifications"
                className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--card-surface)] px-4 text-xs font-semibold text-[var(--text-main)]"
              >
                <Bell className="w-4 h-4" aria-hidden /> إشعاراتي
              </Link>
            </div>
          </div>
        </Card>

        <AvatarEditor
          open={avatarOpen}
          onClose={() => setAvatarOpen(false)}
          staffId={user.id}
          onSaved={() => refreshAuth()}
        />

        {/* My Signature — HUB-102 */}
        <MySignatureCard />

        {/* منطقتي الزمنية ودوام اليوم — ATT-1 */}
        <MyTimezoneCard />

        {/* قفل المحادثات والبصمة — LOCK-DB */}
        <MyLockSecurityCard />

        {/* مهامي — مهامي القادمة من وحدة المهام نفسها */}
        {showMyTasks && (
          <UpcomingTasksCard canCreate={canCreateMyTask(user.permissions)} />
        )}

        {/* مساحتي — بطاقات التحفيز المشروطة بمفاتيح المدير الأعلى (9ب) */}
        {mySpaceCards.length > 0 && (
          <Card variant="subtle" className="p-6">
            <div className="flex items-center gap-2.5 mb-4">
              <span className="p-2 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                <Sparkles className="w-5 h-5" aria-hidden />
              </span>
              <h2 className="text-base font-bold text-[var(--text-main)]">مساحتي</h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {mySpaceCards.map((card) => (
                <div key={card.key} className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-surface)] p-4 text-center">
                  <b className="block text-sm text-[var(--text-main)]">{card.title}</b>
                  <span className="mt-1 block text-xs text-[var(--text-muted)]">لا بيانات بعد</span>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* Permissions Matrix */}
        <Card variant="subtle" className="p-6">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mb-5">
            <div className="flex items-center gap-2.5 text-right w-full sm:w-auto">
              <span className="p-2 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                <Shield className="w-5 h-5" />
              </span>
              <div>
                <h2 className="text-base font-bold text-[var(--text-main)]">الصلاحيات الفعّالة (GET /me)</h2>
                <p className="text-xs text-[var(--text-muted)]">
                  يملك هذا الحساب {user.permissions.length} صلاحية تحدد الأقسام المتاحة في القائمة الجانبية
                </p>
              </div>
            </div>

            {/* Permissions Search Filter */}
            <div className="w-full sm:w-64">
              <Input
                placeholder="بحث في الصلاحيات..."
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                icon={<Search className="w-4 h-4 text-[var(--text-muted)]" />}
                className="text-xs h-9"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 max-h-96 overflow-y-auto pr-1">
            {filteredPermissions.map((perm) => (
              <div
                key={perm}
                className="flex items-center gap-2 p-2.5 rounded-xl bg-[var(--card-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-main)]"
              >
                <Key className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                <code className="font-mono text-[11px] truncate">{perm}</code>
                <Check className="w-3.5 h-3.5 text-[var(--accent)] mr-auto shrink-0" />
              </div>
            ))}
            {filteredPermissions.length === 0 && (
              <div className="col-span-full text-center py-6 text-xs text-[var(--text-muted)]">
                لا توجد نتائج مطابقة لبحثك
              </div>
            )}
          </div>
        </Card>
      </div>
    </AppShell>
  );
}

export default function ProfilePage() {
  return (
    <PhoneSwitch
      mobile={
        <AppShell>
          <MobileProfile />
        </AppShell>
      }
      desktop={<ProfilePageContent />}
    />
  );
}
