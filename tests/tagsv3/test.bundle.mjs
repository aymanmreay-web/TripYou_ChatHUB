// tests/tagsv3/test.ts
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

// apps/hub-web/src/lib/tags/palette.ts
var TAG_COLOR_FAMILIES = [
  { key: "req_type", name_ar: "\u0646\u0648\u0639 \u0627\u0644\u0637\u0644\u0628", base: "#3b82f6", shades: ["#bfdbfe", "#93c5fd", "#60a5fa", "#3b82f6", "#2563eb", "#1d4ed8", "#1e40af", "#1e3a8a"] },
  { key: "booking_stage", name_ar: "\u0645\u0631\u062D\u0644\u0629 \u0627\u0644\u062D\u062C\u0632", base: "#14b8a6", shades: ["#99f6e4", "#5eead4", "#2dd4bf", "#14b8a6", "#0d9488", "#0f766e", "#115e59", "#134e4a"] },
  { key: "payment", name_ar: "\u0627\u0644\u062F\u0641\u0639", base: "#22c55e", shades: ["#bbf7d0", "#86efac", "#4ade80", "#22c55e", "#16a34a", "#15803d", "#166534", "#14532d"] },
  { key: "follow_up", name_ar: "\u0627\u0644\u0645\u062A\u0627\u0628\u0639\u0629", base: "#f59e0b", shades: ["#fde68a", "#fcd34d", "#fbbf24", "#f59e0b", "#d97706", "#b45309", "#92400e", "#78350f"] },
  { key: "outcome", name_ar: "\u0627\u0644\u0646\u062A\u064A\u062C\u0629", base: "#8b5cf6", shades: ["#ddd6fe", "#c4b5fd", "#a78bfa", "#8b5cf6", "#7c3aed", "#6d28d9", "#5b21b6", "#4c1d95"] },
  { key: "client_type", name_ar: "\u0646\u0648\u0639 \u0627\u0644\u0639\u0645\u064A\u0644", base: "#ec4899", shades: ["#fbcfe8", "#f9a8d4", "#f472b6", "#ec4899", "#db2777", "#be185d", "#9d174d", "#831843"] },
  { key: "request_nature", name_ar: "\u0637\u0628\u064A\u0639\u0629 \u0627\u0644\u0637\u0644\u0628", base: "#6366f1", shades: ["#c7d2fe", "#a5b4fc", "#818cf8", "#6366f1", "#4f46e5", "#4338ca", "#3730a3", "#312e81"] },
  { key: "marketing", name_ar: "\u062A\u0633\u0648\u064A\u0642 \u0648\u062D\u0645\u0644\u0627\u062A", base: "#f97316", shades: ["#fed7aa", "#fdba74", "#fb923c", "#f97316", "#ea580c", "#c2410c", "#9a3412", "#7c2d12"] },
  { key: "general", name_ar: "\u0639\u0627\u0645", base: "#64748b", shades: ["#e2e8f0", "#cbd5e1", "#94a3b8", "#7c93ad", "#64748b", "#55677f", "#475569", "#334155"] },
  { key: "geo", name_ar: "\u0627\u0644\u0646\u0637\u0627\u0642 \u0627\u0644\u062C\u063A\u0631\u0627\u0641\u064A", base: "#bd8433", shades: ["#ead9b0", "#dec084", "#cfa14f", "#bd8433", "#a66a24", "#8a5518", "#6f4310", "#54330b"] },
  { key: "staff_clients", name_ar: "\u0639\u0645\u0644\u0627\u0621 \u0627\u0644\u0645\u0648\u0638\u0641\u064A\u0646", base: "#ef4444", shades: ["#fecaca", "#fca5a5", "#f87171", "#ef4444", "#dc2626", "#e11d48", "#be123c", "#9f1239"] }
];
var byKey = new Map(TAG_COLOR_FAMILIES.map((f) => [f.key, f]));
function familyBaseColor(categoryKey) {
  return categoryKey && byKey.get(categoryKey)?.base || byKey.get("general").base;
}
function familyShade(categoryKey, indexInCategory) {
  const fam = categoryKey && byKey.get(categoryKey) || byKey.get("general");
  const i = (indexInCategory % fam.shades.length + fam.shades.length) % fam.shades.length;
  return fam.shades[i];
}

