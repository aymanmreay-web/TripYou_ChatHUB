/**
 * R-1 — مساعد مسارات التقارير: المصادقة وفرض النطاق خادمياً في مكان واحد
 * لمسارَي العرض والتصدير معاً، فلا يختلف رقم بين شاشة وملف.
 */
import { NextResponse } from 'next/server';
import { can, getCaller, type Caller } from '../serverAuth';
import {
  getReportDef,
  maxScopeFor,
  resolveScope,
  type ReportDef,
} from './catalog';
import { runReport } from './engine';
import { normalizeParams } from './params';
import { loadScopeContext } from './scope';
import { loadReportsSettings } from './settingsServer';
import type { ReportResult } from './types';

export interface ReportRequestOk {
  caller: Caller;
  def: ReportDef;
  result: ReportResult;
}

export async function loadReportForRequest(
  req: Request,
  key: string,
): Promise<ReportRequestOk | NextResponse> {
  const caller = await getCaller(req);
  if (!caller) {
    return NextResponse.json({ error: 'يجب تسجيل الدخول أولاً' }, { status: 401 });
  }
  const def = getReportDef(key);
  if (!def) {
    return NextResponse.json({ error: 'تقرير غير معروف' }, { status: 404 });
  }
  const maxScope = maxScopeFor({
    viewAll: can(caller, 'reports.view_all'),
    viewTeam: can(caller, 'reports.view_team'),
    viewOwn: can(caller, 'reports.view_own'),
  });
  if (!maxScope) {
    return NextResponse.json({ error: 'لا تملك أي صلاحية تقارير' }, { status: 403 });
  }
  if (def.minPermission && !can(caller, def.minPermission)) {
    return NextResponse.json(
      { error: `هذا التقرير يتطلب صلاحية ${def.minPermission}` },
      { status: 403 },
    );
  }
  if (def.gap) {
    return NextResponse.json(
      { error: def.gap.detail, gap: def.gap },
      { status: 422 },
    );
  }
  const url = new URL(req.url);
  const scope = resolveScope(def, maxScope, url.searchParams.get('scope'));
  if (!scope) {
    return NextResponse.json(
      { error: 'نطاق رؤيتك لا يشمل هذا التقرير' },
      { status: 403 },
    );
  }
  const normalized = normalizeParams(url.searchParams);
  if (!normalized.ok) {
    return NextResponse.json({ error: normalized.error }, { status: 400 });
  }
  try {
    const scopeCtx = await loadScopeContext(caller, scope);
    const settings = await loadReportsSettings();
    const result = await runReport(def, normalized.value, scopeCtx, settings.first_response_target_sec);
    return { caller, def, result };
  } catch (err: any) {
    console.error(`[reports] ${key} failed:`, err?.message || err);
    return NextResponse.json({ error: 'تعذّر حساب التقرير — حاول مجدداً' }, { status: 500 });
  }
}
