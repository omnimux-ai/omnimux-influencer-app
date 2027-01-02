# MuseHer Global Landing (`museher.omnimux.ai`)

Static landing page, legal documents, Apple Universal Links template, and transitional host redirect worker for the global iOS edition of **MuseHer** (Chinese brand: **创造她**; default English, one-click Chinese toggle via UI or `?lang=zh`).

## Pages & Assets

- `/` (`index.html` + `app.js`) — women-only global mobile landing page for MuseHer
- `/img/*.webp` — staged during CI from `assets/starmiro/` (no binary files are stored under `landing/`)
- `/privacy` (`privacy.html`) — Privacy Policy (facial media handling, 72h temp TTL, GDPR/CCPA rights)
- `/terms` (`terms.html`) — Terms of Use (auto-renewing Apple subscriptions, likeness consent)
- `/support` (`support.html`) — Support and FAQ
- `/delete-account` (`delete-account.html`) — Account and data deletion instructions
- `/.well-known/apple-app-site-association` — Universal Links template (keeps legacy bundle ID `com.starmiro.app` until the native release batch updates it)
- `_worker.js` — Cloudflare Pages advanced-mode worker that sends `301` redirects from legacy `starmiro.omnimux.ai` web paths to `https://museher.omnimux.ai`, while passing `/version-global.json` and `/.well-known/apple-app-site-association` through for shipped TestFlight builds

## Before Deploying to Cloudflare Pages

1. Replace `REPLACE_WITH_APPLE_TEAM_ID` in `.well-known/apple-app-site-association` with your Apple Developer Team ID in your deployment pipeline (do not commit the real Team ID to this public repository).
2. `index.html` currently links to the public iOS TestFlight beta (`https://testflight.apple.com/join/fe4rxm45`); switch the CTA to the App Store URL once the listing is published.
3. Host `public/version-global.json` at `https://museher.omnimux.ai/version-global.json` (and keep it accessible on `starmiro.omnimux.ai` during transition) with `Cache-Control: no-store`.
4. Copy the verified preview assets listed in `.github/workflows/deploy-landing.yml` from `assets/starmiro/` into `$STAGE_DIR/img/` before deploying.
5. Keep `landing/app.js` external so the strict `Content-Security-Policy` in `landing/_headers` needs no `'unsafe-inline'` script exception.
6. Bind both custom domain `museher.omnimux.ai` and legacy `starmiro.omnimux.ai` to the Cloudflare Pages project serving `landing/` while existing TestFlight builds still reference `starmiro.omnimux.ai`.
