'use client';

/**
 * محرر الصورة الشخصية (المرحلة 10: رفع وقص الصورة) — نافذة Dialog من
 * نظام التراكبات الموحد (المرحلة 2). اختيار صورة، تكبير وإزاحة عبر
 * منزلقات، ثم قصّ مربع 256×256 ورفعه. حسابات القصّ في
 * lib/profile/avatarCrop (نقية ومختبَرة).
 */
import React, { useEffect, useRef, useState } from 'react';
import { Camera, Loader2, Upload } from 'lucide-react';
import { Dialog } from '../overlay/Dialog';
import { notify } from '../overlay/notify';
import {
  DEFAULT_CROP,
  clampCropState,
  computeCropRect,
  type CropState,
} from '../../lib/profile/avatarCrop';
import { uploadAvatarImage, setMyAvatarUrl } from '../../lib/profile/avatar';

const VIEW = 264;
const OUT = 256;

export function AvatarEditor({
  open,
  onClose,
  staffId,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  staffId: string;
  onSaved: () => void;
}) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [crop, setCrop] = useState<CropState>(DEFAULT_CROP);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setImg(null);
      setCrop(DEFAULT_CROP);
      setError(null);
      setSaving(false);
    }
  }, [open ]);

  // إعادة رسم المعاينة عند تغيّر الصورة أو القصّ
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !img) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = computeCropRect(img.naturalWidth, img.naturalHeight, crop);
    ctx.clearRect(0, 0, VIEW, VIEW);
    ctx.drawImage(img, rect.sx, rect.sy, rect.side, rect.side, 0, 0, VIEW, VIEW);
  }, [img, crop]);

  const pickFile = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('اختر ملف صورة صالحاً');
      return;
    }
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      setImg(image);
      setCrop(DEFAULT_CROP);
      setError(null);
    };
    image.onerror = () => setError('تعذّر قراءة الصورة');
    image.src = url;
  };

  const save = async () => {
    if (!img) return;
    setSaving(true);
    setError(null);
    try {
      const rect = computeCropRect(img.naturalWidth, img.naturalHeight, crop);
      const out = document.createElement('canvas');
      out.width = OUT;
      out.height = OUT;
      const ctx = out.getContext('2d');
      if (!ctx) throw new Error('تعذّر تجهيز الصورة');
      ctx.drawImage(img, rect.sx, rect.sy, rect.side, rect.side, 0, 0, OUT, OUT);
      const blob = await new Promise<Blob | null>((res) => out.toBlob(res, 'image/png'));
      if (!blob) throw new Error('تعذّر تجهيز الصورة');
      const url = await uploadAvatarImage(staffId, blob);
      await setMyAvatarUrl(url);
      notify({ title: 'تم تحديث صورتك الشخصية', kind: 'success' });
      onSaved();
      onClose();
    } catch (e: any) {
      setError(e?.message || 'تعذّر حفظ الصورة');
    } finally {
      setSaving(false);
    }
  };

  const sliderCls = 'w-full accent-[var(--accent)] min-h-[44px]';
  const set = (patch: Partial<CropState>) => setCrop((c) => clampCropState({ ...c, ...patch }));

  return (
    <Dialog open={open} onClose={() => onClose()} ariaLabel="تحرير الصورة الشخصية" title={<h2 className="text-base font-bold text-[var(--text-main)]">الصورة الشخصية</h2>} panelClassName="max-w-md rounded-3xl p-5">
      <div className="space-y-4">
        <div className="flex justify-center">
          {img ? (
            <canvas ref={canvasRef} width={VIEW} height={VIEW} className="rounded-full border border-[var(--border-subtle)]" aria-label="معاينة القص" />
          ) : (
            <div className="flex h-[264px] w-[264px] items-center justify-center rounded-full border border-dashed border-[var(--border-subtle)] text-[var(--text-muted)]">
              <Camera className="h-10 w-10" aria-hidden />
            </div>
          )}
        </div>

        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => pickFile(e.target.files?.[0])} />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[var(--card-surface)] px-4 font-semibold text-[var(--text-main)]"
        >
          <Upload className="h-4 w-4" aria-hidden /> {img ? 'اختيار صورة أخرى' : 'اختيار صورة'}
        </button>

        {img && (
          <div className="space-y-1">
            <label className="block">
              <span className="text-xs font-semibold text-[var(--text-muted)]">التكبير</span>
              <input type="range" min={1} max={3} step={0.05} value={crop.scale} onChange={(e) => set({ scale: Number(e.target.value) })} className={sliderCls} aria-label="التكبير" />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-[var(--text-muted)]">الإزاحة الأفقية</span>
              <input type="range" min={-1} max={1} step={0.02} value={crop.offsetX} onChange={(e) => set({ offsetX: Number(e.target.value) })} className={sliderCls} aria-label="الإزاحة الأفقية" />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-[var(--text-muted)]">الإزاحة العمودية</span>
              <input type="range" min={-1} max={1} step={0.02} value={crop.offsetY} onChange={(e) => set({ offsetY: Number(e.target.value) })} className={sliderCls} aria-label="الإزاحة العمودية" />
            </label>
          </div>
        )}

        {error && <p role="alert" className="text-sm text-[var(--bad)]">{error}</p>}

        <div className="flex gap-2">
          <button
            type="button"
            onClick={save}
            disabled={!img || saving}
            className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-full bg-[var(--accent)] px-5 font-semibold text-white disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
            {saving ? 'جارٍ الحفظ…' : 'حفظ الصورة'}
          </button>
          <button type="button" onClick={() => onClose()} className="min-h-[44px] rounded-full bg-[var(--card-surface)] px-5 font-semibold text-[var(--text-main)]">
            إلغاء
          </button>
        </div>
      </div>
    </Dialog>
  );
}
