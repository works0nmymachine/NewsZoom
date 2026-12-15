# NewsZoom

Projectinstructies: [AGENTS.md](AGENTS.md).

Begin bij [README](README.md), [SETUP](docs/SETUP.md) en [Besluiten](docs/BESLUITEN.md). Serverinrichting: [SERVER_SETUP](docs/SERVER_SETUP.md). Wat de eigenaar zelf moet doen: [OWNER_SETUP](docs/OWNER_SETUP.md).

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
