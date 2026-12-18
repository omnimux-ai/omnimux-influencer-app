# AGENTS.md

Repository instructions for AI agents and contributors working in `omnimux-influencer-app` (Starmiro / 星镜拍 — a **strictly women-only** mobile video & portrait creation app for female live streamers, female beauty/fashion/lifestyle bloggers, womenswear live-commerce hosts, and MCN/guild operators managing female talent).

- **Single authority**: This file is the authoritative repository rulebook, paired with [`DESIGN.md`](./DESIGN.md) as the single source of truth for brand visuals and UI standards. `CLAUDE.md` is an entry pointer (`@AGENTS.md`) only — always edit `AGENTS.md` (and `DESIGN.md` for visual/UI standards) and keep referenced paths and commands accurate. Keep machine-local personal overrides in `AGENTS.local.md` (git-excluded via `.git/info/exclude`).

## Public Repository Red Lines

This is a **public repository**: every commit, PR, issue, and comment is immediately visible worldwide.

- **MUST NOT commit**: `.env` or `.env.*` (except `.env.example`), API keys, OAuth tokens, cookies, internal/staging endpoints, SSH hosts, private deployment or ops scripts, personal absolute paths (such as user home directories), private upstream provider routing names, relay/proxy channels, internal cost/pricing formulas (distinct from documented public `/api/influencer/v1/*` contract identifiers), Apple signing identities / Team IDs, production Keychain service names, `.npmrc` or registry mirror overrides in `bunfig.toml` / `bun.lock` (why: keeps public lockfiles reproducible on `registry.npmjs.org` without leaking mirror credentials), or unapproved/oversized binary media (`> 300 KiB`, binaries outside `assets/`, or video/archive/design-source dumps; why: Git history retains every binary version forever and bloats public clones and agent sandboxes — machine-enforced by `scripts/ops/repo-hygiene.mjs` via `.githooks/pre-commit` and CI, paired with `scripts/ops/check-pr-body.mjs` for PR descriptions).
- **Open-Core Gateway Boundary**: This public repository interacts with the private OmniMux Gateway exclusively through public `/api/influencer/v1/*` HTTP contracts; never add private ops/server logic or internal provider routing here. PRs that change client assumptions about `/api/influencer/v1/*` contracts must explicitly note required Gateway compatibility in the PR description.
- **Third-Party Attribution (`NOTICE`)**: When adding or adapting Apache-2.0-compatible third-party code, fonts, icons, or official third-party logos, record the source, owner, and license in [`NOTICE`](./NOTICE) in the same PR.
- **Keep private ops material out**: Internal deployment tooling, pricing ledgers, and private operational scripts belong outside this repository; document external dependencies in the PR instead of copying private material here.
- **Public-audience hygiene for PRs & comments**: Before pushing a commit or posting a PR description, issue, or comment, verify it is safe for the entire internet to read. Public verification records should contain only verifiable technical evidence (check names, commands, counts, pass/fail outcomes) — never local paths, usernames, backup locations, session UUIDs, local ports, account identifiers, or credential locations.
- **Subprocess environment & scratch cwd**: Do not run watcher/daemon scripts or ad-hoc CLIs with `cwd` at the repo root where they can drop untracked state directories (e.g. `.local/`); run them from `/tmp` or a directory outside the repo. When spawning subprocesses, inherit full `process.env` before overriding specific keys (or explicitly preserve `HOME`, `PATH`, `USER`, and keyring variables when pruning, since macOS `gh` depends on `HOME` for keychain access).
- Before committing or pushing, verify changes pass `bun run check:hygiene` and `gitleaks detect --no-git --source . --config .gitleaks.toml --redact --no-banner`.

## Product Positioning: Strictly Women-Only

- **Exclusive target audience**: Starmiro (星镜拍) serves **women exclusively** — female live streamers (秀场/颜值/才艺女主播), female beauty/fashion/lifestyle bloggers (颜值/穿搭女博主), womenswear live-commerce hosts (女装店播), and MCN/guild operators managing female creators.
- **Mandatory scope**: Every product/feature proposal, UX flow, UI screen/component, visual asset, copy/microcopy/placeholder, prompt preset, remake template, styling category/option, virtual persona, demo fixture, and marketing material in this repository **MUST target women exclusively**.
- **Portrait Co-Photo Props vs. Subject Boundary**: The Styling Workbench keeps an optional `animal` reference slot (e.g., sitting cat, dog, rabbit, horse) strictly as a co-photo companion element alongside a female subject — just like `furniture` props — never as a pet stand-in or non-human protagonist.
- **Hard Never (never propose or introduce)**:
  - Do **not** propose, design, or add male users/personas, male templates/presets, menswear, male hairstyles/grooming/makeup options, male demo works, animal stand-in characters, or gender-selector / "male & female" / "unisex" expansion plans unless the user explicitly instructs otherwise for a specific task.
  - Do **not** broaden copy, examples, or feature specs to "men and women" or "all genders" out of generic completeness.
