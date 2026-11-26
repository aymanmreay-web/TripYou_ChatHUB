// tests/campaigns/test.ts
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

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
function num(v, fallback, min, max) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}
function normalizePacing(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const preset = ["cautious", "balanced", "fast", "custom"].includes(r.preset) ? r.preset : "balanced";
  const base = preset !== "custom" ? PACING_PRESETS[preset] : PACING_PRESETS.balanced;
  let delayMin = num(r.delay_min_sec, base.delay_min_sec, 3, 3600);
  let delayMax = num(r.delay_max_sec, base.delay_max_sec, 3, 3600);
  if (delayMax < delayMin) [delayMin, delayMax] = [delayMax, delayMin];
  const capRaw = r.campaign_daily_cap;
  return {
    preset,
    delay_min_sec: delayMin,
    delay_max_sec: delayMax,
    batch_size: Math.round(num(r.batch_size, base.batch_size, 1, 500)),
    batch_pause_min: num(r.batch_pause_min, base.batch_pause_min, 0, 240),
    campaign_daily_cap: capRaw === null || capRaw === void 0 || capRaw === "" ? null : Math.round(num(capRaw, 0, 1, 1e6)) || null
  };
}
function avgDelaySec(p) {
  return (p.delay_min_sec + p.delay_max_sec) / 2;
}
function perLineRatePerMin(p) {
  const avg = avgDelaySec(p);
  const delayRate = 60 / avg;
  const cycleSec = p.batch_size * avg + p.batch_pause_min * 60;
  const batchRate = cycleSec > 0 ? p.batch_size / cycleSec * 60 : delayRate;
  return Math.min(delayRate, batchRate);
}
function estimateDuration(opts) {
  const recipients = Math.max(0, Math.round(opts.recipients));
  const lines = opts.line_daily_caps.length;
  const rate = perLineRatePerMin(opts.pacing) * Math.max(1, lines);
  const sumCaps = opts.line_daily_caps.reduce((a, b) => a + Math.max(0, b), 0);
  const totalDailyCap = opts.pacing.campaign_daily_cap ? Math.min(sumCaps, opts.pacing.campaign_daily_cap) : sumCaps;
  const sendHours = rate > 0 ? recipients / rate / 60 : Infinity;
  const windowH = Math.max(1, opts.window_hours_per_day);
  const daysByWindow = Math.max(1, Math.ceil(sendHours / windowH));
  const daysByCap = totalDailyCap > 0 ? Math.max(1, Math.ceil(recipients / totalDailyCap)) : 1;
  const totalDays = Math.max(daysByWindow, daysByCap);
  let binding = "none";
  if (totalDays > 1) binding = daysByCap >= daysByWindow ? "daily_cap" : "window";
  return {
    recipients,
    lines,
    combined_rate_per_min: Math.round(rate * 100) / 100,
    send_hours: Math.round(sendHours * 10) / 10,
    total_daily_cap: totalDailyCap,
    days_by_daily_cap: daysByCap,
    days_by_window: daysByWindow,
    total_days: totalDays,
    binding,
    binding_label: binding === "daily_cap" ? "\u0627\u0644\u0642\u064A\u062F \u0627\u0644\u0631\u0627\u0628\u0637: \u0627\u0644\u0633\u0642\u0641 \u0627\u0644\u064A\u0648\u0645\u064A \u0644\u0644\u062E\u0637\u0648\u0637" : binding === "window" ? "\u0627\u0644\u0642\u064A\u062F \u0627\u0644\u0631\u0627\u0628\u0637: \u0646\u0627\u0641\u0630\u0629 \u0627\u0644\u0625\u0631\u0633\u0627\u0644 \u0648\u0627\u0644\u0645\u0639\u062F\u0644" : "\u062A\u0646\u062A\u0647\u064A \u0627\u0644\u064A\u0648\u0645 \u062F\u0627\u062E\u0644 \u0627\u0644\u0646\u0627\u0641\u0630\u0629"
  };
}
function seededRng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = s * 1664525 + 1013904223 >>> 0;
    return s / 4294967296;
  };
}
function randomDelaySec(p, rng = Math.random) {
  return p.delay_min_sec + rng() * (p.delay_max_sec - p.delay_min_sec);
}
function planSchedule(count, p, rng = Math.random) {
  const out = [];
  let t = 0;
  for (let i = 0; i < count; i++) {
    if (i > 0) {
      t += randomDelaySec(p, rng);
      if (i % p.batch_size === 0) t += p.batch_pause_min * 60;
    }
    out.push(Math.round(t));
  }
  return out;
}
function inSendWindow(now, fromHour, toHour, timezone) {
  const h = Number(
    new Date(now).toLocaleString("en-GB", { hour: "2-digit", hour12: false, timeZone: timezone })
  );
  if (fromHour <= toHour) return h >= fromHour && h < toHour;
  return h >= fromHour || h < toHour;
}
function windowHours(fromHour, toHour) {
  const d = toHour - fromHour;
  return d > 0 ? d : d + 24;
}

// apps/hub-web/src/lib/campaigns/rotation.ts
function assignRoundRobin(count, lines) {
  if (lines.length === 0) return [];
  const out = [];
  for (let i = 0; i < count; i++) out.push(lines[i % lines.length].instance);
  return out;
}
function assignHealthWeighted(count, lines) {
  const usable = lines.filter((l) => l.weight > 0);
  if (usable.length === 0) return assignRoundRobin(count, lines);
  if (usable.length === 1) return Array.from({ length: count }, () => usable[0].instance);
  const total = usable.reduce((a, l) => a + l.weight, 0);
  const current = usable.map(() => 0);
  const out = [];
  for (let i = 0; i < count; i++) {
    let best = 0;
    for (let j = 0; j < usable.length; j++) {
      current[j] += usable[j].weight;
      if (current[j] > current[best]) best = j;
    }
    current[best] -= total;
    out.push(usable[best].instance);
  }
  return out;
}
function assignRandom(count, lines, rng) {
  if (lines.length === 0) return [];
  const out = [];
  for (let i = 0; i < count; i++) {
    const idx = Math.min(lines.length - 1, Math.floor(rng() * lines.length));
    out.push(lines[idx].instance);
  }
  return out;
}
function assignLines(count, lines, strategy, rng = Math.random) {
  if (count <= 0 || lines.length === 0) return [];
  switch (strategy) {
    case "health_weighted":
      return assignHealthWeighted(count, lines);
    case "random":
      return assignRandom(count, lines, rng);
    case "round_robin":
    default:
      return assignRoundRobin(count, lines);
  }
}
function distributionOf(assignments) {
  const out = {};
  for (const a of assignments) out[a] = (out[a] || 0) + 1;
  return out;
}

// apps/hub-web/src/lib/campaigns/breaker.ts
var FRESH_BREAKER = {
  tripped: false,
  tripped_at: null,
  reason: null,
  consecutive_failures: 0,
  window_sent: 0,
  window_failed: 0,
  window_optouts: 0
};
function normalizeBreaker(raw) {
  if (!raw || typeof raw !== "object") return { ...FRESH_BREAKER };
  const r = raw;
  const n = (v, d) => Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : d;
  return {
    tripped: r.tripped === true,
    tripped_at: typeof r.tripped_at === "string" ? r.tripped_at : null,
    reason: typeof r.reason === "string" ? r.reason : null,
    consecutive_failures: n(r.consecutive_failures, 0),
    window_sent: n(r.window_sent, 0),
    window_failed: n(r.window_failed, 0),
    window_optouts: n(r.window_optouts, 0)
  };
}
function recordOutcome(state, outcome, settings, now) {
  const s = { ...state };
  if (outcome === "sent") {
    s.consecutive_failures = 0;
    s.window_sent += 1;
  } else if (outcome === "failed") {
    s.consecutive_failures += 1;
    s.window_failed += 1;
  } else if (outcome === "optout") {
    s.consecutive_failures = 0;
    s.window_sent += 1;
    s.window_optouts += 1;
  }
  if (s.tripped) return { state: s, just_tripped: false, trip_reason: null };
  const cfg = settings.breaker;
  let reason = null;
  if (s.consecutive_failures >= cfg.consecutive_failures) {
    reason = `${s.consecutive_failures} \u0623\u062E\u0637\u0627\u0621 \u0625\u0631\u0633\u0627\u0644 \u0645\u062A\u062A\u0627\u0644\u064A\u0629 (\u062D\u062F \u0627\u0644\u062D\u0627\u0631\u0633 ${cfg.consecutive_failures})`;
  } else {
    const attempts = s.window_sent + s.window_failed;
    if (attempts >= cfg.failure_rate_window) {
      const rate = s.window_failed / attempts;
      if (rate > cfg.failure_rate_max) {
        reason = `\u0645\u0639\u062F\u0644 \u0641\u0634\u0644 ${(rate * 100).toFixed(1)}% \u0641\u064A \u0622\u062E\u0631 ${attempts} \u0645\u062D\u0627\u0648\u0644\u0629 \u064A\u062A\u062C\u0627\u0648\u0632 \u0627\u0644\u062D\u062F ${(cfg.failure_rate_max * 100).toFixed(0)}%`;
      }
    }
  }
  if (reason) {
    s.tripped = true;
    s.tripped_at = now.toISOString();
    s.reason = reason;
    return { state: s, just_tripped: true, trip_reason: reason };
  }
  return { state: s, just_tripped: false, trip_reason: null };
}
function campaignBreakerCheck(sent, optouts, settings) {
  const cfg = settings.breaker;
  if (sent >= cfg.optout_min_sample && sent > 0) {
    const rate = optouts / sent;
    if (rate > cfg.optout_rate_max) {
      return {
        tripped: true,
        reason: `\u0645\u0639\u062F\u0644 \u0627\u0646\u0633\u062D\u0627\u0628 ${(rate * 100).toFixed(2)}% \u0645\u0646 ${sent} \u0631\u0633\u0627\u0644\u0629 \u064A\u062A\u062C\u0627\u0648\u0632 \u062D\u062F \u0627\u0644\u062D\u0645\u0644\u0629 ${(cfg.optout_rate_max * 100).toFixed(0)}% \u2014 \u0623\u064F\u0648\u0642\u0641\u062A \u0644\u0644\u0645\u0631\u0627\u062C\u0639\u0629`
      };
    }
  }
  return { tripped: false, reason: null };
}

// apps/hub-web/src/lib/campaigns/health.ts
var HEALTH_BAND_LABELS = {
  healthy: "\u0633\u0644\u064A\u0645\u0629",
  good: "\u062C\u064A\u062F\u0629",
  fragile: "\u0647\u0634\u0651\u0629",
  risky: "\u062E\u0637\u0631"
};
function clamp01(v) {
  if (!Number.isFinite(v)) return 0;
  return Math.min(1, Math.max(0, v));
}
function computeLineHealth(input, minForCampaign = 30) {
  const components = [];
  let score = 100;
  const failRate = clamp01(input.failure_rate_7d);
  const failPenalty = Math.min(40, failRate * 400);
  if (failPenalty > 0) {
    components.push({
      key: "failure_rate",
      label: "\u0645\u0639\u062F\u0644 \u0641\u0634\u0644 \u0627\u0644\u0625\u0631\u0633\u0627\u0644 (7 \u0623\u064A\u0627\u0645)",
      effect: -Math.round(failPenalty),
      detail: `${(failRate * 100).toFixed(1)}% \u0645\u0646 \u0645\u062D\u0627\u0648\u0644\u0627\u062A \u0627\u0644\u0625\u0631\u0633\u0627\u0644 \u0641\u0634\u0644\u062A`
    });
    score -= failPenalty;
  }
  const optRate = clamp01(input.optout_rate_7d);
  const optPenalty = Math.min(25, optRate * 1250);
  if (optPenalty > 0) {
    components.push({
      key: "optout_rate",
      label: "\u0645\u0639\u062F\u0644 \u0627\u0644\u0627\u0646\u0633\u062D\u0627\u0628 (7 \u0623\u064A\u0627\u0645)",
      effect: -Math.round(optPenalty),
      detail: `${(optRate * 100).toFixed(2)}% \u0645\u0646 \u0627\u0644\u0645\u0633\u062A\u0644\u0645\u064A\u0646 \u0627\u0646\u0633\u062D\u0628\u0648\u0627`
    });
    score -= optPenalty;
  }
  const evPenalty = Math.min(21, Math.max(0, input.negative_events_7d) * 7);
  if (evPenalty > 0) {
    components.push({
      key: "negative_events",
      label: "\u0623\u062D\u062F\u0627\u062B \u0633\u0644\u0628\u064A\u0629 \u0639\u0644\u0649 \u0627\u0644\u062E\u0637 (7 \u0623\u064A\u0627\u0645)",
      effect: -evPenalty,
      detail: `${input.negative_events_7d} \u062D\u062F\u062B \u062D\u0638\u0631/\u0627\u0646\u0642\u0637\u0627\u0639 \u0645\u0633\u062C\u0644`
    });
    score -= evPenalty;
  }
  if (input.in_warmup) {
    components.push({
      key: "warmup",
      label: "\u0627\u0644\u062E\u0637 \u0641\u064A \u0641\u062A\u0631\u0629 \u0627\u0644\u062A\u0633\u062E\u064A\u0646",
      effect: -10,
      detail: "\u0633\u0642\u0648\u0641 \u0645\u062E\u0641\u0651\u0636\u0629 \u062D\u062A\u0649 \u0627\u0643\u062A\u0645\u0627\u0644 \u0627\u0644\u062A\u0633\u062E\u064A\u0646"
    });
    score -= 10;
  }
  const replyBonus = Math.min(10, clamp01(input.reply_ratio_7d) * 33);
  if (replyBonus >= 1) {
    components.push({
      key: "reply_ratio",
      label: "\u0646\u0633\u0628\u0629 \u0627\u0644\u0631\u062F\u0648\u062F (\u0625\u0634\u0627\u0631\u0629 \u062A\u0641\u0627\u0639\u0644)",
      effect: Math.round(replyBonus),
      detail: `\u0627\u0644\u0648\u0627\u0631\u062F \u064A\u0639\u0627\u062F\u0644 ${(clamp01(input.reply_ratio_7d) * 100).toFixed(0)}% \u0645\u0646 \u0627\u0644\u0635\u0627\u062F\u0631`
    });
    score += replyBonus;
  }
  score = Math.max(0, Math.min(100, Math.round(score)));
  let statusCap = 100;
  let statusNote = null;
  if (input.status === "banned") {
    statusCap = 0;
    statusNote = "\u0627\u0644\u062E\u0637 \u0645\u062D\u0638\u0648\u0631 \u2014 \u062E\u0627\u0631\u062C \u0623\u064A \u062D\u0645\u0644\u0629";
  } else if (input.status === "disconnected" || input.status === "retired") {
    statusCap = 20;
    statusNote = "\u0627\u0644\u062E\u0637 \u063A\u064A\u0631 \u0645\u062A\u0635\u0644 \u062D\u0627\u0644\u064A\u0627\u064B";
  } else if (input.status !== "connected") {
    statusCap = 40;
    statusNote = "\u0627\u0644\u062E\u0637 \u0644\u064A\u0633 \u0641\u064A \u062D\u0627\u0644\u0629 \u0627\u062A\u0635\u0627\u0644 \u0645\u0633\u062A\u0642\u0631\u0629";
  }
  if (statusNote) {
    components.push({ key: "status", label: "\u062D\u0627\u0644\u0629 \u0627\u0644\u0627\u062A\u0635\u0627\u0644", effect: 0, detail: statusNote });
    score = Math.min(score, statusCap);
  }
  const band = score >= 75 ? "healthy" : score >= 50 ? "good" : score >= 30 ? "fragile" : "risky";
  const eligible = input.status === "connected" && score >= minForCampaign;
  return {
    score,
    band,
    band_label: HEALTH_BAND_LABELS[band],
    components,
    eligible_for_campaign: eligible,
    exclusion_reason: eligible ? null : input.status !== "connected" ? statusNote || "\u0627\u0644\u062E\u0637 \u063A\u064A\u0631 \u0645\u062A\u0635\u0644" : `\u062F\u0631\u062C\u0629 \u0627\u0644\u0635\u062D\u0629 ${score} \u062F\u0648\u0646 \u0627\u0644\u062D\u062F \u0627\u0644\u0623\u062F\u0646\u0649 \u0644\u0644\u062D\u0645\u0644\u0627\u062A ${minForCampaign}`
  };
}

