/**
 * @task الحزمة الثانية — خدمة أصوات الواجهة (إرسال/استقبال/فرقعة).
 * المهمة: توليد النغمات عبر Web Audio دون أي ملفات صوتية، مع كتم
 * سريع محفوظ في localStorage وحده (قرار ملزم: الصوت استثناء محلي،
 * وبقية المظهر في قاعدة البيانات) واحترام كتم النظام متى أمكن:
 * لا صوت إن بقي سياق الصوت موقوفاً بعد محاولة الاستئناف، ولا
 * نغمة استقبال والصفحة مخفية.
 */

/** مفتاح الكتم المحلي الوحيد — واضح ومقصود به الصوت فقط. */
export const SOUND_MUTED_KEY = 'tripyou_sound_muted';

export type SoundKind = 'send' | 'receive' | 'pop';

let ctx: AudioContext | null = null;
let sessionMuted: boolean | null = null; // بديل جلسة إن حُجب التخزين
const listeners = new Set<(muted: boolean) => void>();

export function isSoundMuted(): boolean {
  if (sessionMuted !== null) return sessionMuted;
  try {
    return localStorage.getItem(SOUND_MUTED_KEY) === '1';
  } catch {
    return false;
  }
}

export function setSoundMuted(muted: boolean): void {
  sessionMuted = muted;
  try {
    if (muted) localStorage.setItem(SOUND_MUTED_KEY, '1');
    else localStorage.removeItem(SOUND_MUTED_KEY);
  } catch {
    // تجاهل — الكتم يعمل للجلسة عبر إشعار المستمعين أدناه
  }
  listeners.forEach((fn) => fn(muted));
}

export function toggleSoundMuted(): boolean {
  const next = !isSoundMuted();
  setSoundMuted(next);
  return next;
}

export function subscribeSoundMuted(fn: (muted: boolean) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function audioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const Ctor = window.AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  return ctx;
}

interface Tone {
  freq: number;
  at: number; // إزاحة البدء بالثواني
  dur: number;
  type: OscillatorType;
  gain: number;
}

/** نغمات قصيرة هادئة: صعود للإرسال، نزول ناعم للاستقبال، فرقعة لمس. */
const TONES: Record<SoundKind, Tone[]> = {
  send: [
    { freq: 660, at: 0, dur: 0.09, type: 'sine', gain: 0.08 },
    { freq: 880, at: 0.07, dur: 0.12, type: 'sine', gain: 0.08 },
  ],
  receive: [
    { freq: 880, at: 0, dur: 0.1, type: 'sine', gain: 0.07 },
    { freq: 660, at: 0.09, dur: 0.14, type: 'sine', gain: 0.07 },
  ],
  pop: [{ freq: 520, at: 0, dur: 0.05, type: 'triangle', gain: 0.06 }],
};

/**
 * تشغيل نغمة إن لم يكن الصوت مكتوماً. يُستدعى من حدث مستخدم أو
 * وصول رسالة؛ إن منع المتصفح/النظام الصوت بقي السياق موقوفاً
 * فنصمت بدل الإلحاح (احترام كتم النظام متى أمكن كشفه).
 */
export async function playSound(kind: SoundKind): Promise<void> {
  if (isSoundMuted()) return;
  if (kind === 'receive' && typeof document !== 'undefined' && document.hidden) return;
  const ac = audioContext();
  if (!ac) return;
  try {
    if (ac.state === 'suspended') await ac.resume();
    if (ac.state !== 'running') return;
    const start = ac.currentTime;
    for (const tone of TONES[kind]) {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = tone.type;
      osc.frequency.value = tone.freq;
      const t0 = start + tone.at;
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(tone.gain, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + tone.dur);
      osc.connect(gain).connect(ac.destination);
      osc.start(t0);
      osc.stop(t0 + tone.dur + 0.02);
    }
  } catch {
    // الصوت تحسين لا وظيفة — أي فشل صامت
  }
}

export const playSendSound = (): Promise<void> => playSound('send');
export const playReceiveSound = (): Promise<void> => playSound('receive');
export const playPopSound = (): Promise<void> => playSound('pop');
