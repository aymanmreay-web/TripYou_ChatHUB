/**
 * P10: صحة الخط من حالة اتصال Evolution — مصدر واحد لنقاط الصحة في
 * قائمة الصناديق وحبّة خط المؤلّف (مكتب + جوال). قبل P10 كانت النقطة في
 * قائمة الصناديق وحدها، وحبّة المؤلّف بلا نقطة، ونقطة قائمة خطوط المؤلّف
 * ترمز للإذن لا للاتصال.
 */
export type LineHealthKey = 'open' | 'connecting' | 'down';

export interface LineHealthMeta {
  key: LineHealthKey;
  dotClass: string;
  label: string;
}

export function lineHealthMeta(connectionStatus?: string | null): LineHealthMeta {
  if (connectionStatus === 'open') {
    return { key: 'open', dotClass: 'bg-emerald-500', label: 'متصل' };
  }
  if (connectionStatus === 'connecting') {
    return { key: 'connecting', dotClass: 'bg-amber-400', label: 'يعيد الاتصال…' };
  }
  return { key: 'down', dotClass: 'bg-rose-500', label: 'منقطع' };
}
