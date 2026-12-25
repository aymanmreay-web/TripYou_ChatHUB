/**
 * @task قائمة خصائص الرسالة الذكية كاملة الظهور
 * تفاعلات ورد مقتبس ونسخ وتحويل وتثبيت ومعلومات وتحديد وحذف بشواهد،
 * وقائمة مرسل المجموعة: إضافة لجهات الاتصال ونسخ الرقم. بلا ملاحظات
 * جانبية بجانب الحذف؛ المنع يظهر رسالة موحدة عند المحاولة.
 */
'use client';

import React, { useState } from 'react';
import {
  Copy, Forward, Info, ListChecks, Pin, Reply, Trash2, UserPlus,
} from 'lucide-react';
import type { V2ConvItem, V2Message } from './types';
import { V2SheetItem, V2SmartMenu } from './V2SmartMenu';
import { cleanDisplayName } from '../../lib/inbox-v2/waText';
import { canDeleteForEveryone } from '../../lib/inbox-v2/mapMessages';
import { addSenderToContactsApi, forwardMessageApi, pinMessageApi } from '../../lib/inbox-v2/actions';
import { notify } from '../overlay/notify';

const REACTIONS = ['❤️', '👍', '😂', '😮', '😢', '🙏'];

interface Props {
  conv: V2ConvItem;
  msg: V2Message;
  x: number;
  y: number;
  isGroupAdmin: boolean;
  conversations: V2ConvItem[];
  onClose: () => void;
  onReact: (msg: V2Message, emoji: string) => Promise<boolean>;
  onReply: (msg: V2Message) => void;
  onSelect: (msg: V2Message) => void;
  onDeleteForMe: (msg: V2Message) => Promise<boolean>;
  onDeleteForEveryone: (msg: V2Message) => Promise<boolean>;
}

