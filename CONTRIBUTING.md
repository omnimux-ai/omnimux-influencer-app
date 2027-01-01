# Contributing to Starmiro (omnimux-influencer-app)

Thank you for your interest in contributing to **Starmiro (星镜拍)**, the open-source mobile client for women-focused creator video remake and digital identity workflows backed by OmniMux Gateway.

## Prerequisites

- **Bun** `>= 1.3.11` (package manager & unit test runner)
- **Node.js** and **Gitleaks** for the local publication checks
- **Expo CLI** (invoked via `bun run start` / `bunx expo`)
- Optional for native builds: Xcode (iOS Simulator / CocoaPods) or Android Studio

## Local Setup

```bash
git clone https://github.com/omnimux-ai/omnimux-influencer-app.git
cd omnimux-influencer-app
cp .env.example .env
bun install --frozen-lockfile
```

By default, `.env.example` sets `EXPO_PUBLIC_DATA_MODE=mock` so you can exercise the full app flow offline without gateway credentials. To test against a real backend, configure `EXPO_PUBLIC_DATA_MODE=live` and `EXPO_PUBLIC_API_BASE_URL` in `.env` (never commit `.env`).

## Development Workflow

1. Enable local Git and agent guards once on primary checkout (`bun run hooks:install`), then create an isolated worktree via `./scripts/ops/worktree.sh new <task> --type feat`. Never edit tracked files or push directly on `main`.
2. Keep changes scoped and preserve existing code style and strict TypeScript types.
3. Run the local verification suite before pushing (rely on command exit codes; avoid piping checks through `tail` or `grep` without `pipefail`):

```bash
bun run check
bun run check:hygiene
bun run check:versions
bun run check:editions
bun run test:ops
```

4. If exercising UI changes in an iOS Simulator from a worktree, manage the temporary Metro and Simulator lifecycle with `bun run sim:up -- --worktree .worktrees/<task> [--udid <uuid> | --create-device <name>] [--erase-on-down] [--gui]`, optionally sign in to Live Gateway in `__DEV__` builds via `bun run sim:auth -- --worktree .worktrees/<task>` (reads Keychain service `dsh/omnimux-influencer-app/LIVE_QA_PAT` or `--token-env`), and tear down via `bun run sim:down -- <sessionId> [--erase]` (or inspect/sweep stale leases and orphaned Xcode `DerivedData` with `bun run sim:status`, `bun run sim:reap`, and `bun run sim:prune-derived -- --orphans --repo-root . [--dry-run]`). `worktree.sh merge/ship/remove/clean` automatically prunes per-worktree `DerivedData`.
5. Push your task branch, open a PR (`gh pr create`), and close out with `./scripts/ops/worktree.sh merge <task>` once checks are green.

6. If your changes affect bundling, routes, edition config, version manifests, landing pages, or native plugins (`app.config.ts`, `public/version.json`, `public/version-global.json`, `eas.json`, `landing/`), also verify edition gates, native, and Web H5 exports:

```bash
bun run check:editions
bun run export:ios
EXPO_PUBLIC_DATA_MODE=live EXPO_PUBLIC_API_BASE_URL=https://omnimux.ai EXPO_PUBLIC_WEB_ORIGIN=https://app.omnimux.ai bun run export:web && bun run check:export
```

For edition-specific live iOS bundle artifact scans (matching CI), run `bun run export:ios` with the target edition env vars followed by `bun run check:export:ios:cn` or `bun run check:export:ios:global`.

7. Check the current files before pushing.

```bash
gitleaks detect --no-git --source . --config .gitleaks.toml --redact --no-banner
```

The installed pre-push hook checks the contents and messages of commits being published. It excludes history already reachable from `origin/main` or the destination branch. Use `git fetch origin` if the base is missing and fetch the destination remote if an existing remote commit is missing. Follow the hook's local scan command to inspect a failure. The scanner reports the matching rule and commit location.

## Public Repository Rules

- Every commit and PR comment is immediately public. Never commit `.env` files, API tokens, cookies, internal server endpoints, private operational scripts, private upstream provider routing, internal pricing formulas, or local machine paths.
- Keep `.npmrc` and registry mirror overrides out of git (`bunfig.toml` and `bun.lock` must stay on the official npm registry), and never commit videos, GIFs, archives, binaries outside `assets/`, or binaries larger than 300 KiB (`bun run check:hygiene` enforces this locally and in CI).
- Keep `AGENTS.local.md` and unapproved marketing dumps out of git (add machine-local excludes to `.git/info/exclude` if needed).
- Follow the repository rules in [`AGENTS.md`](./AGENTS.md) and [`DESIGN.md`](./DESIGN.md), including Starmiro's **strictly women-only** product boundary: all UI designs, templates, styling presets, demo figures, and copy must feature female subjects exclusively; do not propose or add male personas, male templates, gender-selector options, or animal stand-in characters (the Styling Workbench `animal` slot is strictly for co-photo companions alongside a female subject).
- When modifying routes, domain rules, or environment configuration, update `README.md` or relevant docs in the same PR; when adding or adapting third-party code, fonts, icons, or logos, record attribution in `NOTICE`.

## Pull Request Checklist

- Clear summary of what changed and why.
- Exact local verification commands run and their observed results.
- Confirmation that no secrets, credentials, or personal paths are included.
- Screenshots or screen recordings when modifying UI screens or navigation.