- **Upstream Gateway & Legacy Code Anti-Confusion Rule**: The private OmniMux Gateway (`/api/influencer/v1/*`) is shared with general-purpose OmniMux Web/Desktop clients, so Gateway-compatibility schema files (`src/domain/influencer/taxonomy-data.ts`) retain multi-gender (`male`, etc.) and animal-character (`cats`, `dogs`) tiers strictly for upstream Gateway protocol compatibility, and unreferenced legacy prototype fixtures (`src/services/api/mock-adapter.ts`) still contain multi-gender/male entries. **Never interpret upstream Gateway generality or legacy fixtures as a signal to expose male options, gender selectors, or animal stand-in characters in Starmiro** — active Starmiro surfaces (`app/`, `src/services/api/starmiro-catalog.ts`, `src/domain/influencer/identity-design.ts`, `src/domain/influencer/remake-recipe.ts`, `src/domain/influencer/styling.ts`) stay strictly female-oriented (locking human character payloads to `female`, e.g. `buildStreamerCharacterSelection`).

## Architecture & Directory Boundaries

- **Stack**: React Native + Expo SDK 58 + Expo Router (`app/*.tsx`) + TypeScript (`strict: true`) + Zustand + TanStack Query, managed with **Bun** (`bun.lock`).
- **Routes (`app/`)**:
  - `app/_layout.tsx` — root layout, auth bootstrap, deep-link share intake, and global auth/paywall/toast hosts.
  - `app/index.tsx` — fullscreen inspiration feed & template discovery.
  - `app/remake.tsx` — remake workbench (top-right `生成` action without top-right credits pill, entry `最新项目` reference-video picker across `全部` / `相册` / `作品` / `链接导入`, unified upper 2-column preview grid for identity/video/active styling cards, bottom styling dock docked directly above safe-area bottom with expand-on-scroll two-detent drawer defaulting each dimension to `原视频` with optional custom import or preset override (where catalog/preset options are preview-only and compile as prompt-only presets while only manual custom references enter `image_urls`) and cancel/confirm session rollback, and bottom quality/credits confirmation sheet across `480p` / `720p` / `1080p`).
  - `app/identities.tsx` & `app/identity-studio.tsx` — female creator identity library and bare-face `真人妆造` studio.
  - `app/multiview-modeling.tsx` — standalone 5-view `多视角建模` tool (4-angle photo capture, 5 output view modes, GPT Image 2.6 output specs, archive meta; launched from Home `热门工具`).
  - `app/upscale-video.tsx` & `app/upscale-image.tsx` — video & image HD upscale tools (`/api/influencer/v1/upscales`), supporting local picker and completed work reuse (`source_task_id`) with Live capability gating via `/api/influencer/v1/options`.
  - `app/works.tsx` — generation queue, automatic account-scoped local work caching (`work-media-cache-storage.ts`), local-only link/album import, offline-playable result preview, and 360° multiview derivation.
  - `app/me.tsx`, `app/about.tsx` & `app/recharge.tsx` — account session, Mock/Live mode toggle, app info/version manifest update check, and credit packs.
- **Domain (`src/domain/influencer/`)**: pure business rules, pricing formulas, styling taxonomy/payload compilation (`styling.ts`), video/image upscale contracts (`upscale.ts`), app version/update manifest contract (`app-update.ts`), generated work media cache rules (`work-media-cache.ts`), media/R2 validation, request IDs, look-ownership invariants, remake recipe compiler, and unit tests (`__tests__/`).
- **Services (`src/services/`)**: OmniMux Gateway API client (`/api/influencer/v1/*`), media upload, media save, RFC 8628 secure session (`expo-secure-store`), active female-focused Starmiro demo catalog (`starmiro-catalog.ts`), and legacy unreferenced mock fixtures (`mock-adapter.ts`).
- **State (`src/stores/`)**: Zustand stores (`workbench-store.ts`, `auth-store.ts`, `toast-store.ts`).
- **Theme & UI (`DESIGN.md`, `src/theme/tokens.ts`, `src/components/ui/`)**: Atelier Darkroom v3.0 brand/UI specification (`DESIGN.md`), neutral darkroom tokens, and reusable UI primitives.