// apps/hub-web/src/lib/tags/entityTags.ts
function diffTagSelection(current, next) {
  const cur = new Set(current);
  const nxt = new Set(next);
  return {
    toAdd: next.filter((id) => !cur.has(id)),
    toRemove: current.filter((id) => !nxt.has(id))
  };
}
function sanitizeTagIds(input) {
  if (!Array.isArray(input)) return [];
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const v of input) {
    if (typeof v !== "string") continue;
    const s = v.trim();
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
  }
  return out;
}
var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function isUuidLike(v) {
  return UUID_RE.test(v);
}

// apps/hub-web/src/lib/tags/whatsapp.ts
var WA_LABEL_COLORS = [
  "#ff8a65",
  "#ffb74d",
  "#fff176",
  "#aed581",
  "#81c784",
  "#4db6ac",
  "#4fc3f7",
  "#64b5f6",
  "#7986cb",
  "#ba68c8",
  "#f06292",
  "#a1887f",
  "#e0e0e0",
  "#90a4ae",
  "#ff7043",
  "#ffca28",
  "#ec407a",
  "#ab47bc",
  "#26a69a",
  "#78909c"
];
var WA_LABEL_FALLBACK_COLOR = "#8b5cf6";
function colorFromRaw(raw) {
  if (typeof raw === "string" && raw.trim()) {
    const s = raw.trim();
    if (s.startsWith("#")) return s;
    if (/^\d+$/.test(s)) {
      return WA_LABEL_COLORS[Number.parseInt(s, 10) % WA_LABEL_COLORS.length];
    }
    return `#${s}`;
  }
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return WA_LABEL_COLORS[Math.abs(Math.trunc(raw)) % WA_LABEL_COLORS.length];
  }
  return WA_LABEL_FALLBACK_COLOR;
}
var WA_UNNAMED_LABEL = "\u062A\u0633\u0645\u064A\u0629 \u0648\u0627\u062A\u0633\u0627\u0628 \u0628\u0644\u0627 \u0627\u0633\u0645";
function normalizeWaLabel(raw) {
  if (!raw || typeof raw !== "object") return null;
  const id = raw.id ?? raw.labelId ?? raw.label_id;
  if (id === void 0 || id === null) return null;
  const rawName = raw.name ?? raw.labelName ?? raw.title;
  const name = typeof rawName === "string" ? rawName.trim() : "";
  return { id: String(id), name: name || WA_UNNAMED_LABEL, color: colorFromRaw(raw.color) };
}
function normalizeWaLabels(payload) {
  const arr = Array.isArray(payload) ? payload : payload?.labels ?? payload?.response ?? payload?.data ?? [];
  if (!Array.isArray(arr)) return [];
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const item of arr) {
    const l = normalizeWaLabel(item);
    if (l && !seen.has(l.id)) {
      seen.add(l.id);
      out.push(l);
    }
  }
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
  const cats2 = /* @__PURE__ */ new Map();
  for (const c of categories) cats2.set(c.key, c);
  if (!cats2.has(DEFAULT_CATEGORY.key)) cats2.set(DEFAULT_CATEGORY.key, DEFAULT_CATEGORY);
  const grouped = /* @__PURE__ */ new Map();
  for (const t of tags) {
    const key = t.category_key && cats2.has(t.category_key) ? t.category_key : DEFAULT_CATEGORY.key;
    const arr = grouped.get(key) ?? [];
    arr.push(t);
    grouped.set(key, arr);
  }
  return Array.from(grouped.entries()).map(([key, arr]) => ({
    category: cats2.get(key),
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

// tests/tagsv3/test.ts
var HERE = path.dirname(fileURLToPath(import.meta.url));
var SRC = path.join(HERE, "../../apps/hub-web/src");
var read = (rel) => fs.readFileSync(path.join(SRC, rel), "utf8");
var checks = 0;
var ok = (cond, msg) => {
  checks += 1;
  assert.ok(cond, msg);
};
var eq = (a, b, msg) => {
  checks += 1;
  assert.deepEqual(a, b, msg);
};
eq(TAG_COLOR_FAMILIES.length, 11, "\u0625\u062D\u062F\u0649 \u0639\u0634\u0631\u0629 \u0639\u0627\u0626\u0644\u0629 \u0644\u0648\u0646\u064A\u0629");
for (const f of TAG_COLOR_FAMILIES) {
  eq(f.shades.length, 8, `\u0639\u0627\u0626\u0644\u0629 ${f.key} \u0644\u0647\u0627 8 \u062F\u0631\u062C\u0627\u062A`);
  ok(f.shades.every((s) => /^#[0-9a-f]{6}$/i.test(s)), `\u062F\u0631\u062C\u0627\u062A ${f.key} hex \u0635\u0627\u0644\u062D\u0629`);
  ok(f.shades.includes(f.base), `\u0644\u0648\u0646 ${f.key} \u0627\u0644\u0623\u0633\u0627\u0633\u064A \u062F\u0627\u062E\u0644 \u062F\u0631\u062C\u0627\u062A\u0647`);
}
eq(
  TAG_COLOR_FAMILIES.map((f) => f.key).sort(),
  ["booking_stage", "client_type", "follow_up", "general", "geo", "marketing", "outcome", "payment", "req_type", "request_nature", "staff_clients"],
  "\u0645\u0641\u0627\u062A\u064A\u062D \u0627\u0644\u0639\u0627\u0626\u0644\u0627\u062A \u062A\u0637\u0627\u0628\u0642 \u062A\u0635\u0646\u064A\u0641\u0627\u062A \u0627\u0644\u0642\u0627\u0639\u062F\u0629 \u0627\u0644\u0623\u062D\u062F \u0639\u0634\u0631"
);
eq(familyShade("marketing", 0), "#fed7aa", "\u0623\u0648\u0644 \u062F\u0631\u062C\u0629 \u062A\u0633\u0648\u064A\u0642");
eq(familyShade("marketing", 8), "#fed7aa", "\u0627\u0644\u062F\u0631\u062C\u0627\u062A \u062F\u0648\u0631\u064A\u0629 \u0643\u0644 8");
eq(familyShade("geo", 3), "#bd8433", "\u062F\u0631\u062C\u0629 \u0627\u0644\u0646\u0637\u0627\u0642 \u0627\u0644\u062C\u063A\u0631\u0627\u0641\u064A \u0627\u0644\u0631\u0627\u0628\u0639\u0629 = \u0627\u0644\u0623\u0633\u0627\u0633\u064A");
eq(familyBaseColor(null), "#64748b", "\u063A\u064A\u0627\u0628 \u0627\u0644\u062A\u0635\u0646\u064A\u0641 \u21D2 \u0639\u0627\u0626\u0644\u0629 \u0639\u0627\u0645");
eq(familyBaseColor("staff_clients"), "#ef4444", "\u0623\u0633\u0627\u0633\u064A \u0639\u0645\u0644\u0627\u0621 \u0627\u0644\u0645\u0648\u0638\u0641\u064A\u0646");
eq(diffTagSelection(["a", "b"], ["b", "c"]), { toAdd: ["c"], toRemove: ["a"] }, "\u0641\u0631\u0642 \u0623\u0633\u0627\u0633\u064A");
eq(diffTagSelection([], []), { toAdd: [], toRemove: [] }, "\u0641\u0631\u0642 \u0641\u0627\u0631\u063A");
eq(diffTagSelection(["a"], ["a"]), { toAdd: [], toRemove: [] }, "\u0644\u0627 \u0641\u0631\u0642 \u0639\u0646\u062F \u0627\u0644\u062A\u0637\u0627\u0628\u0642");
eq(sanitizeTagIds([" x ", "x", "", 5, null, "y"]), ["x", "y"], "\u062A\u0646\u0638\u064A\u0641: \u0642\u0635\u0651 \u0648\u062A\u0643\u0631\u0627\u0631 \u0648\u0623\u0646\u0648\u0627\u0639");
eq(sanitizeTagIds("nope"), [], "\u063A\u064A\u0631 \u0627\u0644\u0645\u0635\u0641\u0648\u0641\u0629 \u21D2 \u0641\u0627\u0631\u063A");
ok(isUuidLike("15a4c56b-1bfd-409d-8bcb-2bf1cbe86770"), "uuid \u0635\u0627\u0644\u062D");
ok(!isUuidLike("tag_123"), "\u0644\u064A\u0633 uuid");
var blank = normalizeWaLabel({ id: "10", name: "    ", color: "0" });
eq(blank?.name, WA_UNNAMED_LABEL, "\u0627\u0633\u0645 \u0645\u0633\u0627\u0641\u0627\u062A \u21D2 \u0627\u0644\u0627\u0633\u0645 \u0627\u0644\u0628\u062F\u064A\u0644 \u0627\u0644\u0635\u0627\u062F\u0642");
eq(blank?.color, "#ff8a65", '\u0644\u0648\u0646 "0" \u0627\u0644\u0646\u0635\u064A \u21D2 \u0641\u0647\u0631\u0633 \u0627\u0644\u0644\u0648\u062D\u0629 \u0644\u0627 \u200E#0');
var empty = normalizeWaLabel({ id: "31", name: "", color: "13" });
eq(empty?.name, WA_UNNAMED_LABEL, "\u0627\u0633\u0645 \u0641\u0627\u0631\u063A \u21D2 \u0627\u0644\u0628\u062F\u064A\u0644");
eq(empty?.color, "#90a4ae", '\u0644\u0648\u0646 "13" \u21D2 \u0641\u0647\u0631\u0633 13 \u0645\u0646 \u0644\u0648\u062D\u0629 \u0648\u0627\u062A\u0633\u0627\u0628');
var named = normalizeWaLabel({ id: "1", name: "Unread", color: 1 });
eq(named?.name, "Unread", "\u0627\u0644\u0627\u0633\u0645 \u0627\u0644\u062D\u0642\u064A\u0642\u064A \u064A\u0628\u0642\u0649");
eq(normalizeWaLabel({ name: "x" }), null, "\u063A\u064A\u0627\u0628 \u0627\u0644\u0645\u0639\u0631\u0651\u0641 \u21D2 null");
eq(normalizeWaLabels([{ id: "1", name: " " }, { id: "1", name: "\u0645\u0643\u0631\u0631" }, { id: "2", name: "AI handoff" }]).length, 2, "\u0625\u0632\u0627\u0644\u0629 \u062A\u0643\u0631\u0627\u0631 \u0627\u0644\u0645\u0639\u0631\u0651\u0641");
var cats = [
  { key: "general", name_ar: "\u0639\u0627\u0645", sort_order: 0 },
  { key: "marketing", name_ar: "\u062A\u0633\u0648\u064A\u0642 \u0648\u062D\u0645\u0644\u0627\u062A", sort_order: 8 },
  { key: "geo", name_ar: "\u0627\u0644\u0646\u0637\u0627\u0642 \u0627\u0644\u062C\u063A\u0631\u0627\u0641\u064A", sort_order: 9 }
];
var sample = [
  { id: "1", name: "\u0623", scope: "both", category_key: "marketing" },
  { id: "2", name: "\u0628", scope: "contact", category_key: "geo" },
  { id: "3", name: "\u062C", scope: "conversation", category_key: null }
];
var groups = groupTagsByCategory(sample, cats);
eq(groups.find((g) => g.category.key === "general")?.tags.length, 1, "\u0628\u0644\u0627 \u062A\u0635\u0646\u064A\u0641 \u21D2 \u0639\u0627\u0645");
eq(groups.find((g) => g.category.key === "geo")?.tags.length, 1, "\u0627\u0644\u062A\u0635\u0646\u064A\u0641 \u0627\u0644\u062C\u062F\u064A\u062F \u064A\u064F\u062C\u0645\u064E\u0651\u0639");
eq(filterTagsByScope(sample, "contact").map((t) => t.id), ["1", "2"], "\u0646\u0637\u0627\u0642 \u062C\u0647\u0627\u062A \u0627\u0644\u0627\u062A\u0635\u0627\u0644");
eq(filterTagsByScope(sample, "all").length, 3, "\u0646\u0637\u0627\u0642 all \u064A\u0639\u0631\u0636 \u0627\u0644\u0643\u0644 (\u062D\u0645\u0648\u0644\u0629 \u0627\u0644\u062D\u0645\u0644\u0627\u062A)");
var picker = read("components/tags/TagPicker.tsx");
ok(picker.includes("\u0645\u062D\u062F\u062F \u0645\u0646\u0647"), "\u0627\u0644\u0645\u0646\u062A\u0642\u064A \u064A\u0639\u0631\u0636 \u0634\u0627\u0631\u0629 \xAB\u0645\u062D\u062F\u062F \u0645\u0646\u0647 n\xBB");
ok(picker.includes("familyBaseColor"), "\u0627\u0644\u0645\u0646\u062A\u0642\u064A \u064A\u0644\u0648\u0651\u0646 \u0627\u0644\u062A\u0635\u0646\u064A\u0641\u0627\u062A \u0645\u0646 \u0627\u0644\u0644\u0648\u062D\u0629");
ok(!picker.includes("useEffect"), "\u062D\u0627\u0644\u0629 \u0627\u0644\u0645\u0646\u062A\u0642\u064A \u062F\u0627\u062E\u0644\u064A\u0629 \u0628\u0644\u0627 \u0622\u062B\u0627\u0631 \u2014 \u0625\u063A\u0644\u0627\u0642 \u0627\u0644\u0646\u0627\u0641\u0630\u0629 \u064A\u0641\u0643\u0651\u0643\u0647 \u0641\u062A\u0639\u0648\u062F \u0627\u0644\u0648\u0636\u0639\u064A\u0629 \u0627\u0644\u0627\u0641\u062A\u0631\u0627\u0636\u064A\u0629");
var labelsPage = read("app/module/labels/page.tsx");
ok(labelsPage.includes("\u062D\u0633\u0628 \u0627\u0644\u0627\u0633\u062A\u062E\u062F\u0627\u0645"), "\u0635\u0641\u062D\u0629 \u0627\u0644\u0648\u0633\u0648\u0645: \u0641\u0644\u062A\u0631 \u062D\u0633\u0628 \u0627\u0644\u0627\u0633\u062A\u062E\u062F\u0627\u0645");
ok(labelsPage.includes("\u0645\u062D\u0627\u062F\u062B\u0627\u062A:"), "\u0635\u0641\u062D\u0629 \u0627\u0644\u0648\u0633\u0648\u0645: \u0639\u062F\u0651\u0627\u062F\u0627\u062A \u0645\u0646\u0641\u0635\u0644\u0629");
ok(labelsPage.includes("\u0642\u0648\u0627\u0639\u062F \u0627\u0644\u0648\u0633\u0645 \u0627\u0644\u062A\u0644\u0642\u0627\u0626\u064A") && labelsPage.includes("\u0642\u064A\u062F \u0627\u0644\u0625\u0646\u062C\u0627\u0632"), "\u0642\u0633\u0645 \u0627\u0644\u0642\u0648\u0627\u0639\u062F \u0627\u0644\u0645\u0635\u0645\u0645 \u0627\u0644\u0645\u0639\u0637\u0651\u0644 \u0645\u0648\u062C\u0648\u062F");
ok(labelsPage.includes("<fieldset disabled"), "\u062D\u0642\u0648\u0644 \u0627\u0644\u0642\u0648\u0627\u0639\u062F \u0645\u0639\u0637\u0651\u0644\u0629 \u0641\u0639\u0644\u064A\u0627\u064B");
ok(labelsPage.includes("TAG_COLOR_FAMILIES"), "\u062F\u0644\u064A\u0644 \u0627\u0644\u0623\u0644\u0648\u0627\u0646 \u0645\u0646 \u0627\u0644\u0644\u0648\u062D\u0629 \u0627\u0644\u0645\u0648\u062D\u0651\u062F\u0629");
var campRoute = read("app/api/campaigns/[id]/tags/route.ts");
ok(campRoute.includes("hub.campaign_tags"), "\u0645\u0633\u0627\u0631 \u0627\u0644\u062D\u0645\u0644\u0627\u062A \u0645\u0631\u062A\u0628\u0637 \u0628\u062C\u062F\u0648\u0644 \u0627\u0644\u0631\u0628\u0637 \u0627\u0644\u062D\u0642\u064A\u0642\u064A");
ok(campRoute.includes("requirePermission(req, 'campaigns.manage')"), "\u0643\u062A\u0627\u0628\u0629 \u0648\u0633\u0648\u0645 \u0627\u0644\u062D\u0645\u0644\u0629 \u0628\u0635\u0644\u0627\u062D\u064A\u0629 campaigns.manage");
var taskRoute = read("app/api/tasks/[id]/tags/route.ts");
ok(taskRoute.includes("hub.task_tags"), "\u0645\u0633\u0627\u0631 \u0627\u0644\u0645\u0647\u0627\u0645 \u0645\u0631\u062A\u0628\u0637 \u0628\u062C\u062F\u0648\u0644 \u0627\u0644\u0631\u0628\u0637 \u0627\u0644\u062D\u0642\u064A\u0642\u064A");
ok(taskRoute.includes("taskVisibleTo"), "\u0648\u0633\u0648\u0645 \u0627\u0644\u0645\u0647\u0645\u0629 \u062A\u062D\u062A\u0631\u0645 \u0631\u0624\u064A\u0629 \u0627\u0644\u0645\u0647\u0645\u0629");
var waRoute = read("app/api/tags/whatsapp/route.ts");
ok(waRoute.includes("result.warning"), "\u062A\u0639\u062B\u0651\u0631 findChats \u062A\u0646\u0628\u064A\u0647 \u062C\u0632\u0626\u064A \u0644\u0627 \u0641\u0634\u0644 \u062E\u0637 \u0643\u0627\u0645\u0644");
var contactsPage = read("app/module/contacts/page.tsx");
ok(contactsPage.includes("saveDraft") && contactsPage.includes("\u062D\u064F\u0641\u0638\u062A \u0627\u0644\u0648\u0633\u0648\u0645 \u0628\u0646\u062C\u0627\u062D"), "\u062C\u0647\u0627\u062A \u0627\u0644\u0627\u062A\u0635\u0627\u0644: \u062D\u0641\u0638 \u0635\u0631\u064A\u062D \u0628\u0627\u0644\u0645\u0633\u0648\u062F\u0629 \u0645\u0639 \u0625\u0634\u0639\u0627\u0631");
var inbox = read("components/inbox/NativeChatInbox.tsx");
ok(inbox.includes("tagDraftIds"), "\u0635\u0646\u062F\u0648\u0642 \u0627\u0644\u0648\u0627\u0631\u062F: \u0648\u0633\u0648\u0645 \u0627\u0644\u0645\u062D\u0627\u062F\u062B\u0629 \u0628\u062D\u0627\u0644\u0629 \u0645\u0633\u0648\u062F\u0629");
console.log(`tagsv3: ${checks} checks passed`);
