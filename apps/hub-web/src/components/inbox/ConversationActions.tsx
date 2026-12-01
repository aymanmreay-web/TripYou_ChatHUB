'use client';

/**
 * شريط إجراءات المحادثة النشطة (يُمرَّر إلى ConversationInfoPanel
 * كـactions) — مستخرج من NativeChatInbox في WP10 دون أي تغيير سلوكي:
 * الإسناد، الحالة، طلب الحلّ، الحفظ السريع، محرر الوسوم، المفضلة، القفل.
 * WP10: محرر الوسوم انتقل من لوحة يدوية (خلفية fixed + absolute) إلى
 * Menu الموحّد — إغلاق بـEscape/النقر خارجاً وسلّم طبقات موحّد؛ صفوف
 * المنتقي تخضع لقاعدة القوائم القياسية (هدف ≥44px).
 */
import React, { useState } from 'react';
import {
  CheckCircle2, Lock, RefreshCw, Star, Tags, Unlock, UserPlus,
} from 'lucide-react';
import { Button } from '../ui';
import { TagPicker } from '../tags/TagPicker';
import { toast } from '../common/Toaster';
import type { ConversationItem, ConversationStatus } from '../../types';
import type { TagCategoryDef } from '../../lib/tags/grouping';

export interface ConvTag {
  id: string;
  name: string;
  hex_color: string;
  scope?: 'contact' | 'conversation' | 'both';
  category_key?: string | null;
  count?: number;
}

export interface ConversationActionsProps {
  activeConversation: ConversationItem;
  isManager: boolean;
  availableStaff: { id?: string; name: string; role: string }[];
  handleAssignStaff: (name: string) => void;
  statusDefs: { key: string; title_ar: string }[];
  handleUpdateStatus: (status: ConversationStatus) => void;
  statusSelectDisabled: boolean;
  isContactSaved: boolean;
  handleQuickSaveContact: () => Promise<void>;
  setIsContactSaved: React.Dispatch<React.SetStateAction<boolean>>;
  dbTags: ConvTag[];
  /** P11: تسميات واتساب الأصلية للمحادثة — قسم عرض فقط، لا تُحرَّر ولا تُحفَظ */
  waTags?: { id: string; name: string; color: string }[];
  tagCategories: TagCategoryDef[];
  activeConvTagIds: string[];
  tagDraftIds: string[];
  setTagDraftIds: React.Dispatch<React.SetStateAction<string[]>>;
  tagMenuOpen: boolean;
  setTagMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  tagSaving: boolean;
  setTagSaving: React.Dispatch<React.SetStateAction<boolean>>;
  handleToggleConversationTag: (tagId: string) => Promise<void>;
  refreshDbTags: () => void;
  favoritesList: { id: string }[];
  handleToggleFavorite: (item: { id: string; title: string; subtitle?: string; meta?: any }, category: 'message' | 'file' | 'media' | 'direct_chat' | 'group' | 'contact') => Promise<void>;
  setFavoritesDrawerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  selectedInstanceName: string;
  locksByJid: Record<string, { unlocked?: boolean } | undefined>;
  lockIdentity: { pin_set: boolean; credentials: unknown[] };
  setPinError: React.Dispatch<React.SetStateAction<string>>;
  setPinInput: React.Dispatch<React.SetStateAction<string>>;
  handleRelockConversation: (conv: ConversationItem) => void;
  openPinUnlock: () => void;
  openPinSetup: (bulk: boolean) => void;
  handleLockConversation: (conv: ConversationItem) => void;
}

