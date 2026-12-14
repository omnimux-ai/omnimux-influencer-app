# OmniMux Influencer Mobile App

React Native (Expo SDK 58 + Expo Router + TypeScript) client for OmniMux Influencer.

## Setup

```bash
cp .env.example .env
bun install
```

## Run & Verify

- `bun run start`: launch Expo Metro bundler (`i` for iOS Simulator, `a` for Android, or scan QR in Expo Go)
- `bun run typecheck`: run TypeScript strict check
- `bun run lint`: run ESLint
- `bun test`: run domain unit tests
- `bun run export:ios`: verify Metro production bundle for iOS

## Mock vs Live Mode

- Default `EXPO_PUBLIC_DATA_MODE=mock` allows full offline walkthrough without credentials.
- Switch to `live` in the **我的** tab (or `.env`) to authenticate with OmniMux RFC 8628 device login against `EXPO_PUBLIC_API_BASE_URL`.
- Live video/character creation requires `INFLUENCER_CLI_CREATION_ENABLED=true` on the gateway.
- Native `expo prebuild` for iOS Share Extension & native trimming requires installing CocoaPods (`brew install cocoapods`) or using EAS Build.
