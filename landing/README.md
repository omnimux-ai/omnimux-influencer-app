# Starmiro Landing & Legal Site (`starmiro.omnimux.ai`)

Static landing page, legal documents, and Apple Universal Links template for the global iOS edition of **Starmiro**.

## Pages

- `/` (`index.html`) — product landing page (women-only creators)
- `/privacy` (`privacy.html`) — Privacy Policy (facial media handling, 72h temp TTL, GDPR/CCPA rights)
- `/terms` (`terms.html`) — Terms of Use (auto-renewing Apple subscriptions, likeness consent)
- `/support` (`support.html`) — Support and FAQ
- `/delete-account` (`delete-account.html`) — Account and data deletion instructions
- `/.well-known/apple-app-site-association` — Universal Links template

## Before Deploying to Cloudflare Pages

1. Replace `REPLACE_WITH_APPLE_TEAM_ID` in `.well-known/apple-app-site-association` with your Apple Developer Team ID in your deployment pipeline (do not commit the real Team ID to this public repository).
2. Update the App Store CTA link in `index.html` once the App Store listing is published.
3. Host `public/version-global.json` at `https://starmiro.omnimux.ai/version-global.json` with `Cache-Control: no-store`.
4. Bind custom domain `starmiro.omnimux.ai` to the Cloudflare Pages project serving `landing/`.