export function ConversationActions({
  activeConversation, isManager, availableStaff, handleAssignStaff,
  statusDefs, handleUpdateStatus, statusSelectDisabled,
  isContactSaved, handleQuickSaveContact, setIsContactSaved,
  dbTags, waTags, tagCategories, activeConvTagIds, tagDraftIds, setTagDraftIds,
  tagMenuOpen, setTagMenuOpen, tagSaving, setTagSaving,
  handleToggleConversationTag, refreshDbTags,
  favoritesList, handleToggleFavorite, setFavoritesDrawerOpen, selectedInstanceName,
  locksByJid, lockIdentity, setPinError, setPinInput,
  handleRelockConversation, openPinUnlock, openPinSetup, handleLockConversation,
}: ConversationActionsProps) {
  // P11: عدّاد «الوسوم» يخصّ وسومنا فقط — تسميات واتساب لها قسمها أدناه
  const ourTagCount = Math.max(0, activeConvTagIds.length - (waTags?.length ?? 0));
  return (
    <>
                  <div className="flex items-center gap-1.5 text-xs bg-[var(--card-elevated)] border border-[var(--border-subtle)] rounded-xl px-2 py-1">
                    <UserPlus className="w-3.5 h-3.5 text-purple-400" />
                    {isManager ? (
                      <select
                        value={activeConversation.assigned_staff_name || 'غير مسند (عام)'}
                        onChange={(e) => handleAssignStaff(e.target.value)}
                        className="bg-transparent text-xs text-[var(--text-main)] outline-none font-medium cursor-pointer"
                      >
                        {availableStaff.map((s) => (
                          <option key={s.id || 'unassigned'} value={s.name} className="bg-[var(--card-bg)] text-[var(--text-main)]">
                            {s.name} ({s.role.split(' ')[0]})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-[var(--text-main)] font-medium">
                        {activeConversation.assigned_staff_name || 'غير مسند'}
                      </span>
                    )}
                  </div>

                  {/* FIX-TAGS (العيب 3): خيارات الحالة من تعريفات القاعدة — الحالات
                      المخصصة التي يعرّفها المدير تظهر هنا وتُحفظ وتُعرض في كل الأسطح.
                      عند فشل الجلب تبقى الخيارات الخمس الافتراضية كما كانت. */}
                  <select
                    value={activeConversation.status || ''}
                    onChange={(e) => handleUpdateStatus(e.target.value as ConversationStatus)}
                    disabled={statusSelectDisabled}
                    className="bg-[var(--card-elevated)] text-xs text-[var(--text-main)] border border-[var(--border-subtle)] rounded-xl px-3 py-1.5 outline-none font-medium cursor-pointer"
                  >
                    <option value="" disabled className="bg-[var(--card-bg)] text-[var(--text-main)]">
                      بلا حالة
                    </option>
                    {statusDefs.length > 0 ? (
                      statusDefs.map((d) => (
                        <option key={d.key} value={d.key} className="bg-[var(--card-bg)] text-[var(--text-main)]">
                          {d.title_ar}
                        </option>
                      ))
                    ) : (
                      <>
                        <option value="open">🔵 مفتوحة</option>
                        <option value="in_progress">🟠 قيد المعالجة</option>
                        <option value="resolved">🟢 تم الحل</option>
                        <option value="snoozed">🟡 مؤجلة</option>
                        <option value="escalated">🔴 تصعيد للإدارة</option>
                      </>
                    )}
                  </select>

                  {/* زر سريع "طلب حلّ" — CSAT-1: الحلّ باعتماد المشرف فقط */}
                  {activeConversation.status !== 'resolved' ? (
                    <Button
                      variant="ghost"
                      onClick={() => handleUpdateStatus('resolved')}
                      className="h-auto gap-1 px-2.5 py-1 bg-emerald-600/20 hover:bg-emerald-600/30 hover:text-emerald-400 text-emerald-400 border border-emerald-500/30 text-xs"
                      title="طلب حلّ المحادثة — يعتمده المشرف، وعند الاعتماد فقط تُحلّ ويُرسل تقييم الرضا للعميل"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>طلب حلّ</span>
                    </Button>
                  ) : (
                    <Button
                      variant="ghost"
                      onClick={() => handleUpdateStatus('open')}
                      className="h-auto gap-1 px-2.5 py-1 bg-purple-600/20 hover:bg-purple-600/30 hover:text-purple-300 text-purple-300 border border-purple-500/30 text-xs"
                      title="إعادة فتح المحادثة"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>إعادة الفتح</span>
                    </Button>
                  )}

                  {/* 💾 زر حفظ سريع كجهة اتصال أو شارة جهة مسجلة */}
                  {isContactSaved ? (
                    <div
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-medium cursor-default"
                      title="هذه الجهة مسجلة بالفعل في دليل جهات الاتصال"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="hidden sm:inline">جهة اتصال مسجلة</span>
                    </div>
                  ) : (
                    <Button
                      variant="ghost"
                      onClick={async () => {
                        await handleQuickSaveContact();
                        setIsContactSaved(true);
                      }}
                      className="h-auto gap-1.5 px-2.5 py-1.5 bg-purple-600/20 hover:bg-purple-600 text-purple-300 hover:text-white border border-purple-500/30 text-xs"
                      title="حفظ الرقم الحالي في دليل جهات الاتصال مع وسم المصدر"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">حفظ جهة اتصال</span>
                    </Button>
                  )}

                  {/* 🏷 م3: محرر وسوم المحادثة الحالية (من القاعدة الحقيقية) */}
                  {activeConversation && dbTags.length > 0 && (
                    <div className="relative">
                      <Button
                        variant="ghost"
                        onClick={() => {
                          if (!tagMenuOpen) {
                            setTagDraftIds(activeConvTagIds);
                          }
                          setTagMenuOpen((v) => !v);
                          // إعادة جلب الوسوم عند كل فتح — الوسم المخصص الجديد يظهر فوراً
                          // FIX-TAGS: الوسوم المؤرشفة تُستبعد أيضاً هنا
                          refreshDbTags();
                        }}
                        className={`h-auto gap-1.5 px-3 py-1.5 border text-xs font-semibold shadow-sm ${
                          ourTagCount > 0
                            ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                            : 'bg-n-800/80 text-n-300 border-n-700 hover:bg-n-700/80'
                        }`}
                        title="وسوم هذه المحادثة — تُحفظ في قاعدة البيانات"
                      >
                        <Tags className="w-3.5 h-3.5" />
                        <span>الوسوم{ourTagCount > 0 ? ` (${ourTagCount})` : ''}</span>
                      </Button>

                      {/* مهمة 10: المحرّر داخل اللوحة بعرضها وفي تدفّقها — كان
                          قائمة fixed بإحداثيات الشاشة فطفت فوق المحادثة وقُصّت
                          وظهرت خلفها (سلف متحول يحوّل fixed إلى نسبي له).
                          الآن كتلة داخلية: لا طفو، لا قصّ، لا طبقة خاطئة. */}
                      {tagMenuOpen && (
                      <div
                        role="group"
                        aria-label="وسوم المحادثة"
                        className="mt-2 w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-1.5 shadow-sm"
                      >
                            <div className="px-2 py-1.5 text-[10px] font-bold text-[var(--text-muted)] border-b border-[var(--border-subtle)] mb-1">
                              وسم هذه المحادثة — اختر من التصنيفات ثم اضغط «حفظ»
                            </div>
                            {/* TAGS-V3: المنتقي المصنّف الموحّد بحالة مسودة — الحفظ بزرّ صريح يُغلق مع إشعار */}
                            <TagPicker
                              tags={dbTags.map((t) => ({ id: t.id, name: t.name, color: t.hex_color, scope: t.scope, category_key: t.category_key ?? null, count: t.count }))}
                              categories={tagCategories}
                              selectedIds={tagDraftIds}
                              onToggle={(tag) =>
                                setTagDraftIds((prev) =>
                                  prev.includes(tag.id) ? prev.filter((x) => x !== tag.id) : [...prev, tag.id]
                                )
                              }
                              scope="conversation"
                            />
                            {/* ChatHUB v2 بند 4ج: شريط حفظ/إلغاء لاصق أسفل
                                قائمة الوسوم — يبقى ظاهراً مهما طالت القائمة،
                                وبعرض القائمة نفسها دون أي تجاوز */}
                            <div className="sticky bottom-0 z-10 -mx-1 px-1 pb-1 flex items-center gap-2 pt-2 mt-1 border-t border-[var(--border-subtle)] bg-[var(--card-bg)]">
                              <Button
                                variant="ghost"
                                disabled={tagSaving}
                                onClick={async () => {
                                  const changes = [
                                    ...tagDraftIds.filter((id) => !activeConvTagIds.includes(id)),
                                    ...activeConvTagIds.filter((id) => !tagDraftIds.includes(id)),
                                  ];
                                  if (changes.length === 0) { setTagMenuOpen(false); return; }
                                  setTagSaving(true);
                                  for (const id of changes) {
                                    // handleToggleConversationTag يقرأ العضوية من المجموعة المحفوظة الأصلية — كل معرّف يتغيّر مرة واحدة بالضبط
                                    await handleToggleConversationTag(id);
                                  }
                                  setTagSaving(false);
                                  setTagMenuOpen(false);
                                  toast({ title: 'حُفظت الوسوم بنجاح', kind: 'success' });
                                }}
                                className="h-auto flex-1 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs font-bold transition-all"
                              >
                                {tagSaving ? 'جارٍ الحفظ…' : 'حفظ'}
                              </Button>
                              <Button
                                variant="ghost"
                                onClick={() => setTagMenuOpen(false)}
                                className="h-auto px-4 py-2 rounded-xl bg-[var(--card-elevated)] border border-[var(--border-subtle)] text-[var(--text-muted)] text-xs font-bold transition-all"
                              >
                                إلغاء
                              </Button>
                            </div>
                      </div>
                      )}
                    </div>
                  )}

                  {/* P11: تسميات واتساب الأصلية — عرض فقط (تُدار من واتساب نفسه،
                      ولا يكتب عليها الصندوق أبداً) */}
                  {activeConversation && (waTags?.length ?? 0) > 0 && (
                    <div className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 py-2">
                      <div className="text-[10px] font-bold text-[var(--text-muted)] mb-1.5">
                        وسوم واتساب — من تطبيق واتساب، للعرض فقط
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {(waTags ?? []).map((t) => (
                          <span
                            key={t.id}
                            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-2 py-0.5 text-[11px] text-[var(--text-main)]"
                          >
                            <span className="w-2 h-2 rounded-full shrink-0" style={{ background: t.color || 'var(--primary)' }} />
                            {t.name}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* ⭐ زر تمييز المحادثة الحالية كمفضلة (Star Conversation) */}
                  {activeConversation && (() => {
                    const isStarred = favoritesList.some((f) => f.id === activeConversation.id);
                    return (
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          onClick={() => {
                            handleToggleFavorite(
                              {
                                id: activeConversation.id,
                                title: activeConversation.title,
                                subtitle: activeConversation.phone_or_jid,
                                meta: {
                                  chat_jid: activeConversation.chat_jid,
                                  instance_name: activeConversation.line_id || selectedInstanceName,
                                  is_group: activeConversation.is_group,
                                }
                              },
                              activeConversation.is_group ? 'group' : 'direct_chat'
                            );
                          }}
                          className={`h-auto gap-1.5 px-3 py-1.5 border text-xs font-semibold shadow-sm ${
                            isStarred
                              ? 'bg-amber-500/25 text-amber-300 border-amber-500/50 shadow-amber-950/40'
                              : 'bg-n-800/80 hover:bg-n-700/80 text-n-300 border-n-700'
                          }`}
                          title={isStarred ? 'إزالة هذه المحادثة من المفضلة' : 'تمييز هذه المحادثة بنجمة صفراء وإضافتها للمفضلة'}
                        >
                          <Star className={`w-3.5 h-3.5 ${isStarred ? 'fill-amber-400 text-amber-400 animate-pulse' : 'text-n-400'}`} />
                          <span>{isStarred ? 'محادثة مفضلة' : 'إضافة للمفضلة'}</span>
                        </Button>

                          <Button
                            variant="ghost"
                            onClick={() => setFavoritesDrawerOpen(true)}
                          className="h-auto px-2 py-1.5 bg-purple-950/40 hover:bg-purple-900/60 hover:text-white border border-purple-800/50 text-purple-300 text-xs font-mono font-bold"
                          title="عرض أرشيف المفضلات للموظف"
                        >
                          {favoritesList.length}
                        </Button>
                      </div>
                    );
                  })()}

                  {/* 🔒 زر قفل / فك قفل المحادثة — LOCK-DB: حالة خادمية لكل موظف */}
                  {activeConversation && (() => {
                    const lockEntry = locksByJid[activeConversation.chat_jid];
                    const isChatLocked = !!lockEntry;
                    const isUnlockedNow = !!lockEntry?.unlocked;

                    return (
                      <Button
                        variant="ghost"
                        onClick={() => {
                          setPinError('');
                          setPinInput('');
                          if (isChatLocked) {
                            if (isUnlockedNow) {
                              // إعادة القفل الفورية (حذف منحة الفكّ خادمياً)
                              void handleRelockConversation(activeConversation);
                            } else {
                              openPinUnlock();
                            }
                          } else if (
                            !lockIdentity.pin_set &&
                            lockIdentity.credentials.length === 0
                          ) {
                            // أول قفل بلا هوية: إعداد رمز شخصي أولاً
                            openPinSetup(false);
                          } else {
                            void handleLockConversation(activeConversation);
                          }
                        }}
                        className={`h-auto gap-1.5 px-3 py-1.5 border text-xs font-semibold ${
                          isChatLocked
                            ? isUnlockedNow
                              ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 hover:bg-amber-500/30'
                              : 'bg-rose-500/20 text-rose-300 border-rose-500/40 hover:bg-rose-500/30 animate-pulse'
                            : 'bg-n-800/80 hover:bg-n-700/80 text-n-300 border-n-700'
                        }`}
                        title={
                          isChatLocked
                            ? isUnlockedNow
                              ? 'المحادثة مفتوحة مؤقتاً — اضغط لإعادة القفل فوراً'
                              : 'محادثة مقفلة بقفلك الشخصي — اضغط لفك القفل'
                            : 'قفل هذه المحادثة بقفلك الشخصي (رمز أو بصمة)'
                        }
                      >
                        {isChatLocked ? (
                          isUnlockedNow ? (
                            <>
                              <Unlock className="w-3.5 h-3.5 text-amber-400" />
                              <span>مفتوحة مؤقتاً</span>
                            </>
                          ) : (
                            <>
                              <Lock className="w-3.5 h-3.5 text-rose-400" />
                              <span>محادثة مقفلة</span>
                            </>
                          )
                        ) : (
                          <>
                            <Lock className="w-3.5 h-3.5 text-n-400" />
                            <span>قفل المحادثة</span>
                          </>
                        )}
                      </Button>
                    );
                  })()}
    </>
  );
}
