import { describe, expect, it } from 'bun:test';
import {
  BACK_PRESS_COOLDOWN_MS,
  resolveBackNavigation,
  shouldIgnoreDuplicateBackPress,
} from '../navigation';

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

describe('navigation back and close resolution', () => {
  it('pops once for a normal two-screen stack', () => {
    expect(
      resolveBackNavigation({
        canGoBack: true,
        stackRouteNames: ['index', 'remake'],
        stackIndex: 1,
      }),
    ).toEqual({ action: 'back' });
  });

  it('pops once for nested screens with distinct ancestors', () => {
    expect(
      resolveBackNavigation({
        canGoBack: true,
        stackRouteNames: ['index', 'works', 'remake'],
        stackIndex: 2,
      }),
    ).toEqual({ action: 'back' });
  });

  it('collapses consecutive duplicate routes so one tap leaves the screen', () => {
    expect(
      resolveBackNavigation({
        canGoBack: true,
        stackRouteNames: ['index', 'remake', 'remake'],
        stackIndex: 2,
      }),
    ).toEqual({ action: 'dismiss', count: 2 });
  });

  it('falls back to replacing with fallbackHref when the stack has a single entry', () => {
    expect(
      resolveBackNavigation({
        canGoBack: false,
        stackRouteNames: ['remake'],
        stackIndex: 0,
      }),
    ).toEqual({ action: 'replace', href: '/' });

    expect(
      resolveBackNavigation({
        canGoBack: true,
        stackRouteNames: ['about'],
        stackIndex: 0,
        fallbackHref: '/me',
      }),
    ).toEqual({ action: 'replace', href: '/me' });
  });

  it('falls back to replacing when every prior entry is the same duplicate route', () => {
    expect(
      resolveBackNavigation({
        canGoBack: true,
        stackRouteNames: ['remake', 'remake'],
        stackIndex: 1,
      }),
    ).toEqual({ action: 'replace', href: '/' });
  });

  it('falls back cleanly when stack state is unavailable', () => {
    expect(resolveBackNavigation({ canGoBack: true })).toEqual({ action: 'back' });
    expect(resolveBackNavigation({ canGoBack: false })).toEqual({ action: 'replace', href: '/' });
    expect(resolveBackNavigation({ canGoBack: false, fallbackHref: '/me' })).toEqual({
      action: 'replace',
      href: '/me',
    });
    expect(resolveBackNavigation({ canGoBack: false, fallbackHref: '/remake' })).toEqual({
      action: 'replace',
      href: '/remake',
    });
  });

  it('ignores preloaded routes above stackIndex', () => {
    expect(
      resolveBackNavigation({
        canGoBack: true,
        stackRouteNames: ['index', 'remake', 'works'],
        stackIndex: 1,
      }),
    ).toEqual({ action: 'back' });
  });
});

describe('shouldIgnoreDuplicateBackPress', () => {
  it('blocks rapid duplicate presses within the cooldown window and allows later taps', () => {
    expect(shouldIgnoreDuplicateBackPress(1000, null)).toBe(false);
    expect(shouldIgnoreDuplicateBackPress(1000 + BACK_PRESS_COOLDOWN_MS - 1, 1000)).toBe(true);
    expect(shouldIgnoreDuplicateBackPress(1000 + BACK_PRESS_COOLDOWN_MS, 1000)).toBe(false);
    expect(shouldIgnoreDuplicateBackPress(900, 1000)).toBe(false);
  });
});

describe('back-navigation architectural contracts', () => {
  it('exports unstable_settings.anchor = index in app/_layout.tsx', async () => {
    const layoutSrc = await readRepoText('app/_layout.tsx');
    expect(layoutSrc).toMatch(/export\s+const\s+unstable_settings\s*=\s*\{[\s\S]*anchor:\s*'index'/);
  });

  it('hardens OverlayHeader with safe back fallback, double-tap guard, hitSlop, haptics, and zIndex', async () => {
    const [headerSrc, springSrc] = await Promise.all([
      readRepoText('src/components/ui/OverlayHeader.tsx'),
      readRepoText('src/components/ui/SpringPressable.tsx'),
    ]);
    expect(headerSrc).toContain('useSafeBack');
    expect(headerSrc).toContain('shouldIgnoreDuplicateBackPress');
    expect(headerSrc).toContain('hitSlop');
    expect(headerSrc).toContain('SpringPressable');
    expect(headerSrc).toContain('haptic');
    expect(springSrc).toContain('Haptics.selectionAsync');
    expect(headerSrc).toContain('COLORS.surfaceTile');
    expect(headerSrc).toContain('COLORS.glassButton');
    expect(headerSrc).toContain('zIndex');
  });

  it('replaces bare router.back() calls across all app/*.tsx screens with useSafeBack / fallbackHref', async () => {
    const screenFiles = Array.from(
      new bunRuntime.Glob('app/*.tsx').scanSync({ cwd: REPO_ROOT_PATH }),
    ).sort();
    expect(screenFiles.length).toBeGreaterThan(0);

    for (const relPath of screenFiles) {
      const src = await readRepoText(relPath);
      expect(src).not.toContain('router.back(');
    }

    const [aboutSrc, remakeSrc] = await Promise.all([
      readRepoText('app/about.tsx'),
      readRepoText('app/remake.tsx'),
    ]);
    expect(aboutSrc).toContain('fallbackHref="/me"');
    expect(remakeSrc).toContain('fallbackHref="/"');
  });
});
