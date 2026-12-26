'use client';
/**
 * عناصر تخطيط اللابتوب في إعدادات المظهر: ملاءمة تلقائية لعرض قائمة
 * المحادثات وعرض تفاصيلها مع عرض يدوي بمنزلق عند إطفائها، وارتفاع
 * صف المحادثة بدرجات نظامية. القيم في تفضيل مظهر المستخدم بقاعدة
 * البيانات، والتطبيق فوري عبر محرك المظهر.
 */
import React from 'react';
import { RotateCcw } from 'lucide-react';
import { Segmented, Switch } from '../ui';
import { Button, Card } from '@tripyou/ui';
import type { AppearanceConfig } from '../../lib/appearance';

function Row({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 px-4 py-3.5 border-t border-[var(--border-subtle)] first:border-t-0">
      <b className="min-w-0 flex-1 text-[0.92em] font-semibold">{title}</b>
      <div className="flex items-center gap-2.5 shrink-0 max-w-[60%]">{children}</div>
    </div>
  );
}
function Slider({ value, min, max, onChange, label }: { value: number; min: number; max: number; onChange: (v: number) => void; label: string }) {
  const p = ((value - min) / (max - min)) * 100;
  return (
    <div className="flex items-center gap-2.5">
      <input type="range" className="rng" min={min} max={max} step={4} value={value}
        style={{ '--p': `${p}%` } as React.CSSProperties} aria-label={label}
        onChange={(e) => onChange(+e.target.value)} />
      <output className="tabular-nums text-[0.85em] text-[var(--text-muted)] min-w-[3.2em] text-end">{value}px</output>
    </div>
  );
}

export function DesktopLayoutControls({ cfg, patch, infoSide, onInfoSide }: {
  cfg: AppearanceConfig;
  patch: (p: Partial<AppearanceConfig>) => void;
  infoSide: 'end' | 'start';
  onInfoSide: (v: 'end' | 'start') => void;
}) {
  return (
    <Card>
      <Row title="ملاءمة تلقائية لعرض قائمة المحادثات">
        <Switch checked={cfg.listAutoFit} onChange={(v) => patch({ listAutoFit: v })} ariaLabel="ملاءمة تلقائية لعرض قائمة المحادثات" />
      </Row>
      {!cfg.listAutoFit && (
        <Row title="عرض قائمة المحادثات">
          <Slider value={cfg.listManualWidth} min={300} max={440} label="عرض قائمة المحادثات" onChange={(v) => patch({ listManualWidth: v })} />
        </Row>
      )}
      <Row title="ملاءمة تلقائية لعرض قائمة تفاصيل المحادثة">
        <Switch checked={cfg.infoAutoFit} onChange={(v) => patch({ infoAutoFit: v })} ariaLabel="ملاءمة تلقائية لعرض قائمة تفاصيل المحادثة" />
      </Row>
      {!cfg.infoAutoFit && (
        <Row title="عرض قائمة تفاصيل المحادثة">
          <Slider value={cfg.infoManualWidth} min={260} max={400} label="عرض قائمة تفاصيل المحادثة" onChange={(v) => patch({ infoManualWidth: v })} />
        </Row>
      )}
      <Row title="ارتفاع صف المحادثة في قائمة المحادثات">
        <Segmented ariaLabel="ارتفاع صف المحادثة" size="sm"
          options={[{ value: 'compact', label: 'مضغوط 56' }, { value: 'standard', label: 'قياسي 64' }, { value: 'comfortable', label: 'مريح 72' }, { value: 'spacious', label: 'واسع 80' }]}
          value={cfg.rowHeight} onChange={(v) => patch({ rowHeight: v })} />
      </Row>
      <Row title="جهة لوحة المعلومات">
        <Segmented ariaLabel="جهة لوحة المعلومات" size="sm"
          options={[{ value: 'end', label: 'النهاية' }, { value: 'start', label: 'البداية' }]}
          value={infoSide} onChange={onInfoSide} />
      </Row>
      <Row title="استعادة افتراضي التخطيط">
        <Button variant="ghost" size="sm" onClick={() => patch({ listAutoFit: true, listManualWidth: 340, infoAutoFit: true, infoManualWidth: 320, rowHeight: 'standard' })}>
          <RotateCcw className="w-3.5 h-3.5" /> استعادة
        </Button>
      </Row>
    </Card>
  );
}
