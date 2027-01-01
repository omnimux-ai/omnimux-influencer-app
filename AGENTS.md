# AGENTS.md

Repository instructions for AI agents and contributors working in `omnimux-influencer-app` (Starmiro / 星镜拍 — a **strictly women-only** mobile video & portrait creation app for female live streamers, female beauty/fashion/lifestyle bloggers, womenswear live-commerce hosts, and MCN/guild operators managing female talent). A single repository builds two isolated store editions via `EXPO_PUBLIC_APP_EDITION`: `cn` (`星镜拍` / `app.xingjingpai`) and `global` (`Starmiro` / `com.starmiro.app`).

- **Single authority**: This file is the authoritative always-on rulebook, paired with [`PRINCIPLES.md`](./PRINCIPLES.md) for durable product/design tradeoffs, [`GOALS.md`](./GOALS.md) for measurable project/subsystem targets, and [`DESIGN.md`](./DESIGN.md) for brand visuals and UI standards. Detailed route/module catalogs live in [`docs/architecture.md`](./docs/architecture.md); operational QA, rescue, and merge runbooks live in [`docs/engineering-workflows.md`](./docs/engineering-workflows.md). Keep referenced paths and commands accurate when editing.

## Anti-Rework Engineering Gates

- **Pre-code contract & DDR freeze**: Before adding/splitting/merging routes or altering prompt/payload compilers (`remake-recipe.ts`, `styling.ts`), load `.agents/skills/starmiro-feature-preflight/SKILL.md`, verify Gateway `/api/influencer/v1/options` capabilities, dual-edition (`cn`/`global`) and `src/i18n/` impact, and upstream media limits (`>= 300px` asset variants, 72h temp upload TTL, ISOBMFF containers), confirm women-only boundaries, and capture a 5-line design decision in the PR body to avoid multi-PR protocol oscillation.
- **Decompose before expanding monoliths**: Do not keep adding new sub-domains inline to `src/stores/workbench-store.ts`, `src/components/identity/StylingWorkbench.tsx`, `src/domain/influencer/styling.ts`, or `app/remake.tsx`. Extract pure rules into focused `src/domain/influencer/*.ts` modules and share one primitive/storage helper across siblings (`Mock`/`Live`, `cn`/`global`, `zh-CN`/`en`, `identity-studio`/`remake`/`upscale`, `restore`/`purchase`, `accountScope` persistence via `atomic-json-file.ts`).
- **Generalize static invariants**: Add repo-wide UI, storage, and transport rules to `src/domain/influencer/__tests__/design-system-invariants.test.ts` rather than brittle per-component substring snapshots in `ui-cleanliness.test.ts`.
- **Batch TestFlight bumps**: Do not open standalone `chore(ios): bump iOS buildNumber` PRs after individual fixes; bump `CN_IOS_BUILD_NUMBER` (`public/version.json`) and `GLOBAL_IOS_BUILD_NUMBER` (`public/version-global.json`) separately only when preparing an actual TestFlight upload.

## Public Repository Red Lines

This is a **public repository**: every commit, PR, issue, and comment is immediately visible worldwide.

