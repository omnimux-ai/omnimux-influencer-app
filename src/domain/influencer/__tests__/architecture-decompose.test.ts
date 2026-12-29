import { describe, expect, it } from 'bun:test';
import {
  ADDON_PACK_PRODUCTS,
  GLOBAL_ADDON_PACK_PRODUCTS,
  GLOBAL_SUBSCRIPTION_PLANS,
  SUBSCRIPTION_PLANS,
} from '../app-billing';
import {
  billingCatalogQueryKey,
  exploreFeedQueryKey,
  gatewayOptionsQueryKey,
  hotSearchesQueryKey,
} from '../../../services/api/queries/query-keys';

interface BunFileReader {
  file: (u: URL) => {
    text: () => Promise<string>;
    exists: () => Promise<boolean>;
  };
}

function readRepoText(relPath: string): Promise<string> {
  return (globalThis as unknown as { Bun: BunFileReader }).Bun.file(
    new URL(`../../../../${relPath}`, import.meta.url),
  ).text();
}

function fileExists(relPath: string): Promise<boolean> {
  return (globalThis as unknown as { Bun: BunFileReader }).Bun.file(
    new URL(`../../../../${relPath}`, import.meta.url),
  ).exists();
}

function resolveRelativeTarget(fromPath: string, spec: string): string {
  const baseParts = fromPath.split('/').slice(0, -1);
  for (const part of spec.split('/')) {
    if (part === '.' || part === '') continue;
    if (part === '..') baseParts.pop();
    else baseParts.push(part);
  }
  return baseParts.join('/');
}

async function assertAcyclicGroup(files: readonly string[], groupLabel: string): Promise<void> {
  const fileSet = new Set(files);
  const graph = new Map<string, string[]>();
  const importRe = /(?:from\s+['"](\.[^'"]+)['"]|import\s+['"](\.[^'"]+)['"])/g;

  for (const file of files) {
    const src = await readRepoText(file);
    const deps = new Set<string>();
    for (const match of src.matchAll(importRe)) {
      const spec = match[1] ?? match[2];
      if (!spec) continue;
      const base = resolveRelativeTarget(file, spec);
      for (const candidate of [base, `${base}.ts`, `${base}.tsx`]) {
        if (fileSet.has(candidate)) {
          deps.add(candidate);
          break;
        }
      }
    }
    graph.set(file, [...deps]);
  }

  const visited = new Set<string>();
  const stack = new Set<string>();
  const path: string[] = [];

  const dfs = (node: string) => {
    visited.add(node);
    stack.add(node);
    path.push(node);
    for (const next of graph.get(node) ?? []) {
      if (stack.has(next)) {
        const cycle = [...path.slice(path.indexOf(next)), next].join(' -> ');
        throw new Error(`Circular import detected in ${groupLabel}: ${cycle}`);
      }
      if (!visited.has(next)) {
        dfs(next);
      }
    }
    path.pop();
    stack.delete(node);
  };

  for (const file of files) {
    if (!visited.has(file)) dfs(file);
  }
}

