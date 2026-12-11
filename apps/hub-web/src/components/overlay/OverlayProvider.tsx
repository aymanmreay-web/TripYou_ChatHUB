'use client';

/**
 * OverlayProvider + useOverlay — الخدمة الواحدة للتراكبات (القسم 15):
 * تفتح/تغلق Dialog وPanel وMenu، وتدير قاعدة المستوى الأولي الواحد
 * وحبس التركيز وEscape وإرجاع التركيز عبر البدائيات، وتقدّم ask()
 * الوعدية بديلاً عن window.confirm/alert. لا fixed inset-0 يدوي بعدها
 * في أي مكوّن مستهلك.
 */
import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Dialog } from './Dialog';
import { Panel } from './Panel';
import { Menu } from './Menu';
import { closeEntry, openEntry, primaryEntry, topEntry, type OverlayEntry } from '../../lib/overlay/stack';
import { canConfirmAsk, normalizeAskOptions, validateAskOptions } from '../../lib/overlay/ask';
import type {
  AskCancelReason,
  AskOptions,
  AskResolution,
  NormalizedAskOptions,
  OverlayKind,
} from '../../lib/overlay/types';

export interface OpenOverlayRequest {
  kind: OverlayKind;
  ariaLabel: string;
  content: React.ReactNode;
  title?: React.ReactNode;
  /** موضع Menu الحرّ بجانب عنصر الفتح. */
  menuStyle?: React.CSSProperties;
}

interface PendingAsk {
  opts: NormalizedAskOptions;
  resolve: (r: AskResolution) => void;
}

export interface OverlayContextValue {
  open: (req: OpenOverlayRequest) => string;
  close: (id?: string, reason?: AskCancelReason) => void;
  ask: (opts: AskOptions) => Promise<AskResolution>;
  hasOpenPrimary: boolean;
}

const OverlayContext = createContext<OverlayContextValue | null>(null);

interface EntryState extends OverlayEntry {
  req: OpenOverlayRequest;
}

