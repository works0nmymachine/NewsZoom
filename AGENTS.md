# NewsZoom

Lees eerst [README](README.md), [Besluiten](docs/BESLUITEN.md) en [SETUP](docs/SETUP.md).

- Werk in het Nederlands.
- Maak zo min mogelijk productaannames. Onderscheid **vastgesteld**, **voorstel** en **open**.
- Git: alleen `main`. Commit en push direct naar `main`. Geen andere branches of pull requests, tenzij de gebruiker erom vraagt.
- Een push deployt niets en start geen workflow (Actions-minuten sparen). Productie gaat alleen live via de handmatige workflow **Deploy NewsZoom**, die zelf eerst de checks draait.
- De Hetzner-server wordt gedeeld met andere apps (helpout, todo, Stek, Supabase en meer). Wijzig geen andere apps en geen globale nginx-, Cloudflare- of Supabase-instellingen als bijeffect.
- Gebruik helpout als serverpatroon. Kopieer geen poorten, IDs, keys of secrets.
- Geheimen staan alleen op de server in `/srv/newszoom/app/.env.newszoom` of als GitHub-secret. Nooit in de repository, de chat of logs.
- Documenteer status eerlijk: een plan is geen werkende feature en een overgeslagen deploy is geen uitrol. Werk [BUILD_LOG](docs/BUILD_LOG.md) bij.
- Nieuwe gebruikersbesluiten gaan boven eerdere voorstellen. Houd de docs onderling consistent.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- craftstudio-ci-policy:start -->
## Craft Studio: cost-aware development and release rules

Canonical policy: https://github.com/works0nmymachine/craftstudio-hub/blob/main/DEVELOPMENT_POLICY.md

- **Commit small, push in batches.** Collect a coherent set of requested changes, fixes, tests and documentation on one branch. Local commits may be small; normally make one remote push per locally validated batch. With GitHub-only tooling, construct one tree/commit covering all changed files and update the branch once. Never push individual file edits simply to trigger CI.
- Inspect existing code, diffs, workflows and current CI results before changing anything. Reuse an existing working branch/PR when appropriate. Do not start overlapping workflows for the same work; do not repeatedly retry a deterministic failure without a diagnosed fix.
- Run relevant lint, type checks, tests, builds and formatting locally when available. Bundle all diagnosed corrections before another push. If a local execution environment is unavailable, state that explicitly, statically review the entire patch and use one CI run for the batch; do not claim local validation occurred.
- Treat hosted runner minutes, storage and third-party build services as paid resources. Cancel obsolete **test-only** runs on superseding pushes using per-workflow/ref or PR concurrency; keep production deployments serialized and never interrupt in-flight migrations or releases. Check workflow triggers before opening or updating a PR.
- During development use targeted checks appropriate to changed code, and gate expensive browser/device tests on basic validation where feasible. Preserve required security, migration, database/RLS, regression and production checks. Full applicable validation is required for releases; do not skip, weaken, fake or mark tests successful to save money. Reuse verified results for the same immutable source and equivalent configuration when safe. Avoid duplicate full suites on deployment-request-only changes and unnecessary scheduled builds; preserve schedules that serve a real operational or security purpose.
- Deploy only according to the project's existing release policy and the owner's instructions. Do not build an APK unless explicitly requested or expressly required by an approved release procedure. Never trigger a deployment merely to validate a docs or instruction change. Do not use CI skip markers to evade required checks. Do not change production triggers or release approval policy without authorization.
- Before a further remote push, review all current failures and combine their fixes. Verify final CI/build/deployment results when accessible; clearly report pending, skipped, failed or unverified work. Do not claim a successful release from a queued run.
<!-- craftstudio-ci-policy:end -->
