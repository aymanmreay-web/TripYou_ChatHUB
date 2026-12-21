# TripYOU — منصة إدارة ومحادثات واتساب الموحدة (TripYou ChatHUB)
منصة إدارة ومحادثات واتساب موحدة لعدة خطوط وأرقام متصلة مباشرة بـ Evolution API لشركة TripYou (بإشراف م. أيمن مريعي — بدون Chatwoot نهائياً وبدون أي وسيط ثقيل).

ابدأ من: `docs/README.md` أو `docs/plans/00-PLAN.md` ثم `docs/coordination/README.md`.

Layout:
- `apps/hub-web` · `packages/contracts` · `packages/ui` — التطبيق والمكتبات المشتركة
- `db/` (migrations+seed, PostgreSQL 16) · `infra/` · `ops/` · `scripts/` · `tests/` · `tools/`
- `docs/` — التوثيق المنظم (`specs/`, `plans/`, `audits/`, `guides/`, `handoffs/`, `design/`, `coordination/`)
- `design/` — ملفات التصميمات والواجهات واللوغو والموشن (محلية ومستبعدة من Git)

Seed: `python tools/gen_seed.py` → `db/seed/0001_catalog.sql`
Never commit secrets. Mask phones/emails in docs.