- **MUST NOT commit**: `.env` / `.env.*` (except `.env.example`), API keys, OAuth tokens, cookies, internal/staging endpoints, SSH hosts, private deployment/ops scripts, personal absolute paths, private upstream provider routing names, relay/proxy channels, internal cost/pricing formulas (distinct from public `/api/influencer/v1/*` identifiers), Apple signing identities / Team IDs, production Keychain service names, `.npmrc` or registry mirror overrides in `bunfig.toml` / `bun.lock`, or oversized/disallowed binaries (`> 300 KiB`, outside `assets/`, or video/archive/design dumps — enforced by `scripts/ops/repo-hygiene.mjs` via `.githooks/pre-commit`/CI and `scripts/ops/check-pr-body.mjs` for PR bodies).
- **Dual-edition & AASA hygiene**: Keep the `REPLACE_WITH_APPLE_TEAM_ID` placeholder intact in `landing/.well-known/apple-app-site-association` (real Team ID is injected only in CI), and keep `cn`/`global` origins, update manifests, and auth schemes strictly isolated (enforced by `bun run check:editions` and `scripts/ops/verify-export.mjs`).
- **Open-Core Gateway Boundary**: Public client talks to private OmniMux Gateway solely via `/api/influencer/v1/*`; never add private ops/server logic or internal routing. Document required Gateway compatibility or external dependencies in the PR.
- **Public-audience hygiene**: Keep commits, PRs, issues, and comments safe for the public internet — include only verifiable technical evidence, never usernames, backup locations, session UUIDs, local ports, account IDs, or credential locations.
- **Subprocess environment & scratch cwd**: Run watchers/daemons/ad-hoc CLIs from `/tmp` (outside the repo) to avoid dropping untracked state dirs (e.g. `.local/`). Inherit full `process.env` before overriding keys (or preserve `HOME`, `PATH`, `USER`, and keyring vars for macOS `gh`).

## Product Positioning: Strictly Women-Only

- **Exclusive target audience**: Starmiro (星镜拍) serves **women exclusively** (秀场/颜值/才艺女主播, 颜值/穿搭女博主, 女装店播, and MCN/guild operators managing female talent).
- **Mandatory scope**: Every proposal, UX flow, screen/component, asset, copy/placeholder, preset, remake template, styling option, demo fixture, and marketing item **MUST target women exclusively**.
- **Co-photo props boundary**: Styling Workbench `animal` slots (cat, dog, rabbit, horse) are strictly companion props alongside a female subject, never pet stand-ins or non-human protagonists.
- **Hard Never**: Unless explicitly instructed otherwise, do **not** propose/add male personas, templates, menswear, male hair/makeup/grooming, male demos, animal stand-in characters, or gender-selector/"unisex"/"all genders" copy/options.
- **Legacy / Gateway Anti-Confusion**: Shared Gateway schema (`src/domain/influencer/taxonomy-data.ts`) retains multi-gender (`male`) and animal-character (`cats`/`dogs`) tiers for upstream protocol compatibility, and unreferenced legacy fixtures (`src/services/api/mock-adapter.ts`) contain multi-gender entries. **Never expose them in Starmiro's women-only surfaces** (`app/index.tsx` templates, `app/remake.tsx`, `app/identity-studio.tsx`, `src/services/api/starmiro-catalog.ts`, `src/domain/influencer/identity-design.ts`, `remake-recipe.ts`, `styling.ts` lock human payloads to `female`). **Edition-scoped exception**: `app/character-design.tsx` uses the domestic women-only 14-category catalog (`character-design-cn.ts` + `/api/assets/v1/*`) in the `cn` edition (zero male/caricature/animal items), while the `global` edition mirrors Gateway web's 5-tier workbench (`normal`/`freak`/`total`/`cats`/`dogs`, defaulting to `normal` + `female`) per explicit user product confirmation.

## Architecture & Directory Boundaries