## Requirements-to-Delivery Autonomy

Once the user confirms the problem, expected outcome, and boundaries:

- **Evidence first**: Research existing codebase patterns, contracts, prior art, and real runtime behavior before choosing a design. Verify key claims against primary evidence (source code, schemas, real command output); narrow conclusions when evidence is missing.
- **Observable acceptance**: Translate confirmed goals into concrete, observable acceptance criteria and proactively cover in-scope edge cases.
- **Autonomous execution through merge**: Execute in-scope technical design, UI changes, implementation, fixes, verification, PR creation, review, and PR merge autonomously — do not stop mid-flight for routine confirmation.
- **When to pause for user input**: Only stop and ask concrete questions when changing confirmed goals, scope, or acceptance criteria, when an action requires out-of-scope authorization (such as a formal release), or when hitting a decision point the user explicitly reserved.

## Engineering & UI Contracts

1. **Gateway & Domain Single Source of Truth**:
   - OmniMux Gateway `/api/influencer/v1/*` contracts are the single source of truth. Keep active Mock/demo data (`src/services/api/starmiro-catalog.ts` & `src/stores/workbench-store.ts`) and Live (`src/services/api/gateway-client.ts`) contracts strictly aligned (treat `src/services/api/mock-adapter.ts` as legacy prototype data only).
   - Never fabricate default values, infer undocumented field names, fake ready states, or silently fall back when upstream data is missing or unrecognized — degrade explicitly or surface an actionable error.
   - Keep pure business rules, pricing, validation, and recipe compilation centralized in `src/domain/influencer/` so UI routes and service adapters share the same invariants. Domain layer purity (`src/domain/` free of React, Expo, UI, store, or service imports; `@/config/*` restricted to `import type`) is machine-enforced via `@typescript-eslint/no-restricted-imports` in `eslint.config.js`.
2. **Visual & Design System Single Source of Truth ([`DESIGN.md`](./DESIGN.md))**:
   - Before designing, modifying, or reviewing any screen (`app/`), component (`src/components/`), theme token (`src/theme/tokens.ts`), UI copy, App Icon (`assets/`), or promotional visual (`docs/`), **MUST read and strictly comply with [`DESIGN.md`](./DESIGN.md)** (**Direction A: Atelier Darkroom / 高定影棚暗房 v3.0**).
   - Consume shared primitives from `src/components/ui/` and semantic tokens from `src/theme/tokens.ts`. If a reusable token or component role is missing, extend `src/theme/tokens.ts` or `src/components/ui/` first instead of scattering ad-hoc hex/rgba values or cloning component styles.
   - **Hard Visual & Craft Guardrails (enforced by `DESIGN.md`)**:
     - Keep pure neutral darkroom grounds (`#09090B` / `#141416` / `#18181B` / `#1C1C20`) and high-contrast monochrome/ivory primary CTAs (`#FFFFFF` -> v3.0 `#F8F7F4`) — never introduce purple/indigo tints, neon gradients, or glowing CTA shadows.
     - Cap brand rose accent (`#F29BB5` / current `#F4A2B8`) at `<= 8%` visible screen area; reserve it strictly for active focus rings, modified-tab dots, diamond/AI indicators, and lock states.
     - Enforce `<= 2` border nesting levels (`Space First, Lines Last`), concentric radii (`outer = inner + padding`), `>= 44pt` touch targets (`>= 8pt` spacing), `>= 12pt` CJK floor (`>= 16px` web inputs, `tabular-nums` for credits/durations/counts), and `lucide-react-native` single-family icons (no Emoji UI icons).
     - Keep portrait/video media frames unobstructed with explicit `aspectRatio` and neutral `1px rgba(255,255,255,0.10)` edges — never overlay non-interactive corner pills or heavy facial-cropping scrims, and eliminate duplicate status echoes and non-interactive pill shells via the pre-delivery subtraction check.
     - Enforce the women-only audience & template boundary (`## Product Positioning: Strictly Women-Only` and `DESIGN.md` §2/§10/§11 — all UI designs, templates, presets, copy, and human demo media must target women exclusively; never add male options or gender selectors).
   - UI copy must follow the controlled glossary in `DESIGN.md` §10, never use middle dot (`·`) separators, never promise unshipped capabilities, and never make exaggerated claims.
