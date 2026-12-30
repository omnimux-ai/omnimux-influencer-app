---
name: starmiro-feature-preflight
scope: workspace
description: "Pre-implementation contract freeze, Gateway/dual-edition/i18n and media/storage boundary check, sibling-path sweep, and monolith decomposition gate for omnimux-influencer-app (Starmiro). Use for designing new features, modifying Gateway/prompt/remake/styling contracts, dual-edition (cn/global) config, i18n/localization, auth/billing, storage/cache, refactoring UI flows, or fixing multi-file bugs in this repo. Not for pure copy typo fixes, routine build-number bumps, or unrelated repositories."
---

# Starmiro Feature & Bugfix Preflight

Repository-local engineering preflight derived from the Dec 2026 postmortem (`#1`–`#270`) and updated through `#335` (dual-edition isolation, full i18n, atomic storage, auth consent, and performance optimizations) to stop protocol ping-pong, missing sibling fixes, unverified upstream assumptions, and monolith growth.

## 1. Anti-Oscillation 5-Line Pre-Code Freeze (Before Writing Multi-File UI or Protocol Code)

Before creating routes, splitting/merging screens, or changing prompt/payload compilation (`remake-recipe.ts`, `styling.ts`), lock these 5 lines first and echo them in the PR description (DDR):

1. **Surface & Route Decision**: Why this belongs in an existing route/sheet vs. a new screen (avoid extract-then-merge churn like `extract.tsx` and `multiview-modeling.tsx`).
2. **Gateway & Upstream Boundary**: Verified `/api/influencer/v1/options` capabilities, dual-edition capabilities (`src/domain/influencer/app-edition.ts`), regional media origin (`EXPO_PUBLIC_MEDIA_BASE_URL`), presigned upload host allowlists (R2, Volcengine TOS S3, `EXPO_PUBLIC_UPLOAD_ALLOWED_HOSTS`), asset constraints (e.g. `>= 300px` variant dims, 72h temp upload TTL, ISOBMFF single-stream MP4/MOV `24–60 fps`), and server fallback behavior.
3. **Women-Only, Dual-Edition & Controlled Glossary**: Confirmed female-only positioning (`AGENTS.md`), exact `DESIGN.md §9` CN & EN terms (`Gems`, `Look Studio`, `Video Remake`, `My Looks`, `HD Video`/`HD Image`; no `·`, no `✦`, no generic multi-gender leakage from `taxonomy-data.ts`), and zero unallowlisted CJK literals in UI.
4. **Sibling Paths Affected**: Complete list of parallel implementations that must move together (Section 3).
5. **Verification Tier**: Which checks (`check`, `test:ops`, `check:hygiene`, `check:versions`, `check:editions`, `export:ios`, `check:export:ios:cn` / `check:export:ios:global`, or `sim:up` iOS Simulator) prove the change.

## 2. Gateway, Media & Persistence Boundary Checklist

Verify these upstream realities before shipping client assumptions:

- **Capabilities Fail-Closed**: Gate optional payload fields (`mode: 'retouch'`, `video.supports_image_tags`, `retouch_supports_multiple_references`, model tiers) by `/api/influencer/v1/options` in Live mode.
- **Asset Resolution & Minimum Dimensions**: Resolve Live public catalog selections via `/api/assets/v1/resolve` and guard `>= 300px` dimension minimums with prompt-text fallback when variants are undersized or unknown.
- **Temporary Upload TTL & Cloud File Probe**: Never treat cached `remoteUrl`s from temporary uploads as permanent; track expiry via `remote-media-expiry.ts`, probe via `asset-availability.ts`, and re-upload or offer archive recovery before submit.
- **Native Video Normalization**: Local iOS Photos videos can contain `dref`, multi-entry `elst`, fragmented `moof`, or out-of-range FPS; route local reference videos through `video-normalizer.ts` / `video-container-check.ts`.
- **Dual-Edition & Zero-CJK-Leak i18n**: Use `useT()` / `useLocale()` in UI components and `translate` / `tActive` + `getActiveLocaleSnapshot` in pure-TS stores/services; maintain exact `src/i18n/zh-CN.ts` / `src/i18n/en.ts` key and placeholder parity and update `styling-labels-en.ts` / `mock-catalog-en.ts` for new presets/mock items. Keep CN-only (`+86` SMS, WeChat, CNY) and Global-only (Google PKCE, Email OTP, USD SKUs, `ContentReportSheet`, `LikenessConsentSheet`, official Apple store update URLs) strictly isolated, and preserve `REPLACE_WITH_APPLE_TEAM_ID` in `landing/.well-known/apple-app-site-association`.
- **Swift Native Bridge & Concurrency (`modules/*`)**: Verify Swift 6 concurrency isolation (`nonisolated` init/delegates), normalize native enum `rawValue` across Swift/JS boundaries, keep `starmiro-wechat-auth` CN-only and conditionally linked, expose `StarmiroVideoNormalizer.getNetworkCostStatus()` (`Network.framework`) safely, and keep Web/Android/Expo Go JS fallbacks safe (`#226`, `#249`, `#269`, `#288`, `#334`).
- **Async Races & Lifecycle Reset**: Guard sign-out/account-switch races, discard out-of-order responses on tab/category switches, reset modal playback/draft state on close/reopen, and preserve cached quotes on transient refresh failures (`#66`, `#77`, `#204`, `#230`, `#245`, `#265`).
- **Atomic Serialized Storage & Network-Aware Cache**: Route all native JSON writes/deletes through `writeAtomicJsonFile` / `deleteAtomicJsonFile` (`src/services/storage/atomic-json-file.ts`; raw `create({ intermediates: true, overwrite: true })` + `.write()` is AST-banned). Every user-owned storage module under `src/services/storage/` must accept `IdentityStorageScope` / `AccountStorageScope` from `identity-scope.ts` (never unscoped `Paths.document` keys). Guard background video caching on cellular/constrained networks via `src/services/media/network-cost.ts` (`StarmiroVideoNormalizer.getNetworkCostStatus()`), and flush debounced cache manifests on `AppState` background/inactive.
- **Regional Media Origin, Upload Hosts & Transport**: Resolve public, preset, and owned media URLs through `src/domain/influencer/media-url.ts` (`EXPO_PUBLIC_MEDIA_BASE_URL`) instead of hardcoding `files.omnimux.ai`; keep presigned upload host validation (`media-validation.ts`) compatible with R2, Volcengine TOS S3, and `EXPO_PUBLIC_UPLOAD_ALLOWED_HOSTS`; keep raw `fetch()` strictly inside `src/domain/influencer/network-resilience.ts`.
- **CN Domestic Asset Sourcing & Edge-Clean Thumbnails**: When porting or adding Web/global visual workflows onto the `cn` edition, check `/api/assets/v1/*` (`surface=app&market=cn`) and bundled Asian female assets before exposing overseas/Western/male/animal catalogs; keep `cn` vs. `global` queries and idle warmups strictly isolated. On media thumbnails, use darkroom neutral backgrounds (`COLORS.surfaceSoft` / `COLORS.surfaceControl`), render hairlines and selection rings as `pointerEvents="none"` overlays inside `overflow: 'hidden'` containers (never container-level `borderWidth` over light backgrounds), frame studio figures (`body_type`, portraits, hair, makeup) with `cover`, and let `AmbientMediaImage` blur-fill `contain` slots (`costume`, `accessory`) without hardcoded mismatched `studioBackgroundColor`.
- **Static AST Gate Summary (`design-system-invariants.test.ts`)**: Zero `·` or `✦`, zero native `Alert.alert`, `<TextInput>` `fontSize >= 16`, `allowLiquidGlass={false}` under animated-opacity/fade `<Modal>`, zero new raw `#hex` outside `tokens.ts`, no bright ink/white tokens (`COLORS.textPrimary` / `COLORS.surfaceInk` / `COLORS.surfaceInkHover`) on `<AmbientMediaImage studioBackgroundColor>` or media thumbnail container backgrounds (excluding slider/scrubber knob names), `formatTemplateDurationSec` + `tabular-nums` on every template card grid, `presentation="overlay"` on global/nested `BottomSheetModal`s (secondary consent/confirm sheets mounted via the `overlay` prop), shared `evaluateAuthConsentGate` + `AuthConsentSheet` for consent-gated auth triggers, exact `zh-CN`/`en` key & placeholder parity, and zero unallowlisted CJK literals in `app/` and `src/components/`.
- **Performance & Bundling Guard**: Preserve `metro.config.js` (`inlineRequires`, optional peer stubs), `babel.config.js` (`lucide-direct-import.cjs`), `expo-image` `memory-disk` caching with `catalog-image-prefetch.ts`, and `explore-feed-cache-storage.ts`. Keep `__DEV__` QA/auth helpers dynamically imported inside `if (__DEV__)` and read `process.env.EXPO_PUBLIC_*` exclusively in `src/config/`.