- **Stack**: React Native + Expo SDK 58 + Expo Router (`app/*.tsx`) + TypeScript (`strict: true`) + Zustand + TanStack Query, managed with **Bun** (`bun.lock`).
- `app/` — Expo Router screens (`+html`, `_layout`, `index`, `search`, `remake`, `identities`, `identity-studio`, `character-design`, `upscale-video`, `upscale-image`, `works`, `me`, `invite`, `about`, `recharge`).
- `modules/` — local Swift Expo modules (`starmiro-storekit`, `starmiro-video-normalizer`, `starmiro-apple-auth`, `starmiro-wechat-auth` for CN-only conditional WeChat OpenSDK).
- `src/i18n/` — type-safe `zh-CN.ts` / `en.ts` catalogs, `index.ts` (`useT()`/`useLocale()`), `translate.ts`, and `active-locale.ts`.
- `landing/` — zero-build static landing and compliance pages for the `global` edition (`https://starmiro.omnimux.ai`).
- `src/domain/influencer/` — pure business rules, pricing, styling/remake compilers, validation, and unit tests (`__tests__/`).
- `src/services/` — Gateway API client (`/api/influencer/v1/*`), uploads, auth/session (incl. `google-auth.ts`), atomic scoped storage (`storage/atomic-json-file.ts`), media helpers (incl. `media/network-cost.ts`), active catalog (`starmiro-catalog.ts`), legacy `mock-adapter.ts`.
- `src/stores/` — Zustand stores (`workbench`, `auth`, `app-update`, `toast`, `theme`, `locale`, `referral`, `admin-publish`).
- `src/theme/` & `src/components/ui/` — darkroom tokens and shared UI primitives governed by [`DESIGN.md`](./DESIGN.md).
- Full per-route details, native module contracts, and change-impact matrix: [`docs/architecture.md`](./docs/architecture.md).

## Requirements-to-Delivery Autonomy

For a new product request, follow [Validate before building](./docs/feature-validation.md). Name the user outcome and guardrail, run the cheapest check that could disprove the proposal, and record the decision before implementation. Reuse existing evidence for small changes. This step preserves the approval and verification rules below.

Once the user confirms the problem, expected outcome, and boundaries:

- **Observable acceptance**: Translate confirmed goals into concrete, observable acceptance criteria and proactively cover in-scope edge cases.
- **Autonomous execution through merge**: Execute in-scope technical design, UI changes, implementation, fixes, verification, PR creation, review, and PR merge autonomously — do not stop mid-flight for routine confirmation.
- **When to pause for user input**: Only stop and ask concrete questions when changing confirmed goals, scope, or acceptance criteria, when an action requires out-of-scope authorization (such as a formal release), or when hitting a decision point the user explicitly reserved.

## Engineering & UI Contracts

1. **Gateway & Domain Single Source of Truth**:
   - `/api/influencer/v1/*` contracts are the single source of truth; keep active Mock (`starmiro-catalog.ts`, `workbench-store.ts`) and Live (`gateway-client.ts`) aligned (treat `mock-adapter.ts` as legacy only). Never fabricate defaults, infer undocumented fields, fake ready states, or silently swallow upstream errors.
   - Keep pure business rules, pricing, validation, and recipe compilers in `src/domain/influencer/`. Domain purity (no React/Expo/UI/store/service imports; `@/config/*` type-only) is enforced via `@typescript-eslint/no-restricted-imports` in `eslint.config.js`.
   - **Storage, Media & Transport Guardrails**: Route native JSON storage writes/deletes through `src/services/storage/atomic-json-file.ts` (never raw `overwrite: true` + `.write()`) with `identity-scope.ts` scoping; resolve public/preset/owned media URLs through `EXPO_PUBLIC_MEDIA_BASE_URL` (`src/domain/influencer/media-url.ts`); keep `EXPO_PUBLIC_*` reads inside `src/config/` and raw `fetch()` solely in `src/domain/influencer/network-resilience.ts` (AST-enforced).
2. **Dual-Edition & i18n Contract**:
   - Every user-facing string in `app/` and `src/components/` uses `useT()` (`src/i18n/`); pure-TS stores/services use `translate`/`tActive` + `getActiveLocaleSnapshot`. Maintain exact `zh-CN.ts` / `en.ts` key and placeholder parity, update `styling-labels-en.ts` / `mock-catalog-en.ts` for new presets/mock items, and never add unallowlisted CJK literals in UI (AST-enforced in `design-system-invariants.test.ts`; follow `DESIGN.md` §9 CN & EN glossaries).
   - **CN `Om` Model Naming & Wire Aliases**: Domestic (`zh-CN` / `cn`) display labels for overseas models use `Om <Core> <Version>` defined in `src/domain/influencer/cn-model-compliance.ts` (never raw overseas brand names or retired `全能生图`/`香蕉生图` aliases; domestic models like `Seedream 5.5` and Global EN labels remain unchanged). Outbound `om-*-cn` wire aliases activate only after `/api/pricing` capability negotiation on `cn` edition, while inbound model IDs always normalize back to canonical IDs (enforced by `bun run check:editions`).
