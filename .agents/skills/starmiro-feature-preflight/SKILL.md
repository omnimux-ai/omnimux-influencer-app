---
name: starmiro-feature-preflight
scope: workspace
description: "Pre-implementation contract freeze, Gateway capability & media boundary check, sibling-path sweep, and monolith decomposition gate for omnimux-influencer-app (Starmiro). Use for designing new features, modifying Gateway/prompt/remake/styling contracts, refactoring UI flows, or fixing multi-file bugs in this repo. Not for pure copy typo fixes, routine build-number bumps, or unrelated repositories."
---

# Starmiro Feature & Bugfix Preflight

Repository-local engineering preflight derived from the Dec 2026 263-commit postmortem (`#1`–`#270`) to stop protocol ping-pong, missing sibling fixes, unverified upstream assumptions, and monolith growth.

## 1. Anti-Oscillation 5-Line Pre-Code Freeze (Before Writing Multi-File UI or Protocol Code)

Before creating routes, splitting/merging screens, or changing prompt/payload compilation (`remake-recipe.ts`, `styling.ts`), lock these 5 lines first and echo them in the PR description (DDR):

1. **Surface & Route Decision**: Why this belongs in an existing route/sheet vs. a new screen (avoid extract-then-merge churn like `extract.tsx` and `multiview-modeling.tsx`).
2. **Gateway & Upstream Boundary**: Verified `/api/influencer/v1/options` capabilities, asset constraints (e.g. `>= 300px` variant dims, 72h temp upload TTL, ISOBMFF single-stream MP4/MOV `24–60 fps`), and server fallback behavior.
3. **Women-Only & Controlled Glossary**: Confirmed female-only positioning (`AGENTS.md`) and exact `DESIGN.md §9` terms (no `·`, no `✦`, no generic multi-gender leakage from `taxonomy-data.ts`).
4. **Sibling Paths Affected**: Complete list of parallel implementations that must move together (Section 3).
5. **Verification Tier**: Which checks (`check`, `test:ops`, `check:hygiene`, `check:versions`, `export:ios`, or `sim:up` iOS Simulator) prove the change.

## 2. Gateway, Media & Persistence Boundary Checklist

Verify these upstream realities before shipping client assumptions:

- **Capabilities Fail-Closed**: Gate optional payload fields (`mode: 'retouch'`, `video.supports_image_tags`, `retouch_supports_multiple_references`, model tiers) by `/api/influencer/v1/options` in Live mode.
- **Asset Resolution & Minimum Dimensions**: Resolve Live public catalog selections via `/api/assets/v1/resolve` and guard `>= 300px` dimension minimums with prompt-text fallback when variants are undersized or unknown.
- **Temporary Upload TTL & Cloud File Probe**: Never treat cached `remoteUrl`s from temporary uploads as permanent; track expiry via `remote-media-expiry.ts`, probe via `asset-availability.ts`, and re-upload or offer archive recovery before submit.
- **Native Video Normalization**: Local iOS Photos videos can contain `dref`, multi-entry `elst`, fragmented `moof`, or out-of-range FPS; route local reference videos through `video-normalizer.ts` / `video-container-check.ts`.
- **Swift Native Bridge & Concurrency (`modules/*`)**: Verify Swift 6 concurrency isolation (`nonisolated` init/delegates), normalize native enum `rawValue` across Swift↔JS boundaries, and keep Web/Android/Expo Go JS fallbacks safe (`#226`, `#249`, `#269`).
- **Async Races & Lifecycle Reset**: Guard sign-out/account-switch races, discard out-of-order responses on tab/category switches, reset modal playback/draft state on close/reopen, and preserve cached quotes on transient refresh failures (`#66`, `#77`, `#204`, `#230`, `#245`, `#265`).
- **Account-Scoped Persistence**: Every user-owned storage module under `src/services/storage/` must accept `IdentityStorageScope` / `AccountStorageScope` from `identity-scope.ts` (never unscoped `Paths.document` keys).
- **Production Bundle Hygiene**: Keep `__DEV__` QA/auth helpers dynamically imported inside `if (__DEV__)` and read `process.env.EXPO_PUBLIC_*` exclusively in `src/config/env.ts`.

## 3. Mandatory Sibling-Path Sweep

Whenever fixing a bug or changing a rule in one path, grep and update all matching siblings in the same PR:

| Domain Area | Siblings to Sweep Together |
| --- | --- |
| Creation & Styling Modes | `identity-studio` (`single` / `three_view` / `six_view` / `retouch`), `app/remake.tsx`, `upscale-video`, `upscale-image`, `starmiro-catalog.ts` (Mock) vs `gateway-client.ts` (Live) |
| Reference Media Upload & Cache | `identity-storage.ts`, `style-reference-history.ts`, `remakeCustomDraft`, `optimistic-tasks.ts`, `media-upload.ts` |
| Billing & Eligibility Sync | `purchaseProduct`, `restorePurchases`, `onTransactionUpdate`, `bootstrapSession` (`syncBillingCatalogEligibility` in `auth-store.ts`) |
| Modal / Sheet & Navigation UX | `BottomSheetModal` vs `RemakeStyleDock` vs fullscreen viewers (`allowLiquidGlass={false}` under animated opacity, `useSafeBack`, `fontSize >= 16` on `<TextInput>`, persistent inline/notice errors vs `ToastHost`) |

Note: Static AST checks cannot trace cross-component animated-opacity parents, so callers mounting a child component with `<GlassSurface>` under a parent's animated opacity must pass `allowLiquidGlass={false}` explicitly.

## 4. Monolith Guard & Verification Discipline

- **Decompose Before Expanding**: `workbench-store.ts`, `StylingWorkbench.tsx`, `styling.ts`, and `remake.tsx` are over-concentrated. Extract pure logic into focused `src/domain/influencer/*.ts` modules and reusable UI/hooks before adding new sub-features.
- **Generalize Static Checks**: Put cross-file UI/architecture invariants in `src/domain/influencer/__tests__/design-system-invariants.test.ts` rather than adding fragile component-internal string snapshots to `ui-cleanliness.test.ts`.
- **Dependency Sync First**: Run `bun run check:deps` (included in `bun run check`) inside the worktree instead of symlinking `node_modules` across checkouts.
- **Batch TestFlight Bumps**: Group routine fixes and only open `chore(ios): bump iOS buildNumber` PRs when preparing an actual TestFlight build.
