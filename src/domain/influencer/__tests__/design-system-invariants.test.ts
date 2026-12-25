import { describe, expect, it } from 'bun:test';

interface BunRuntime {
  file: (u: URL) => { text: () => Promise<string> };
  fileURLToPath: (u: URL) => string;
  Glob: new (pattern: string) => {
    scanSync: (opts: { cwd: string }) => Iterable<string>;
  };
}

const bunRuntime = (globalThis as unknown as { Bun: BunRuntime }).Bun;
const REPO_ROOT_URL = new URL('../../../../', import.meta.url);
const REPO_ROOT_PATH = bunRuntime.fileURLToPath(REPO_ROOT_URL);

function readRepoText(relPath: string): Promise<string> {
  return bunRuntime.file(new URL(relPath, REPO_ROOT_URL)).text();
}

function scanRepoFiles(pattern: string): string[] {
  return Array.from(new bunRuntime.Glob(pattern).scanSync({ cwd: REPO_ROOT_PATH })).sort();
}

/**
 * Generalized cross-file design-system and architectural invariant gate.
 * Keep per-component UI assertions out of here; add only repo-wide invariants
 * that catch recurring regressions across all screens, components, services, and domain files.
 */
describe('repo-wide design-system & boundary invariants', () => {
  it('blocks user-facing middle dots and decorative stars across all non-test app and src files', async () => {
    const files = [
      ...scanRepoFiles('app/**/*.ts*'),
      ...scanRepoFiles('src/**/*.ts*'),
    ].filter((relPath) => !relPath.includes('__tests__/'));

    const violations: string[] = [];
    for (const relPath of files) {
      const content = await readRepoText(relPath);
      const lines = content.split('\n');
      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i];
        // Allow regex sanitizer literals that strip incoming middle dots / stars.
        const withoutSanitizerRegex = line.replace(/\/[^/\n]*[·✦][^/\n]*\/[gimsuy]*/g, '');
        if (withoutSanitizerRegex.includes('·') || withoutSanitizerRegex.includes('✦')) {
          violations.push(`${relPath}:${i + 1}`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('forbids native Alert.alert dialogs across app screens and UI components', async () => {
    const files = [
      ...scanRepoFiles('app/**/*.tsx'),
      ...scanRepoFiles('src/components/**/*.tsx'),
    ];
    const violations: string[] = [];

    for (const relPath of files) {
      const content = await readRepoText(relPath);
      if (/\bAlert\.alert\s*\(/.test(content)) {
        violations.push(relPath);
      }
    }

    expect(violations).toEqual([]);
  });

  it('enforces fontSize >= 16 on every file rendering <TextInput> to prevent iOS Safari auto-zoom', async () => {
    const files = [
      ...scanRepoFiles('app/**/*.tsx'),
      ...scanRepoFiles('src/components/**/*.tsx'),
    ];

    const textInputFiles: string[] = [];
    const violations: string[] = [];

    for (const relPath of files) {
      const content = await readRepoText(relPath);
      if (!/<TextInput\b/.test(content)) continue;
      textInputFiles.push(relPath);

      const inputStyleMatches = Array.from(
        content.matchAll(
          /\b([A-Za-z0-9_]*(?:input|Input|field|Field|search|Search|prompt|Prompt)[A-Za-z0-9_]*)\s*:\s*\{([^}]*)\}/g,
        ),
      );
      const sizesInInputStyles = inputStyleMatches.flatMap((m) => {
        const styleName = m[1];
        if (/(Label|Error|Hint|Counter|Wrap|Shell|Block)$/i.test(styleName)) return [];
        return Array.from(m[2].matchAll(/fontSize:\s*(\d+(?:\.\d+)?)/g), (s) => ({
          styleName,
          size: Number(s[1]),
        }));
      });

      const hasSafeInputSize = sizesInInputStyles.some((entry) => entry.size >= 16);
      const undersized = sizesInInputStyles.filter((entry) => entry.size < 16);
      if (!hasSafeInputSize || undersized.length > 0) {
        violations.push(
          `${relPath} (hasSafe=${String(hasSafeInputSize)}, undersized=${undersized.map((u) => `${u.styleName}:${u.size}`).join(',')})`,
        );
      }
    }

    expect(textInputFiles.length).toBeGreaterThan(0);
    expect(violations).toEqual([]);
  });

  it('requires allowLiquidGlass={false} in files combining GlassSurface with animated opacity', async () => {
    const files = [
      ...scanRepoFiles('app/**/*.tsx'),
      ...scanRepoFiles('src/components/**/*.tsx'),
    ];
    const violations: string[] = [];

    for (const relPath of files) {
      const content = await readRepoText(relPath);
      if (!content.includes('<GlassSurface')) continue;
      const animatesOpacity =
        /Animated\.[\s\S]{0,240}\bopacity\b/.test(content) ||
        /\bopacity:\s*(?:fade|[a-zA-Z0-9_]*[Aa]nim|[a-zA-Z0-9_]*Opacity)/.test(content);
      if (animatesOpacity && !content.includes('allowLiquidGlass={false}')) {
        violations.push(relPath);
      }
    }

    expect(violations).toEqual([]);
  });

  it('prevents new hardcoded #hex literals outside tokens.ts and app/+html.tsx', async () => {
    const files = [
      ...scanRepoFiles('app/**/*.tsx'),
      ...scanRepoFiles('src/components/**/*.tsx'),
    ];
    const BASELINE_ALLOWED_FILES = new Set([
      'app/+html.tsx',
      // Legacy Web backdrop outer container pending migration to COLORS.backdropFullWeb.
      'app/_layout.tsx',
    ]);
    const violations: string[] = [];

    for (const relPath of files) {
      if (BASELINE_ALLOWED_FILES.has(relPath)) continue;
      const content = await readRepoText(relPath);
      const matches = content.match(/#[0-9a-fA-F]{3,8}\b/g);
      if (matches && matches.length > 0) {
        violations.push(`${relPath}: ${Array.from(new Set(matches)).join(', ')}`);
      }
    }

    expect(violations).toEqual([]);
  });

  it('requires every user-data storage module under src/services/storage/ to enforce account/identity scoping', async () => {
    const storageFiles = scanRepoFiles('src/services/storage/*.ts');
    const DEVICE_LOCAL_ALLOWLIST = new Set([
      'src/services/storage/app-update-storage.ts',
      'src/services/storage/local-file-exists.ts',
      'src/services/storage/theme-storage.ts',
    ]);
    const violations: string[] = [];

    for (const relPath of storageFiles) {
      if (DEVICE_LOCAL_ALLOWLIST.has(relPath)) continue;
      const content = await readRepoText(relPath);
      const usesScopeContract =
        content.includes("from '@/domain/influencer/identity-scope'") &&
        (content.includes('IdentityStorageScope') || content.includes('AccountStorageScope'));
      if (!usesScopeContract) {
        violations.push(relPath);
      }
    }

    expect(storageFiles.length).toBeGreaterThan(0);
    expect(violations).toEqual([]);
  });

  it('keeps EXPO_PUBLIC_* reads inside src/config/ and raw fetch() inside approved transport modules', async () => {
    const files = [
      ...scanRepoFiles('app/**/*.ts*'),
      ...scanRepoFiles('src/**/*.ts*'),
    ].filter((relPath) => !relPath.includes('__tests__/'));

    const APPROVED_FETCH_MODULES = new Set([
      'src/domain/influencer/network-resilience.ts',
      'src/services/api/gateway-client.ts',
      'src/services/api/media-save-service.ts',
      'src/services/api/media-upload.ts',
      'src/services/auth/dev-auth-handshake.ts',
      'src/services/auth/mobile-native-auth.ts',
    ]);

    const envViolations: string[] = [];
    const fetchViolations: string[] = [];

    for (const relPath of files) {
      const content = await readRepoText(relPath);
      if (/\bEXPO_PUBLIC_[A-Z0-9_]+\b/.test(content) && !relPath.startsWith('src/config/')) {
        envViolations.push(relPath);
      }
      if (/\bfetch\s*\(/.test(content) && !APPROVED_FETCH_MODULES.has(relPath)) {
        fetchViolations.push(relPath);
      }
    }

    expect(envViolations).toEqual([]);
    expect(fetchViolations).toEqual([]);
  });
});