3. **Design System ([`DESIGN.md`](./DESIGN.md))**:
   - Read and follow [`DESIGN.md`](./DESIGN.md) (`Atelier Glass & Tonal Motion`) before changing any screen, component, token, UI copy, icon, or promotional visual. Reuse `src/components/ui/` primitives and `src/theme/tokens.ts` tokens first.
   - Guardrails: neutral darkroom grounds, active soft accent CTAs with deep ink (`>= 7.0:1`), zero purple/neon/glows; `GlassSurface` floating chrome only with `Reduce Transparency`/Android fallbacks and `allowLiquidGlass={false}` under animated-opacity or fade `<Modal>` ancestors; continuous squircles + pill controls + interruptible springs; `<= 2` border nesting, concentric radii, `>= 44pt` touch targets, `>= 12pt` CJK floor (`>= 16px` `<TextInput>`), `tabular-nums`, `lucide-react-native` icons (no Emoji UI icons); unobstructed `aspectRatio` media; women-only imagery/copy and `DESIGN.md` §9 glossary.
4. **UI Interaction & Feedback**:
   - Use overlay `ToastHost` (`src/stores/toast-store.ts`), never flow-shifting banners or native `Alert.alert`. Use `BottomSheetModal` `presentation="overlay"` for global/nested sheets (mounting secondary confirm sheets via the `overlay` prop), `formatTemplateDurationSec` + `tabular-nums` on template card grids, and shared `evaluateAuthConsentGate` + `AuthConsentSheet` for consent-gated auth triggers. Preserve geometric loading placeholders and recoverable error states; skip test-only UI copy; limit Toasts to failures/blockers, user-remediation exceptions, and invisible-in-place actions (copy, save to Photos).
5. **Documentation Reviewed with Code**:
   - PRs changing routes, architecture, contracts, UI standards, tokens, scripts, or release boundaries must update affected docs (`DESIGN.md`, `README.md`, `CONTRIBUTING.md`, `AGENTS.md`, `docs/architecture.md`, `docs/engineering-workflows.md`, `NOTICE`, `.env.example`, or `docs/`) in the same PR and distinguish shipped behavior from planned items.
