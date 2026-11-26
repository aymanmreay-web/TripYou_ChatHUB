// tests/quiet-hours/test.ts
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

// apps/hub-web/src/lib/campaigns/protection.ts
var PROTECTION_KEY = "campaign_protection";
var DEFAULT_QUIET_HOURS = {
  enabled: true,
  from_hour: 22,
  to_hour: 8,
  timezone: "Asia/Damascus"
};
function normalizeQuietHours(raw) {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_QUIET_HOURS };
  const qh = raw;
  return {
    enabled: qh.enabled !== false,
    from_hour: Math.round(num(qh.from_hour, DEFAULT_QUIET_HOURS.from_hour, 0, 23)),
    to_hour: Math.round(num(qh.to_hour, DEFAULT_QUIET_HOURS.to_hour, 0, 24)),
    timezone: typeof qh.timezone === "string" && qh.timezone ? qh.timezone : DEFAULT_QUIET_HOURS.timezone
  };
}
function validateQuietHoursInput(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "\u062C\u0633\u0645 \u0627\u0644\u0637\u0644\u0628 \u063A\u064A\u0631 \u0635\u0627\u0644\u062D" };
  }
  const r = body;
  if (r.from_hour !== void 0 && !Number.isFinite(Number(r.from_hour))) {
    return { ok: false, error: "\u0633\u0627\u0639\u0629 \u0628\u062F\u0621 \u0627\u0644\u0647\u062F\u0648\u0621 \u063A\u064A\u0631 \u0635\u0627\u0644\u062D\u0629" };
  }
  if (r.to_hour !== void 0 && !Number.isFinite(Number(r.to_hour))) {
    return { ok: false, error: "\u0633\u0627\u0639\u0629 \u0627\u0646\u062A\u0647\u0627\u0621 \u0627\u0644\u0647\u062F\u0648\u0621 \u063A\u064A\u0631 \u0635\u0627\u0644\u062D\u0629" };
  }
  if (r.from_hour !== void 0 && r.to_hour !== void 0 && Number(r.from_hour) === Number(r.to_hour)) {
    return { ok: false, error: "\u0633\u0627\u0639\u0629 \u0627\u0644\u0628\u062F\u0621 \u0648\u0627\u0644\u0627\u0646\u062A\u0647\u0627\u0621 \u0645\u062A\u0637\u0627\u0628\u0642\u062A\u0627\u0646 \u2014 \u0627\u062E\u062A\u0631 \u0646\u0627\u0641\u0630\u0629 \u0647\u062F\u0648\u0621 \u0635\u0627\u0644\u062D\u0629" };
  }
  return { ok: true, value: normalizeQuietHours(r) };
}
var DEFAULT_PROTECTION = {
  approval_threshold: 500,
  approval_for_cold: true,
  global_freq_per_day: 1,
  global_freq_per_week: 3,
  cooldown_days: 0,
  forced_optout_line_cold: true,
  quiet_hours: { ...DEFAULT_QUIET_HOURS },
  breaker: {
    consecutive_failures: 3,
    failure_rate_window: 100,
    failure_rate_max: 0.1,
    optout_rate_max: 0.02,
    optout_min_sample: 50
  },
  warmup_curve: [
    { up_to_days: 2, cap: 50 },
    { up_to_days: 7, cap: 100 },
    { up_to_days: 14, cap: 200 },
    { up_to_days: 21, cap: 350 }
  ],
  min_health_for_campaign: 30
};
function num(v, fallback, min, max) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}
function normalizeWarmupCurve(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return DEFAULT_PROTECTION.warmup_curve.map((s) => ({ ...s }));
  const stages = raw.map((s) => ({
    up_to_days: Math.round(num(s?.up_to_days, 0, 1, 365)),
    cap: Math.round(num(s?.cap, 0, 1, 1e5))
  })).filter((s) => s.up_to_days > 0 && s.cap > 0).sort((a, b) => a.up_to_days - b.up_to_days);
  return stages.length > 0 ? stages : DEFAULT_PROTECTION.warmup_curve.map((s) => ({ ...s }));
}
function normalizeProtection(raw) {
  if (!raw || typeof raw !== "object") return structuredClone(DEFAULT_PROTECTION);
  const r = raw;
  const br = r.breaker || {};
  return {
    approval_threshold: Math.round(num(r.approval_threshold, DEFAULT_PROTECTION.approval_threshold, 0, 1e6)),
    approval_for_cold: r.approval_for_cold !== false,
    global_freq_per_day: Math.round(num(r.global_freq_per_day, 1, 0, 50)),
    global_freq_per_week: Math.round(num(r.global_freq_per_week, 3, 0, 200)),
    cooldown_days: Math.round(num(r.cooldown_days, 0, 0, 365)),
    forced_optout_line_cold: r.forced_optout_line_cold !== false,
    quiet_hours: normalizeQuietHours(r.quiet_hours),
    breaker: {
      consecutive_failures: Math.round(num(br.consecutive_failures, 3, 1, 50)),
      failure_rate_window: Math.round(num(br.failure_rate_window, 100, 10, 1e4)),
      failure_rate_max: num(br.failure_rate_max, 0.1, 0.01, 1),
      optout_rate_max: num(br.optout_rate_max, 0.02, 1e-3, 1),
      optout_min_sample: Math.round(num(br.optout_min_sample, 50, 1, 1e4))
    },
    warmup_curve: normalizeWarmupCurve(r.warmup_curve),
    min_health_for_campaign: Math.round(num(r.min_health_for_campaign, 30, 0, 100))
  };
}