// apps/hub-web/src/lib/campaigns/protection.ts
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
    from_hour: Math.round(num2(qh.from_hour, DEFAULT_QUIET_HOURS.from_hour, 0, 23)),
    to_hour: Math.round(num2(qh.to_hour, DEFAULT_QUIET_HOURS.to_hour, 0, 24)),
    timezone: typeof qh.timezone === "string" && qh.timezone ? qh.timezone : DEFAULT_QUIET_HOURS.timezone
  };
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
function num2(v, fallback, min, max) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}
function normalizeWarmupCurve(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return DEFAULT_PROTECTION.warmup_curve.map((s) => ({ ...s }));
  const stages = raw.map((s) => ({
    up_to_days: Math.round(num2(s?.up_to_days, 0, 1, 365)),
    cap: Math.round(num2(s?.cap, 0, 1, 1e5))
  })).filter((s) => s.up_to_days > 0 && s.cap > 0).sort((a, b) => a.up_to_days - b.up_to_days);
  return stages.length > 0 ? stages : DEFAULT_PROTECTION.warmup_curve.map((s) => ({ ...s }));
}
function normalizeProtection(raw) {
  if (!raw || typeof raw !== "object") return structuredClone(DEFAULT_PROTECTION);
  const r = raw;
  const br = r.breaker || {};
  return {
    approval_threshold: Math.round(num2(r.approval_threshold, DEFAULT_PROTECTION.approval_threshold, 0, 1e6)),
    approval_for_cold: r.approval_for_cold !== false,
    global_freq_per_day: Math.round(num2(r.global_freq_per_day, 1, 0, 50)),
    global_freq_per_week: Math.round(num2(r.global_freq_per_week, 3, 0, 200)),
    cooldown_days: Math.round(num2(r.cooldown_days, 0, 0, 365)),
    forced_optout_line_cold: r.forced_optout_line_cold !== false,
    quiet_hours: normalizeQuietHours(r.quiet_hours),
    breaker: {
      consecutive_failures: Math.round(num2(br.consecutive_failures, 3, 1, 50)),
      failure_rate_window: Math.round(num2(br.failure_rate_window, 100, 10, 1e4)),
      failure_rate_max: num2(br.failure_rate_max, 0.1, 0.01, 1),
      optout_rate_max: num2(br.optout_rate_max, 0.02, 1e-3, 1),
      optout_min_sample: Math.round(num2(br.optout_min_sample, 50, 1, 1e4))
    },
    warmup_curve: normalizeWarmupCurve(r.warmup_curve),
    min_health_for_campaign: Math.round(num2(r.min_health_for_campaign, 30, 0, 100))
  };
}
function lineAgeDays(createdAt, now) {
  const ms = now.getTime() - new Date(createdAt).getTime();
  return Math.max(0, Math.floor(ms / 864e5));
}
function warmupStageFor(ageDays, curve) {
  for (const s of curve) if (ageDays <= s.up_to_days) return s;
  return null;
}
function effectiveDailyCap(opts) {
  const manual = opts.daily_cap != null && opts.daily_cap > 0 ? opts.daily_cap : null;
  const inWarmup = opts.warmup_until != null && new Date(opts.warmup_until).getTime() > opts.now.getTime();
  if (!inWarmup) return manual;
  const stage = warmupStageFor(lineAgeDays(opts.created_at, opts.now), opts.settings.warmup_curve);
  if (!stage) return manual;
  return manual != null ? Math.min(manual, stage.cap) : stage.cap;
}
function frequencyAllowed(sentLast24h, sentLast7d, settings) {
  if (settings.global_freq_per_day > 0 && sentLast24h >= settings.global_freq_per_day) {
    return { allowed: false, reason: "freq_day" };
  }
  if (settings.global_freq_per_week > 0 && sentLast7d >= settings.global_freq_per_week) {
    return { allowed: false, reason: "freq_week" };
  }
  return { allowed: true, reason: null };
}
var COLD_INBOUND_SHARE = 0.5;
function isColdAudience(inboundShare) {
  return inboundShare < COLD_INBOUND_SHARE;
}
function requiresApproval(recipientCount, inboundShare, settings) {
  const reasons = [];
  if (settings.approval_threshold > 0 && recipientCount > settings.approval_threshold) {
    reasons.push(`\u062D\u062C\u0645 \u0627\u0644\u062C\u0645\u0647\u0648\u0631 ${recipientCount} \u064A\u062A\u062C\u0627\u0648\u0632 \u0639\u062A\u0628\u0629 \u0627\u0644\u0645\u0648\u0627\u0641\u0642\u0629 ${settings.approval_threshold}`);
  }
  if (settings.approval_for_cold && isColdAudience(inboundShare)) {
    reasons.push("\u062C\u0645\u0647\u0648\u0631 \u0628\u0627\u0631\u062F: \u0623\u063A\u0644\u0628 \u0627\u0644\u0645\u0633\u062A\u0644\u0645\u064A\u0646 \u0628\u0644\u0627 \u062A\u0641\u0627\u0639\u0644 \u0633\u0627\u0628\u0642 \u0645\u0639\u0646\u0627");
  }
  return { required: reasons.length > 0, reasons };
}

// apps/hub-web/src/lib/campaigns/audience.ts
var SqlParams = class {
  list = [];
  add(v) {
    this.list.push(v);
    return `$${this.list.length}`;
  }
};
function tagMatchFragment(p, tagId) {
  const k = p.add(tagId);
  return `(
    exists (select 1 from public.contact_tags t where t.contact_id = ct.id and t.tag_id = ${k}::uuid)
    or ct.tags @> array[(select name_ar from public.hub_tags where id = ${k}::uuid)]
    or ct.tags @> array[(select name from public.hub_tags where id = ${k}::uuid)]
  )`;
}
function inboundExists() {
  return `exists (
    select 1 from hub.conversations cv
    join hub.messages m on m.conversation_id = cv.id
    where cv.contact_id = ct.id and m.direction = 'in'
  )`;
}
function primaryPhoneWa(status) {
  return `exists (
    select 1 from hub.contact_phones ph
    where ph.contact_id = ct.id
      and (ph.is_primary or ph.phone_e164 = ct.primary_phone_e164)
      and ph.wa_status = '${status}'
  )`;
}
function unavailableFilterNotes(f, caps) {
  const notes = [];
  if (f.wa_checked_within_days && f.wa_checked_within_days > 0 && caps?.wa_checked_at !== true) {
    notes.push("\u0645\u0631\u0634\u062D \u062D\u062F\u0627\u062B\u0629 \u0641\u062D\u0635 \u0648\u0627\u062A\u0633\u0627\u0628 \u063A\u064A\u0631 \u0645\u062A\u0627\u062D \u062D\u0627\u0644\u064A\u0627\u064B");
  }
  if (f.import_batch_id && caps?.import_rows !== true) {
    notes.push("\u0645\u0631\u0634\u062D \u062F\u0641\u0639\u0629 \u0627\u0644\u0627\u0633\u062A\u064A\u0631\u0627\u062F \u063A\u064A\u0631 \u0645\u062A\u0627\u062D \u062D\u0627\u0644\u064A\u0627\u064B");
  }
  return notes;
}
function stripUnavailableFilters(f, caps) {
  if (caps?.wa_checked_at === true && caps?.import_rows === true) return f;
  const out = { ...f };
  if (caps?.wa_checked_at !== true) delete out.wa_checked_within_days;
  if (caps?.import_rows !== true) delete out.import_batch_id;
  return out;
}
function buildFilterWhere(f, p, caps) {
  const w = [];
  if (f.contact_ids && f.contact_ids.length > 0) {
    w.push(`ct.id = any(${p.add(f.contact_ids)}::uuid[])`);
  }
  if (f.list_id) {
    w.push(`ct.id in (select contact_id from public.contact_list_members where list_id = ${p.add(f.list_id)}::uuid)`);
  }
  if (f.tag_ids_any && f.tag_ids_any.length > 0) {
    w.push(`(${f.tag_ids_any.map((t) => tagMatchFragment(p, t)).join(" or ")})`);
  }
  if (f.tag_ids_all && f.tag_ids_all.length > 0) {
    w.push(`(${f.tag_ids_all.map((t) => tagMatchFragment(p, t)).join(" and ")})`);
  }
  if (f.tag_ids_none && f.tag_ids_none.length > 0) {
    w.push(`not (${f.tag_ids_none.map((t) => tagMatchFragment(p, t)).join(" or ")})`);
  }
  if (f.entity_types?.length) w.push(`ct.entity_type = any(${p.add(f.entity_types)}::text[])`);
  if (f.commercial_roles?.length) w.push(`ct.commercial_role = any(${p.add(f.commercial_roles)}::text[])`);
  if (f.sources?.length) w.push(`ct.source = any(${p.add(f.sources)}::text[])`);
  if (f.source_detail) w.push(`ct.source_detail = ${p.add(f.source_detail)}`);
  if (f.country_codes?.length) w.push(`ct.country_code = any(${p.add(f.country_codes)}::text[])`);
  if (f.cities?.length) w.push(`ct.city = any(${p.add(f.cities)}::text[])`);
  if (f.districts?.length) w.push(`ct.district = any(${p.add(f.districts)}::text[])`);
  if (f.has_company === true) w.push(`ct.company is not null and ct.company <> ''`);
  if (f.has_company === false) w.push(`(ct.company is null or ct.company = '')`);
  if (f.is_favorite !== void 0) w.push(`ct.is_favorite = ${p.add(f.is_favorite)}`);
  if (f.has_email === true) w.push(`ct.email is not null and ct.email <> ''`);
  if (f.has_email === false) w.push(`(ct.email is null or ct.email = '')`);
  if (f.wa_confirmed) w.push(primaryPhoneWa("yes"));
  if (f.wa_checked_within_days && f.wa_checked_within_days > 0 && caps?.wa_checked_at === true) {
    w.push(`exists (
      select 1 from hub.contact_phones ph
      where ph.contact_id = ct.id
        and (ph.is_primary or ph.phone_e164 = ct.primary_phone_e164)
        and ph.wa_checked_at >= now() - make_interval(days => ${p.add(Math.round(f.wa_checked_within_days))})
    )`);
  }
  if (f.has_inbound === true) w.push(inboundExists());
  if (f.has_inbound === false) w.push(`not ${inboundExists()}`);
  if (f.conversation_status === "none") {
    w.push(`not exists (select 1 from hub.conversations cv where cv.contact_id = ct.id)`);
  } else if (f.conversation_status) {
    w.push(`exists (select 1 from hub.conversations cv where cv.contact_id = ct.id and cv.status = ${p.add(f.conversation_status)})`);
  }
  if (f.last_activity_within_days && f.last_activity_within_days > 0) {
    w.push(`ct.last_activity_at >= now() - make_interval(days => ${p.add(Math.round(f.last_activity_within_days))})`);
  }
  if (f.last_activity_older_than_days && f.last_activity_older_than_days > 0) {
    w.push(`(ct.last_activity_at is null or ct.last_activity_at < now() - make_interval(days => ${p.add(Math.round(f.last_activity_older_than_days))}))`);
  }
  if (f.min_conversations && f.min_conversations > 0) {
    w.push(`(select count(*) from hub.conversations cv where cv.contact_id = ct.id) >= ${p.add(Math.round(f.min_conversations))}`);
  }
  if (f.min_inbound_messages && f.min_inbound_messages > 0) {
    w.push(`(select count(*) from hub.conversations cv join hub.messages m on m.conversation_id = cv.id
             where cv.contact_id = ct.id and m.direction = 'in') >= ${p.add(Math.round(f.min_inbound_messages))}`);
  }
  if (f.last_message_from) {
    const dir = f.last_message_from === "customer" ? "in" : "out";
    w.push(`(select m.direction from hub.conversations cv join hub.messages m on m.conversation_id = cv.id
             where cv.contact_id = ct.id order by m.created_at desc limit 1) = ${p.add(dir)}`);
  }
  if (f.assigned_staff_id) {
    w.push(`exists (select 1 from hub.conversations cv where cv.contact_id = ct.id and cv.assigned_staff_id = ${p.add(f.assigned_staff_id)}::uuid)`);
  }
  if (f.received_campaign_id) {
    w.push(`exists (select 1 from public.campaign_recipients r where r.contact_id = ct.id and r.campaign_id = ${p.add(f.received_campaign_id)}::uuid and r.status = 'sent')`);
  }
  if (f.not_received_campaign_id) {
    w.push(`not exists (select 1 from public.campaign_recipients r where r.contact_id = ct.id and r.campaign_id = ${p.add(f.not_received_campaign_id)}::uuid and r.status in ('sent','pending','sending'))`);
  }
  if (f.no_campaign_within_days && f.no_campaign_within_days > 0) {
    w.push(`not exists (select 1 from public.campaign_recipients r where r.contact_id = ct.id and r.status = 'sent'
             and r.sent_at >= now() - make_interval(days => ${p.add(Math.round(f.no_campaign_within_days))}))`);
  }
  if (f.import_batch_id && caps?.import_rows === true) {
    w.push(`exists (select 1 from hub.import_rows ir where ir.batch_id = ${p.add(f.import_batch_id)}::uuid
             and ir.phone_e164 = ct.primary_phone_e164 and ir.outcome in ('create','merge'))`);
  }
  return w;
}
function buildMandatoryExclusions(settings, p) {
  const freq = [];
  if (settings.global_freq_per_day > 0) {
    freq.push(`(select count(*) from public.campaign_recipients r where r.contact_id = ct.id and r.status = 'sent'
                and r.sent_at >= now() - interval '24 hours') < ${p.add(settings.global_freq_per_day)}`);
  }
  if (settings.global_freq_per_week > 0) {
    freq.push(`(select count(*) from public.campaign_recipients r where r.contact_id = ct.id and r.status = 'sent'
                and r.sent_at >= now() - interval '7 days') < ${p.add(settings.global_freq_per_week)}`);
  }
  if (settings.cooldown_days > 0) {
    freq.push(`not exists (select 1 from public.campaign_recipients r where r.contact_id = ct.id and r.status = 'sent'
                and r.sent_at >= now() - make_interval(days => ${p.add(settings.cooldown_days)}))`);
  }
  return {
    optout: `(ct.opt_out is null or ct.opt_out = false)`,
    phone: `ct.primary_phone_e164 is not null`,
    noWa: `not ${primaryPhoneWa("no")}`,
    freq
  };
}
function buildNetAudienceWhere(f, settings, p, caps) {
  const parts = buildFilterWhere(f, p, caps);
  const ex = buildMandatoryExclusions(settings, p);
  parts.push(ex.optout, ex.phone, ex.noWa, ...ex.freq);
  return parts.length > 0 ? parts.join(" and ") : "true";
}
function isEmptyFilter(f) {
  const p = new SqlParams();
  return buildFilterWhere(f, p).length === 0;
}
function validateAudienceFilter(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "\u0645\u0631\u0634\u062D \u0627\u0644\u062C\u0645\u0647\u0648\u0631 \u063A\u064A\u0631 \u0635\u0627\u0644\u062D" };
  const r = raw;
  const strArr = (v) => Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim()).slice(0, 100) : void 0;
  const posNum = (v) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : void 0;
  };
  const value = {
    tag_ids_any: strArr(r.tag_ids_any),
    tag_ids_all: strArr(r.tag_ids_all),
    tag_ids_none: strArr(r.tag_ids_none),
    entity_types: strArr(r.entity_types),
    commercial_roles: strArr(r.commercial_roles),
    sources: strArr(r.sources),
    source_detail: typeof r.source_detail === "string" ? r.source_detail : void 0,
    country_codes: strArr(r.country_codes),
    cities: strArr(r.cities),
    districts: strArr(r.districts),
    has_company: typeof r.has_company === "boolean" ? r.has_company : void 0,
    is_favorite: typeof r.is_favorite === "boolean" ? r.is_favorite : void 0,
    has_email: typeof r.has_email === "boolean" ? r.has_email : void 0,
    wa_confirmed: r.wa_confirmed === true ? true : void 0,
    wa_checked_within_days: posNum(r.wa_checked_within_days),
    has_inbound: typeof r.has_inbound === "boolean" ? r.has_inbound : void 0,
    conversation_status: ["open", "pending", "resolved", "none"].includes(r.conversation_status) ? r.conversation_status : void 0,
    last_activity_within_days: posNum(r.last_activity_within_days),
    last_activity_older_than_days: posNum(r.last_activity_older_than_days),
    min_conversations: posNum(r.min_conversations),
    min_inbound_messages: posNum(r.min_inbound_messages),
    last_message_from: r.last_message_from === "customer" || r.last_message_from === "us" ? r.last_message_from : void 0,
    assigned_staff_id: typeof r.assigned_staff_id === "string" ? r.assigned_staff_id : void 0,
    received_campaign_id: typeof r.received_campaign_id === "string" ? r.received_campaign_id : void 0,
    not_received_campaign_id: typeof r.not_received_campaign_id === "string" ? r.not_received_campaign_id : void 0,
    no_campaign_within_days: posNum(r.no_campaign_within_days),
    list_id: typeof r.list_id === "string" ? r.list_id : void 0,
    import_batch_id: typeof r.import_batch_id === "string" ? r.import_batch_id : void 0,
    contact_ids: strArr(r.contact_ids),
    limit: posNum(r.limit)
  };
  return { ok: true, value };
}

