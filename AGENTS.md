# AGENTS.md

Repository instructions for AI agents and contributors working in `omnimux-influencer-app` (Starmiro / 星镜拍).

## Public Repository Red Lines

This is a **public repository**: every commit, PR, and issue comment is immediately visible worldwide.

- **MUST NOT commit**: `.env` or `.env.*` (except `.env.example`), API keys, OAuth tokens, cookies, internal/staging endpoints, SSH hosts, private deployment scripts, personal absolute paths (such as user home directories), or large unrequested marketing assets.
- Keep local-only overrides in `AGENTS.local.md` (excluded locally via `.git/info/exclude`).
- Before committing or pushing, verify changes pass `gitleaks detect --no-git --source . --config .gitleaks.toml --redact --no-banner`.

## Architecture & Directory Boundaries

- **Stack**: React Native + Expo SDK 58 + Expo Router (`app/*.tsx`) + TypeScript (`strict: true`) + Zustand + TanStack Query, managed with **Bun** (`bun.lock`).
- **Routes (`app/`)**:
  - `app/_layout.tsx` — root layout, auth bootstrap, deep-link share intake, and global auth/paywall/toast hosts.
  - `app/index.tsx` — fullscreen inspiration feed & template discovery.
  - `app/remake.tsx` — remake workbench (motion / replace / recreate routing and high-taste recipe selection).
  - `app/extract.tsx` — share-link parser and video import flow.
  - `app/identities.tsx` & `app/identity-studio.tsx` — creator identity library and look-lock studio.
  - `app/works.tsx` — generation queue, result preview, and 360° multiview derivation.
  - `app/me.tsx` & `app/recharge.tsx` — account session, Mock/Live mode toggle, and credit packs.
- **Domain (`src/domain/influencer/`)**: pure business rules, pricing formulas, media/R2 validation, request IDs, look-ownership invariants, remake recipe compiler, and unit tests (`__tests__/`).
- **Services (`src/services/`)**: OmniMux Gateway API client (`/api/influencer/v1/*`), media upload, RFC 8628 secure session (`expo-secure-store`), and offline Mock adapter.
- **State (`src/stores/`)**: Zustand stores (`workbench-store.ts`, `auth-store.ts`, `toast-store.ts`).
- **Theme & UI (`src/theme/tokens.ts`, `src/components/ui/`)**: darkroom palette and reusable components.

## Worktree & Branch Discipline

- Keep the primary checkout on `main` as a clean read-only mirror of `origin/main`, enforced by `.githooks/pre-commit`, `.githooks/pre-push`, `.agents/hooks.json`, and local DSH hooks (`bun run hooks:install`).
- Do product and ops work inside isolated worktrees under `.worktrees/<task>`:
  - `./scripts/ops/worktree.sh new <task> [--type feat|fix|chore|docs|refactor]` — create an isolated worktree off latest `origin/main`.
  - `./scripts/ops/worktree.sh merge <task>` — verify clean tree, conflict-free `merge-tree`, required CI checks (`pr-wait.mjs`), SHA-bound squash merge, primary `main` fast-forward sync, and worktree cleanup.
  - `./scripts/ops/worktree.sh sync` / `ship <task> --pr <num>` / `rescue-primary` / `clean` / `audit` — lifecycle sync, rescue, and sweep utilities.
- Do not push directly to or force-push `main`, and never alter unrelated active worktrees under `.worktrees/`.

## Contracts & UI Standards

- Keep Mock (`src/services/api/mock-adapter.ts`) and Live (`src/services/api/gateway-client.ts`) schemas aligned with OmniMux Gateway `/api/influencer/v1/*` contracts.
- Consume semantic colors, spacing, and typography tokens from `src/theme/tokens.ts` instead of scattering ad-hoc hex values.
- Avoid using middle dot (`·`) as a UI copy separator and avoid redundant explanatory sub-copy that clutters the layout.

## Minimum Verification Matrix

Run only what matches the change boundary, and always report exact observed command outputs:

| Change Scope | Required Verification |
| --- | --- |
| Docs / Markdown / config comments only | `git diff --check`, verify referenced paths and links exist |
| TypeScript / App / Domain / Store / UI code | `bun run typecheck`, `bun run lint`, `bun test` |
| Worktree / Git hook / ops scripts (`scripts/ops/`) | Above checks + `bun run test:ops` |
| Bundling / Expo config / Native plugin / Asset changes | Above checks + `bun run export:ios` |
| Any pre-push / PR gate | `gitleaks detect --no-git --source . --config .gitleaks.toml --redact --no-banner` |