3. **UI Interaction & Feedback Contract**:
   - Transient operation feedback (save, copy, export, error) uses the overlay toast (`src/stores/toast-store.ts` / `src/components/ui/ToastHost.tsx`) rather than inserting banners into normal layout flow and causing layout shift.
   - Slow or async content preserves geometric placeholders and provides recoverable error states (never leave known failures spinning in infinite loading). Non-modal filters and selectors must not add redundant confirmation modals.
   - Real UI checks must cover opened overlays/sheets/modals, hit targets and geometry, safe-area and narrow mobile viewports (e.g. 390px), and text legibility.
   - **Show, Don't Tell (no redundant status announcements)**: When a state toggle, auto-routing, recipe/parameter adjustment, or view change is already visible directly in the UI controls or screen, do not fire a Toast, banner, or inline notice repeating it.
   - **No test-only UI copy**: Automated tests must assert real control state, values, or accessibility/component props — never inject status copy into the UI solely to ease test assertions.
   - **Strict Toast scope**: Limit Toasts/alerts to (a) failures or blocking errors, (b) exceptions requiring user remediation (e.g. insufficient credits, expired session, unavailable route), and (c) actions with no obvious visual change in place (e.g. copied to clipboard, saved to Photos).
   - Avoid using middle dot (`·`) as a UI copy separator and avoid redundant explanatory sub-copy that clutters the layout.
4. **Documentation Reviewed with Code**:
   - Any PR that changes routes, architecture, gateway contracts, UI/visual standards, tokens, components, environment variables, build/ops scripts, or release boundaries must review and update affected docs (`DESIGN.md`, `README.md`, `CONTRIBUTING.md`, `AGENTS.md`, `NOTICE`, `.env.example`, or `docs/`) in the same PR.
   - Documentation must clearly distinguish currently implemented behavior from planned or future items.
5. **High-Frequency Change-Impact Matrix**:

| Change Kind | Must Touch / Check Together |
| --- | --- |
| Gateway `/api/influencer/v1/*` contract field or endpoint | `src/domain/influencer/`, `src/services/api/starmiro-catalog.ts`, `src/services/api/gateway-client.ts`, affected `app/` routes, domain unit tests, PR Gateway sync note |
| Template, styling preset, prompt snippet, or demo catalog | `AGENTS.md` women-only boundary, `DESIGN.md` §2/§10/§11, `src/services/api/starmiro-catalog.ts`, `src/domain/influencer/identity-design.ts`, `src/domain/influencer/styling.ts`, `src/domain/influencer/remake-recipe.ts` |
| Screen, modal, sheet, or navigation flow | [`DESIGN.md`](./DESIGN.md), `app/`, `src/components/ui/`, `src/stores/`, iOS Simulator visual verification + inline screenshots, `README.md` / `AGENTS.md` if routes change |
| Pure domain rule (pricing, styling, remake recipe, upscale, validation) | `src/domain/influencer/*.ts`, `src/domain/influencer/__tests__/*.test.ts`, keep `eslint.config.js` domain boundary clean |
| Theme token or shared UI primitive | [`DESIGN.md`](./DESIGN.md), `src/theme/tokens.ts`, `src/components/ui/`, iOS Simulator visual verification + inline screenshots |
| Ops script, Git/Agent hook, or CI workflow | `scripts/ops/*.mjs`, `scripts/ops/*.test.mjs`, `.githooks/` or `.github/workflows/`, `bun run test:ops`, `bun run check:hygiene`, `bun run check:versions`, `AGENTS.md` / `CONTRIBUTING.md` |
| Bundling, Expo config, version manifest, or native bridge | `app.config.ts` / `package.json` / `public/version.json` / `eas.json` / `src/native/`, `bun run check:versions`, `bun run export:ios`, `bun run export:web && bun run check:export`, `AGENTS.md` / `README.md` |

## Worktree & Branch Discipline

- Keep the primary checkout on `main` as a clean read-only mirror of `origin/main`, enforced by `.githooks/pre-commit`, `.githooks/pre-push`, `.agents/hooks.json`, and local hooks (`bun run hooks:install`).
- Do all product, docs, and ops work inside isolated worktrees under `.worktrees/<task>`:
  - `./scripts/ops/worktree.sh new <task> [--type feat|fix|chore|docs|refactor]` — create an isolated worktree off latest `origin/main`.
  - `./scripts/ops/worktree.sh merge <task>` — verify clean worktree and primary `main`, conflict-free `merge-tree`, required CI checks (`scripts/ops/pr-wait.mjs`), SHA-bound squash merge, primary `main` fast-forward sync, and worktree cleanup.
  - `./scripts/ops/worktree.sh sync` / `ship <task> --pr <num>` / `rescue-primary` / `clean` / `audit` — lifecycle sync, rescue, and sweep utilities.
  - `merge`, `ship`, `remove`, and `clean` automatically terminate simulator, GUI, and Metro processes bound to the worktree and prune that worktree's Xcode `DerivedData` entries via `scripts/ops/sim-verify.mjs` before removing it.
