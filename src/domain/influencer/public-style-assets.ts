import type { AppLocale, PublicAssetMarket } from './app-edition';
import { summarizeDiagnosticError, type DiagnosticErrorSummary } from './error-observability';
import type { StyleDimensionId, StylingRefSlot } from './types';

export const APP_PUBLIC_ASSET_MARKET: PublicAssetMarket = 'cn';

export const PUBLIC_STYLE_USAGE = {
  outfit: 'costume',
  scene: 'scene',
  hair: 'hair',
  accessory: 'accessory',
} as const satisfies Record<StyleDimensionId, string>;

export type PublicStyleUsage = StylingRefSlot;

export interface PublicStyleReference {
  asset_id: string;
  revision: string;
  variant: string;
  usage: PublicStyleUsage;
}

export interface PublicStyleVariant {
  key: string;
  imageUrl: string;
  width?: number;
  height?: number;
  label?: string;
  label_key?: string;
  modality?: string;
  angle?: string;
}

export interface PublicStyleAsset {
  id: string;
  market: PublicAssetMarket;
  usage: PublicStyleUsage;
  aliases?: string[];
  revision: string;
  title: string;
  titleEn?: string;
  description?: string;
  tags?: string[];
  subCategory?: string;
  subCategories?: string[];
  imageUrl?: string;
  defaultVariant: string;
  variants: PublicStyleVariant[];
}

export interface PublicStylePage {
  version: string;
  assets: PublicStyleAsset[];
  page: number;
  hasMore: boolean;
}

export interface PublicStyleCard {
  asset: PublicStyleAsset;
  variant?: string;
  title: string;
  key: string;
}

export interface PublicStyleCollection {
  id: string;
  title: string;
  items: {
    assetId: string;
    variant?: string;
    title?: string;
    usage?: string;
  }[];
}

export interface PublicStyleSelection {
  ref: PublicStyleReference;
  market: PublicAssetMarket;
  title: string;
  imageUrl: string;
  width?: number;
  height?: number;
}

export type CloudStylePreviewResolution =
  | {
      ok: true;
      selection: PublicStyleSelection;
      cloudRef: import('./types').StylingReferenceInput;
      itemId: string;
      placeholderSource?: string;
    }
  | {
      ok: false;
      diagnostic: DiagnosticErrorSummary;
    };

export class PublicStyleCatalogError extends Error {
  constructor(message = '公共素材暂不可用，请稍后重试') {
    super(message);
    this.name = 'PublicStyleCatalogError';
  }
}

const SAFE_CATALOG_KEY = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const TEMPLATE_IMAGE_PATH = /^\/api\/reference-templates\/[a-z0-9][a-z0-9_-]{0,63}\/asset(?:\/[a-z0-9][a-z0-9_-]{0,63})?$/;

function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

export function isPublicStyleKey(value: unknown): value is string {
  return typeof value === 'string' && SAFE_CATALOG_KEY.test(value);
}

function key(value: unknown): string | undefined {
  return isPublicStyleKey(value) ? value : undefined;
}

