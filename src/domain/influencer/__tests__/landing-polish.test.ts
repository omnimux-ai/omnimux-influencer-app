import { describe, expect, it } from 'bun:test';

interface BunFileReader {
  file: (u: URL) => {
    text: () => Promise<string>;
    exists: () => Promise<boolean>;
  };
}

function readRepoFile(relPath: string) {
  return (globalThis as unknown as { Bun: BunFileReader }).Bun.file(
    new URL(`../../../../${relPath}`, import.meta.url),
  );
}

const LANDING_HTML_FILES = [
  'landing/index.html',
  'landing/support.html',
  'landing/privacy.html',
  'landing/terms.html',
  'landing/delete-account.html',
] as const;

describe('global landing polish and security contracts (#333)', () => {
  it('provides favicon, OG/Twitter tags, focus-visible, safe-area padding, and >= 44px targets across all 5 pages', async () => {
    expect(await readRepoFile('landing/favicon.svg').exists()).toBe(true);
    for (const relPath of LANDING_HTML_FILES) {
      const html = await readRepoFile(relPath).text();
      expect(html, relPath).toContain('<link rel="icon" type="image/svg+xml" href="/favicon.svg" />');
      expect(html, relPath).toContain('property="og:title"');
      expect(html, relPath).toContain('name="twitter:card"');
      expect(html, relPath).toContain(':focus-visible');
      expect(html, relPath).toContain('env(safe-area-inset-');
      expect(html, relPath).toContain('min-height: 44px');
      expect(html, relPath).not.toContain('·');
    }
  });

  it('separates #download availability section from safety notice and keeps mobile nav visible', async () => {
    const html = await readRepoFile('landing/index.html').text();
    expect(html).not.toMatch(/nav\s*\{\s*display:\s*none;\s*\}/);
    expect(html).toContain('id="download"');
    expect(html).toContain('id="safety"');
    expect(html).toContain('App Store availability');
    expect(html).toContain('Consent and safety first');
    expect(html).toMatch(/\.brand\s*\{[^}]*min-height:\s*44px/);
  });

  it('links global landing CTA and availability notice to the public iOS TestFlight beta without CN leakage', async () => {
    const html = await readRepoFile('landing/index.html').text();
    expect(html).toContain('href="https://testflight.apple.com/join/fe4rxm45"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('Join iOS Beta on TestFlight');
    expect(html).not.toContain('Coming soon on the App Store');
    expect(html).not.toContain('shuangziyun.cn');
    expect(html).not.toContain('xingjingpai');
  });

  it('hardens Cloudflare Pages _headers and upgrades AASA to appIDs/components keeping Team ID placeholder', async () => {
    const [headers, aasaRaw] = await Promise.all([
      readRepoFile('landing/_headers').text(),
      readRepoFile('landing/.well-known/apple-app-site-association').text(),
    ]);

    expect(headers).toContain('X-Content-Type-Options: nosniff');
    expect(headers).toContain('X-Frame-Options: DENY');
    expect(headers).toContain('Referrer-Policy: strict-origin-when-cross-origin');
    expect(headers).toContain('Content-Security-Policy:');
    expect(headers).toMatch(/\/\n\s+Cache-Control:\s+public,\s+max-age=300/);
    expect(headers).toContain('Access-Control-Allow-Origin: *');

    const aasa = JSON.parse(aasaRaw) as {
      applinks: { details: { appIDs: string[]; components: { '/': string }[] }[] };
    };
    expect(aasa.applinks.details[0]?.appIDs).toEqual([
      'REPLACE_WITH_APPLE_TEAM_ID.com.starmiro.app',
    ]);
    expect(aasa.applinks.details[0]?.components.length).toBeGreaterThanOrEqual(3);
  });
});