// apps/hub-web/src/lib/campaigns/templates.ts
var NAME_FALLBACK = "\u0639\u0645\u064A\u0644\u0646\u0627 \u0627\u0644\u0639\u0632\u064A\u0632";
function firstNameOf(name) {
  const clean = (name || "").trim();
  if (!clean) return NAME_FALLBACK;
  return clean.split(/\s+/)[0];
}
function expandTemplate(text, vars) {
  const name = (vars.name || "").trim() || NAME_FALLBACK;
  let out = (text || "").replace(/\{name\}/g, name).replace(/\{first_name\}/g, firstNameOf(vars.name)).replace(/\{city\}/g, (vars.city || "").trim()).replace(/\{company\}/g, (vars.company || "").trim()).replace(/\{staff\}/g, (vars.staff || "").trim() || "\u0641\u0631\u064A\u0642 TripYou").replace(/\{campaign\}/g, (vars.campaign || "").trim());
  out = out.replace(/[^\S\n]{2,}/g, " ");
  return out;
}
function extractVariables(text) {
  const found = /* @__PURE__ */ new Set();
  Array.from((text || "").matchAll(/\{([a-z_]+)\}/gi)).forEach((m) => found.add(m[1].toLowerCase()));
  return Array.from(found);
}
var MAX_VARIANTS = 4;
var VARIANT_LABELS = ["A", "B", "C", "D"];
function buildVariants(mainText, extraTexts) {
  const extras = Array.isArray(extraTexts) ? extraTexts.filter((t) => typeof t === "string" && t.trim()) : [];
  return [mainText, ...extras].slice(0, MAX_VARIANTS);
}
function pickVariant(variants, rng = Math.random) {
  if (variants.length === 0) return { index: 0, label: "A", text: "" };
  const idx = Math.min(variants.length - 1, Math.floor(rng() * variants.length));
  return { index: idx, label: VARIANT_LABELS[idx], text: variants[idx] };
}
var OPTOUT_LINE = "\u0644\u0644\u0625\u064A\u0642\u0627\u0641 \u0631\u062F\u0651 \u0628\u0643\u0644\u0645\u0629: \u0625\u064A\u0642\u0627\u0641";
function appendOptOutLine(text, opts) {
  if (!opts.cold || !opts.forced) return text;
  if (text.includes("\u0625\u064A\u0642\u0627\u0641") && text.includes("\u0644\u0644\u0625\u064A\u0642\u0627\u0641")) return text;
  return `${text.trim()}
${OPTOUT_LINE}`;
}

// apps/hub-web/src/lib/campaigns/types.ts
var ENGINE_SUPPORTED_MODES = ["classic"];

// apps/hub-web/src/lib/campaigns/guard.ts
function normalizeApproval(raw) {
  if (!raw || typeof raw !== "object") return { status: "not_required" };
  const r = raw;
  const status = ["not_required", "pending", "approved", "rejected"].includes(r.status) ? r.status : "not_required";
  return {
    status,
    by: typeof r.by === "string" ? r.by : null,
    at: typeof r.at === "string" ? r.at : null,
    note: typeof r.note === "string" ? r.note : null,
    reasons: Array.isArray(r.reasons) ? r.reasons.filter((x) => typeof x === "string") : []
  };
}
function launchGate(campaign) {
  const mode = typeof campaign.mode === "string" ? campaign.mode : "classic";
  if (!ENGINE_SUPPORTED_MODES.includes(mode)) {
    return {
      allowed: false,
      kind: "mode_not_supported",
      reason: "\u0646\u0645\u0637 \u0647\u0630\u0647 \u0627\u0644\u062D\u0645\u0644\u0629 \u063A\u064A\u0631 \u0645\u062F\u0639\u0648\u0645 \u0641\u064A \u0627\u0644\u0645\u062D\u0631\u0643 \u0627\u0644\u062D\u0627\u0644\u064A \u0628\u0639\u062F (\u064A\u0635\u0644 \u0645\u0639 \u062D\u0632\u0645\u0629 \u0627\u0644\u062A\u0633\u0644\u0633\u0644\u0627\u062A C-2)"
    };
  }
  const approval = normalizeApproval(campaign.approval);
  if (approval.status === "pending") {
    return { allowed: false, kind: "approval_pending", reason: "\u0627\u0644\u062D\u0645\u0644\u0629 \u0628\u0627\u0646\u062A\u0638\u0627\u0631 \u0645\u0648\u0627\u0641\u0642\u0629 \u0627\u0644\u0625\u0637\u0644\u0627\u0642 \u0645\u0646 \u062D\u0627\u0645\u0644 \u0635\u0644\u0627\u062D\u064A\u0629 campaigns.approve" };
  }
  if (approval.status === "rejected") {
    return { allowed: false, kind: "approval_rejected", reason: `\u0631\u064F\u0641\u0636 \u0625\u0637\u0644\u0627\u0642 \u0647\u0630\u0647 \u0627\u0644\u062D\u0645\u0644\u0629${approval.note ? `: ${approval.note}` : ""}` };
  }
  return { allowed: true, reason: null, kind: null };
}

// apps/hub-web/src/lib/campaigns/filterForm.ts
var EMPTY_AUDIENCE_FILTER_FORM = {
  tagMode: "any",
  tagSel: [],
  tagNone: [],
  entity_types: [],
  commercial_roles: [],
  sourcesText: "",
  countriesText: "",
  citiesText: "",
  districtsText: "",
  has_company: "",
  has_email: "",
  is_favorite: false,
  wa_confirmed: false,
  wa_checked_within_days: "",
  has_inbound: "",
  conversation_status: "",
  last_message_from: "",
  min_conversations: "",
  min_inbound_messages: "",
  last_activity_within_days: "",
  last_activity_older_days: "",
  no_campaign_within_days: ""
};
var csv = (s) => s.split(/[،,]/).map((x) => x.trim()).filter(Boolean);
var numOrUndef = (s) => s === "" ? void 0 : Number(s);
var triOrUndef = (s) => s === "" ? void 0 : s === "yes";
function buildAudienceFilter(f) {
  const out = {};
  if (f.tagSel.length) out[f.tagMode === "all" ? "tag_ids_all" : "tag_ids_any"] = f.tagSel;
  if (f.tagNone.length) out.tag_ids_none = f.tagNone;
  if (f.entity_types.length) out.entity_types = f.entity_types;
  if (f.commercial_roles.length) out.commercial_roles = f.commercial_roles;
  const sources = csv(f.sourcesText);
  if (sources.length) out.sources = sources;
  const countries = csv(f.countriesText);
  if (countries.length) out.country_codes = countries;
  const cities = csv(f.citiesText);
  if (cities.length) out.cities = cities;
  const districts = csv(f.districtsText);
  if (districts.length) out.districts = districts;
  const hc = triOrUndef(f.has_company);
  if (hc !== void 0) out.has_company = hc;
  const he = triOrUndef(f.has_email);
  if (he !== void 0) out.has_email = he;
  if (f.is_favorite) out.is_favorite = true;
  if (f.wa_confirmed) out.wa_confirmed = true;
  const wcd = numOrUndef(f.wa_checked_within_days);
  if (wcd !== void 0) out.wa_checked_within_days = wcd;
  const hi = triOrUndef(f.has_inbound);
  if (hi !== void 0) out.has_inbound = hi;
  if (f.conversation_status) out.conversation_status = f.conversation_status;
  if (f.last_message_from) out.last_message_from = f.last_message_from;
  const mc = numOrUndef(f.min_conversations);
  if (mc !== void 0) out.min_conversations = mc;
  const mim = numOrUndef(f.min_inbound_messages);
  if (mim !== void 0) out.min_inbound_messages = mim;
  const law = numOrUndef(f.last_activity_within_days);
  if (law !== void 0) out.last_activity_within_days = law;
  const lao = numOrUndef(f.last_activity_older_days);
  if (lao !== void 0) out.last_activity_older_days = lao;
  const ncw = numOrUndef(f.no_campaign_within_days);
  if (ncw !== void 0) out.no_campaign_within_days = ncw;
  return out;
}

// apps/hub-web/src/lib/tags/grouping.ts
var DEFAULT_CATEGORY = {
  key: "general",
  name_ar: "\u0639\u0627\u0645",
  sort_order: -1,
  is_system: true
};
var byOrderThenName = (a, b) => {
  const oa = a.sort_order ?? 0;
  const ob = b.sort_order ?? 0;
  if (oa !== ob) return oa - ob;
  return String(a.name_ar ?? a.name ?? "").localeCompare(String(b.name_ar ?? b.name ?? ""), "ar");
};
function groupTagsByCategory(tags, categories) {
  const cats = /* @__PURE__ */ new Map();
  for (const c of categories) cats.set(c.key, c);
  if (!cats.has(DEFAULT_CATEGORY.key)) cats.set(DEFAULT_CATEGORY.key, DEFAULT_CATEGORY);
  const grouped = /* @__PURE__ */ new Map();
  for (const t of tags) {
    const key = t.category_key && cats.has(t.category_key) ? t.category_key : DEFAULT_CATEGORY.key;
    const arr = grouped.get(key) ?? [];
    arr.push(t);
    grouped.set(key, arr);
  }
  return Array.from(grouped.entries()).map(([key, arr]) => ({
    category: cats.get(key),
    tags: [...arr].sort(byOrderThenName)
  })).sort((a, b) => byOrderThenName(a.category, b.category));
}
function filterTagsByScope(tags, scope) {
  if (scope === "all") return tags;
  return tags.filter((t) => {
    const s = t.scope ?? "both";
    return s === scope || s === "both" || s === "all";
  });
}

// apps/hub-web/src/lib/campaigns/admin.ts
function pendingApprovals(rows) {
  return rows.map((r) => ({ ...r, approval: normalizeApproval(r.throttle?.approval) })).filter((r) => r.approval.status === "pending").sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
}
function validateDailyCap(raw) {
  const n = typeof raw === "string" ? Number(raw.trim()) : Number(raw);
  if (raw === "" || raw === null || raw === void 0 || !Number.isFinite(n)) {
    return { ok: false, error: "\u0623\u062F\u062E\u0644 \u0627\u0644\u0633\u0642\u0641 \u0627\u0644\u064A\u0648\u0645\u064A \u0631\u0642\u0645\u0627\u064B \u0635\u062D\u064A\u062D\u0627\u064B" };
  }
  if (n < 0 || n > 1e5) {
    return { ok: false, error: "\u0627\u0644\u062D\u0635\u0629 \u0627\u0644\u064A\u0648\u0645\u064A\u0629 \u064A\u062C\u0628 \u0623\u0646 \u062A\u0643\u0648\u0646 \u0631\u0642\u0645\u0627\u064B \u0628\u064A\u0646 0 \u0648100000" };
  }
  return { ok: true, value: Math.round(n) };
}
function buildCapPatch(instanceName, cap) {
  return { instance_name: instanceName, daily_cap: Math.round(cap) };
}
function applyCapPatchToRow(row, patch) {
  if (row.instance_name !== patch.instance_name) return row;
  return { ...row, daily_cap: patch.daily_cap };
}
var digitsOnly = (s) => s.replace(/[^\d]/g, "");
function filterSuppressions(rows, query) {
  const q = query.trim().toLowerCase();
  if (!q) return rows;
  const qDigits = digitsOnly(q);
  return rows.filter((r) => {
    const name = `${r.full_name || ""} ${r.display_name || ""}`.toLowerCase();
    if (name.includes(q)) return true;
    if (qDigits.length >= 3 && digitsOnly(r.primary_phone_e164 || "").includes(qDigits)) return true;
    return false;
  });
}