export function V2MessageMenu(props: Props) {
  const { conv, msg } = props;
  const [forwarding, setForwarding] = useState(false);
  const [info, setInfo] = useState(false);
  const senderJid = msg.participant || '';

  const addContact = async () => {
    const { ok, json } = await addSenderToContactsApi(senderJid, msg.senderName);
    notify(ok
      ? { kind: 'success', title: 'أُضيف المرسل إلى جهات الاتصال.' }
      : { kind: 'error', title: json?.error || 'تعذّرت إضافة المرسل لجهات الاتصال.' });
    props.onClose();
  };

  const forwardTo = async (target: V2ConvItem) => {
    const { ok, json } = await forwardMessageApi(conv, msg, target.chatJid);
    notify(ok
      ? { kind: 'success', title: `حُوّلت الرسالة إلى ${target.title}.` }
      : { kind: 'error', title: json?.error || 'تعذّر تحويل الرسالة.' });
    props.onClose();
  };

  const pin = async () => {
    const { ok, json } = await pinMessageApi(conv, msg, true);
    notify(ok
      ? { kind: 'success', title: 'ثُبّتت الرسالة أعلى المحادثة.' }
      : { kind: 'error', title: json?.error || 'تعذّر تثبيت الرسالة.' });
    props.onClose();
  };

  return (
    <V2SmartMenu x={props.x} y={props.y} width={300} onClose={props.onClose}>
      <div className="flex items-center justify-between px-2 py-1">
        {REACTIONS.map((emoji) => (
          <button key={emoji} type="button" aria-label={`تفاعل ${emoji}`}
            className="grid h-[44px] w-[44px] place-items-center rounded-full text-lg transition-opacity duration-200 hover:opacity-70"
            onClick={async () => { await props.onReact(msg, emoji); props.onClose(); }}>{emoji}</button>
        ))}
      </div>
      {conv.isGroup && !msg.fromMe && senderJid && (
        <>
          <div className="px-2 py-1 text-[11px] font-extrabold" style={{ color: 'var(--ds-text-muted)' }}>
            المرسل: {cleanDisplayName(msg.senderName)}
          </div>
          <V2SheetItem label="إضافة المرسل إلى جهات الاتصال" color="var(--ds-sheet-cyan)" onClick={addContact}>
            <UserPlus className="h-[22px] w-[22px]" strokeWidth={1.75} />
          </V2SheetItem>
          {senderJid.endsWith('@s.whatsapp.net') && (
            <V2SheetItem label="نسخ رقم المرسل" color="var(--ds-sheet-slate)" onClick={() => {
              navigator.clipboard?.writeText(`+${senderJid.replace(/@.*$/, '')}`); props.onClose();
            }}>
              <Copy className="h-[22px] w-[22px]" strokeWidth={1.75} />
            </V2SheetItem>
          )}
        </>
      )}
      <V2SheetItem label="رد مقتبس" color="var(--ds-sheet-blue)" onClick={() => { props.onReply(msg); props.onClose(); }}>
        <Reply className="h-[22px] w-[22px]" strokeWidth={1.75} />
      </V2SheetItem>
      {msg.body && (
        <V2SheetItem label="نسخ النص" color="var(--ds-sheet-slate)" onClick={() => { navigator.clipboard?.writeText(msg.body); props.onClose(); }}>
          <Copy className="h-[22px] w-[22px]" strokeWidth={1.75} />
        </V2SheetItem>
      )}
      <V2SheetItem label="تحويل" color="var(--ds-sheet-teal)" onClick={() => setForwarding((v) => !v)}>
        <Forward className="h-[22px] w-[22px]" strokeWidth={1.75} />
      </V2SheetItem>
      {forwarding && (
        <div className="max-h-48 space-y-0.5 overflow-y-auto px-1">
          {props.conversations.filter((c) => c.id !== conv.id).slice(0, 30).map((c) => (
            <V2SheetItem key={c.id} label={c.title} desc={c.isGroup ? 'مجموعة' : 'محادثة'} color="var(--ds-sheet-teal)" onClick={() => forwardTo(c)}>
              <Forward className="h-[22px] w-[22px]" strokeWidth={1.75} />
            </V2SheetItem>
          ))}
          {props.conversations.length <= 1 && (
            <p className="px-2 py-1 text-[11px]" style={{ color: 'var(--ds-text-muted)' }}>لا محادثات أخرى للتحويل إليها</p>
          )}
        </div>
      )}
      <V2SheetItem label="تثبيت الرسالة" color="var(--ds-sheet-blue)" onClick={pin}>
        <Pin className="h-[22px] w-[22px]" strokeWidth={1.75} />
      </V2SheetItem>
      <V2SheetItem label="معلومات الرسالة" color="var(--ds-sheet-violet)" onClick={() => setInfo((v) => !v)}>
        <Info className="h-[22px] w-[22px]" strokeWidth={1.75} />
      </V2SheetItem>
      {info && (
        <div className="space-y-1 rounded-xl border px-3 py-2 text-[11px]"
          style={{ borderColor: 'var(--ds-border)', background: 'var(--ds-surface-muted)' }}>
          <div>المرسل: {msg.fromMe ? 'أنا' : cleanDisplayName(msg.senderName)}</div>
          <div>الوقت: <bdi dir="ltr" className="tabular-nums">{msg.timeLabel}</bdi></div>
          {msg.fromMe && <div>الحالة: {msg.status || 'sent'}</div>}
          {msg.isEdited && <div>معدّلة</div>}
          {msg.isForwarded && <div>محوّلة</div>}
        </div>
      )}
      <V2SheetItem label="تحديد" color="var(--ds-sheet-amber)" onClick={() => { props.onSelect(msg); props.onClose(); }}>
        <ListChecks className="h-[22px] w-[22px]" strokeWidth={1.75} />
      </V2SheetItem>
      <V2SheetItem label="حذف عندي" color="var(--ds-sheet-danger)" danger onClick={async () => { await props.onDeleteForMe(msg); props.onClose(); }}>
        <Trash2 className="h-[22px] w-[22px]" strokeWidth={1.75} />
      </V2SheetItem>
      {canDeleteForEveryone(msg, conv, props.isGroupAdmin) && (
        <V2SheetItem label="حذف لدى الجميع" color="var(--ds-sheet-danger)" danger onClick={async () => { await props.onDeleteForEveryone(msg); props.onClose(); }}>
          <Trash2 className="h-[22px] w-[22px]" strokeWidth={1.75} />
        </V2SheetItem>
      )}
    </V2SmartMenu>
  );
}