- Do not commit directly on primary checkout, do not push directly to or force-push `main`, and never alter unrelated active worktrees under `.worktrees/`.
- **Unexpected dirty primary checkout (`rescue-primary` fail-closed triage)**: If sync or merge encounters unexpected dirty or untracked files in the primary checkout, never discard them blindly or edit in place on `main`. Run `./scripts/ops/worktree.sh rescue-primary` to atomically migrate them into `.worktrees/rescue-primary-*` (double-verified by diff/SHA-256 before cleaning primary and fast-forwarding `main`), then triage fail-closed (anything not 100% certain to be Category 0 or 1 defaults to Category 2 and stops for human review):
  - **Category 0 (Already merged / redundant)**: Byte-identical to `origin/main` or provably superseded by an already-merged PR → remove rescue worktree with PR evidence.
  - **Category 1 (Deterministic low-risk)**: Clear, complete docs/typo/single-point fix or test not touching lockfiles, dependencies, CI/ops guards, contracts, or UI design → land via standard PR, CI, and `worktree.sh merge`.
  - **Category 2 (Human review required)**: High-impact product/UI changes, work-in-progress, unclear intent, or conflicts with `origin/main` → keep local rescue worktree unpushed and report diff summary for confirmation.
  - **Category 3 (Contaminated / sensitive)**: Contains secrets, internal endpoints, local paths, or unignored logs/caches → never push or open a PR; keep isolated and request confirmation to discard.

## Verification Matrix & Regression Discipline

- **Reuse existing dependencies**: Only run `bun install --frozen-lockfile` when `package.json` or `bun.lock` changed or local `node_modules` is missing/broken; otherwise reuse existing dependencies.
- **No over-verification inertia**: Match verification strictly to the change boundary. Do not reflexively run heavy checks (`bun run export:ios`, native prebuild, or unrelated suites) on docs-only or localized changes. Report only commands actually executed and their exact observed outputs; CI runs the full matrix.
- **Exit-code discipline & standard check**: Use `bun run check` (`typecheck`, `lint`, and `bun test`), `bun run check:hygiene` (`node scripts/ops/repo-hygiene.mjs`), and `bun run check:versions` (`node scripts/ops/verify-export.mjs --versions-only`) when applicable. Gate pass/fail strictly on command exit codes; never pipe check commands into `tail`, `grep`, or `head` without `set -o pipefail` before committing or claiming pass (why: unguarded pipes overwrite a failing left-hand exit code with `0` and silently pass broken tests).
- **Actionable diagnostics standard**: Hooks and `scripts/ops/*.mjs` gates must emit self-healing failures (`rule`, `target`, `observed`, `constraint`, `fix` via `scripts/ops/diagnostics.mjs`) so any agent can diagnose and fix violations on the next turn without guessing.
- **Anti-reward-hacking & protected referee paths**:
  - Never silence or bypass failing checks to turn CI green (why: suppressing a referee hides real regressions rather than fixing them): do not add `eslint-disable`, `@ts-ignore` / `@ts-expect-error`, weaken or delete failing test assertions, or loosen `.gitleaks.toml` / hook / CI guards in routine feature or bugfix PRs.
  - Do not alter business logic solely to silence unrelated pre-existing lint warnings; if a test genuinely cannot pass yet, mark it explicitly with justification rather than watering down assertions.
  - Treat `eslint.config.js`, `tsconfig.json`, `.gitleaks.toml`, `.githooks/`, `.agents/hooks.json`, `.github/workflows/`, `scripts/ops/guard-worktree.mjs`, `scripts/ops/repo-hygiene.mjs`, `scripts/ops/verify-export.mjs`, and `scripts/ops/diagnostics.mjs` as **protected referee paths**: changes must be intentional, justified explicitly in the PR body, and kept separate from unrelated feature or bugfix diffs.