// tests/campaigns/test.ts
var passed = 0;
function check(name, fn) {
  try {
    fn();
    passed++;
  } catch (e) {
    console.error(`\u2717 ${name}: ${e.message}`);
    process.exitCode = 1;
  }
}
var approx = (a, b, tol = 0.05) => Math.abs(a - b) <= tol;
var BALANCED = { preset: "balanced", ...PACING_PRESETS.balanced, campaign_daily_cap: null };
var CAUTIOUS = { preset: "cautious", ...PACING_PRESETS.cautious, campaign_daily_cap: null };
var NOW = /* @__PURE__ */ new Date("2026-11-23T09:00:00Z");
check("\u0628\u0627\u0642\u0627\u062A \u0627\u0644\u062F\u0631\u0627\u0633\u0629: \u062D\u0630\u0631\u0629 45\u201390/15/10\u060C \u0645\u062A\u0648\u0627\u0632\u0646\u0629 20\u201345/30/5\u060C \u0633\u0631\u064A\u0639\u0629 8\u201315/50/3", () => {
  assert.deepEqual(
    [PACING_PRESETS.cautious.delay_min_sec, PACING_PRESETS.cautious.delay_max_sec, PACING_PRESETS.cautious.batch_size, PACING_PRESETS.cautious.batch_pause_min],
    [45, 90, 15, 10]
  );
  assert.deepEqual(
    [PACING_PRESETS.balanced.delay_min_sec, PACING_PRESETS.balanced.delay_max_sec, PACING_PRESETS.balanced.batch_size, PACING_PRESETS.balanced.batch_pause_min],
    [20, 45, 30, 5]
  );
  assert.deepEqual(
    [PACING_PRESETS.fast.delay_min_sec, PACING_PRESETS.fast.delay_max_sec, PACING_PRESETS.fast.batch_size, PACING_PRESETS.fast.batch_pause_min],
    [8, 15, 50, 3]
  );
});
check("normalizePacing \u064A\u0628\u062F\u0651\u0644 min/max \u0627\u0644\u0645\u0639\u0643\u0648\u0633\u064A\u0646 \u0648\u064A\u0642\u064A\u0651\u062F \u0627\u0644\u062D\u062F\u0648\u062F", () => {
  const p = normalizePacing({ preset: "custom", delay_min_sec: 100, delay_max_sec: 10, batch_size: 0 });
  assert.equal(p.delay_min_sec, 10);
  assert.equal(p.delay_max_sec, 100);
  assert.equal(p.batch_size, 1);
});
check("\u0645\u0639\u062F\u0644 \u0627\u0644\u062E\u0637 \u0627\u0644\u0645\u062A\u0648\u0627\u0632\u0646 \u2248 1.41 \u0631\u0633\u0627\u0644\u0629/\u062F\u0642\u064A\u0642\u0629 (\u062F\u0648\u0631\u0629 \u0627\u0644\u062F\u0641\u0639\u0629 \u062A\u0642\u064A\u0651\u062F)", () => {
  assert.ok(approx(perLineRatePerMin(BALANCED), 30 / (30 * 32.5 + 300) * 60, 0.02));
});
check("\u0645\u062B\u0627\u0644 \u0627\u0644\u062F\u0631\u0627\u0633\u0629 2: 2000 \u0645\u0633\u062A\u0644\u0645/3 \u062E\u0637\u0648\u0637/\u0633\u0642\u0641 400 \u2190 \u064A\u0648\u0645\u0627\u0646 \u0648\u0627\u0644\u0642\u064A\u062F \u0647\u0648 \u0627\u0644\u0633\u0642\u0641 \u0627\u0644\u064A\u0648\u0645\u064A", () => {
  const e = estimateDuration({ recipients: 2e3, line_daily_caps: [400, 400, 400], pacing: BALANCED, window_hours_per_day: 8 });
  assert.equal(e.total_days, 2);
  assert.equal(e.binding, "daily_cap");
});
check("\u0645\u062B\u0627\u0644 \u0627\u0644\u062F\u0631\u0627\u0633\u0629 3: 10000/5 \u062E\u0637\u0648\u0637/\u0633\u0642\u0641 500 \u2190 4 \u0623\u064A\u0627\u0645 \u0643\u062D\u062F \u0623\u062F\u0646\u0649 \u0628\u0627\u0644\u0633\u0642\u0641", () => {
  const e = estimateDuration({ recipients: 1e4, line_daily_caps: [500, 500, 500, 500, 500], pacing: BALANCED, window_hours_per_day: 8 });
  assert.equal(e.total_days, 4);
  assert.equal(e.binding, "daily_cap");
});
check("\u0645\u062B\u0627\u0644 \u0627\u0644\u062F\u0631\u0627\u0633\u0629 3 \u0628\u0627\u0644\u062D\u0630\u0631\u0629: \u0627\u0644\u0646\u0627\u0641\u0630\u0629 \u062A\u0635\u0628\u062D \u0647\u064A \u0627\u0644\u0642\u064A\u062F \u0627\u0644\u0631\u0627\u0628\u0637", () => {
  const e = estimateDuration({ recipients: 1e4, line_daily_caps: [500, 500, 500, 500, 500], pacing: CAUTIOUS, window_hours_per_day: 8 });
  assert.equal(e.binding, "window");
  assert.ok(e.total_days > 4);
});
check("\u062D\u0645\u0644\u0629 \u0635\u063A\u064A\u0631\u0629 \u062A\u0646\u062A\u0647\u064A \u0627\u0644\u064A\u0648\u0645 \u0628\u0644\u0627 \u0642\u064A\u062F \u0631\u0627\u0628\u0637", () => {
  const e = estimateDuration({ recipients: 300, line_daily_caps: [400], pacing: BALANCED, window_hours_per_day: 8 });
  assert.equal(e.total_days, 1);
  assert.equal(e.binding, "none");
});
check("\u0633\u0642\u0641 \u0627\u0644\u062D\u0645\u0644\u0629 \u0627\u0644\u0643\u0644\u064A \u064A\u0642\u064A\u0651\u062F \u0645\u062C\u0645\u0648\u0639 \u0633\u0642\u0648\u0641 \u0627\u0644\u062E\u0637\u0648\u0637", () => {
  const p = { ...BALANCED, campaign_daily_cap: 300 };
  const e = estimateDuration({ recipients: 900, line_daily_caps: [400, 400], pacing: p, window_hours_per_day: 8 });
  assert.equal(e.total_daily_cap, 300);
  assert.equal(e.days_by_daily_cap, 3);
});
check("planSchedule: \u0641\u0648\u0627\u0635\u0644 \u062F\u0627\u062E\u0644 \u0627\u0644\u0646\u0637\u0627\u0642 \u0648\u0627\u0633\u062A\u0631\u0627\u062D\u0629 \u062F\u0641\u0639\u0629 \u0639\u0646\u062F \u0627\u0644\u062D\u062F", () => {
  const offs = planSchedule(35, BALANCED, seededRng(42));
  assert.equal(offs.length, 35);
  for (let i = 1; i < offs.length; i++) assert.ok(offs[i] >= offs[i - 1]);
  const gap = offs[30] - offs[29];
  assert.ok(gap >= 20 + 300 && gap <= 45 + 300, `gap=${gap}`);
  const inner = offs[5] - offs[4];
  assert.ok(inner >= 20 && inner <= 45, `inner=${inner}`);
});
check("\u0646\u0627\u0641\u0630\u0629 \u0627\u0644\u0625\u0631\u0633\u0627\u0644: \u062F\u0627\u062E\u0644/\u062E\u0627\u0631\u062C + \u0639\u0628\u0648\u0631 \u0645\u0646\u062A\u0635\u0641 \u0627\u0644\u0644\u064A\u0644", () => {
  const at = (h) => new Date(Date.UTC(2026, 10, 23, h, 0, 0));
  assert.equal(inSendWindow(at(12), 9, 17, "UTC"), true);
  assert.equal(inSendWindow(at(20), 9, 17, "UTC"), false);
  assert.equal(inSendWindow(at(23), 22, 8, "UTC"), true);
  assert.equal(inSendWindow(at(12), 22, 8, "UTC"), false);
  assert.equal(windowHours(9, 17), 8);
  assert.equal(windowHours(22, 8), 10);
});
check("\u062A\u0646\u0627\u0648\u0628 \u062F\u0648\u0631\u064A \u064A\u0648\u0632\u0639 \u0628\u0627\u0644\u062A\u0633\u0627\u0648\u064A \u0648\u0628\u0627\u0644\u062A\u0631\u062A\u064A\u0628", () => {
  const a = assignRoundRobin(7, [{ instance: "a", weight: 1 }, { instance: "b", weight: 1 }, { instance: "c", weight: 1 }]);
  assert.deepEqual(a, ["a", "b", "c", "a", "b", "c", "a"]);
  assert.deepEqual(distributionOf(a), { a: 3, b: 2, c: 2 });
});
check("\u0645\u0631\u062C\u0651\u062D \u0628\u0627\u0644\u0635\u062D\u0629: \u062D\u0635\u0635 \u0645\u062A\u0646\u0627\u0633\u0628\u0629 \u0645\u0639 \u0627\u0644\u0623\u0648\u0632\u0627\u0646 (90/30 \u0645\u0646 40 = 30/10)", () => {
  const a = assignLines(40, [{ instance: "a", weight: 90 }, { instance: "b", weight: 30 }], "health_weighted");
  assert.deepEqual(distributionOf(a), { a: 30, b: 10 });
  assert.equal(a[0], "a");
});
check("\u0627\u0644\u062A\u0648\u0632\u064A\u0639 \u0627\u0644\u062D\u062A\u0645\u064A \u062B\u0627\u0628\u062A \u0639\u0646\u062F \u062A\u0643\u0631\u0627\u0631 \u0627\u0644\u062D\u0633\u0627\u0628 (\u0623\u0633\u0627\u0633 \u0627\u0644\u0644\u0627\u0635\u0642\u064A\u0629 \u0639\u0646\u062F \u063A\u064A\u0627\u0628 \u0627\u0644\u0639\u0645\u0648\u062F)", () => {
  const lines = [{ instance: "a", weight: 80 }, { instance: "b", weight: 40 }];
  assert.deepEqual(assignLines(25, lines, "health_weighted"), assignLines(25, lines, "health_weighted"));
  assert.deepEqual(assignLines(25, lines, "round_robin"), assignLines(25, lines, "round_robin"));
});
check("\u0639\u0634\u0648\u0627\u0626\u064A \u0645\u0628\u0630\u0648\u0631: \u062F\u0627\u062E\u0644 \u0627\u0644\u0645\u062C\u0645\u0648\u0639\u0629 \u0641\u0642\u0637 \u0648\u0628\u0637\u0648\u0644 \u0635\u062D\u064A\u062D \u0648\u0642\u0627\u0628\u0644 \u0644\u0625\u0639\u0627\u062F\u0629 \u0627\u0644\u0625\u0646\u062A\u0627\u062C", () => {
  const lines = [{ instance: "a", weight: 1 }, { instance: "b", weight: 1 }];
  const a1 = assignLines(50, lines, "random", seededRng(7));
  const a2 = assignLines(50, lines, "random", seededRng(7));
  assert.deepEqual(a1, a2);
  assert.ok(a1.every((x) => x === "a" || x === "b"));
});
check("3 \u0623\u062E\u0637\u0627\u0621 \u0645\u062A\u062A\u0627\u0644\u064A\u0629 \u062A\u0639\u062B\u0651\u0631 \u0627\u0644\u0642\u0627\u0637\u0639 (\u0648\u0631\u0627\u062B\u0629 \u062D\u0627\u0631\u0633 \u0627\u0644\u0645\u062E\u0627\u0637\u0631 \u0627\u0644\u0628\u0634\u0631\u064A)", () => {
  let s = { ...FRESH_BREAKER };
  let r = recordOutcome(s, "failed", DEFAULT_PROTECTION, NOW);
  assert.equal(r.just_tripped, false);
  r = recordOutcome(r.state, "failed", DEFAULT_PROTECTION, NOW);
  assert.equal(r.just_tripped, false);
  r = recordOutcome(r.state, "failed", DEFAULT_PROTECTION, NOW);
  assert.equal(r.just_tripped, true);
  assert.ok(r.state.tripped);
  assert.ok((r.trip_reason || "").includes("\u0645\u062A\u062A\u0627\u0644\u064A\u0629"));
});
check("\u0646\u062C\u0627\u062D \u0648\u0627\u062D\u062F \u064A\u0635\u0641\u0651\u0631 \u0633\u0644\u0633\u0644\u0629 \u0627\u0644\u0623\u062E\u0637\u0627\u0621 \u0627\u0644\u0645\u062A\u062A\u0627\u0644\u064A\u0629", () => {
  let s = { ...FRESH_BREAKER };
  s = recordOutcome(s, "failed", DEFAULT_PROTECTION, NOW).state;
  s = recordOutcome(s, "failed", DEFAULT_PROTECTION, NOW).state;
  s = recordOutcome(s, "sent", DEFAULT_PROTECTION, NOW).state;
  assert.equal(s.consecutive_failures, 0);
  s = recordOutcome(s, "failed", DEFAULT_PROTECTION, NOW).state;
  s = recordOutcome(s, "failed", DEFAULT_PROTECTION, NOW).state;
  assert.equal(s.tripped, false);
});
check("\u0645\u0639\u062F\u0644 \u0641\u0634\u0644 >10% \u0641\u064A \u0646\u0627\u0641\u0630\u0629 100 \u064A\u0639\u062B\u0651\u0631 \u0648\u0644\u0648 \u0628\u0644\u0627 \u062A\u062A\u0627\u0644\u064D", () => {
  const settings = normalizeProtection({ breaker: { consecutive_failures: 999, failure_rate_window: 100, failure_rate_max: 0.1 } });
  let s = { ...FRESH_BREAKER };
  let tripped = false;
  const outcomes = [];
  for (let i = 0; i < 90; i++) outcomes.push("sent");
  for (let i = 0; i < 11; i++) outcomes.push("failed");
  const mixed = [];
  let fi = 0;
  for (let i = 0; i < outcomes.length; i++) {
    if (i % 9 === 4 && fi < 11) {
      mixed.push("failed");
      fi++;
    } else mixed.push("sent");
  }
  while (fi < 11) {
    mixed.push("failed");
    fi++;
  }
  for (const o of mixed) {
    const r = recordOutcome(s, o, settings, NOW);
    s = r.state;
    if (r.just_tripped) tripped = true;
  }
  assert.ok(tripped, "\u064A\u062C\u0628 \u0623\u0646 \u064A\u0639\u062B\u0651\u0631 \u0627\u0644\u0642\u0627\u0637\u0639 \u0639\u0646\u062F \u062A\u062C\u0627\u0648\u0632 \u0645\u0639\u062F\u0644 \u0627\u0644\u0641\u0634\u0644");
});
check("\u0627\u0644\u0627\u0646\u0633\u062D\u0627\u0628 \u064A\u062F\u062E\u0644 \u0646\u0627\u0641\u0630\u0629 \u0627\u0644\u0645\u0639\u062F\u0644 \u0648\u0644\u0627 \u064A\u064F\u062D\u0633\u0628 \u0641\u0634\u0644\u0627\u064B \u062A\u0642\u0646\u064A\u0627\u064B", () => {
  let s = { ...FRESH_BREAKER };
  s = recordOutcome(s, "failed", DEFAULT_PROTECTION, NOW).state;
  s = recordOutcome(s, "optout", DEFAULT_PROTECTION, NOW).state;
  assert.equal(s.consecutive_failures, 0);
  assert.equal(s.window_optouts, 1);
  assert.equal(s.window_sent, 1);
});
check("\u0642\u0627\u0637\u0639 \u0627\u0644\u062D\u0645\u0644\u0629: \u0627\u0646\u0633\u062D\u0627\u0628 3% \u0645\u0646 100 \u064A\u0639\u062B\u0651\u0631\u060C \u0648\u0639\u064A\u0646\u0629 \u0635\u063A\u064A\u0631\u0629 \u0644\u0627 \u062A\u0639\u062B\u0651\u0631", () => {
  assert.equal(campaignBreakerCheck(100, 3, DEFAULT_PROTECTION).tripped, true);
  assert.equal(campaignBreakerCheck(40, 5, DEFAULT_PROTECTION).tripped, false);
  assert.equal(campaignBreakerCheck(100, 2, DEFAULT_PROTECTION).tripped, false);
});
check("normalizeBreaker \u064A\u0631\u0645\u064A \u0627\u0644\u0642\u064A\u0645 \u0627\u0644\u0641\u0627\u0633\u062F\u0629 \u0644\u062D\u0627\u0644\u0629 \u0646\u0638\u064A\u0641\u0629", () => {
  assert.deepEqual(normalizeBreaker(null), FRESH_BREAKER);
  assert.deepEqual(normalizeBreaker({ tripped: "yes", window_sent: -3 }), FRESH_BREAKER);
});
var GOOD_LINE = { status: "connected", in_warmup: false, failure_rate_7d: 0, optout_rate_7d: 0, reply_ratio_7d: 0, negative_events_7d: 0 };
check("\u062E\u0637 \u0645\u062B\u0627\u0644\u064A: 100 \u0633\u0644\u064A\u0645\u0629 \u0648\u0645\u0624\u0647\u0644 \u0644\u0644\u062D\u0645\u0644\u0627\u062A", () => {
  const h = computeLineHealth(GOOD_LINE);
  assert.equal(h.score, 100);
  assert.equal(h.band, "healthy");
  assert.equal(h.eligible_for_campaign, true);
});
check("\u062E\u0637 \u0645\u062D\u0638\u0648\u0631: 0 \u0648\u062E\u0627\u0631\u062C \u0627\u0644\u062D\u0645\u0644\u0627\u062A \u0646\u0647\u0627\u0626\u064A\u0627\u064B", () => {
  const h = computeLineHealth({ ...GOOD_LINE, status: "banned" });
  assert.equal(h.score, 0);
  assert.equal(h.eligible_for_campaign, false);
});
check("\u0641\u0634\u0644 10% \u064A\u062E\u0635\u0645 40 \u0648\u0627\u0646\u0633\u062D\u0627\u0628 2% \u064A\u062E\u0635\u0645 25 \u0648\u062A\u0633\u062E\u064A\u0646 \u064A\u062E\u0635\u0645 10", () => {
  assert.equal(computeLineHealth({ ...GOOD_LINE, failure_rate_7d: 0.1 }).score, 60);
  assert.equal(computeLineHealth({ ...GOOD_LINE, optout_rate_7d: 0.02 }).score, 75);
  assert.equal(computeLineHealth({ ...GOOD_LINE, in_warmup: true }).score, 90);
});
check("\u062E\u0637 \u0647\u0634\u0651 \u0645\u0631\u0643\u0651\u0628 (\u0641\u0634\u0644+\u0627\u0646\u0633\u062D\u0627\u0628+\u062A\u0633\u062E\u064A\u0646) \u064A\u0633\u0642\u0637 \u062F\u0648\u0646 \u062D\u062F \u0627\u0644\u062D\u0645\u0644\u0627\u062A", () => {
  const h = computeLineHealth({ ...GOOD_LINE, failure_rate_7d: 0.1, optout_rate_7d: 0.02, in_warmup: true });
  assert.equal(h.score, 25);
  assert.equal(h.eligible_for_campaign, false);
  assert.ok(h.components.length >= 3);
});
check("\u0646\u0633\u0628\u0629 \u0631\u062F\u0648\u062F 30% \u062A\u0645\u0646\u062D \u0645\u0643\u0627\u0641\u0623\u0629 \u062A\u0641\u0627\u0639\u0644 \u0648\u0644\u0627 \u062A\u062A\u062C\u0627\u0648\u0632 100", () => {
  const h = computeLineHealth({ ...GOOD_LINE, reply_ratio_7d: 0.3, failure_rate_7d: 0.05 });
  assert.equal(h.score, 90);
});
check("\u0627\u0641\u062A\u0631\u0627\u0636\u064A\u0627\u062A \u0627\u0644\u062D\u0645\u0627\u064A\u0629 = \u062A\u0648\u0635\u064A\u0627\u062A \u0627\u0644\u062F\u0631\u0627\u0633\u0629 \u0627\u0644\u0645\u0639\u062A\u0645\u062F\u0629", () => {
  assert.equal(DEFAULT_PROTECTION.approval_threshold, 500);
  assert.equal(DEFAULT_PROTECTION.global_freq_per_day, 1);
  assert.equal(DEFAULT_PROTECTION.global_freq_per_week, 3);
  assert.deepEqual(
    [DEFAULT_PROTECTION.quiet_hours.from_hour, DEFAULT_PROTECTION.quiet_hours.to_hour, DEFAULT_PROTECTION.quiet_hours.timezone],
    [22, 8, "Asia/Damascus"]
  );
});
check("normalizeProtection: \u0641\u0627\u0633\u062F \u0643\u0644\u064A\u0627\u064B \u2190 \u0627\u0641\u062A\u0631\u0627\u0636\u064A\u0627\u062A\u061B \u062C\u0632\u0626\u064A \u064A\u062D\u0641\u0638 \u0627\u0644\u0628\u0627\u0642\u064A", () => {
  assert.deepEqual(normalizeProtection("junk"), DEFAULT_PROTECTION);
  const p = normalizeProtection({ approval_threshold: 250 });
  assert.equal(p.approval_threshold, 250);
  assert.equal(p.global_freq_per_day, 1);
});
check("\u0627\u0644\u0633\u0642\u0641 \u0627\u0644\u0641\u0639\u0651\u0627\u0644 \u0623\u062B\u0646\u0627\u0621 \u0627\u0644\u062A\u0633\u062E\u064A\u0646 \u064A\u062A\u0628\u0639 \u0627\u0644\u0645\u0646\u062D\u0646\u0649 (\u064A\u0648\u0645 1 \u2190 50\u060C \u064A\u0648\u0645 10 \u2190 200)", () => {
  const created = new Date(NOW.getTime() - 1 * 864e5).toISOString();
  const until = new Date(NOW.getTime() + 5 * 864e5).toISOString();
  assert.equal(
    effectiveDailyCap({ daily_cap: 1e3, warmup_until: until, created_at: created, settings: DEFAULT_PROTECTION, now: NOW }),
    50
  );
  const created10 = new Date(NOW.getTime() - 10 * 864e5).toISOString();
  assert.equal(
    effectiveDailyCap({ daily_cap: 1e3, warmup_until: until, created_at: created10, settings: DEFAULT_PROTECTION, now: NOW }),
    200
  );
});
check("\u062E\u0627\u0631\u062C \u0627\u0644\u062A\u0633\u062E\u064A\u0646 \u064A\u0633\u0631\u064A \u0627\u0644\u0633\u0642\u0641 \u0627\u0644\u064A\u062F\u0648\u064A\u061B \u0648\u0628\u0644\u0627 \u0633\u0642\u0641 \u064A\u062F\u0648\u064A \u0623\u062B\u0646\u0627\u0621 \u0627\u0644\u062A\u0633\u062E\u064A\u0646 \u064A\u0633\u0631\u064A \u0633\u0642\u0641 \u0627\u0644\u0645\u0631\u062D\u0644\u0629", () => {
  const created = new Date(NOW.getTime() - 1 * 864e5).toISOString();
  const past = new Date(NOW.getTime() - 864e5).toISOString();
  assert.equal(
    effectiveDailyCap({ daily_cap: 300, warmup_until: past, created_at: created, settings: DEFAULT_PROTECTION, now: NOW }),
    300
  );
  const until = new Date(NOW.getTime() + 5 * 864e5).toISOString();
  assert.equal(
    effectiveDailyCap({ daily_cap: null, warmup_until: until, created_at: created, settings: DEFAULT_PROTECTION, now: NOW }),
    50
  );
});
check("\u0633\u0642\u0641 \u0627\u0644\u062A\u0643\u0631\u0627\u0631 \u0627\u0644\u0639\u0627\u0644\u0645\u064A: 1/\u064A\u0648\u0645 \u06483/\u0623\u0633\u0628\u0648\u0639", () => {
  assert.deepEqual(frequencyAllowed(1, 1, DEFAULT_PROTECTION), { allowed: false, reason: "freq_day" });
  assert.deepEqual(frequencyAllowed(0, 3, DEFAULT_PROTECTION), { allowed: false, reason: "freq_week" });
  assert.deepEqual(frequencyAllowed(0, 2, DEFAULT_PROTECTION), { allowed: true, reason: null });
});
check("\u0642\u0631\u0627\u0631 \u0627\u0644\u0645\u0648\u0627\u0641\u0642\u0629: \u062D\u062C\u0645 >500 \u0623\u0648 \u062C\u0645\u0647\u0648\u0631 \u0628\u0627\u0631\u062F", () => {
  assert.equal(requiresApproval(600, 0.9, DEFAULT_PROTECTION).required, true);
  assert.equal(requiresApproval(100, 0.9, DEFAULT_PROTECTION).required, false);
  assert.equal(requiresApproval(100, 0.2, DEFAULT_PROTECTION).required, true);
  const noCold = normalizeProtection({ approval_for_cold: false });
  assert.equal(requiresApproval(100, 0.2, noCold).required, false);
  assert.equal(isColdAudience(0.5), false);
  assert.equal(isColdAudience(0.49), true);
});
check("\u0645\u0631\u0634\u062D \u0641\u0627\u0631\u063A = \u0628\u0644\u0627 \u0634\u0631\u0648\u0637\u060C \u0648isEmptyFilter \u064A\u0635\u062F\u0642", () => {
  const p = new SqlParams();
  assert.deepEqual(buildFilterWhere({}, p), []);
  assert.equal(isEmptyFilter({}), true);
  assert.equal(isEmptyFilter({ cities: ["\u062F\u0645\u0634\u0642"] }), false);
});
check("\u0648\u0633\u0645 \xAB\u0623\u064A \u0645\u0646\xBB \u064A\u0642\u0631\u0623 \u062C\u062F\u0648\u0644 \u0627\u0644\u0639\u0644\u0627\u0642\u0629 \u0648\u0645\u0635\u0641\u0648\u0641\u0629 \u0627\u0644\u0645\u0631\u0622\u0629 \u0645\u0639\u0627\u064B", () => {
  const p = new SqlParams();
  const w = buildFilterWhere({ tag_ids_any: ["11111111-1111-1111-1111-111111111111"] }, p);
  assert.equal(w.length, 1);
  assert.ok(w[0].includes("public.contact_tags"));
  assert.ok(w[0].includes("ct.tags @>"));
  assert.ok(p.list.includes("11111111-1111-1111-1111-111111111111"));
});
check("\u0627\u0633\u062A\u0628\u0639\u0627\u062F\u0627\u062A \u0627\u0644\u062D\u0645\u0627\u064A\u0629 \u0642\u0633\u0631\u064A\u0629 \u0641\u064A \u0623\u064A \u062C\u0645\u0647\u0648\u0631 \u0635\u0627\u0641\u064A \u0648\u0644\u0648 \u0628\u0644\u0627 \u0645\u0631\u0634\u062D", () => {
  const p = new SqlParams();
  const sql = buildNetAudienceWhere({}, DEFAULT_PROTECTION, p);
  assert.ok(sql.includes("opt_out"), "\u0627\u0633\u062A\u0628\u0639\u0627\u062F \u0627\u0644\u0645\u0646\u0633\u062D\u0628\u064A\u0646");
  assert.ok(sql.includes("primary_phone_e164 is not null"), "\u0634\u0631\u0637 \u0627\u0644\u0647\u0627\u062A\u0641");
  assert.ok(sql.includes("wa_status = 'no'"), "\u0627\u0633\u062A\u0628\u0639\u0627\u062F \u0627\u0644\u0631\u0642\u0645 \u0627\u0644\u0645\u064A\u062A");
  assert.ok(sql.includes("interval '24 hours'"), "\u0633\u0642\u0641 \u0627\u0644\u062A\u0643\u0631\u0627\u0631 \u0627\u0644\u064A\u0648\u0645\u064A");
  assert.ok(sql.includes("interval '7 days'"), "\u0633\u0642\u0641 \u0627\u0644\u062A\u0643\u0631\u0627\u0631 \u0627\u0644\u0623\u0633\u0628\u0648\u0639\u064A");
});
check("\u0643\u0644 \u0645\u0639\u0627\u0645\u0644 $n \u0641\u064A SQL \u0627\u0644\u0645\u0628\u0646\u064A \u0644\u0647 \u0642\u064A\u0645\u0629 \u0645\u0642\u0627\u0628\u0644\u0629 (\u0644\u0627 \u062B\u0642\u0648\u0628 \u062A\u0631\u0642\u064A\u0645)", () => {
  const p = new SqlParams();
  const sql = buildNetAudienceWhere(
    {
      tag_ids_any: ["11111111-1111-1111-1111-111111111111"],
      tag_ids_none: ["22222222-2222-2222-2222-222222222222"],
      cities: ["\u062F\u0645\u0634\u0642", "\u062D\u0644\u0628"],
      has_inbound: true,
      min_conversations: 2,
      last_activity_within_days: 30
    },
    DEFAULT_PROTECTION,
    p
  );
  const refs = new Set([...sql.matchAll(/\$(\d+)/g)].map((m) => Number(m[1])));
  assert.equal(Math.max(...refs), p.list.length);
  assert.equal(refs.size, p.list.length);
});
check("validateAudienceFilter \u064A\u0633\u0642\u0637 \u0627\u0644\u0623\u0646\u0648\u0627\u0639 \u0627\u0644\u0641\u0627\u0633\u062F\u0629 \u0648\u064A\u0628\u0642\u064A \u0627\u0644\u0635\u0627\u0644\u062D\u0629", () => {
  const v = validateAudienceFilter({ cities: ["\u062F\u0645\u0634\u0642", 5, ""], min_conversations: "3", has_inbound: "yes" });
  assert.ok(v.ok);
  if (v.ok) {
    assert.deepEqual(v.value.cities, ["\u062F\u0645\u0634\u0642"]);
    assert.equal(v.value.min_conversations, 3);
    assert.equal(v.value.has_inbound, void 0);
  }
});
var CAPS_ABSENT = { wa_checked_at: false, import_rows: false };
var CAPS_PRESENT = { wa_checked_at: true, import_rows: true };
var SCHEMA_FILTER = { wa_checked_within_days: 7, import_batch_id: "33333333-3333-3333-3333-333333333333" };
check("\u0642\u062F\u0631\u0627\u062A \u063A\u0627\u0626\u0628\u0629: \u062C\u0632\u0622 \u062D\u062F\u0627\u062B\u0629 \u0648\u0627\u062A\u0633\u0627\u0628 \u0648\u062F\u0641\u0639\u0629 \u0627\u0644\u0627\u0633\u062A\u064A\u0631\u0627\u062F \u0644\u0627 \u064A\u064F\u0628\u0646\u064A\u0627\u0646 \u0623\u0628\u062F\u0627\u064B", () => {
  const p = new SqlParams();
  const w = buildFilterWhere(SCHEMA_FILTER, p, CAPS_ABSENT);
  const sql = w.join(" ");
  assert.ok(!sql.includes("wa_checked_at"), "\u0644\u0627 \u062C\u0632\u0621 wa_checked_at \u0628\u0644\u0627 \u0627\u0644\u0639\u0645\u0648\u062F");
  assert.ok(!sql.includes("import_rows"), "\u0644\u0627 \u062C\u0632\u0621 import_rows \u0628\u0644\u0627 \u0627\u0644\u062C\u062F\u0648\u0644");
  const pn = new SqlParams();
  const net = buildNetAudienceWhere(SCHEMA_FILTER, DEFAULT_PROTECTION, pn, CAPS_ABSENT);
  assert.ok(!net.includes("wa_checked_at") && !net.includes("import_rows"), "\u0627\u0644\u0635\u0627\u0641\u064A \u0646\u0638\u064A\u0641 \u0623\u064A\u0636\u0627\u064B");
});
check("\u0628\u0644\u0627 \u062A\u0645\u0631\u064A\u0631 \u0642\u062F\u0631\u0627\u062A: \u0627\u0644\u0627\u0641\u062A\u0631\u0627\u0636\u064A \u0627\u0644\u0622\u0645\u0646 \u064A\u062C\u0631\u0651\u062F \u0627\u0644\u062C\u0632\u0623\u064A\u0646 \u0643\u0630\u0644\u0643", () => {
  const p = new SqlParams();
  const sql = buildFilterWhere(SCHEMA_FILTER, p).join(" ");
  assert.ok(!sql.includes("wa_checked_at") && !sql.includes("import_rows"));
});
check("\u0642\u062F\u0631\u0627\u062A \u062D\u0627\u0636\u0631\u0629: \u0627\u0644\u062C\u0632\u0622\u0646 \u064A\u064F\u0628\u0646\u064A\u0627\u0646 \u0643\u0645\u0627 \u0641\u064A \u0627\u0644\u0623\u0635\u0644 \u0648\u0628\u062A\u0631\u0642\u064A\u0645 \u0645\u0639\u0627\u0645\u0644\u0627\u062A \u0633\u0644\u064A\u0645", () => {
  const p = new SqlParams();
  const w = buildFilterWhere(SCHEMA_FILTER, p, CAPS_PRESENT);
  const sql = w.join(" ");
  assert.ok(sql.includes("wa_checked_at"), "\u062C\u0632\u0621 \u062D\u062F\u0627\u062B\u0629 \u0627\u0644\u0641\u062D\u0635 \u062D\u0627\u0636\u0631");
  assert.ok(sql.includes("hub.import_rows"), "\u062C\u0632\u0621 \u062F\u0641\u0639\u0629 \u0627\u0644\u0627\u0633\u062A\u064A\u0631\u0627\u062F \u062D\u0627\u0636\u0631");
  assert.ok(p.list.includes(7) && p.list.includes("33333333-3333-3333-3333-333333333333"));
  const refs = new Set([...sql.matchAll(/\$(\d+)/g)].map((m) => Number(m[1])));
  assert.equal(Math.max(...refs), p.list.length);
  assert.equal(refs.size, p.list.length);
});
check("\u0645\u0644\u0627\u062D\u0638\u0627\u062A \u0639\u062F\u0645 \u0627\u0644\u062A\u0648\u0641\u0631: \u0635\u0631\u064A\u062D\u0629 \u0639\u0646\u062F \u0627\u0644\u0637\u0644\u0628 \u0648\u0627\u0644\u063A\u064A\u0627\u0628\u060C \u0641\u0627\u0631\u063A\u0629 \u0639\u0646\u062F \u0627\u0644\u062D\u0636\u0648\u0631 \u0623\u0648 \u0639\u062F\u0645 \u0627\u0644\u0637\u0644\u0628", () => {
  assert.deepEqual(unavailableFilterNotes(SCHEMA_FILTER, CAPS_ABSENT), [
    "\u0645\u0631\u0634\u062D \u062D\u062F\u0627\u062B\u0629 \u0641\u062D\u0635 \u0648\u0627\u062A\u0633\u0627\u0628 \u063A\u064A\u0631 \u0645\u062A\u0627\u062D \u062D\u0627\u0644\u064A\u0627\u064B",
    "\u0645\u0631\u0634\u062D \u062F\u0641\u0639\u0629 \u0627\u0644\u0627\u0633\u062A\u064A\u0631\u0627\u062F \u063A\u064A\u0631 \u0645\u062A\u0627\u062D \u062D\u0627\u0644\u064A\u0627\u064B"
  ]);
  assert.deepEqual(unavailableFilterNotes(SCHEMA_FILTER, CAPS_PRESENT), []);
  assert.deepEqual(unavailableFilterNotes({}, CAPS_ABSENT), []);
  assert.deepEqual(unavailableFilterNotes(SCHEMA_FILTER), [
    "\u0645\u0631\u0634\u062D \u062D\u062F\u0627\u062B\u0629 \u0641\u062D\u0635 \u0648\u0627\u062A\u0633\u0627\u0628 \u063A\u064A\u0631 \u0645\u062A\u0627\u062D \u062D\u0627\u0644\u064A\u0627\u064B",
    "\u0645\u0631\u0634\u062D \u062F\u0641\u0639\u0629 \u0627\u0644\u0627\u0633\u062A\u064A\u0631\u0627\u062F \u063A\u064A\u0631 \u0645\u062A\u0627\u062D \u062D\u0627\u0644\u064A\u0627\u064B"
  ]);
});
check("stripUnavailableFilters \u064A\u0632\u064A\u0644 \u063A\u064A\u0631 \u0627\u0644\u0645\u062A\u0627\u062D \u0641\u0642\u0637 \u0648\u0644\u0627 \u064A\u0645\u0633\u0651 \u0627\u0644\u0623\u0635\u0644", () => {
  const orig = { ...SCHEMA_FILTER, cities: ["\u062F\u0645\u0634\u0642"] };
  const stripped = stripUnavailableFilters(orig, CAPS_ABSENT);
  assert.equal(stripped.wa_checked_within_days, void 0);
  assert.equal(stripped.import_batch_id, void 0);
  assert.deepEqual(stripped.cities, ["\u062F\u0645\u0634\u0642"]);
  assert.equal(orig.wa_checked_within_days, 7, "\u0627\u0644\u0623\u0635\u0644 \u0644\u0645 \u064A\u064F\u0639\u062F\u064E\u0651\u0644");
  assert.equal(stripUnavailableFilters(orig, CAPS_PRESENT), orig, "\u0643\u0644 \u0634\u064A\u0621 \u0645\u062A\u0627\u062D = \u0627\u0644\u0645\u0631\u062C\u0639 \u0646\u0641\u0633\u0647");
  const partial = stripUnavailableFilters(orig, { wa_checked_at: true, import_rows: false });
  assert.equal(partial.wa_checked_within_days, 7);
  assert.equal(partial.import_batch_id, void 0);
});
check("\u062A\u0648\u0633\u064A\u0639 \u0627\u0644\u0645\u062A\u063A\u064A\u0631\u0627\u062A: \u0627\u0633\u0645 \u0648\u0627\u062D\u062A\u064A\u0627\u0637\u064A \u0648\u0627\u0633\u0645 \u0623\u0648\u0644", () => {
  assert.equal(expandTemplate("\u0645\u0631\u062D\u0628\u0627\u064B {name}", { name: "\u0623\u062D\u0645\u062F \u0645\u062D\u0645\u062F" }), "\u0645\u0631\u062D\u0628\u0627\u064B \u0623\u062D\u0645\u062F \u0645\u062D\u0645\u062F");
  assert.equal(expandTemplate("\u0645\u0631\u062D\u0628\u0627\u064B {name}", { name: null }), "\u0645\u0631\u062D\u0628\u0627\u064B \u0639\u0645\u064A\u0644\u0646\u0627 \u0627\u0644\u0639\u0632\u064A\u0632");
  assert.equal(firstNameOf("\u0623\u062D\u0645\u062F \u0645\u062D\u0645\u062F"), "\u0623\u062D\u0645\u062F");
  assert.equal(expandTemplate("\u0623\u0647\u0644\u0627\u064B {first_name} \u0645\u0646 {city}", { name: "\u0633\u0627\u0631\u0629 \u062E\u0627\u0644\u062F", city: "\u062F\u0645\u0634\u0642" }), "\u0623\u0647\u0644\u0627\u064B \u0633\u0627\u0631\u0629 \u0645\u0646 \u062F\u0645\u0634\u0642");
});
check("\u0645\u062A\u063A\u064A\u0631 \u0641\u0627\u0631\u063A \u064A\u0637\u0648\u064A \u0627\u0644\u0641\u0631\u0627\u063A\u0627\u062A \u0648\u0644\u0627 \u064A\u0643\u0633\u0631 \u0627\u0644\u0646\u0635", () => {
  assert.equal(expandTemplate("\u0639\u0631\u0636 {company} \u062E\u0627\u0635", { name: "x", company: null }), "\u0639\u0631\u0636 \u062E\u0627\u0635");
  assert.equal(expandTemplate("\u0645\u0646 {staff}", {}), "\u0645\u0646 \u0641\u0631\u064A\u0642 TripYou");
});
check("\u0627\u0644\u0635\u064A\u0627\u063A\u0627\u062A: \u0633\u0642\u0641 4 \u0648\u0627\u062E\u062A\u064A\u0627\u0631 \u0645\u0628\u0630\u0648\u0631 \u062F\u0627\u062E\u0644 \u0627\u0644\u0646\u0637\u0627\u0642 \u0628\u0623\u062D\u0631\u0641 A-D", () => {
  const vs = buildVariants("\u0623\u0633\u0627\u0633\u064A", ["\u0628", "\u062C", "\u062F", "\u0647\u0640"]);
  assert.equal(vs.length, 4);
  const pick2 = pickVariant(vs, seededRng(3));
  assert.ok(pick2.index >= 0 && pick2.index < 4);
  assert.ok(["A", "B", "C", "D"].includes(pick2.label));
});
check("\u0633\u0637\u0631 \u0627\u0644\u0627\u0646\u0633\u062D\u0627\u0628 \u064A\u064F\u0641\u0631\u0636 \u0644\u0644\u0628\u0627\u0631\u062F \u0641\u0642\u0637 \u0648\u0644\u0627 \u064A\u062A\u0643\u0631\u0631", () => {
  const t = appendOptOutLine("\u0639\u0631\u0636\u0646\u0627 \u0627\u0644\u062C\u062F\u064A\u062F", { cold: true, forced: true });
  assert.ok(t.includes("\u0644\u0644\u0625\u064A\u0642\u0627\u0641 \u0631\u062F\u0651 \u0628\u0643\u0644\u0645\u0629: \u0625\u064A\u0642\u0627\u0641"));
  assert.equal(appendOptOutLine("\u0639\u0631\u0636\u0646\u0627 \u0627\u0644\u062C\u062F\u064A\u062F", { cold: false, forced: true }), "\u0639\u0631\u0636\u0646\u0627 \u0627\u0644\u062C\u062F\u064A\u062F");
  assert.equal(appendOptOutLine(t, { cold: true, forced: true }), t);
});
check("extractVariables \u064A\u0633\u062A\u062E\u0631\u062C \u0627\u0644\u0645\u0639\u0644\u0646 \u0641\u0642\u0637", () => {
  assert.deepEqual(extractVariables("\u0623\u0647\u0644\u0627\u064B {name} \u0641\u064A {city}"), ["name", "city"]);
});
check("\u0628\u0648\u0627\u0628\u0629 \u0627\u0644\u0625\u0637\u0644\u0627\u0642: \u0645\u0639\u062A\u0645\u062F\u0629/\u063A\u064A\u0631 \u0644\u0627\u0632\u0645\u0629 \u062A\u0645\u0631\u060C \u0645\u0639\u0644\u0651\u0642\u0629/\u0645\u0631\u0641\u0648\u0636\u0629/\u0646\u0645\u0637 \u0642\u0627\u062F\u0645 \u062A\u064F\u062D\u0638\u0631", () => {
  assert.equal(launchGate({ mode: "classic", approval: { status: "not_required" } }).allowed, true);
  assert.equal(launchGate({ mode: "classic", approval: { status: "approved" } }).allowed, true);
  const pend = launchGate({ mode: "classic", approval: { status: "pending" } });
  assert.equal(pend.allowed, false);
  assert.equal(pend.kind, "approval_pending");
  assert.equal(launchGate({ mode: "classic", approval: { status: "rejected" } }).kind, "approval_rejected");
  assert.equal(launchGate({ mode: "reply_gated", approval: { status: "approved" } }).kind, "mode_not_supported");
  assert.deepEqual(normalizeApproval("junk"), { status: "not_required" });
});
var SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "apps", "hub-web", "src");
var readSrc = (rel) => fs.readFileSync(path.join(SRC, rel), "utf8");
check("\u0627\u0644\u0645\u062D\u0631\u0643 \u064A\u0631\u0627\u062C\u0639 \u0628\u0648\u0627\u0628\u0629 \u0627\u0644\u0625\u0637\u0644\u0627\u0642 \u0648\u064A\u0633\u062C\u0651\u0644 \u062A\u0639\u062B\u0651\u0631 \u0627\u0644\u0642\u0627\u0637\u0639 \u0641\u064A line_events \u0648\u064A\u0634\u0639\u0631 \u0627\u0644\u0645\u062F\u064A\u0631\u064A\u0646", () => {
  const runner = readSrc("lib/campaignRunner.ts");
  assert.ok(runner.includes("launchGate"), "\u0628\u0648\u0627\u0628\u0629 \u0627\u0644\u0625\u0637\u0644\u0627\u0642 \u0641\u064A \u0627\u0644\u0645\u062D\u0631\u0643");
  assert.ok(runner.includes("campaign_breaker_trip"), "\u062A\u0633\u062C\u064A\u0644 \u062A\u0639\u062B\u0651\u0631 \u0627\u0644\u0642\u0627\u0637\u0639");
  assert.ok(runner.includes("recordOutcome"), "\u062A\u063A\u0630\u064A\u0629 \u0646\u062A\u0627\u0626\u062C \u0627\u0644\u0625\u0631\u0633\u0627\u0644 \u0644\u0644\u0642\u0648\u0627\u0637\u0639");
  assert.ok(runner.includes("frequencyAllowed"), "\u0633\u0642\u0641 \u0627\u0644\u062A\u0643\u0631\u0627\u0631 \u0639\u0646\u062F \u0643\u0644 \u0625\u0631\u0633\u0627\u0644");
  assert.ok(!/setTimeout\(res,\s*350\)/.test(runner), "\u0644\u0627 \u0641\u0627\u0635\u0644 \u0622\u0644\u064A \u062B\u0627\u0628\u062A 350ms \u0628\u0639\u062F \u0627\u0644\u064A\u0648\u0645");
});
check("\u0645\u0633\u0627\u0631 \u0627\u0644\u062D\u0645\u0644\u0627\u062A \u064A\u0631\u0628\u0637 \u0627\u0644\u0645\u0648\u0627\u0641\u0642\u0629 \u0628\u0635\u0644\u0627\u062D\u064A\u0629 campaigns.approve \u0648\u064A\u062F\u0642\u0651\u0642 \u0627\u0644\u0623\u062D\u062F\u0627\u062B", () => {
  const route = readSrc("app/api/campaigns/route.ts");
  assert.ok(route.includes("denyUnless(caller, 'campaigns.approve')"));
  assert.ok(route.includes("action === 'approve'") && route.includes("action === 'reject'"));
  assert.ok(route.includes("campaign.submit"));
  assert.ok(route.includes("writeAudit"));
  assert.ok(route.includes("requiresApproval"));
});
check("\u0625\u0639\u062F\u0627\u062F\u0627\u062A \u0627\u0644\u062D\u0645\u0627\u064A\u0629 \u0641\u064A hub.app_settings \u0648\u062A\u0634\u062E\u064A\u0635 \u0627\u0644\u062E\u0637\u0648\u0637 \u064A\u0639\u064A\u062F \u0636\u0628\u0637 \u0627\u0644\u0642\u0627\u0637\u0639 \u0628\u062A\u062F\u0642\u064A\u0642", () => {
  const prot = readSrc("app/api/settings/campaign-protection/route.ts");
  assert.ok(prot.includes("hub.app_settings") || prot.includes("PROTECTION_KEY"));
  const diag = readSrc("app/api/lines/diagnostics/route.ts");
  assert.ok(diag.includes("resetBreaker"));
  assert.ok(diag.includes("campaign.breaker.reset"));
});
check("\u0643\u0634\u0641 \u0627\u0644\u0642\u062F\u0631\u0627\u062A \u064A\u0641\u062D\u0635 wa_checked_at \u0648import_rows\u060C \u0648\u0645\u0639\u0627\u064A\u0646\u0629 \u0627\u0644\u062C\u0645\u0647\u0648\u0631 \u0644\u0627 \u062A\u0633\u0631\u0651\u0628 \u062E\u0637\u0623 \u0642\u0627\u0639\u062F\u0629 \u0627\u0644\u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u062E\u0627\u0645", () => {
  const server = readSrc("lib/campaigns/server.ts");
  assert.ok(server.includes("wa_checked_at"), "\u0641\u062D\u0635 \u0639\u0645\u0648\u062F \u062D\u062F\u0627\u062B\u0629 \u0627\u0644\u0641\u062D\u0635 \u0641\u064A \u0643\u0634\u0641 \u0627\u0644\u0642\u062F\u0631\u0627\u062A");
  assert.ok(server.includes("import_rows"), "\u0641\u062D\u0635 \u062C\u062F\u0648\u0644 \u062F\u0641\u0639\u0627\u062A \u0627\u0644\u0627\u0633\u062A\u064A\u0631\u0627\u062F \u0641\u064A \u0643\u0634\u0641 \u0627\u0644\u0642\u062F\u0631\u0627\u062A");
  const aud = readSrc("app/api/campaigns/audience/route.ts");
  assert.ok(aud.includes("\u062A\u0639\u0630\u0651\u0631\u062A \u0645\u0639\u0627\u064A\u0646\u0629 \u0627\u0644\u062C\u0645\u0647\u0648\u0631"), "\u0631\u0633\u0627\u0644\u0629 \u0639\u0631\u0628\u064A\u0629 \u0646\u0638\u064A\u0641\u0629 \u0639\u0646\u062F \u0641\u0634\u0644 \u0627\u0644\u0645\u0639\u0627\u064A\u0646\u0629");
  assert.ok(!aud.includes("error: err.message"), "\u0644\u0627 \u0631\u0633\u0627\u0644\u0629 \u062E\u0637\u0623 \u062E\u0627\u0645 \u0625\u0644\u0649 \u0627\u0644\u0648\u0627\u062C\u0647\u0629");
  assert.ok(aud.includes("unavailable_filters"), "\u0627\u0644\u0645\u0639\u0627\u064A\u0646\u0629 \u062A\u0639\u0644\u0646 \u0627\u0644\u0645\u0631\u0634\u062D\u0627\u062A \u063A\u064A\u0631 \u0627\u0644\u0645\u062A\u0627\u062D\u0629");
  const create = readSrc("app/api/campaigns/route.ts");
  assert.ok(create.includes("audience_notes"), "\u0627\u0644\u0625\u0646\u0634\u0627\u0621 \u064A\u0639\u0644\u0646 \u0645\u0644\u0627\u062D\u0638\u0627\u062A \u0627\u0644\u062C\u0645\u0647\u0648\u0631");
});
check("\u0635\u0641\u062D\u0629 \u0627\u0644\u062D\u0645\u0644\u0627\u062A \u062A\u0639\u0637\u0644 \u062D\u0642\u0644 \u062D\u062F\u0627\u062B\u0629 \u0641\u062D\u0635 \u0648\u0627\u062A\u0633\u0627\u0628 \u0645\u0639 \u0645\u0644\u0627\u062D\u0638\u0629 \u0635\u0631\u064A\u062D\u0629 \u0639\u0646\u062F \u063A\u064A\u0627\u0628 \u0627\u0644\u0639\u0645\u0648\u062F", () => {
  const page = readSrc("app/module/campaigns/page.tsx");
  assert.ok(page.includes("\u0645\u0631\u0634\u062D \u062D\u062F\u0627\u062B\u0629 \u0641\u062D\u0635 \u0648\u0627\u062A\u0633\u0627\u0628 \u063A\u064A\u0631 \u0645\u062A\u0627\u062D \u062D\u0627\u0644\u064A\u0627\u064B"));
  assert.ok(page.includes("disabled={waCheckedFull === false}"));
  assert.ok(page.includes("unavailable_filters"), "\u0627\u0644\u0635\u0641\u062D\u0629 \u062A\u0639\u0631\u0636 \u0645\u0644\u0627\u062D\u0638\u0627\u062A \u0627\u0644\u0645\u0639\u0627\u064A\u0646\u0629");
});
var toggleId = (arr, id) => arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id];
var pick = (f, field, id) => ({
  ...f,
  [field]: toggleId(f[field], id)
});
check("\u0645\u0646\u062A\u0642\u064A \u0627\u0644\u0648\u0633\u0648\u0645: \u0646\u0642\u0631\u0627\u062A \u0627\u0644\u0645\u0646\u062A\u0642\u064A (\u0623\u064A \u0648\u0633\u0645) \u062A\u0646\u062A\u062C \u062D\u0645\u0648\u0644\u0629 \u0645\u0637\u0627\u0628\u0642\u0629 \u0644\u0648\u0627\u062C\u0647\u0629 \u0627\u0644\u0634\u0631\u0627\u0626\u062D \u0627\u0644\u0642\u062F\u064A\u0645\u0629", () => {
  let f = { ...EMPTY_AUDIENCE_FILTER_FORM };
  f = pick(f, "tagSel", "tag-a");
  f = pick(f, "tagSel", "tag-b");
  assert.deepEqual(buildAudienceFilter(f), { tag_ids_any: ["tag-a", "tag-b"] });
});
check("\u0645\u0646\u062A\u0642\u064A \u0627\u0644\u0648\u0633\u0648\u0645: \u0648\u0636\u0639 \xAB\u0643\u0644 \u0627\u0644\u0648\u0633\u0648\u0645\xBB \u0648\u0627\u0644\u0627\u0633\u062A\u0628\u0639\u0627\u062F \u2014 tag_ids_all/tag_ids_none \u0643\u0645\u0627 \u0643\u0627\u0646\u062A \u062D\u0631\u0641\u064A\u0627\u064B", () => {
  let f = { ...EMPTY_AUDIENCE_FILTER_FORM, tagMode: "all" };
  f = pick(f, "tagSel", "tag-a");
  f = pick(f, "tagNone", "tag-x");
  f = pick(f, "tagNone", "tag-y");
  assert.deepEqual(buildAudienceFilter(f), {
    tag_ids_all: ["tag-a"],
    tag_ids_none: ["tag-x", "tag-y"]
  });
});
check("\u0645\u0646\u062A\u0642\u064A \u0627\u0644\u0648\u0633\u0648\u0645: \u0625\u0644\u063A\u0627\u0621 \u0627\u0644\u0627\u062E\u062A\u064A\u0627\u0631 \u0645\u0646 \u0627\u0644\u0645\u0646\u062A\u0642\u064A \u064A\u0639\u064A\u062F \u0627\u0644\u062D\u0645\u0648\u0644\u0629 \u0641\u0627\u0631\u063A\u0629 \u0628\u0644\u0627 \u0628\u0642\u0627\u064A\u0627", () => {
  let f = { ...EMPTY_AUDIENCE_FILTER_FORM };
  f = pick(f, "tagSel", "tag-a");
  f = pick(f, "tagSel", "tag-a");
  f = pick(f, "tagNone", "tag-x");
  f = pick(f, "tagNone", "tag-x");
  assert.deepEqual(buildAudienceFilter(f), {});
});
check("\u0631\u062D\u0644\u0629 \u0643\u0627\u0645\u0644\u0629: \u062D\u0645\u0648\u0644\u0629 \u0627\u0644\u0645\u0646\u062A\u0642\u064A \u0639\u0628\u0631 \u0627\u0644\u062A\u062D\u0642\u0642 \u0627\u0644\u062E\u0627\u062F\u0645\u064A \u062A\u0646\u062A\u062C SQL \u0645\u0637\u0627\u0628\u0642\u0627\u064B \u0644\u062D\u0645\u0648\u0644\u0629 \u0642\u062F\u064A\u0645\u0629 \u0628\u0646\u0641\u0633 \u0627\u0644\u0627\u062E\u062A\u064A\u0627\u0631", () => {
  const A = "11111111-1111-1111-1111-111111111111";
  const X = "22222222-2222-2222-2222-222222222222";
  let f = { ...EMPTY_AUDIENCE_FILTER_FORM, tagMode: "all" };
  f = pick(f, "tagSel", A);
  f = pick(f, "tagNone", X);
  const pickerPayload = JSON.parse(JSON.stringify(buildAudienceFilter(f)));
  const legacyPayload = { tag_ids_all: [A], tag_ids_none: [X] };
  assert.deepEqual(pickerPayload, legacyPayload);
  const vPicker = validateAudienceFilter(pickerPayload);
  const vLegacy = validateAudienceFilter(legacyPayload);
  assert.ok(vPicker.ok && vLegacy.ok);
  if (vPicker.ok && vLegacy.ok) {
    const p1 = new SqlParams();
    const w1 = buildFilterWhere(vPicker.value, p1);
    const p2 = new SqlParams();
    const w2 = buildFilterWhere(vLegacy.value, p2);
    assert.deepEqual(w1, w2, "\u0623\u062C\u0632\u0627\u0621 SQL \u0644\u0644\u0645\u0637\u0627\u0628\u0642\u064A\u0646 \u0645\u062A\u0637\u0627\u0628\u0642\u0629");
    assert.deepEqual(p1.list, p2.list, "\u0645\u0639\u0627\u0645\u0644\u0627\u062A \u0627\u0644\u0645\u0637\u0627\u0628\u0642\u064A\u0646 \u0645\u062A\u0637\u0627\u0628\u0642\u0629");
    const n1 = new SqlParams();
    const net1 = buildNetAudienceWhere(vPicker.value, DEFAULT_PROTECTION, n1);
    const n2 = new SqlParams();
    const net2 = buildNetAudienceWhere(vLegacy.value, DEFAULT_PROTECTION, n2);
    assert.equal(net1, net2, "SQL \u0627\u0644\u0635\u0627\u0641\u064A (\u0623\u0633\u0627\u0633 \u0639\u062F\u0651 \u0627\u0644\u0645\u0639\u0627\u064A\u0646\u0629) \u0645\u062A\u0637\u0627\u0628\u0642");
    assert.deepEqual(n1.list, n2.list, "\u0645\u0639\u0627\u0645\u0644\u0627\u062A \u0627\u0644\u0635\u0627\u0641\u064A \u0645\u062A\u0637\u0627\u0628\u0642\u0629 \u2014 \u0639\u062F\u0651 \u0627\u0644\u0645\u0639\u0627\u064A\u0646\u0629 \u0648\u0627\u062D\u062F");
    assert.ok(w1.join(" ").includes("public.contact_tags"), "\u0645\u0637\u0627\u0628\u0642\u0629 \u0627\u0644\u0648\u0633\u0648\u0645 \u0639\u0644\u0649 \u0631\u0648\u0627\u0628\u0637 \u062C\u0647\u0627\u062A \u0627\u0644\u0627\u062A\u0635\u0627\u0644");
    assert.ok(p1.list.includes(A) && p1.list.includes(X), "\u0645\u0639\u0631\u0651\u0641\u0627\u062A \u0627\u0644\u0648\u0633\u0648\u0645 \u0627\u0644\u0645\u062E\u062A\u0627\u0631\u0629 \u0641\u064A \u0627\u0644\u0645\u0639\u0627\u0645\u0644\u0627\u062A");
  }
});
check("\u0645\u0646\u062A\u0642\u064A \u0627\u0644\u062C\u0645\u0647\u0648\u0631: scope=all \u064A\u0639\u0631\u0636 \u0643\u0644 \u0627\u0644\u0646\u0637\u0627\u0642\u0627\u062A \u0645\u062C\u0645\u0651\u0639\u0629 \u0628\u062A\u0635\u0646\u064A\u0641\u0627\u062A\u0647\u0627\u060C \u0648\u0627\u0644\u0645\u062C\u0647\u0648\u0644 \u0641\u064A \xAB\u0639\u0627\u0645\xBB", () => {
  const cats = [
    { key: "marketing", name_ar: "\u062A\u0633\u0648\u064A\u0642 \u0648\u062D\u0645\u0644\u0627\u062A", sort_order: 9 },
    { key: "req_type", name_ar: "\u0646\u0648\u0639 \u0627\u0644\u0637\u0644\u0628", sort_order: 1 }
  ];
  const tags = [
    { id: "1", name: "\u0645\u0647\u062A\u0645", scope: "both", category_key: "marketing" },
    { id: "2", name: "\u062D\u062C\u0632 \u0645\u0624\u0643\u062F", scope: "conversation", category_key: "req_type" },
    { id: "3", name: "\u0639\u0645\u064A\u0644 \u0645\u0647\u0645", scope: "contact", category_key: null },
    { id: "4", name: "\u0648\u0633\u0645 \u062A\u062C\u0631\u064A\u0628\u064A", scope: "contact", category_key: "\u062A\u0635\u0646\u064A\u0641-\u063A\u064A\u0631-\u0645\u0648\u062C\u0648\u062F" }
  ];
  assert.equal(filterTagsByScope(tags, "all").length, 4, "\u0644\u0627 \u0648\u0633\u0645 \u064A\u064F\u062E\u0641\u0649 \u0641\u064A \u0645\u0646\u0634\u0626 \u0627\u0644\u062C\u0645\u0647\u0648\u0631");
  const groups = groupTagsByCategory(filterTagsByScope(tags, "all"), cats);
  const byKey = new Map(groups.map((g) => [g.category.key, g.tags.map((t) => t.id)]));
  assert.deepEqual(byKey.get("marketing"), ["1"]);
  assert.deepEqual(byKey.get("req_type"), ["2"]);
  assert.deepEqual((byKey.get("general") || []).sort(), ["3", "4"], "\u0628\u0644\u0627 \u062A\u0635\u0646\u064A\u0641 \u0623\u0648 \u0645\u062C\u0647\u0648\u0644 \u0627\u0644\u062A\u0635\u0646\u064A\u0641 \u21D2 \xAB\u0639\u0627\u0645\xBB");
});
check("\u0635\u0641\u062D\u0629 \u0627\u0644\u062D\u0645\u0644\u0627\u062A \u062A\u0633\u062A\u062E\u062F\u0645 \u0645\u0646\u062A\u0642\u064A \u0627\u0644\u0648\u0633\u0648\u0645 \u0627\u0644\u0645\u0648\u062D\u0651\u062F \u0644\u0644\u0625\u062F\u0631\u0627\u062C \u0648\u0627\u0644\u0627\u0633\u062A\u0628\u0639\u0627\u062F \u2014 \u0644\u0627 \u0634\u0631\u0627\u0626\u062D \u0645\u0633\u0637\u0651\u062D\u0629", () => {
  const page = readSrc("app/module/campaigns/page.tsx");
  assert.ok(page.includes("from '../../../components/tags/TagPicker'"), "\u0627\u0633\u062A\u064A\u0631\u0627\u062F \u0627\u0644\u0645\u0646\u062A\u0642\u064A \u0627\u0644\u0645\u0648\u062D\u0651\u062F");
  assert.ok(page.includes("tagPicker(flt.tagSel"), "\u0645\u0646\u062A\u0642\u064A \u0627\u0644\u0625\u062F\u0631\u0627\u062C \u0645\u0631\u0628\u0648\u0637 \u0628\u0640 tagSel");
  assert.ok(page.includes("tagPicker(flt.tagNone"), "\u0645\u0646\u062A\u0642\u064A \u0627\u0644\u0627\u0633\u062A\u0628\u0639\u0627\u062F \u0645\u0631\u0628\u0648\u0637 \u0628\u0640 tagNone");
  assert.ok(page.includes('scope="all"'), "\u0627\u0644\u0645\u0646\u062A\u0642\u064A \u0628\u0646\u0637\u0627\u0642 \xAB\u0627\u0644\u0643\u0644\xBB \u0641\u064A \u0645\u0646\u0634\u0626 \u0627\u0644\u062C\u0645\u0647\u0648\u0631");
  assert.ok(!page.includes("tagChips"), "\u062D\u064F\u0630\u0641\u062A \u0634\u0631\u0627\u0626\u062D \u0627\u0644\u0648\u0633\u0648\u0645 \u0627\u0644\u0645\u0633\u0637\u0651\u062D\u0629 \u0646\u0647\u0627\u0626\u064A\u0627\u064B");
  assert.ok(page.includes("fetch('/api/tags/categories')"), "\u0627\u0644\u062A\u0635\u0646\u064A\u0641\u0627\u062A \u0645\u0646 \u0645\u0635\u062F\u0631\u0647\u0627 \u0627\u0644\u0645\u0648\u062D\u0651\u062F");
  assert.ok(page.includes("buildAudienceFilter"), "\u0628\u0646\u0627\u0621 \u0627\u0644\u062D\u0645\u0648\u0644\u0629 \u0645\u0646 \u0627\u0644\u0645\u0643\u062A\u0628\u0629 \u0627\u0644\u0646\u0642\u064A\u0629 \u0627\u0644\u0645\u062E\u062A\u0628\u0631\u0629");
  const picker = readSrc("components/tags/TagPicker.tsx");
  assert.ok(picker.includes("'all'"), "\u0627\u0644\u0645\u0646\u062A\u0642\u064A \u0627\u0644\u0645\u0648\u062D\u0651\u062F \u064A\u062F\u0639\u0645 \u0646\u0637\u0627\u0642 \xAB\u0627\u0644\u0643\u0644\xBB");
});
var campRow = (id, approval, created_at) => ({
  id,
  title: `\u062D\u0645\u0644\u0629 ${id}`,
  status: "draft",
  throttle: { approval },
  recipients_count: 900,
  created_by: "staff-1",
  created_at
});
check("\u0637\u0627\u0628\u0648\u0631 \u0627\u0644\u0645\u0648\u0627\u0641\u0642\u0627\u062A: \u0627\u0644\u0645\u0639\u0644\u0651\u0642\u0629 \u0641\u0642\u0637\u060C \u0627\u0644\u0623\u0642\u062F\u0645 \u0623\u0648\u0644\u0627\u064B\u060C \u0648\u0627\u0644\u0623\u0633\u0628\u0627\u0628 \u0645\u062D\u0641\u0648\u0638\u0629", () => {
  const rows = [
    campRow("b", { status: "pending", reasons: ["\u062A\u062C\u0627\u0648\u0632 \u0627\u0644\u0639\u062A\u0628\u0629"] }, "2026-11-24T10:00:00Z"),
    campRow("a", { status: "pending", reasons: ["\u062C\u0645\u0647\u0648\u0631 \u0628\u0627\u0631\u062F"] }, "2026-11-24T08:00:00Z"),
    campRow("c", { status: "approved" }, "2026-11-24T07:00:00Z"),
    campRow("d", null, "2026-11-24T06:00:00Z"),
    campRow("e", { status: "rejected", note: "x" }, "2026-11-24T05:00:00Z")
  ];
  const pend = pendingApprovals(rows);
  assert.deepEqual(pend.map((r) => r.id), ["a", "b"]);
  assert.deepEqual(pend[0].approval.reasons, ["\u062C\u0645\u0647\u0648\u0631 \u0628\u0627\u0631\u062F"]);
  assert.equal(pendingApprovals([]).length, 0);
});
check("\u0627\u0644\u062A\u062D\u0642\u0642 \u0645\u0646 \u0627\u0644\u0633\u0642\u0641 \u0627\u0644\u064A\u0648\u0645\u064A \u064A\u0637\u0627\u0628\u0642 \u062D\u062F\u0648\u062F \u0645\u0633\u0627\u0631 \u0627\u0644\u062E\u0637\u0648\u0637 (0..100000 \u0635\u062D\u064A\u062D)", () => {
  assert.deepEqual(validateDailyCap("400"), { ok: true, value: 400 });
  assert.deepEqual(validateDailyCap(0), { ok: true, value: 0 });
  assert.deepEqual(validateDailyCap("100000"), { ok: true, value: 1e5 });
  assert.equal(validateDailyCap("100001").ok, false);
  assert.equal(validateDailyCap("-5").ok, false);
  assert.equal(validateDailyCap("").ok, false);
  assert.equal(validateDailyCap("abc").ok, false);
  assert.deepEqual(validateDailyCap("250.6"), { ok: true, value: 251 });
});
check("\u0631\u062D\u0644\u0629 \u0627\u0644\u0633\u0642\u0641 \u0639\u0628\u0631 \u0645\u0633\u0627\u0631 \u0627\u0644\u062E\u0637\u0648\u0637 \u0627\u0644\u0642\u0627\u0626\u0645 (\u0648\u0647\u0645\u064A): \u0627\u0644\u062D\u0645\u0648\u0644\u0629 \u062A\u064F\u0628\u0646\u0649 \u0648\u062A\u064F\u0637\u0628\u064E\u0651\u0642 \u0639\u0644\u0649 \u0627\u0644\u0635\u0641 \u0627\u0644\u0635\u062D\u064A\u062D \u0641\u0642\u0637", () => {
  const payload = buildCapPatch("sales-2", 450);
  assert.deepEqual(payload, { instance_name: "sales-2", daily_cap: 450 });
  const fakeLines = [
    { instance_name: "sales-1", daily_cap: 200, title_ar: "\u0627\u0644\u0645\u0628\u064A\u0639\u0627\u062A 1" },
    { instance_name: "sales-2", daily_cap: 200, title_ar: "\u0627\u0644\u0645\u0628\u064A\u0639\u0627\u062A 2" }
  ];
  const after = fakeLines.map((r) => applyCapPatchToRow(r, payload));
  assert.equal(after[1].daily_cap, 450);
  assert.equal(after[0].daily_cap, 200);
  assert.equal(after[1].title_ar, "\u0627\u0644\u0645\u0628\u064A\u0639\u0627\u062A 2");
});
var suppRow = (id, name, phone) => ({
  id,
  full_name: name,
  display_name: null,
  primary_phone_e164: phone,
  opt_out: true,
  created_at: "2026-11-20T00:00:00Z"
});
check("\u062A\u0635\u0641\u064A\u0629 \u0627\u0644\u0627\u0633\u062A\u062B\u0646\u0627\u0621\u0627\u062A \u0628\u0627\u0644\u0627\u0633\u0645 \u0648\u0628\u0627\u0644\u0631\u0642\u0645 (\u062A\u062C\u0627\u0647\u0644 + \u0648\u0627\u0644\u0645\u0633\u0627\u0641\u0627\u062A)", () => {
  const rows = [suppRow("1", "\u0623\u062D\u0645\u062F \u0627\u0644\u0634\u0627\u0645\u064A", "+963 944 111 222"), suppRow("2", "Sara Khoury", "+963955333444")];
  assert.equal(filterSuppressions(rows, "").length, 2);
  assert.deepEqual(filterSuppressions(rows, "\u0623\u062D\u0645\u062F").map((r) => r.id), ["1"]);
  assert.deepEqual(filterSuppressions(rows, "944111").map((r) => r.id), ["1"]);
  assert.deepEqual(filterSuppressions(rows, "sara").map((r) => r.id), ["2"]);
  assert.equal(filterSuppressions(rows, "\u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F").length, 0);
});
check("\u0635\u0641\u062D\u0629 \u0625\u062F\u0627\u0631\u0629 \u0627\u0644\u062D\u0645\u0644\u0627\u062A \u062D\u0642\u064A\u0642\u064A\u0629: \u0644\u0627 \u0635\u0641\u062D\u0629 \xAB\u0642\u064A\u062F \u0627\u0644\u062A\u0637\u0648\u064A\u0631\xBB \u0648\u062A\u062D\u0645\u0644 \u0627\u0644\u0623\u0642\u0633\u0627\u0645 \u0627\u0644\u0623\u0631\u0628\u0639\u0629 \u0645\u0646 \u0645\u0635\u0627\u062F\u0631\u0647\u0627 \u0627\u0644\u062D\u0642\u064A\u0642\u064A\u0629", () => {
  const page = readSrc("app/module/campaigns_admin/page.tsx");
  assert.ok(!page.includes("ComingSoonView"), "\u0644\u0627 \u0645\u0643\u0648\u0651\u0646 \u0642\u064A\u062F \u0627\u0644\u062A\u0637\u0648\u064A\u0631");
  assert.ok(!page.includes("\u0642\u064A\u062F \u0627\u0644\u062A\u0637\u0648\u064A\u0631 \u0648\u0627\u0644\u062A\u062C\u0647\u064A\u0632"), "\u0644\u0627 \u0634\u0627\u0631\u0629 \u0642\u064A\u062F \u0627\u0644\u062A\u0637\u0648\u064A\u0631");
  assert.ok(page.includes("user.permissions.includes('campaigns.manage')"), "\u0628\u0648\u0627\u0628\u0629 campaigns.manage \u0641\u064A \u0627\u0644\u0648\u0627\u062C\u0647\u0629");
  assert.ok(page.includes("from '../../../components/settings/CampaignProtectionSettings'"), "\u0633\u064A\u0627\u0633\u0627\u062A \u0627\u0644\u062D\u0645\u0627\u064A\u0629 \u0645\u0646 \u0645\u0635\u062F\u0631\u0647\u0627 \u0627\u0644\u0648\u0627\u062D\u062F");
  assert.ok(page.includes("fetch('/api/lines/diagnostics')"), "\u0635\u062D\u0629 \u0627\u0644\u062E\u0637\u0648\u0637 \u0645\u0646 \u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u062A\u0634\u062E\u064A\u0635");
  assert.ok(page.includes("method: 'PATCH'") && page.includes("fetch('/api/lines'"), "\u062A\u0639\u062F\u064A\u0644 \u0627\u0644\u0633\u0642\u0641 \u0639\u0628\u0631 \u0645\u0633\u0627\u0631 \u0627\u0644\u062E\u0637\u0648\u0637 \u0627\u0644\u0642\u0627\u0626\u0645");
  assert.ok(page.includes("fetch('/api/campaigns/suppressions')"), "\u0627\u0644\u0627\u0633\u062A\u062B\u0646\u0627\u0621\u0627\u062A \u0645\u0646 \u0645\u0633\u0627\u0631\u0647\u0627");
  assert.ok(page.includes("decide(c, 'approve')") && page.includes("decide(c, 'reject')"), "\u0642\u0631\u0627\u0631\u0627\u062A \u0627\u0644\u0645\u0648\u0627\u0641\u0642\u0629 \u0639\u0628\u0631 \u0645\u0633\u0627\u0631 \u0627\u0644\u062D\u0645\u0644\u0627\u062A");
  assert.ok(page.includes("JSON.stringify({ id: c.id, action })"), "\u0627\u0644\u0642\u0631\u0627\u0631 \u064A\u064F\u0631\u0633\u0644 \u0644\u0645\u0633\u0627\u0631 PATCH \u0627\u0644\u0642\u0627\u0626\u0645");
  assert.ok(!/window\.(confirm|alert|prompt)/.test(page), "\u0644\u0627 \u062D\u0648\u0627\u0631\u0627\u062A \u0645\u062A\u0635\u0641\u062D \u0623\u0635\u0644\u064A\u0629");
});
check("\u0645\u0643\u0648\u0651\u0646 \u0627\u0644\u062D\u0645\u0627\u064A\u0629 \u0645\u0635\u062F\u0631 \u0648\u0627\u062D\u062F: \u0645\u0631\u0643\u0632 \u0627\u0644\u0625\u0639\u062F\u0627\u062F\u0627\u062A \u0648\u0635\u0641\u062D\u0629 \u0627\u0644\u0625\u062F\u0627\u0631\u0629 \u064A\u0633\u062A\u0648\u0631\u062F\u0627\u0646\u0647 \u0646\u0641\u0633\u0647", () => {
  const settings = readSrc("app/settings/page.tsx");
  assert.ok(settings.includes("<CampaignProtectionSettings />"), "\u0645\u0627 \u0632\u0627\u0644 \u0641\u064A \u0642\u0633\u0645 \u0627\u0644\u062E\u0637\u0648\u0637 \u0628\u0627\u0644\u0625\u0639\u062F\u0627\u062F\u0627\u062A");
  const page = readSrc("app/module/campaigns_admin/page.tsx");
  assert.ok(page.includes("<CampaignProtectionSettings />"), "\u0648\u0645\u0633\u062A\u0648\u0631\u064E\u062F \u0641\u064A \u0635\u0641\u062D\u0629 \u0627\u0644\u0625\u062F\u0627\u0631\u0629 \u0628\u0644\u0627 \u0646\u0633\u062E");
});
check("\u0645\u0633\u0627\u0631 \u0627\u0644\u0627\u0633\u062A\u062B\u0646\u0627\u0621\u0627\u062A \u064A\u0641\u0631\u0636 campaigns.manage \u0648\u064A\u0642\u0631\u0623/\u064A\u0643\u062A\u0628 opt_out \u0627\u0644\u062D\u0642\u064A\u0642\u064A \u0648\u064A\u062F\u0642\u0651\u0642 \u0627\u0644\u0631\u0641\u0639 \u0648\u0627\u0644\u0636\u0628\u0637", () => {
  const route = readSrc("app/api/campaigns/suppressions/route.ts");
  assert.ok(route.includes("requirePermission(req, 'campaigns.manage')"));
  assert.ok(route.includes("opt_out is true"), "\u0627\u0644\u0642\u0627\u0626\u0645\u0629 \u0645\u0646 \u0627\u0644\u0639\u0644\u0645 \u0627\u0644\u062D\u0642\u064A\u0642\u064A");
  assert.ok(route.includes("set opt_out = $2"), "\u0627\u0644\u0643\u062A\u0627\u0628\u0629 \u0639\u0644\u0649 \u0627\u0644\u0639\u0644\u0645 \u0646\u0641\u0633\u0647");
  assert.ok(route.includes("campaign.suppression.add"));
  assert.ok(route.includes("campaign.suppression.release"));
  assert.ok(route.includes("writeAudit"));
});
check("\u0627\u0644\u0643\u062A\u0627\u0644\u0648\u062C \u064A\u0639\u0643\u0633 \u0627\u0644\u0648\u0627\u0642\u0639: campaigns_admin \u0635\u0627\u0631 live \u0641\u064A RAW_MODULES \u0648\u0645\u0631\u0622\u0629 \u0627\u0644\u0639\u0642\u0648\u062F", () => {
  const mock = readSrc("lib/mock-data.ts");
  const line = mock.split("\n").find((l) => l.includes("key: 'campaigns_admin'")) || "";
  assert.ok(line.includes("status: 'live'"), "RAW_MODULES live");
  const contracts = fs.readFileSync(path.join(SRC, "..", "..", "..", "packages", "contracts", "modules.json"), "utf8");
  const entry = contracts.split("\n").find((l) => l.includes('"campaigns_admin"')) || "";
  assert.ok(entry.includes('"status":"live"'), "contracts mirror live");
});
console.log(`
\u2714 \u0627\u0644\u062D\u0645\u0644\u0627\u062A C-1 + TAGPICKER + \u0625\u062F\u0627\u0631\u0629 \u0627\u0644\u062D\u0645\u0644\u0627\u062A: ${passed} \u0641\u062D\u0635\u0627\u064B \u0646\u0627\u062C\u062D\u0627\u064B`);