6. **High-Frequency Change-Impact Matrix**: see [`docs/architecture.md#high-frequency-change-impact-matrix`](./docs/architecture.md#high-frequency-change-impact-matrix).

## Worktree & Branch Discipline

- Keep the primary checkout on `main` as a clean read-only mirror of `origin/main` (enforced by `.githooks/pre-commit`, `.githooks/pre-push`, `.agents/hooks.json`, and `bun run hooks:install`). Do all work in isolated worktrees under `.worktrees/<task>` via `./scripts/ops/worktree.sh new <task> [--type feat|fix|chore|docs|refactor]` and land via `./scripts/ops/worktree.sh merge <task>`.
- `merge`, `ship`, `remove`, and `clean` automatically terminate bound simulator/GUI/Metro processes and prune worktree Xcode `DerivedData` via `scripts/ops/sim-verify.mjs`. Lifecycle helpers: `sync`, `ship <task> --pr <num>`, `rescue-primary`, `clean`, `audit`.
- Never commit directly on primary checkout, push directly to or force-push `main`, or alter unrelated `.worktrees/*`.
- **Unexpected dirty primary checkout**: never discard or edit in place; run `./scripts/ops/worktree.sh rescue-primary` and triage fail-closed per [`docs/engineering-workflows.md#rescue-primary-triage`](./docs/engineering-workflows.md#rescue-primary-triage) (Category 0–3).

## Verification Matrix & Regression Discipline

- **Reuse existing dependencies**: Only run `bun install --frozen-lockfile` when `package.json` or `bun.lock` changed or local `node_modules` is missing/broken; otherwise reuse existing dependencies.
- **No over-verification inertia**: Match verification strictly to the change boundary; record executed commands and exact observed outputs in PR descriptions.
- **Exit-code discipline & diagnostics**: Run `bun run check` (`check:deps`, `typecheck`, `lint`, `bun test`), `bun run check:hygiene`, `bun run check:versions`, `bun run check:editions`. Gate on exit codes (never pipe into `tail`/`grep`/`head` without `set -o pipefail`). Hooks and `scripts/ops/*.mjs` emit structured failures (`rule`, `target`, `observed`, `constraint`, `fix`) via `scripts/ops/diagnostics.mjs`.
- **Protected referee paths**: Never silence failing checks (`eslint-disable`, `@ts-ignore`, `@ts-expect-error`, weakened assertions, loosened `.gitleaks.toml`/hook/CI guards) in routine PRs. Keep changes to `eslint.config.js`, `tsconfig.json`, `.gitleaks.toml`, `.githooks/`, `.agents/hooks.json`, `.github/workflows/`, `scripts/ops/guard-worktree.mjs`, `scripts/ops/repo-hygiene.mjs`, `scripts/ops/verify-export.mjs`, `scripts/ops/verify-edition-release.mjs`, `scripts/ops/check-deps-sync.mjs`, and `scripts/ops/diagnostics.mjs` intentional, justified in the PR body, and separate from unrelated diffs.

| Change Scope | Required Verification |
| --- | --- |
| Docs / Markdown / config comments only (no runtime behavior change) | `git diff --check`, verify referenced paths, commands, and links exist; mark runtime/build E2E as N/A and do not reinstall dependencies or run app builds |
| Pure domain / service / store / unit test code (no screen or UI rendering change) | `bun run check` (`check:deps`, `typecheck`, `lint`, `bun test`) (iOS Simulator exempt) |
| Screens, UI components, theme/styles, navigation, media/modal flows, or state/adapter changes affecting rendered UI (`app/`, `src/components/`, `src/theme/`) | Above + mandatory iOS Simulator runtime verification from the active worktree + inline user-facing screenshots |
| Worktree / Git hook / ops scripts (`scripts/ops/`) | Above + `bun run test:ops` + `bun run check:hygiene` + `bun run check:versions` (iOS Simulator exempt) |
| Bundling / Expo config (`app.config.ts`, `public/version.json`, `public/version-global.json`, `eas.json`, `landing/`) / Native plugin (`src/native/`, `modules/`) / Asset / `.github/workflows/` changes | Above + `bun run check:versions` + `bun run check:editions` + `bun run export:ios` (`bun run check:export:ios:cn` / `bun run check:export:ios:global`) + `bun run export:web && bun run check:export` (plus `bun run test:ops` for workflow/ops changes) |
| Any pre-push / PR gate | `bun run check:hygiene`, `bun run check:versions`, and `gitleaks detect --no-git --source . --config .gitleaks.toml --redact --no-banner` |

### iOS Simulator & Metro Isolation

- **Trigger vs. exemption**: UI/navigation/media/theme changes MUST be verified on a real iOS Simulator before merge (Web/unit tests do not substitute). Pure docs, `scripts/ops/`, CI/hook, and pure domain logic are exempt.
- **Visual check**: Inspect affected screens, overlays/sheets, safe areas, and narrow viewports; store screenshots strictly outside the Git repository and never leak local paths in public PRs. Without Xcode/Simulator, record `iOS Simulator: Not run (<reason>)`.
- **Isolated lifecycle (`scripts/ops/sim-verify.mjs`)**: Manage sessions exclusively via `bun run sim:up` / `sim:auth` / `sim:seed` / `sim:privacy` / `sim:down` / `sim:status` / `sim:reap` / `sim:prune-derived` — never ad-hoc `npx expo start`, bare `kill <DeviceHub_PID>`, global `pkill DeviceHub`, or `xcrun simctl shutdown all`.
- **No host keyboard capture in `DeviceHub.app`**: Never click, toggle, invoke via menu, or script `Capture Keyboard` in Xcode `DeviceHub.app` (activates a system-wide `CGEventTap` hijacking the host keyboard). Prefer headless `xcrun simctl` (`openurl`, `io screenshot`, `addmedia`, `pbcopy`) and pure `AXPress` clicks when interactive.
- **Mandatory verified teardown**: Run `bun run sim:down -- <sessionId>` (or `--worktree .worktrees/<task>`) and verify via `bun run sim:status`. Full Keychain/auth, QA fixtures, and multi-UDID runbook: [`docs/engineering-workflows.md#ios-simulator--metro-isolation`](./docs/engineering-workflows.md#ios-simulator--metro-isolation).

### One Bug, One Regression Test

- For `fix` changes touching product code or ops scripts, add a regression test in `src/domain/influencer/__tests__/` or `scripts/ops/*.test.mjs` that fails without the fix and passes with it.
- **Sibling-path sweep**: Grep for sibling paths (other routes, Mock vs. Live, modes, peer ops commands) sharing the root cause and fix/test them together. Include `No-Regression-Test: <reason and alternative verification>` in the PR body when hardware/OS timing precludes a deterministic test.

## PR Auto-Merge, Review & Closeout

- **Pre-merge**: Verify in-scope changes inside `.worktrees/<task>` against the Verification Matrix (re-verify if PR head changes; never merge with failing checks or missing required evidence).
- **Autonomous landing flow** (unless user asked for local-only, draft-only, or pre-merge approval): commit in `.worktrees/<task>` → push → `gh pr create --base main --head <branch>` (public-safe summary + evidence tier) → independent pre-merge review comment bound to final head SHA → `./scripts/ops/worktree.sh merge <task>` (SHA-bound squash merge after required CI passes) → confirm `MERGED`, `main` fast-forwarded, and `./scripts/ops/worktree.sh list` clean without altering unrelated worktrees.
- Never pass `--skip-checks` or force-push `main`. Conflict/`BEHIND` rebase steps, post-merge sync, failure handling, and manual squash-merge verification: [`docs/engineering-workflows.md#pr-merge--closeout-playbook`](./docs/engineering-workflows.md#pr-merge--closeout-playbook).

## Delivery Reporting & Release Authorization

- **Evidence-Tiered Reporting**: Separate observed status across applicable tiers (mark unexecuted tiers **Not run**; Mock/HTTP 200 never masquerade as Live E2E):
  1. **CI / Static Gates**: `typecheck`, `lint`, `gitleaks`, and required GitHub checks.
  2. **Local Build & Unit Tests**: `bun test`, `bun run test:ops`, `bun run export:ios` (when applicable).
  3. **Worktree Runtime Verification**: iOS Simulator or device verification noting Mock vs. Live, verified states, and screenshots (mark **Not run** with reason when exempt or unavailable).
  4. **Live Gateway / Real Model Calls**: Verified against real OmniMux Gateway `/api/influencer/v1/*` endpoints.
  5. **Human Visual Sign-off**: Visibility only — does **not** block automatic PR merge unless requested.
- **Formal Release Requires Explicit Authorization**: Automatic merging applies to landing reviewed PRs onto `main`, and automated static Web/H5 and global landing deployments run on `main` via `.github/workflows/deploy-h5.yml` and `.github/workflows/deploy-landing.yml`. Public Git tags, GitHub Releases, EAS production / TestFlight / App Store / Play Store builds and submissions, and external distribution pushes always require explicit user authorization and must only be built from reviewed commits already merged on `main`.