## 3. Mandatory Sibling-Path Sweep

Whenever fixing a bug or changing a rule in one path, grep and update all matching siblings in the same PR:

| Domain Area | Siblings to Sweep Together |
| --- | --- |
| Creation & Styling Modes | `identity-studio` (`single` / `three_view` / `six_view` / `retouch`), `app/character-design.tsx` & `src/components/character-design/*`, `app/remake.tsx`, `upscale-video`, `upscale-image`, `starmiro-catalog.ts` (Mock) vs `gateway-client.ts` (Live) |
| Reference Media Upload & Cache | `identity-storage.ts`, `style-reference-history.ts`, `remakeCustomDraft`, `optimistic-tasks.ts`, `media-upload.ts` |
| Billing & Eligibility Sync | `purchaseProduct`, `restorePurchases`, `onTransactionUpdate`, `bootstrapSession` (`syncBillingCatalogEligibility` in `auth-store.ts`) |
| Modal / Sheet & Navigation UX | `BottomSheetModal` vs `RemakeStyleDock` vs fullscreen viewers (`allowLiquidGlass={false}` under animated opacity, `useSafeBack`, `fontSize >= 16` on `<TextInput>`, persistent inline/notice errors vs `ToastHost`) |
| Dual-Edition & Localization | `app.config.ts`, `app-edition.ts`, `env.ts`, `zh-CN.ts` vs `en.ts`, `styling-labels-en.ts`, `mock-catalog-en.ts`, `public/version.json` vs `public/version-global.json`, `eas.json`, `landing/`, `verify-edition-release.mjs`, `verify-export.mjs` |
| Auth & Consent Triggers | CN (`+86` SMS / WeChat / Apple / Browser) vs Global (Apple / Google PKCE `google-auth.ts` / Email OTP / Browser), `AuthLoginSheet.tsx`, `AuthConsentSheet.tsx`, `auth-gate.ts`, `auth-store.ts` |
| Storage, Media Origin & Caching | `src/services/storage/*.ts` (`identity-scope.ts` + `atomic-json-file.ts`), `work-media-cache-storage.ts`, `network-cost.ts`, `explore-feed-cache-storage.ts`, `media-url.ts`, `media-validation.ts` |
| Template Card Grids & Share/Safety Surfaces | All `chunkTemplateRows` grids (`formatTemplateDurationSec` + `tabular-nums`), `TemplateShareSheet`, `app/invite.tsx`, `ContentReportSheet`, `LikenessConsentSheet` |

Note: Static AST checks cannot trace cross-component animated-opacity parents, so callers mounting a child component with `<GlassSurface>` under a parent's animated opacity must pass `allowLiquidGlass={false}` explicitly.

## 4. Monolith Guard & Verification Discipline

- **Decompose Before Expanding**: `workbench-store.ts`, `StylingWorkbench.tsx`, `styling.ts`, and `remake.tsx` are over-concentrated (decomposition tracked in `#332`). Extract pure logic into focused `src/domain/influencer/*.ts` modules and reusable UI/hooks before adding new sub-features.
- **Generalize Static Checks**: Put cross-file UI/architecture invariants in `src/domain/influencer/__tests__/design-system-invariants.test.ts` rather than adding fragile component-internal string snapshots to `ui-cleanliness.test.ts`.
- **Dependency Sync & Edition Gates**: Run `bun run check:deps` (included in `bun run check`) inside the worktree instead of symlinking `node_modules` across checkouts; run `bun run check:editions` when touching edition config, env vars, version manifests, `eas.json`, or `landing/`.
- **Batch TestFlight Bumps**: Group routine fixes and bump `CN_IOS_BUILD_NUMBER` (`public/version.json`) or `GLOBAL_IOS_BUILD_NUMBER` (`public/version-global.json`) separately only when preparing an actual TestFlight build.