// apps/hub-web/src/lib/campaigns/server.ts
async function loadProtection(q) {
  try {
    const rows = await q(`select value from hub.app_settings where key = $1`, [PROTECTION_KEY]);
    return normalizeProtection(rows[0]?.value);
  } catch {
    return normalizeProtection(null);
  }
}
async function loadQuietHours(q) {
  return (await loadProtection(q)).quiet_hours;
}
async function saveQuietHours(q, quietHours) {
  const current = await loadProtection(q);
  const next = { ...current, quiet_hours: normalizeQuietHours(quietHours) };
  await q(
    `insert into hub.app_settings (key, value) values ($1, $2::jsonb)
     on conflict (key) do update set value = $2::jsonb, updated_at = now()`,
    [PROTECTION_KEY, JSON.stringify(next)]
  );
  return next;
}

// apps/hub-web/src/lib/campaigns/pacing.ts
var PACING_PRESETS = {
  // حذرة: خط جديد أو جمهور بارد — دراسة §4-ب
  cautious: { delay_min_sec: 45, delay_max_sec: 90, batch_size: 15, batch_pause_min: 10 },
  // متوازنة: الافتراضية لجمهور مختلط
  balanced: { delay_min_sec: 20, delay_max_sec: 45, batch_size: 30, batch_pause_min: 5 },
  // سريعة: خط دافئ موثوق وجمهور مشترك متفاعل
  fast: { delay_min_sec: 8, delay_max_sec: 15, batch_size: 50, batch_pause_min: 3 }
};
var DEFAULT_PACING = {
  preset: "balanced",
  ...PACING_PRESETS.balanced,
  campaign_daily_cap: null
};
function inSendWindow(now, fromHour, toHour, timezone) {
  const h = Number(
    new Date(now).toLocaleString("en-GB", { hour: "2-digit", hour12: false, timeZone: timezone })
  );
  if (fromHour <= toHour) return h >= fromHour && h < toHour;
  return h >= fromHour || h < toHour;
}

