// بديل lib/access لاختبارات WP9: denyLine يرفض الخطوط المدرجة في
// globalThis.__DENY_LINES (مجموعة بأسماء النسخ) ويمرّر غيرها.
import { NextResponse } from 'next/server';

export async function denyLine(auth, instance, mode) {
  const denied = globalThis.__DENY_LINES;
  if (denied && denied.has(instance)) {
    return NextResponse.json(
      { error: `لا تصريح ${mode === 'send' ? 'إرسال' : 'قراءة'} على هذا الخط` },
      { status: 403 }
    );
  }
  return null;
}
export async function denyConversation() { return null; }
export function readableInstances() { return []; }