function label(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function positiveInt(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
    ? value
    : undefined;
}

function catalogMediaUrl(raw: unknown, apiBaseUrl: string): string | undefined {
  if (typeof raw !== 'string' || raw !== raw.trim() || raw.includes('\\')) return undefined;
  const relative = raw.startsWith('/');
  if (relative && !TEMPLATE_IMAGE_PATH.test(raw)) return undefined;
  try {
    const url = relative ? new URL(raw, apiBaseUrl) : new URL(raw);
    const localGateway = relative && url.protocol === 'http:' &&
      (url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]');
    if ((!localGateway && url.protocol !== 'https:') || url.username || url.password || url.search || url.hash) return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}

const TRAILING_INTERNAL_ASSET_CODE_RE = /\s+[A-Z]{2,5}-\d{3,6}$/;

export function sanitizePublicStyleAssetTitle(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const cleaned = trimmed.replace(TRAILING_INTERNAL_ASSET_CODE_RE, '').trim();
  return cleaned || trimmed;
}

function parseAsset(
  value: unknown,
  usage: PublicStyleUsage,
  apiBaseUrl: string,
  market: PublicAssetMarket = APP_PUBLIC_ASSET_MARKET,
  locale: AppLocale = 'zh-CN',
): PublicStyleAsset | undefined {
  const item = object(value);
  if (item?.market !== market || item.media_type !== 'image' ||
      item.safety !== 'sfw' ||
      !Array.isArray(item.usages) || !item.usages.includes(usage) ||
      !Array.isArray(item.surfaces) || !item.surfaces.includes('app')) return undefined;
  const facets = object(item.facets);
  const genderFacet = typeof facets?.gender === 'string' ? facets.gender.trim().toLowerCase() : undefined;
  if (genderFacet === 'male') return undefined;

  const id = key(item.id);
  const revision = key(item.revision);
  const rawTitle =
    locale === 'en'
      ? label(item.title) ?? label(item.title_key) ?? label(item.title_zh)
      : label(item.title_zh) ?? label(item.title) ?? label(item.title_key);
  const title = rawTitle ? sanitizePublicStyleAssetTitle(rawTitle) : undefined;
  const rawTitleEn = label(item.title);
  const cleanTitleEn = rawTitleEn ? sanitizePublicStyleAssetTitle(rawTitleEn) : undefined;
  const titleEn = cleanTitleEn && cleanTitleEn !== title ? cleanTitleEn : undefined;
  const description = label(item.description);
  const tags: string[] = [];
  const seenTags = new Set<string>();
  if (Array.isArray(item.tags)) {
    for (const rawTag of item.tags) {
      const clean = label(rawTag);
      if (clean && !seenTags.has(clean)) {
        seenTags.add(clean);
        tags.push(clean);
      }
    }
  }
  const defaultVariant = key(item.default_variant);
  if (!id || !revision || !title || !defaultVariant || !Array.isArray(item.variants)) {
    throw new PublicStyleCatalogError();
  }

  const variants: PublicStyleVariant[] = [];
  const keys = new Set<string>();
  for (const value of item.variants) {
    const variant = object(value);
    const variantKey = key(variant?.key);
    const imageUrl = catalogMediaUrl(variant?.url, apiBaseUrl);
    if (!variantKey || !imageUrl || keys.has(variantKey)) throw new PublicStyleCatalogError();
    keys.add(variantKey);
    const width = positiveInt(variant?.width);
    const height = positiveInt(variant?.height);
    variants.push({
      key: variantKey,
      imageUrl,
      ...(width ? { width } : {}),
      ...(height ? { height } : {}),
      label: label(variant?.label),
      label_key: label(variant?.label_key),
      modality: label(variant?.modality),
      angle: label(variant?.angle),
    });
  }

  if (!keys.has(defaultVariant)) throw new PublicStyleCatalogError();
  const aliases = Array.isArray(item.aliases) ? item.aliases.filter(isPublicStyleKey) : [];
  const subCategory = key(item.sub_category);
  const subCategories = Array.isArray(item.sub_categories)
    ? item.sub_categories.filter(isPublicStyleKey)
    : [];
  const thumbnail = catalogMediaUrl(item.thumb_url, apiBaseUrl);
  const originals = [
    ...variants.map((variant) => variant.imageUrl),
    catalogMediaUrl(item.media_url, apiBaseUrl),
    catalogMediaUrl(item.cover_url, apiBaseUrl),
  ];
  return {
    id,
    market,
    usage,
    ...(aliases.length ? { aliases } : {}),
    revision,
    title,
    ...(titleEn ? { titleEn } : {}),
    ...(description ? { description } : {}),
    ...(tags.length ? { tags } : {}),
    ...(subCategory ? { subCategory } : {}),
    ...(subCategories.length ? { subCategories } : {}),
    imageUrl: thumbnail && !originals.includes(thumbnail) ? thumbnail : undefined,
    defaultVariant,
    variants,
  };
}

export function readPublicStylePage(
  raw: unknown,
  usage: PublicStyleUsage,
  apiBaseUrl: string,
  market: PublicAssetMarket = APP_PUBLIC_ASSET_MARKET,
  locale: AppLocale = 'zh-CN',
): PublicStylePage {
  const data = object(raw);
  const version = label(data?.version);
  const page = data?.page;
  const hasMore = data?.has_more;
  if (!data || !version || typeof page !== 'number' ||
      !Number.isSafeInteger(page) || page < 1 || typeof hasMore !== 'boolean' ||
      !Array.isArray(data.items)) {
    throw new PublicStyleCatalogError();
  }

  const ids = new Set<string>();
  const assets: PublicStyleAsset[] = [];
  for (const value of data.items) {
    const asset = parseAsset(value, usage, apiBaseUrl, market, locale);
    if (asset && !ids.has(asset.id)) {
      ids.add(asset.id);
      assets.push(asset);
    }
  }
  return { version, assets, page, hasMore };
}

export function readPublicStyleAssetDetail(
  raw: unknown,
  requestedId: string,
  usage: PublicStyleUsage,
  apiBaseUrl: string,
  market: PublicAssetMarket = APP_PUBLIC_ASSET_MARKET,
  locale: AppLocale = 'zh-CN',
): { version: string; asset: PublicStyleAsset } {
  const data = object(raw);
  const version = label(data?.version);
  const asset = parseAsset(data?.item, usage, apiBaseUrl, market, locale);
  if (!version || !asset || (asset.id !== requestedId && !asset.aliases?.includes(requestedId))) {
    throw new PublicStyleCatalogError();
  }
  return { version, asset };
}

export function readPublicStyleCollections(
  raw: unknown,
): { version: string; collections: PublicStyleCollection[] } {
  const data = object(raw);
  const version = label(data?.version);
  if (!version || !Array.isArray(data?.collections)) throw new PublicStyleCatalogError();

  const collections: PublicStyleCollection[] = [];
  for (const value of data.collections) {
    const collection = object(value);
    if (!collection || !Array.isArray(collection.surfaces) ||
        !collection.surfaces.includes('app')) continue;

    const id = key(collection.id);
    const title = label(collection.title);
    if (!id || !title || !Array.isArray(collection.items)) throw new PublicStyleCatalogError();
    const items = collection.items.map((value: unknown) => {
      const item = object(value);
      const assetId = key(item?.asset_id);
      if (!assetId) throw new PublicStyleCatalogError();
      const variant = key(item?.variant);
      if (item?.variant !== undefined && !variant) throw new PublicStyleCatalogError();
      return { assetId, variant, title: label(item?.title), usage: label(item?.usage) };
    });
    collections.push({ id, title, items });
  }
  return { version, collections };
}

export function selectPublicStyleAsset(
  asset: PublicStyleAsset,
  usage: PublicStyleUsage,
  variantKey: string = asset.defaultVariant,
  title: string = asset.title,
  expectedMarket?: PublicAssetMarket,
): PublicStyleSelection {
  if (
    (expectedMarket && asset.market !== expectedMarket) ||
    (asset.market !== 'cn' && asset.market !== 'global') ||
    asset.usage !== usage
  ) {
    throw new PublicStyleCatalogError();
  }
  const variant = asset.variants.find((item) => item.key === variantKey);
  if (!variant) throw new PublicStyleCatalogError();
  return {
    ref: { asset_id: asset.id, revision: asset.revision, variant: variant.key, usage },
    market: asset.market,
    title,
    imageUrl: variant.imageUrl,
    ...(variant.width ? { width: variant.width } : {}),
    ...(variant.height ? { height: variant.height } : {}),
  };
}

export function publicStyleReferenceKey(ref: PublicStyleReference): string {
  return `${ref.asset_id}@${ref.revision}/${ref.variant}`;
}

/** Converts a validated App public catalog selection into a pinned Gateway styling reference. */
export function toStylingPublicReference(
  selection: PublicStyleSelection,
): import('./types').StylingReferenceInput {
  return {
    slot: selection.ref.usage,
    url: selection.imageUrl,
    market: selection.market,
    template_id: selection.ref.asset_id,
    revision: selection.ref.revision,
    variant: selection.ref.variant,
    title: selection.title,
  };
}

/** Resolves a cloud style card into preview target metadata, returning a redacted diagnostic on failure. */
export function resolveCloudStylePreviewSelection(
  card: PublicStyleCard,
  slot: PublicStyleUsage,
): CloudStylePreviewResolution {
  try {
    const selection = selectPublicStyleAsset(
      card.asset,
      slot,
      card.variant ?? card.asset.defaultVariant,
      card.title,
    );
    const cloudRef = toStylingPublicReference(selection);
    return {
      ok: true,
      selection,
      cloudRef,
      itemId: publicStyleReferenceKey(selection.ref),
      ...(card.asset.imageUrl && card.asset.imageUrl !== selection.imageUrl
        ? { placeholderSource: card.asset.imageUrl }
        : {}),
    };
  } catch (err) {
    return {
      ok: false,
      diagnostic: summarizeDiagnosticError(err),
    };
  }
}

/** Checks whether a styling reference carries a pinned public asset revision, template ID, variant, and URL. */
export function isPinnedPublicStyleReference(
  ref: import('./types').StylingReferenceInput | undefined,
  expectedMarket?: PublicAssetMarket,
): boolean {
  if (!ref) return false;
  const marketOk = expectedMarket
    ? ref.market === expectedMarket
    : ref.market === 'cn' || ref.market === 'global';
  return (
    marketOk &&
    isPublicStyleKey(ref.template_id) &&
    isPublicStyleKey(ref.revision) &&
    isPublicStyleKey(ref.variant) &&
    ref.url.trim().length > 0
  );
}

export function orderFeaturedStyleAssets(
  assets: readonly PublicStyleAsset[],
  collections: readonly PublicStyleCollection[],
  usage: PublicStyleUsage,
  expectedMarket?: PublicAssetMarket,
): PublicStyleSelection[] {
  const eligible = assets.filter(
    (asset) =>
      (expectedMarket ? asset.market === expectedMarket : asset.market === 'cn' || asset.market === 'global') &&
      asset.usage === usage,
  );
  const byId = new Map(eligible.map((asset) => [asset.id, asset]));
  const byAlias = new Map(
    eligible.flatMap((asset) => (asset.aliases ?? []).map((alias) => [alias, asset] as const)),
  );
  const featured = new Map<string, PublicStyleSelection>();
  for (const collection of collections) {
    for (const item of collection.items) {
      if (item.usage && item.usage !== usage) continue;
      const asset = byId.get(item.assetId) ?? byAlias.get(item.assetId);
      if (!asset || (item.variant && !asset.variants.some((variant) => variant.key === item.variant))) {
        continue;
      }
      const selection = selectPublicStyleAsset(asset, usage, item.variant, item.title, expectedMarket);
      const selectionKey = publicStyleReferenceKey(selection.ref);
      if (!featured.has(selectionKey)) featured.set(selectionKey, selection);
    }
  }
  return [...featured.values()];
}

export function buildPublicStyleCards(
  assets: readonly PublicStyleAsset[],
  featuredAssets: readonly PublicStyleAsset[],
  collections: readonly PublicStyleCollection[],
  usage: PublicStyleUsage,
  expectedMarket?: PublicAssetMarket,
): PublicStyleCard[] {
  const results: PublicStyleCard[] = [];
  const seenIds = new Set<string>();
  const matchesMarket = (market: PublicAssetMarket) =>
    expectedMarket ? market === expectedMarket : market === 'cn' || market === 'global';
  if (featuredAssets.length > 0 && collections.length > 0) {
    const featuredById = new Map<string, PublicStyleAsset>();
    for (let i = 0; i < featuredAssets.length; i += 1) {
      const asset = featuredAssets[i];
      if (matchesMarket(asset.market) && asset.usage === usage) {
        featuredById.set(asset.id, asset);
      }
    }
    const ordered = orderFeaturedStyleAssets(featuredAssets, collections, usage, expectedMarket);
    for (let i = 0; i < ordered.length; i += 1) {
      const selection = ordered[i];
      const asset = featuredById.get(selection.ref.asset_id);
      if (!asset) continue;
      seenIds.add(asset.id);
      results.push({
        asset,
        variant: selection.ref.variant,
        title: selection.title,
        key: publicStyleReferenceKey(selection.ref),
      });
    }
  }
  for (let i = 0; i < assets.length; i += 1) {
    const asset = assets[i];
    if (
      matchesMarket(asset.market) &&
      asset.usage === usage &&
      !seenIds.has(asset.id)
    ) {
      seenIds.add(asset.id);
      results.push({ asset, title: asset.title, key: asset.id });
    }
  }
  return results;
}

export function readResolvedPublicStyleUrls(
  raw: unknown,
  requested: readonly PublicStyleReference[],
  apiBaseUrl: string,
  market: PublicAssetMarket = APP_PUBLIC_ASSET_MARKET,
): ReadonlyMap<string, string> {
  const data = object(raw);
  const items = data?.items;
  if (!label(data?.version) || !Array.isArray(items) || items.length !== requested.length) {
    throw new PublicStyleCatalogError();
  }

  const result = new Map<string, string>();
  for (const [index, ref] of requested.entries()) {
    const item = object(items[index]);
    const url = catalogMediaUrl(item?.url, apiBaseUrl);
    const requestedId = item?.requested_asset_id ?? item?.asset_id;
    if (!item || item.market !== market || item.usage !== ref.usage ||
        !url || requestedId !== ref.asset_id || !isPublicStyleKey(item.asset_id) ||
        item.revision !== ref.revision || item.variant !== ref.variant) {
      throw new PublicStyleCatalogError();
    }
    const selectionKey = publicStyleReferenceKey(ref);
    const previous = result.get(selectionKey);
    if (previous && previous !== url) throw new PublicStyleCatalogError();
    result.set(selectionKey, url);
  }
  return result;
}
