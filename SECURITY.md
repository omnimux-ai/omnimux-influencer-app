# Security Policy

## Reporting a Vulnerability

Please **do not** report security vulnerabilities through public GitHub issues, pull requests, or discussions.

Instead, report security issues privately using one of the following channels:

1. **GitHub Security Advisories**: open a private report on [`omnimux-ai/omnimux-influencer-app`](https://github.com/omnimux-ai/omnimux-influencer-app/security/advisories/new).
2. **Email**: send details to [hello@omnimux.ai](mailto:hello@omnimux.ai) with `[Security]` in the subject line.

Please include:

- A clear description of the vulnerability and its potential impact.
- Affected app version, platform (iOS / Android / Web), and route or module path.
- Minimal reproduction steps or proof of concept without including real user credentials.

## Trust Boundaries & Client Security Model

- **Session & device credentials:** In Live mode (`EXPO_PUBLIC_DATA_MODE=live`), OAuth / RFC 8628 device tokens are stored via `expo-secure-store` (`src/services/auth/secure-session.ts`, Android backup disabled in `app.config.ts`). Never commit `.env` files, tokens, cookies, or account dumps in code or issues.
- **Direct media uploads (R2 presign guard):** `validatePresignUploadTarget` (`src/domain/influencer/media-validation.ts`) enforces HTTPS, rejects embedded URL credentials, restricts upload hosts to `*.r2.cloudflarestorage.com`, and strips or blocks sensitive request headers (`authorization`, `cookie`, `host`, `content-length`).
- **Gateway boundary:** Server-side billing, quota deduction, identity lock enforcement, and media processing occur on OmniMux Gateway (`/api/influencer/v1/*`). Vulnerabilities belonging exclusively to the gateway should also be reported against `omnimux-ai/omnimux-gateway`.

## Response Process

We will acknowledge receipt of your report, investigate and verify the issue, prepare a fix, and coordinate responsible disclosure once a patch is ready.