| Change Scope | Required Verification |
| --- | --- |
| Docs / Markdown / config comments only (no runtime behavior change) | `git diff --check`, verify referenced paths, commands, and links exist; mark runtime/build E2E as N/A and do not reinstall dependencies or run app builds |
| Pure domain / service / store / unit test code (no screen or UI rendering change) | `bun run check` (`typecheck`, `lint`, `bun test`) (iOS Simulator verification exempt) |
| Screens, UI components, theme/styles, navigation, media/modal flows, or state/adapter changes affecting rendered UI (`app/`, `src/components/`, `src/theme/`) | Above checks + mandatory iOS Simulator runtime verification from the active worktree and user-facing screenshot presentation (see `iOS Simulator & Metro Isolation` below) |
| Worktree / Git hook / ops scripts (`scripts/ops/`) | Above checks + `bun run test:ops` + `bun run check:hygiene` + `bun run check:versions` (iOS Simulator verification exempt) |
| Bundling / Expo config (`app.config.ts`, `public/version.json`, `eas.json`) / Native plugin (`src/native/`) / Asset changes | Above checks + `bun run check:versions` + `bun run export:ios` + `bun run export:web && bun run check:export` |
| Any pre-push / PR gate | `bun run check:hygiene`, `bun run check:versions`, and `gitleaks detect --no-git --source . --config .gitleaks.toml --redact --no-banner` |

### iOS Simulator & Metro Isolation

