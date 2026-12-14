# Contributing to Starmiro (omnimux-influencer-app)

Thank you for your interest in contributing to **Starmiro (星镜拍)**, the open-source mobile client for creator video remake and digital identity workflows backed by OmniMux Gateway.

## Prerequisites

- **Bun** `>= 1.3.11` (package manager & unit test runner)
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

1. Create a focused branch from `main` (or an isolated worktree under `.worktrees/<task>`). Never push directly to `main`.
2. Keep changes scoped and preserve existing code style and strict TypeScript types.
3. Run the local verification suite before opening a pull request:

```bash
bun run typecheck
bun run lint
bun test
```

4. If your changes affect bundling, routes, or native plugins (`app.config.ts`), also verify Metro export:

```bash
bun run export:ios
```

5. If `gitleaks` is installed locally, run the privacy scan before pushing:

```bash
gitleaks detect --no-git --source . --config .gitleaks.toml --redact --no-banner
```

## Public Repository Rules

- Every commit and PR comment is immediately public. Never commit `.env` files, API tokens, cookies, internal server endpoints, private operational scripts, or local machine paths.
- Keep `AGENTS.local.md` and unapproved marketing dumps out of git (add machine-local excludes to `.git/info/exclude` if needed).
- When modifying routes, domain rules, or environment configuration, update `README.md` or relevant docs in the same PR.

## Pull Request Checklist

- Clear summary of what changed and why.
- Exact local verification commands run and their observed results.
- Confirmation that no secrets, credentials, or personal paths are included.
- Screenshots or screen recordings when modifying UI screens or navigation.
