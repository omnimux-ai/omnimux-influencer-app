# Starmiro Global Landing & TikTok Cross-Border Hub (`starmiro.omnimux.ai`)

Static landing page, legal documents, and Apple Universal Links template for the global iOS edition of **Starmiro** and the **TikTok Cross-Border** bilingual hub (default English, one-click Chinese cross-border toggle).

## Pages & Assets

- `/` (`index.html` + `app.js`) — women-only TikTok cross-border hub & global mobile landing page
- `/img/*.webp` — staged during CI from `assets/starmiro/` (no binary files are stored under `landing/`)
- `/privacy` (`privacy.html`) — Privacy Policy (facial media handling, 72h temp TTL, GDPR/CCPA rights)
- `/terms` (`terms.html`) — Terms of Use (auto-renewing Apple subscriptions, likeness consent)
- `/support` (`support.html`) — Support and FAQ
- `/delete-account` (`delete-account.html`) — Account and data deletion instructions
- `/.well-known/apple-app-site-association` — Universal Links template

## Before Deploying to Cloudflare Pages

1. Replace `REPLACE_WITH_APPLE_TEAM_ID` in `.well-known/apple-app-site-association` with your Apple Developer Team ID in your deployment pipeline (do not commit the real Team ID to this public repository).
2. `index.html` currently links to the public iOS TestFlight beta (`https://testflight.apple.com/join/fe4rxm45`); switch the CTA to the App Store URL once the listing is published.
3. Host `public/version-global.json` at `https://starmiro.omnimux.ai/version-global.json` with `Cache-Control: no-store`.
4. Copy the verified preview assets listed in `.github/workflows/deploy-landing.yml` from `assets/starmiro/` into `$STAGE_DIR/img/` before deploying.
5. Keep `landing/app.js` external so the strict `Content-Security-Policy` in `landing/_headers` needs no `'unsafe-inline'` script exception.
6. Bind custom domain `starmiro.omnimux.ai` to the Cloudflare Pages project serving `landing/`.