- **Mandatory trigger vs. exemption**: Any change touching `app/` routes, `src/components/`, `src/theme/`, navigation/modals/sheets, media playback, or store/adapter logic that changes rendered UI MUST be verified on a real iOS Simulator before merge. Pure docs, `scripts/ops/`, CI/hook files, and pure `src/domain/` logic with no UI rendering impact are exempt.
- **Real Simulator visual verification (no Web/unit substitute)**: Capture and visually inspect screenshots covering the affected screens and interactive states (including opened overlays/modals/sheets, empty/loading/error states, safe areas, and narrow viewports) on the candidate commit. Expo Web and unit tests do not substitute for iOS Simulator verification.
- **User-facing screenshot presentation (required for frontend/UI changes)**: Do not keep verification screenshots private or delete them before the user can inspect them. For every change affecting rendered UI, embed key iOS Simulator screenshots directly inline in the final reply body (using Markdown image syntax, not only inside a separate artifact or link) — covering affected screens, key interactive/overlay states, and narrow mobile viewports (e.g. 390pt), with concise captions noting device/viewport and Mock vs. Live mode. Store presented screenshots outside the Git repository (such as the agent's session artifact directory); never commit screenshots to the repo or leak local file paths in public PR descriptions/comments.
- **Worktree-isolated Metro port & lifecycle cleanup (`scripts/ops/sim-verify.mjs`)**:
  - Always manage iOS Simulator verification sessions through `scripts/ops/sim-verify.mjs` (`bun run sim:up -- --worktree .worktrees/<task> [--udid <udid> | --create-device <name>] [--erase-on-down] [--gui]`, `bun run sim:auth`, `bun run sim:seed`, `bun run sim:privacy`, `register-gui`, `register-proc`, `bun run sim:down -- <sessionId> [--erase]`, `bun run sim:status`, `bun run sim:reap`, `bun run sim:prune-derived -- --orphans --repo-root . [--dry-run]`) rather than ad-hoc `npx expo start` or untracked `open -n` calls.
  - **Local QA Auto-Auth (`bun run sim:auth`)**: Store a minimal-scope OmniMux Manual PAT (`profile:read`, `influencer_creation:read`, `influencer_creation:write`, `files:read`, `files:write`, `research:read`) once in macOS Keychain under service `dsh/omnimux-influencer-app/LIVE_QA_PAT` (`security add-generic-password -a "$USER" -s "dsh/omnimux-influencer-app/LIVE_QA_PAT" -T /usr/bin/security -U -w`). Running `bun run sim:auth -- --worktree .worktrees/<task> [--profile main|low|revoked|readonly]` starts a single-use `127.0.0.1` loopback HTTP broker with a short-lived nonce and opens the simulator deep link; client handling in `app/_layout.tsx` / `src/stores/auth-store.ts` is strictly `__DEV__`-only (`dead-code eliminated` in production `export:ios`) and claims exclusively from `http://127.0.0.1:<port>/claim`. Never embed tokens in `EXPO_PUBLIC_*` env vars, JS bundles, or `.env.example`.
  - **External QA Fixtures & Simulator Media/Privacy (`qa-fixtures.mjs`, `sim:seed`, `sim:privacy`)**: Keep QA media packs strictly outside the Git repository (`$STARMIRO_QA_FIXTURES_DIR`). Use `bun run qa:fixtures -- build|verify|list` to generate and checksum-verify compatibility/negative media variants from `golden/` inputs, `bun run sim:seed -- --worktree .worktrees/<task> --set core` to load simulator Photos cleanly, and `bun run sim:privacy -- --worktree .worktrees/<task> --action grant|revoke|reset --service photos` to toggle simulator photo permissions deterministically.
  - **Headless by default**: omit `--gui` when only `xcrun simctl openurl` and `xcrun simctl io screenshot` are needed. Only pass `--gui` (or call `cua-driver launch_app` followed immediately by `node scripts/ops/sim-verify.mjs register-gui <sessionId> --pid <pid>`) when interactive GUI automation is required.
  - **No host keyboard capture in `DeviceHub.app`**: Never click, toggle, invoke via menu, or script `Capture Keyboard` (`AXCheckBox (Capture Keyboard)` / `Capturing Keyboard`) in Xcode `DeviceHub.app` — it activates an exclusive system-wide `CGEventTap` that hijacks the host's physical keyboard, and blind-toggling it from a stale snapshot can re-enable capture after the user exits. Prefer headless `xcrun simctl` (`openurl`, `io screenshot`, `addmedia`, `pbcopy`) whenever possible; when driving `DeviceHub` interactively in the background, use pure `AXPress` (`element_token`) clicks rather than background `type_text` / `hotkey` against the simulator canvas, and deliver text via `__DEV__` deep links or `xcrun simctl pbcopy <udid>` + in-app/iOS paste instead of host keyboard capture.
  - **Mandatory verified teardown**: run `bun run sim:down -- <sessionId>` (or `--worktree .worktrees/<task>`) and confirm clean state via `bun run sim:status` before closing a verification run; pass `--create-device <name>` on `sim:up` to delete the ephemeral simulator after shutdown (or `--erase-on-down` / `sim:down -- --erase` to erase an existing simulator), and use `bun run sim:reap` and `bun run sim:prune-derived -- --orphans --repo-root .` to sweep expired leases or orphaned worktree `DerivedData` safely. Never run bare `kill <DeviceHub_PID> 2>/dev/null || true` without liveness verification (`DeviceHub.app` ignores `SIGTERM` and leaks silently; `sim:down` escalates to `SIGKILL` and verifies exit), and never run global `pkill DeviceHub` or `xcrun simctl shutdown all` (protects concurrent sessions and user-owned simulators). When verifying multiple worktrees concurrently on the same host, target separate booted Simulator UDIDs instead of contending on a single `booted` device, and store any temporary scratch screenshots outside the Git repository and delete them once verification finishes.
- **Environment fallback (fail-explicit)**: When running on a host without Xcode/iOS Simulator (for example Linux or headless CI), do not claim visual sign-off; record `iOS Simulator: Not run (<reason>)` under the Worktree Runtime Verification tier.

### One Bug, One Regression Test

- For `fix` changes touching product code or ops scripts, add a regression test in `src/domain/influencer/__tests__/` or `scripts/ops/*.test.mjs` that fails without the fix and passes with it.
- **Sibling-path sweep**: Before fixing a single call site, grep for sibling paths (other routes, Mock vs. Live adapters, `motion`/`replace`/`recreate` modes, or peer ops commands) sharing the same root cause, and fix and test them together.
- **Coverage boundary & explicit exemption**: When a defect depends on native hardware, OS permissions, or third-party timing that cannot be stably unit-tested, retain any deterministic guard tests, document what automated tests cover vs. what real-device conditions remain, and include `No-Regression-Test: <reason and alternative verification>` in the PR body when no automated regression test is feasible.

### Build & Packaging Preflight

- Changes touching Metro bundling, `app.config.ts`, `eas.json`, `src/native/`, or `.github/workflows/` must be preflight-verified locally (`bun run export:ios` and/or `bun run test:ops`) from a consistent dependency state before merge.

## PR Auto-Merge, Review & Closeout

1. **Pre-Merge Verification**:
   - Verify all in-scope changes inside `.worktrees/<task>` against the Verification Matrix and observable acceptance criteria.
   - For UI/navigation changes, verify actual rendered states, overlays, geometry/hit targets, and sequential user flows in iOS Simulator on the candidate commit per `iOS Simulator & Metro Isolation` (or explicitly report the host blocker if Simulator is unavailable).
   - Whenever the PR head commit changes (new commits or rebase), re-verify affected paths before merging. Never merge with failing checks or missing required evidence.
2. **Automatic PR Merge (No Extra User Authorization Required)**:
   - Once verification passes — and unless the user explicitly specified "local only", "PR / draft only", or "pause for approval before merge" — the agent **MUST** execute the entire landing workflow autonomously **without stopping to ask the user whether to open or merge the PR**:
     1. Commit clean scoped changes inside `.worktrees/<task>` and push (`git push -u origin <branch>`).
     2. Open the PR (`gh pr create --base main --head <branch>`) with a public-safe summary, exact verification commands/results, and evidence tier.
     3. Perform an independent pre-merge review against the final head SHA (diff correctness, contract alignment, women-only product positioning, public-repo red lines, and verification evidence; record the review verdict bound to that head SHA on the PR, and re-review if additional commits are pushed).
     4. Run `./scripts/ops/worktree.sh merge <task>` to verify clean worktree and primary `main`, verify conflict-free `git merge-tree` against `origin/main`, wait for all branch-protection required CI checks on the exact head SHA (`scripts/ops/pr-wait.mjs --required --head <sha>`), execute a SHA-bound squash merge (`--match-head-commit`), fast-forward primary `main`, and remove the merged worktree and local branch.
   - **Conflicts & `BEHIND` handling**: `worktree.sh merge` verifies `git merge-tree --write-tree origin/main <head>` before waiting/merging. If `DIRTY` (true conflict), or if GitHub branch protection rejects a `BEHIND` branch due to strict up-to-date status checks, rebase/update the branch onto latest `origin/main`, re-run affected verification, push, wait for fresh required checks on the new head SHA, and merge. Never pass `--skip-checks` to bypass required CI, never force-push `main`, and do not retry endlessly on non-transient CI failures — stop and report exact failure diagnostics if blocked outside scope.
3. **Post-Merge Sync & Verification**:
   - Confirm PR state is `MERGED`, record the PR number, final PR head SHA, and merge commit SHA, and verify primary `main` is fast-forwarded to `origin/main` (handled automatically by `worktree.sh merge`, or via `./scripts/ops/worktree.sh sync`).
   - Re-verify the merged state on `main` proportional to scope (for docs-only changes, verify the merged file and links on `main`; for product/UI changes, verify key paths on the merged commit).
4. **Failure Handling**:
   - Fixable failures in local verification, review, or CI are diagnosed, fixed, and re-verified autonomously: update the open PR before merge, or open a follow-up fix PR off latest `origin/main` after merge, adding the missed scenario to regression coverage.
   - Stop for user input only when fixing requires changing confirmed requirements/acceptance criteria or acquiring out-of-scope permissions.
5. **Cleanup & Resource Verification**:
   - Use `./scripts/ops/worktree.sh merge <task>` (or `./scripts/ops/worktree.sh ship <task> --pr <num>` if already merged) so removal is strictly gated on a clean worktree, exact PR head match, `MERGED` state, and merge commit ancestry in `origin/main`.
   - If verifying/cleaning manually after a squash merge, confirm the local branch points to the merged PR head SHA and account for any tree difference against `<merge>^1` (via `git merge-tree --write-tree <merge>^1 <pr-head>`) before removing the worktree and branch; never blindly run `git branch -D` on unverified branches.
   - After cleanup, run `./scripts/ops/worktree.sh list` to confirm the task's worktree directory, Git worktree registration, and local task branch are removed without altering unrelated active worktrees. Report any retained resource and why.

## Delivery Reporting & Release Authorization

- **Evidence-Tiered Reporting**: Final delivery reports must explicitly separate observed status across applicable tiers (mark unexecuted tiers as **Not run**; offline Mock tests or HTTP 200 must never masquerade as live gateway or end-to-end verification):
  1. **CI / Static Gates**: `typecheck`, `lint`, `gitleaks`, and required GitHub checks.
  2. **Local Build & Unit Tests**: `bun test`, `bun run test:ops`, `bun run export:ios` (when applicable).
  3. **Worktree Runtime Verification**: iOS Simulator (required for UI/screen changes) or device verification from the active worktree, explicitly noting Mock vs. Live mode, verified states, and the user-facing screenshots presented for changed screens (mark **Not run** with reason when exempt or Simulator is unavailable).
  4. **Live Gateway / Real Model Calls**: Verified against real OmniMux Gateway `/api/influencer/v1/*` endpoints.
  5. **Human Visual Sign-off**: Embed the captured UI screenshots directly inline in the final delivery reply body (not only in a separate artifact) so the user can visually confirm the result immediately; reported for visibility only — does **not** block automatic PR merge unless the user explicitly requested pre-merge review.
- **Formal Release Requires Explicit Authorization**: Automatic merging applies to landing reviewed PRs onto `main`, and automated static Web/H5 deployments run on `main` via `.github/workflows/deploy-h5.yml`. Public Git tags, GitHub Releases, EAS production / TestFlight / App Store / Play Store builds and submissions, and external distribution pushes always require explicit user authorization and must only be built from reviewed commits already merged on `main`.