describe('architecture decomposition and TanStack Query isolation (#332)', () => {
  it('keeps styling domain, StylingWorkbench UI, and workbench store modules strictly acyclic', async () => {
    await assertAcyclicGroup(
      [
        'src/domain/influencer/styling.ts',
        'src/domain/influencer/styling-taxonomy.ts',
        'src/domain/influencer/styling-retouch.ts',
        'src/domain/influencer/styling-presets.ts',
        'src/domain/influencer/styling-studio-sheet-prompt.ts',
        'src/domain/influencer/styling-prompt-compiler.ts',
        'src/domain/influencer/styling-payload.ts',
      ],
      'styling domain',
    );
    await assertAcyclicGroup(
      [
        'src/components/identity/StylingWorkbench.tsx',
        'src/components/identity/styling/StylingWorkbenchHelpers.tsx',
        'src/components/identity/styling/styles.ts',
        'src/components/identity/styling/StylingStagePreview.tsx',
        'src/components/identity/styling/StylingRetouchSection.tsx',
        'src/components/identity/styling/StylingOptionRails.tsx',
        'src/components/identity/styling/StylingConfirmSheet.tsx',
      ],
      'StylingWorkbench UI',
    );
    await assertAcyclicGroup(
      [
        'src/stores/workbench-store.ts',
        'src/stores/workbench/types.ts',
        'src/stores/workbench/runtime.ts',
        'src/stores/workbench/explore-slice.ts',
        'src/stores/workbench/styling-slice.ts',
        'src/stores/workbench/remake-slice.ts',
        'src/stores/workbench/works-upscale-slice.ts',
      ],
      'workbench store',
    );
  });

  it('enforces CN vs Global billing isolation and quota invariants across independent edition catalogs', () => {
    const checkCatalog = (
      list: readonly typeof SUBSCRIPTION_PLANS[number][],
      currency: 'CNY' | 'USD',
      applePrefix: string,
      forbidWeChat: boolean,
    ) => {
      const seenSkus = new Set<string>();
      const seenAppleIds = new Set<string>();
      for (const item of list) {
        expect(seenSkus.has(item.sku_code)).toBe(false);
        seenSkus.add(item.sku_code);
        expect(item.currency).toBe(currency);
        expect(item.grant_credits).toBeGreaterThan(0);
        expect(item.grant_quota).toBe(item.grant_credits * 50_000);
        expect(item.apple_product_id?.startsWith(applePrefix)).toBe(true);
        if (item.apple_product_id) {
          expect(seenAppleIds.has(item.apple_product_id)).toBe(false);
          seenAppleIds.add(item.apple_product_id);
        }
        if (forbidWeChat) {
          expect(item.wechat_product_code).toBeUndefined();
        }
      }
    };
    checkCatalog(SUBSCRIPTION_PLANS, 'CNY', 'app.xingjingpai.', false);
    checkCatalog(ADDON_PACK_PRODUCTS, 'CNY', 'app.xingjingpai.', false);
    checkCatalog(GLOBAL_SUBSCRIPTION_PLANS, 'USD', 'com.starmiro.app.', true);
    checkCatalog(GLOBAL_ADDON_PACK_PRODUCTS, 'USD', 'com.starmiro.app.', true);
    expect(GLOBAL_SUBSCRIPTION_PLANS.length).toBeGreaterThanOrEqual(4);
    expect(GLOBAL_ADDON_PACK_PRODUCTS.length).toBe(ADDON_PACK_PRODUCTS.length);
  });

  it('isolates TanStack Query keys by edition, apiOrigin, accountKey, locale, and category and clears on auth transitions', async () => {
    const base = {
      edition: 'cn' as const,
      apiOrigin: 'https://cn.example.com/',
      accountKey: 'acct-1',
      locale: 'zh-CN' as const,
    };
    const keyBase = exploreFeedQueryKey(base, 'recommended');
    const keyGlobal = exploreFeedQueryKey({ ...base, edition: 'global' }, 'recommended');
    const keyOrigin = exploreFeedQueryKey({ ...base, apiOrigin: 'https://other.example.com' }, 'recommended');
    const keyAccount = exploreFeedQueryKey({ ...base, accountKey: 'acct-2' }, 'recommended');
    const keyLocale = exploreFeedQueryKey({ ...base, locale: 'en' }, 'recommended');
    const keyCat = exploreFeedQueryKey(base, 'dance');

    expect(keyBase).not.toEqual(keyGlobal);
    expect(keyBase).not.toEqual(keyOrigin);
    expect(keyBase).not.toEqual(keyAccount);
    expect(keyBase).not.toEqual(keyLocale);
    expect(keyBase).not.toEqual(keyCat);

    expect(hotSearchesQueryKey(base, 8)).not.toEqual(
      hotSearchesQueryKey({ ...base, locale: 'en' }, 8),
    );
    expect(gatewayOptionsQueryKey(base)).not.toEqual(
      gatewayOptionsQueryKey({ ...base, accountKey: 'acct-2' }),
    );
    expect(billingCatalogQueryKey(base)).not.toEqual(
      billingCatalogQueryKey({ ...base, edition: 'global' }),
    );

    const authStoreSrc = await readRepoText('src/stores/auth-store.ts');
    const clearMatches = authStoreSrc.match(/clearAppQueryCache\(\)/g) ?? [];
    expect(clearMatches.length).toBeGreaterThanOrEqual(3);
  });

  it('keeps monolith entry files decomposed below coordinator thresholds', async () => {
    const [stylingBarrel, workbenchUi, workbenchRoot] = await Promise.all([
      readRepoText('src/domain/influencer/styling.ts'),
      readRepoText('src/components/identity/StylingWorkbench.tsx'),
      readRepoText('src/stores/workbench-store.ts'),
    ]);
    expect(await fileExists('src/services/api/query-client.ts')).toBe(true);
    expect(stylingBarrel.split('\n').length).toBeLessThan(250);
    expect(workbenchUi.split('\n').length).toBeLessThan(2700);
    expect(workbenchRoot.split('\n').length).toBeLessThan(1200);
  });
});