// tests/quiet-hours/test.ts
var SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "apps", "hub-web", "src");
var read = (rel) => fs.readFileSync(path.join(SRC, rel), "utf8");
var passed = 0;
function check(name, fn) {
  return Promise.resolve().then(fn).then(() => {
    passed++;
    console.log(`  \u2713 ${name}`);
  }).catch((e) => {
    console.error(`  \u2717 ${name}
    ${e.message}`);
    process.exitCode = 1;
  });
}
function makeFakeQ(seed) {
  const store = /* @__PURE__ */ new Map();
  if (seed !== void 0) store.set("campaign_protection", seed);
  const q = async (sql, params) => {
    if (sql.startsWith("select value from hub.app_settings")) {
      const v = store.get(params[0]);
      return v === void 0 ? [] : [{ value: v }];
    }
    if (sql.startsWith("insert into hub.app_settings")) {
      store.set(params[0], JSON.parse(params[1]));
      return [];
    }
    throw new Error("unexpected sql: " + sql.slice(0, 60));
  };
  return { q, store };
}
function runnerBlocked(qh, now) {
  return qh.enabled && inSendWindow(now, qh.from_hour, qh.to_hour, qh.timezone || "Asia/Damascus");
}
async function main() {
  console.log("QUIET-HOURS \u2014 \u062A\u0637\u0628\u064A\u0639 \u0627\u0644\u0633\u064A\u0627\u0633\u0629 \u0648\u0627\u0644\u062A\u062D\u0642\u0642");
  await check("\u0627\u0644\u0627\u0641\u062A\u0631\u0627\u0636\u064A \u0627\u0644\u0645\u0639\u062A\u0645\u062F: 22:00\u201308:00 Asia/Damascus \u0645\u0641\u0639\u0651\u0644", () => {
    assert.deepEqual(DEFAULT_QUIET_HOURS, { enabled: true, from_hour: 22, to_hour: 8, timezone: "Asia/Damascus" });
    assert.deepEqual(normalizeProtection(null).quiet_hours, DEFAULT_QUIET_HOURS);
    assert.deepEqual(DEFAULT_PROTECTION.quiet_hours, DEFAULT_QUIET_HOURS);
  });
  await check("\u062A\u0637\u0628\u064A\u0639 \u0642\u064A\u0645\u0629 \u0641\u0627\u0633\u062F\u0629/\u0646\u0627\u0642\u0635\u0629 \u064A\u0639\u0648\u062F \u0628\u0627\u0644\u0627\u0641\u062A\u0631\u0627\u0636\u064A\u0627\u062A \u062D\u0642\u0644\u064B\u0627 \u062D\u0642\u0644\u064B\u0627", () => {
    assert.deepEqual(normalizeQuietHours(null), DEFAULT_QUIET_HOURS);
    assert.deepEqual(normalizeQuietHours("x"), DEFAULT_QUIET_HOURS);
    assert.deepEqual(normalizeQuietHours({ from_hour: 23 }), { enabled: true, from_hour: 23, to_hour: 8, timezone: "Asia/Damascus" });
    assert.equal(normalizeQuietHours({ from_hour: 99 }).from_hour, 23);
    assert.equal(normalizeQuietHours({ to_hour: -3 }).to_hour, 0);
    assert.equal(normalizeQuietHours({ enabled: false }).enabled, false);
  });
  await check("\u0627\u0644\u062A\u062D\u0642\u0642 \u064A\u0631\u0641\u0636 \u062C\u0633\u0645\u064B\u0627 \u063A\u064A\u0631 \u0635\u0627\u0644\u062D \u0648\u0628\u062F\u0621\u064B\u0627 \u064A\u0633\u0627\u0648\u064A \u0627\u0644\u0627\u0646\u062A\u0647\u0627\u0621", () => {
    assert.equal(validateQuietHoursInput(null).ok, false);
    assert.equal(validateQuietHoursInput([1]).ok, false);
    assert.equal(validateQuietHoursInput({ from_hour: "x" }).ok, false);
    assert.equal(validateQuietHoursInput({ from_hour: 5, to_hour: 5 }).ok, false);
    const ok = validateQuietHoursInput({ enabled: true, from_hour: 21, to_hour: 7, timezone: "Asia/Damascus" });
    assert.equal(ok.ok, true);
    if (ok.ok) assert.deepEqual(ok.value, { enabled: true, from_hour: 21, to_hour: 7, timezone: "Asia/Damascus" });
  });
  console.log("QUIET-HOURS \u2014 \u062A\u0639\u062F\u064A\u0644 \u2190 \u062D\u0641\u0638 \u2190 \u0645\u062E\u0632\u0651\u0646 \u2190 \u0645\u0633\u062A\u0647\u0644\u0643");
  await check("\u0645\u062E\u0632\u0646 \u0641\u0627\u0631\u063A: \u0627\u0644\u0642\u0631\u0627\u0621\u0629 \u062A\u0639\u064A\u062F \u0627\u0644\u0627\u0641\u062A\u0631\u0627\u0636\u064A (fallback)", async () => {
    const { q } = makeFakeQ();
    assert.deepEqual(await loadQuietHours(q), DEFAULT_QUIET_HOURS);
  });
  await check("\u0642\u0627\u0639\u062F\u0629 \u0645\u062A\u0639\u0630\u0651\u0631\u0629: \u0627\u0644\u0642\u0631\u0627\u0621\u0629 \u062A\u062A\u062F\u0647\u0648\u0631 \u0644\u0644\u0627\u0641\u062A\u0631\u0627\u0636\u064A \u0648\u0644\u0627 \u062A\u0631\u0645\u064A", async () => {
    const boom = (async () => {
      throw new Error("db down");
    });
    assert.deepEqual(await loadQuietHours(boom), DEFAULT_QUIET_HOURS);
  });
  await check("\u0627\u0644\u062D\u0641\u0638 \u064A\u063A\u064A\u0651\u0631 \u0627\u0644\u0642\u064A\u0645\u0629 \u0627\u0644\u0645\u062E\u0632\u0651\u0646\u0629 \u0648\u064A\u062D\u0641\u0638 \u0628\u0642\u064A\u0629 \u062D\u0642\u0648\u0644 \u0627\u0644\u062D\u0645\u0627\u064A\u0629", async () => {
    const { q, store } = makeFakeQ({ approval_threshold: 777, quiet_hours: { enabled: true, from_hour: 22, to_hour: 8, timezone: "Asia/Damascus" } });
    const edited = { enabled: true, from_hour: 10, to_hour: 12, timezone: "Asia/Damascus" };
    await saveQuietHours(q, edited);
    const stored = store.get("campaign_protection");
    assert.deepEqual(stored.quiet_hours, edited);
    assert.equal(stored.approval_threshold, 777);
    assert.deepEqual((await loadProtection(q)).quiet_hours, edited);
  });
  await check("\u0642\u0631\u0627\u0631 \u0627\u0644\u0645\u062D\u0631\u0643 \u064A\u0646\u0642\u0644\u0628 \u0628\u0627\u0644\u0642\u064A\u0645\u0629 \u0627\u0644\u0645\u0639\u062F\u0651\u0644\u0629 (\u0625\u062B\u0628\u0627\u062A \u0627\u0644\u0627\u0633\u062A\u0647\u0644\u0627\u0643)", async () => {
    const { q } = makeFakeQ();
    const now = /* @__PURE__ */ new Date("2026-11-26T08:00:00Z");
    assert.equal(runnerBlocked(await loadQuietHours(q), now), false);
    await saveQuietHours(q, { enabled: true, from_hour: 10, to_hour: 12, timezone: "Asia/Damascus" });
    assert.equal(runnerBlocked(await loadQuietHours(q), now), true);
    await saveQuietHours(q, { enabled: false, from_hour: 10, to_hour: 12, timezone: "Asia/Damascus" });
    assert.equal(runnerBlocked(await loadQuietHours(q), now), false);
  });
  console.log("QUIET-HOURS \u2014 \u0639\u0642\u0648\u062F \u0645\u0635\u062F\u0631\u064A\u0629 (\u0628\u0648\u0627\u0628\u0629 \u0627\u0644\u0645\u062F\u064A\u0631 \u0627\u0644\u0623\u0639\u0644\u0649 + \u0627\u0644\u0623\u0633\u0637\u062D)");
  await check("\u0645\u0633\u0627\u0631 API: \u0642\u0631\u0627\u0621\u0629 \u0648\u0643\u062A\u0627\u0628\u0629 \u0628\u0628\u0648\u0627\u0628\u0629 isSuper \u0648\u0631\u0641\u0636 403", () => {
    const route = read("app/api/settings/quiet-hours/route.ts");
    assert.match(route, /auth\.isSuper \? auth : SUPER_ONLY\(\)/);
    assert.match(route, /status: 403/);
    assert.equal((route.match(/requireSuper\(req\)/g) || []).length, 2);
    assert.match(route, /settings\.quiet_hours\.update/);
  });
  await check("\u0642\u0633\u0645 \u0627\u0644\u0625\u0639\u062F\u0627\u062F\u0627\u062A superOnly \u0641\u064A \u0627\u0644\u062A\u0639\u0631\u064A\u0641 \u0648\u0645\u062D\u0643\u0648\u0645 \u0628\u0640 isSuper \u0641\u064A \u0627\u0644\u0635\u0641\u062D\u0629 \u0648\u0627\u0644\u062C\u0648\u0627\u0644", () => {
    const centre = read("lib/settings/centre.ts");
    assert.match(centre, /key: 'quiet-hours', label: 'ساعات الهدوء', superOnly: true/);
    const page = read("app/settings/page.tsx");
    assert.match(page, /section === 'quiet-hours' && isSuper && <QuietHoursSettings \/>/);
    const mobile = read("components/mobile/MobileSettings.tsx");
    assert.match(mobile, /key: 'quiet-hours', label: 'ساعات الهدوء', icon: MoonStar, superOnly: true/);
    assert.match(mobile, /section === 'quiet-hours' && isSuper && <QuietHoursSettings \/>/);
  });
  await check("\u0645\u0633\u0627\u0631 \u062D\u0645\u0627\u064A\u0629 \u0627\u0644\u062D\u0645\u0644\u0627\u062A \u064A\u062B\u0628\u0651\u062A \u0633\u0627\u0639\u0627\u062A \u0627\u0644\u0647\u062F\u0648\u0621 \u0627\u0644\u0645\u062E\u0632\u0651\u0646\u0629 (\u0644\u0627 \u062A\u0639\u062F\u064A\u0644 \u0645\u0646 \u0647\u0646\u0627\u0643)", () => {
    const route = read("app/api/settings/campaign-protection/route.ts");
    assert.match(route, /valid\.value\.quiet_hours = \(await loadProtection\(q\)\)\.quiet_hours/);
    const panel = read("components/settings/CampaignProtectionSettings.tsx");
    assert.ok(!panel.includes("set({ quiet_hours"), "\u0645\u062D\u0631\u0651\u0631 \u0627\u0644\u0647\u062F\u0648\u0621 \u0623\u064F\u0632\u064A\u0644 \u0645\u0646 \u0634\u0627\u0634\u0629 \u0627\u0644\u062D\u0645\u0627\u064A\u0629");
    assert.ok(panel.includes("\u0644\u0644\u0639\u0631\u0636 \u0641\u0642\u0637"), "\u0627\u0644\u0647\u062F\u0648\u0621 \u064A\u0638\u0647\u0631 \u0644\u0644\u0639\u0631\u0636 \u0641\u0642\u0637 \u0641\u064A \u0634\u0627\u0634\u0629 \u0627\u0644\u062D\u0645\u0627\u064A\u0629");
  });
  await check("\u0627\u0644\u0645\u0633\u062A\u0647\u0644\u0643 \u0627\u0644\u062D\u0642\u064A\u0642\u064A: campaignRunner \u064A\u0642\u0631\u0623 settings.quiet_hours", () => {
    const runner = read("lib/campaignRunner.ts");
    assert.match(runner, /const qh = settings\.quiet_hours/);
    assert.match(runner, /qh\?\.enabled && pure\.pacing\.inSendWindow\(now, qh\.from_hour, qh\.to_hour/);
  });
  await check("\u0645\u0643\u0648\u0651\u0646 \u0627\u0644\u0642\u0633\u0645: \u062D\u0642\u0648\u0644 \u0642\u0627\u0628\u0644\u0629 \u0644\u0644\u062A\u0639\u062F\u064A\u0644 \u0648\u062D\u0641\u0638 \u0639\u0628\u0631 ask/notify", () => {
    const comp = read("components/settings/QuietHoursSettings.tsx");
    assert.match(comp, /from_hour: Number\(e\.target\.value\)/);
    assert.match(comp, /to_hour: Number\(e\.target\.value\)/);
    assert.match(comp, /enabled: e\.target\.checked/);
    assert.match(comp, /fetch\('\/api\/settings\/quiet-hours'/);
    assert.ok(!/window\.(confirm|alert|prompt)/.test(comp), "\u0644\u0627 \u062D\u0648\u0627\u0631\u0627\u062A \u0645\u062A\u0635\u0641\u062D \u0623\u0635\u0644\u064A\u0629");
  });
  console.log(`
QUIET-HOURS: ${passed} \u0641\u062D\u0635\u0627\u064B \u0646\u0627\u062C\u062D\u0627\u064B${process.exitCode ? " (\u0645\u0639 \u0625\u062E\u0641\u0627\u0642\u0627\u062A \u0623\u0639\u0644\u0627\u0647)" : ""}`);
  if (!process.exitCode && passed < 12) {
    console.error("\u0639\u062F\u062F \u0627\u0644\u0641\u062D\u0648\u0635 \u0623\u0642\u0644 \u0645\u0646 \u0627\u0644\u0645\u062A\u0648\u0642\u0639");
    process.exitCode = 1;
  }
}
void main();
