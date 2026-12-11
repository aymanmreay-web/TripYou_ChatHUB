'use client';

/** أيقونات أقسام المظلة ووحدات مساحة الموظف — خريطة واحدة للهيكل كله. */
import React from 'react';
import {
  Activity, BarChart2, Bell, BellRing, CheckSquare, FileSpreadsheet,
  History, Inbox, LayoutDashboard, Lock, Megaphone, MessageSquare,
  MessageSquareQuote, Moon, Palette, PenTool, Send, Settings, Share2,
  Shield, Smile, Sparkles, Star, Tags, UserCheck, UserCircle, Users,
  Users2, Video, Zap, type LucideIcon,
} from 'lucide-react';
import { InboxIcon } from '../settings/inboxes/InboxIcon';

export const MODULE_ICONS: Record<string, LucideIcon> = {
  inbox: MessageSquare,
  contacts: Users,
  favorites: Star,
  tasks: CheckSquare,
  meetings: Video,
  my_reports: BarChart2,
  campaigns: Send,
  canned: MessageSquareQuote,
  notifications: Bell,
  profile: UserCircle,
  admin_dashboard: LayoutDashboard,
  inboxes: Inbox,
  access: Lock,
  channels: Share2,
  campaigns_admin: Megaphone,
  automations: Zap,
  labels: Tags,
  groups_admin: Users2,
  signatures: PenTool,
  staff: UserCheck,
  roles: Shield,
  csat: Smile,
  reports: FileSpreadsheet,
  audit: History,
  health: Activity,
  system: Settings,
  myspace: Sparkles,
  myappearance: Palette,
  myquiet: Moon,
  mynotifs: BellRing,
};

/** أيقونة قسم — الصناديق بأيقونتها المعتمدة دائماً. */
export function SectionIcon({ sectionKey, className }: { sectionKey: string; className?: string }) {
  if (sectionKey === 'inboxes') return <InboxIcon className={className} />;
  const Icon = MODULE_ICONS[sectionKey] || LayoutDashboard;
  return <Icon className={className} aria-hidden />;
}