function AskControls({
  pending,
  settle,
  inline,
}: {
  pending: PendingAsk;
  settle: (r: AskResolution) => void;
  inline?: boolean;
}) {
  const [typed, setTyped] = useState('');
  const { opts } = pending;
  const ok = canConfirmAsk(opts, typed);
  return (
    <div className={inline ? '' : 'mt-1'}>
      {opts.body ? <p className="text-sm leading-relaxed text-[var(--text-muted)]">{opts.body}</p> : null}
      {opts.requireType ? (
        <input
          data-autofocus
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          aria-label={`اكتب «${opts.requireType}» للتأكيد`}
          placeholder={`اكتب «${opts.requireType}» للتأكيد`}
          autoComplete="off"
          className="mt-3 min-h-[44px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 text-[var(--text-main)]"
        />
      ) : null}
      <div className="mt-4 flex gap-2">
        <button
          type="button"
          disabled={!ok}
          onClick={() => settle({ confirmed: true })}
          className={`min-h-[44px] flex-1 rounded-full px-4 font-semibold text-white disabled:opacity-50 ${
            opts.danger ? 'bg-[var(--bad)]' : 'bg-[var(--primary)]'
          }`}
        >
          {opts.confirmLabel}
        </button>
        {opts.extraLabel ? (
          <button
            type="button"
            onClick={() => settle({ confirmed: false, reason: 'extra' })}
            className="min-h-[44px] rounded-full border border-[var(--bad)] px-4 font-semibold text-[var(--bad)]"
          >
            {opts.extraLabel}
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => settle({ confirmed: false, reason: 'cancel' })}
          className="min-h-[44px] rounded-full bg-[var(--card-surface)] px-4 font-semibold text-[var(--text-main)]"
        >
          {opts.cancelLabel}
        </button>
      </div>
    </div>
  );
}

export function OverlayProvider({ children }: { children: React.ReactNode }) {
  const [entries, setEntries] = useState<EntryState[]>([]);
  const [pendingAsk, setPendingAsk] = useState<PendingAsk | null>(null);
  const counter = useRef(0);
  const askRef = useRef<PendingAsk | null>(null);

  const settleAsk = useCallback((r: AskResolution) => {
    const p = askRef.current;
    if (!p) return;
    askRef.current = null;
    setPendingAsk(null);
    p.resolve(r);
  }, []);

  const close = useCallback(
    (id?: string, reason: AskCancelReason = 'programmatic') => {
      setEntries((prev) => {
        const target = id || topEntry(prev)?.id;
        if (!target) return prev;
        return closeEntry(prev, target) as EntryState[];
      });
      void reason;
    },
    [],
  );

  const open = useCallback((req: OpenOverlayRequest) => {
    const id = `ov-${++counter.current}`;
    setEntries((prev) => {
      const { list, replacedId } = openEntry(prev, { id, kind: req.kind });
      if (replacedId && askRef.current) {
        // استُبدل الأولي الذي كان يحمل تأكيداً مضمّناً: يُحسم كـ«مستبدَل».
        settleAsk({ confirmed: false, reason: 'replaced' });
      }
      const byId = new Map(prev.map((e) => [e.id, e]));
      return list.map((e) => byId.get(e.id) || { ...e, req });
    });
    return id;
  }, [settleAsk]);

  const ask = useCallback(
    (raw: AskOptions) => {
      const errors = validateAskOptions(raw);
      if (errors.length) throw new Error(errors.join('؛ '));
      if (askRef.current) settleAsk({ confirmed: false, reason: 'replaced' });
      const opts = normalizeAskOptions(raw);
      return new Promise<AskResolution>((resolve) => {
        const p = { opts, resolve };
        askRef.current = p;
        setPendingAsk(p);
      });
    },
    [settleAsk],
  );

  const value = useMemo<OverlayContextValue>(
    () => ({ open, close, ask, hasOpenPrimary: primaryEntry(entries) !== null }),
    [open, close, ask, entries],
  );

  const primary = primaryEntry(entries);
  const askInline = pendingAsk && primary ? pendingAsk : null;

  return (
    <OverlayContext.Provider value={value}>
      {children}
      {entries.map((e) => {
        const isThisPrimary = primary?.id === e.id;
        const bar = isThisPrimary && askInline ? (
          <AskControls pending={askInline} settle={settleAsk} inline />
        ) : null;
        if (e.kind === 'dialog') {
          return (
            <Dialog
              key={e.id}
              open
              onClose={(reason) => close(e.id, reason)}
              ariaLabel={e.req.ariaLabel}
              title={e.req.title}
              panelClassName="max-w-md rounded-3xl p-5"
            >
              {e.req.content}
              {bar}
            </Dialog>
          );
        }
        if (e.kind === 'panel') {
          return (
            <Panel
              key={e.id}
              open
              onClose={(reason) => close(e.id, reason)}
              ariaLabel={e.req.ariaLabel}
              title={e.req.title}
              confirmBar={bar}
            >
              {e.req.content}
            </Panel>
          );
        }
        return (
          <Menu key={e.id} open onClose={() => close(e.id)} ariaLabel={e.req.ariaLabel} style={e.req.menuStyle}>
            {e.req.content}
          </Menu>
        );
      })}
      {pendingAsk && !askInline ? (
        <Dialog
          open
          onClose={(reason) => settleAsk({ confirmed: false, reason: reason || 'cancel' })}
          ariaLabel={pendingAsk.opts.title}
          panelClassName="max-w-md rounded-3xl p-5"
          title={
            <h2 className="flex items-center gap-2 text-lg font-bold text-[var(--text-main)]">
              {pendingAsk.opts.danger ? <AlertTriangle className="h-5 w-5 text-[var(--bad)]" aria-hidden /> : null}
              {pendingAsk.opts.title}
            </h2>
          }
        >
          <AskControls pending={pendingAsk} settle={settleAsk} />
        </Dialog>
      ) : null}
    </OverlayContext.Provider>
  );
}

export function useOverlay(): OverlayContextValue {
  const ctx = useContext(OverlayContext);
  if (!ctx) throw new Error('useOverlay must be used within an OverlayProvider');
  return ctx;
}
