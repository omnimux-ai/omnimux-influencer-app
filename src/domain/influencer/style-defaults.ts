import type { PublicAssetMarket } from './app-edition';
import type { IdentityStorageScope } from './identity-scope';
import { isLiveAccountScope } from './identity-scope';
import {
  APP_PUBLIC_ASSET_MARKET,
  PUBLIC_STYLE_USAGE,
  isPublicStyleKey,
  publicStyleReferenceKey,
  type PublicStyleAsset,
  type PublicStyleCard,
  type PublicStyleSelection,
  type PublicStyleVariant,
} from './public-style-assets';
import { CUSTOM_STYLE_OVERRIDE_ID, FOLLOW_STYLE_OVERRIDE_ID } from './remake-recipe';
import { STYLE_DIMENSION_ORDER, updateStyleSelectionOrder } from './remake-style-dock';
import { STYLE_EXTRACT_DIMENSIONS } from './style-extract';
import {
  buildRefImageFromStyleHistory,
  buildStyleExtractRecordFromHistory,
  isStyleRefHistoryId,
} from './style-reference-history';
import type {
  RefImageItem,
  StyleCustomImages,
  StyleDimensionId,
  StyleExtractRecord,
  StyleOverrides,
  StyleReferenceHistoryByDim,
  StyleReferenceHistoryItem,
} from './types';

export type StyleDefaultEntry =
  | { kind: 'history'; historyId: string; updatedAt: number }
  | { kind: 'mock'; presetId: string; updatedAt: number }
  | {
      kind: 'public';
      selection: PublicStyleSelection;
      asset?: PublicStyleAsset;
      updatedAt: number;
    };

export type StyleDefaultsByDim = Partial<Record<StyleDimensionId, StyleDefaultEntry>>;

function isSafeCatalogMediaUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string' || raw !== raw.trim() || raw.includes('\\')) return false;
  try {
    const url = new URL(raw);
    const localGateway =
      url.protocol === 'http:' &&
      (url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '[::1]');
    if (
      (!localGateway && url.protocol !== 'https:') ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function cleanOptionalString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function cleanPositiveTimestamp(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : Date.now();
}

function cleanPositiveInt(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
    ? value
    : undefined;
}

function sanitizePersistedPublicAsset(
  raw: unknown,
  dim: StyleDimensionId,
  expectedSelection: PublicStyleSelection,
  expectedMarket: PublicAssetMarket = APP_PUBLIC_ASSET_MARKET,
): PublicStyleAsset | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const expectedUsage = PUBLIC_STYLE_USAGE[dim];
  if (
    obj.market !== expectedMarket ||
    obj.usage !== expectedUsage ||
    !isPublicStyleKey(obj.id) ||
    !isPublicStyleKey(obj.revision) ||
    !isPublicStyleKey(obj.defaultVariant) ||
    obj.id !== expectedSelection.ref.asset_id ||
    obj.revision !== expectedSelection.ref.revision
  ) {
    return undefined;
  }
  const title = cleanOptionalString(obj.title);
  if (!title || !Array.isArray(obj.variants) || obj.variants.length === 0) {
    return undefined;
  }

  const variants: PublicStyleVariant[] = [];
  const seenKeys = new Set<string>();
  for (const rawVariant of obj.variants) {
    if (!rawVariant || typeof rawVariant !== 'object' || Array.isArray(rawVariant)) {
      return undefined;
    }
    const v = rawVariant as Record<string, unknown>;
    if (!isPublicStyleKey(v.key) || !isSafeCatalogMediaUrl(v.imageUrl) || seenKeys.has(v.key)) {
      return undefined;
    }
    seenKeys.add(v.key);
    const width = cleanPositiveInt(v.width);
    const height = cleanPositiveInt(v.height);
    const label = cleanOptionalString(v.label);
    const labelKey = cleanOptionalString(v.label_key);
    const modality = cleanOptionalString(v.modality);
    const angle = cleanOptionalString(v.angle);
    variants.push({
      key: v.key,
      imageUrl: v.imageUrl,
      ...(width ? { width } : {}),
      ...(height ? { height } : {}),
      ...(label ? { label } : {}),
      ...(labelKey ? { label_key: labelKey } : {}),
      ...(modality ? { modality } : {}),
      ...(angle ? { angle } : {}),
    });
  }

  if (!seenKeys.has(obj.defaultVariant) || !seenKeys.has(expectedSelection.ref.variant)) {
    return undefined;
  }

  const aliases = Array.isArray(obj.aliases) ? obj.aliases.filter(isPublicStyleKey) : undefined;
  const tags = Array.isArray(obj.tags)
    ? obj.tags.map(cleanOptionalString).filter((t): t is string => Boolean(t))
    : undefined;
  const titleEn = cleanOptionalString(obj.titleEn);
  const description = cleanOptionalString(obj.description);
  const imageUrl = isSafeCatalogMediaUrl(obj.imageUrl) ? obj.imageUrl : undefined;

  return {
    id: obj.id,
    market: expectedMarket,
    usage: expectedUsage,
    revision: obj.revision,
    title,
    defaultVariant: obj.defaultVariant,
    variants,
    ...(aliases?.length ? { aliases } : {}),
    ...(titleEn ? { titleEn } : {}),
    ...(description ? { description } : {}),
    ...(tags?.length ? { tags } : {}),
    ...(imageUrl ? { imageUrl } : {}),
  };
}

export function isStyleDefaultsEmpty(defaults: StyleDefaultsByDim): boolean {
  return STYLE_EXTRACT_DIMENSIONS.every((dim) => !defaults[dim]);
}

export function getStyleDefaultHistoryId(entry?: StyleDefaultEntry | null): string | null {
  return entry?.kind === 'history' ? entry.historyId : null;
}

export function getStyleDefaultKey(entry?: StyleDefaultEntry | null): string {
  if (!entry) return '';
  if (entry.kind === 'history') return `h:${entry.historyId}`;
  if (entry.kind === 'mock') return `m:${entry.presetId}`;
  return `p:${publicStyleReferenceKey(entry.selection.ref)}`;
}

export function filterStyleDefaultsForScope(
  defaults: StyleDefaultsByDim,
  scope: IdentityStorageScope | null,
  expectedMarket: PublicAssetMarket = APP_PUBLIC_ASSET_MARKET,
): StyleDefaultsByDim {
  if (!scope) return {};
  const out: StyleDefaultsByDim = {};
  const allowMock = scope === 'mock';
  const allowPublic = scope === 'guest' || isLiveAccountScope(scope);

  for (const dim of STYLE_EXTRACT_DIMENSIONS) {
    const entry = defaults[dim];
    if (!entry) continue;
    if (entry.kind === 'history') {
      if (isStyleRefHistoryId(entry.historyId)) {
        out[dim] = { ...entry };
      }
      continue;
    }
    if (entry.kind === 'mock' && allowMock) {
      out[dim] = { ...entry };
      continue;
    }
    if (entry.kind === 'public' && allowPublic) {
      if (
        entry.selection.market === expectedMarket &&
        entry.selection.ref.usage === PUBLIC_STYLE_USAGE[dim]
      ) {
        out[dim] = { ...entry };
      }
    }
  }
  return out;
}

export function serializeStyleDefaultsPayload(defaults: StyleDefaultsByDim): string {
  return JSON.stringify({
    version: 1,
    defaults,
  });
}

export function parseStyleDefaultsPayloadRaw(
  raw: string,
  expectedMarket: PublicAssetMarket = APP_PUBLIC_ASSET_MARKET,
): StyleDefaultsByDim {
  const out: StyleDefaultsByDim = {};
  if (!raw || typeof raw !== 'string') {
    return out;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return out;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return out;
  }

  const envelope = parsed as { version?: unknown; defaults?: unknown };
  if (
    envelope.version !== 1 ||
    !envelope.defaults ||
    typeof envelope.defaults !== 'object' ||
    Array.isArray(envelope.defaults)
  ) {
    return out;
  }

  const rawDefaults = envelope.defaults as Record<string, unknown>;
  for (const dim of STYLE_EXTRACT_DIMENSIONS) {
    const candidate = rawDefaults[dim];
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
      continue;
    }
    const obj = candidate as Record<string, unknown>;
    const updatedAt = cleanPositiveTimestamp(obj.updatedAt);

    if (obj.kind === 'history') {
      if (isStyleRefHistoryId(obj.historyId as string)) {
        out[dim] = {
          kind: 'history',
          historyId: obj.historyId as string,
          updatedAt,
        };
      }
      continue;
    }

    if (obj.kind === 'mock') {
      const presetId = cleanOptionalString(obj.presetId);
      if (
        presetId &&
        presetId !== FOLLOW_STYLE_OVERRIDE_ID &&
        presetId !== CUSTOM_STYLE_OVERRIDE_ID
      ) {
        out[dim] = {
          kind: 'mock',
          presetId,
          updatedAt,
        };
      }
      continue;
    }

    if (obj.kind === 'public') {
      const rawSel = obj.selection;
      if (!rawSel || typeof rawSel !== 'object' || Array.isArray(rawSel)) continue;
      const sel = rawSel as Record<string, unknown>;
      const rawRef = sel.ref;
      if (!rawRef || typeof rawRef !== 'object' || Array.isArray(rawRef)) continue;
      const ref = rawRef as Record<string, unknown>;
      const title = cleanOptionalString(sel.title);
      if (
        sel.market !== expectedMarket ||
        ref.usage !== PUBLIC_STYLE_USAGE[dim] ||
        !isPublicStyleKey(ref.asset_id) ||
        !isPublicStyleKey(ref.revision) ||
        !isPublicStyleKey(ref.variant) ||
        !title ||
        !isSafeCatalogMediaUrl(sel.imageUrl)
      ) {
        continue;
      }

      const width = cleanPositiveInt(sel.width);
      const height = cleanPositiveInt(sel.height);
      const selection: PublicStyleSelection = {
        market: expectedMarket,
        ref: {
          asset_id: ref.asset_id,
          revision: ref.revision,
          variant: ref.variant,
          usage: PUBLIC_STYLE_USAGE[dim],
        },
        title,
        imageUrl: sel.imageUrl,
        ...(width ? { width } : {}),
        ...(height ? { height } : {}),
      };
      const asset = sanitizePersistedPublicAsset(obj.asset, dim, selection, expectedMarket);
      out[dim] = {
        kind: 'public',
        selection,
        ...(asset ? { asset } : {}),
        updatedAt,
      };
    }
  }

  return out;
}

export function validateStyleDefaults(params: {
  defaults: StyleDefaultsByDim;
  scope: IdentityStorageScope | null;
  history: StyleReferenceHistoryByDim;
  mockPresetIdsByDim?: Readonly<Partial<Record<StyleDimensionId, readonly string[]>>>;
  expectedMarket?: PublicAssetMarket;
}): {
  validDefaults: StyleDefaultsByDim;
  prunedDims: StyleDimensionId[];
} {
  const scoped = filterStyleDefaultsForScope(
    params.defaults,
    params.scope,
    params.expectedMarket ?? APP_PUBLIC_ASSET_MARKET,
  );
  const validDefaults: StyleDefaultsByDim = {};
  const prunedDims: StyleDimensionId[] = [];

  for (const dim of STYLE_EXTRACT_DIMENSIONS) {
    const rawEntry = params.defaults[dim];
    const entry = scoped[dim];
    if (!entry) {
      if (rawEntry) {
        prunedDims.push(dim);
      }
      continue;
    }

    if (entry.kind === 'history') {
      const exists = (params.history[dim] ?? []).some((item) => item.id === entry.historyId);
      if (!exists) {
        prunedDims.push(dim);
        continue;
      }
      validDefaults[dim] = entry;
      continue;
    }

    if (entry.kind === 'mock') {
      const allowedIds = params.mockPresetIdsByDim?.[dim];
      if (allowedIds && !allowedIds.includes(entry.presetId)) {
        prunedDims.push(dim);
        continue;
      }
      validDefaults[dim] = entry;
      continue;
    }

    validDefaults[dim] = entry;
  }

  return { validDefaults, prunedDims };
}

export function applyStyleDefaultsToDraft(params: {
  defaults: StyleDefaultsByDim;
  history: StyleReferenceHistoryByDim;
  currentOverrides: StyleOverrides;
  currentCustomImages: StyleCustomImages;
  currentExtracts: Partial<Record<StyleDimensionId, StyleExtractRecord>>;
  currentPublicSelections: Partial<Record<StyleDimensionId, PublicStyleSelection>>;
  currentPublicAssets: Partial<Record<StyleDimensionId, PublicStyleAsset>>;
  currentSelectionOrder: readonly StyleDimensionId[];
  onlyUnselectedDims?: boolean;
  expectedMarket?: PublicAssetMarket;
}): {
  styleOverrides: StyleOverrides;
  styleCustomImages: StyleCustomImages;
  styleExtracts: Partial<Record<StyleDimensionId, StyleExtractRecord>>;
  publicStyleSelections: Partial<Record<StyleDimensionId, PublicStyleSelection>>;
  publicStyleAssets: Partial<Record<StyleDimensionId, PublicStyleAsset>>;
  styleSelectionOrder: StyleDimensionId[];
  appliedDims: StyleDimensionId[];
} {
  const onlyUnselected = params.onlyUnselectedDims !== false;
  const expectedMarket = params.expectedMarket ?? APP_PUBLIC_ASSET_MARKET;
  const styleOverrides: StyleOverrides = { ...params.currentOverrides };
  const styleCustomImages: StyleCustomImages = { ...params.currentCustomImages };
  const styleExtracts: Partial<Record<StyleDimensionId, StyleExtractRecord>> = {
    ...params.currentExtracts,
  };
  const publicStyleSelections: Partial<Record<StyleDimensionId, PublicStyleSelection>> = {
    ...params.currentPublicSelections,
  };
  const publicStyleAssets: Partial<Record<StyleDimensionId, PublicStyleAsset>> = {
    ...params.currentPublicAssets,
  };
  let styleSelectionOrder = [...params.currentSelectionOrder];
  const appliedDims: StyleDimensionId[] = [];

  for (const dim of STYLE_DIMENSION_ORDER) {
    const entry = params.defaults[dim];
    if (!entry) continue;

    if (
      onlyUnselected &&
      (styleOverrides[dim] !== FOLLOW_STYLE_OVERRIDE_ID || Boolean(styleExtracts[dim]))
    ) {
      continue;
    }

    if (entry.kind === 'history') {
      const targetItem = (params.history[dim] ?? []).find((item) => item.id === entry.historyId);
      if (!targetItem) continue;
      styleOverrides[dim] = CUSTOM_STYLE_OVERRIDE_ID;
      styleCustomImages[dim] = buildRefImageFromStyleHistory(targetItem);
      styleExtracts[dim] = buildStyleExtractRecordFromHistory(targetItem);
      delete publicStyleSelections[dim];
      delete publicStyleAssets[dim];
      styleSelectionOrder = updateStyleSelectionOrder(styleSelectionOrder, dim, true);
      appliedDims.push(dim);
      continue;
    }

    if (entry.kind === 'mock') {
      styleOverrides[dim] = entry.presetId;
      delete styleCustomImages[dim];
      delete styleExtracts[dim];
      delete publicStyleSelections[dim];
      delete publicStyleAssets[dim];
      styleSelectionOrder = updateStyleSelectionOrder(styleSelectionOrder, dim, true);
      appliedDims.push(dim);
      continue;
    }

    if (entry.kind === 'public') {
      if (
        entry.selection.market !== expectedMarket ||
        entry.selection.ref.usage !== PUBLIC_STYLE_USAGE[dim]
      ) {
        continue;
      }
      styleOverrides[dim] = publicStyleReferenceKey(entry.selection.ref);
      publicStyleSelections[dim] = entry.selection;
      if (entry.asset) {
        publicStyleAssets[dim] = entry.asset;
      } else {
        delete publicStyleAssets[dim];
      }
      delete styleCustomImages[dim];
      delete styleExtracts[dim];
      styleSelectionOrder = updateStyleSelectionOrder(styleSelectionOrder, dim, true);
      appliedDims.push(dim);
    }
  }

  return {
    styleOverrides,
    styleCustomImages,
    styleExtracts,
    publicStyleSelections,
    publicStyleAssets,
    styleSelectionOrder,
    appliedDims,
  };
}

export function isHistoryItemDefault(
  entry: StyleDefaultEntry | null | undefined,
  historyId: string,
): boolean {
  return entry?.kind === 'history' && entry.historyId === historyId;
}

export function isMockPresetDefault(
  entry: StyleDefaultEntry | null | undefined,
  presetId: string,
): boolean {
  return entry?.kind === 'mock' && entry.presetId === presetId;
}

export function isPublicCardDefault(
  entry: StyleDefaultEntry | null | undefined,
  card: Pick<PublicStyleCard, 'asset' | 'variant'>,
): boolean {
  if (entry?.kind !== 'public') return false;
  const ref = entry.selection.ref;
  const cardVariant = card.variant ?? card.asset.defaultVariant;
  return (
    ref.asset_id === card.asset.id &&
    ref.revision === card.asset.revision &&
    ref.variant === cardVariant
  );
}

export function isActiveStyleSelectionDefault(params: {
  dim: StyleDimensionId;
  mode: 'mock' | 'live';
  defaultEntry?: StyleDefaultEntry | null;
  overrideId: string;
  customImage?: RefImageItem | null;
  publicSelection?: PublicStyleSelection | null;
}): boolean {
  const { defaultEntry, overrideId, customImage, publicSelection, mode } = params;
  if (!defaultEntry || !overrideId || overrideId === FOLLOW_STYLE_OVERRIDE_ID) {
    return false;
  }
  if (overrideId === CUSTOM_STYLE_OVERRIDE_ID) {
    return Boolean(
      customImage?.id &&
        defaultEntry.kind === 'history' &&
        defaultEntry.historyId === customImage.id,
    );
  }
  if (mode === 'live') {
    if (defaultEntry.kind !== 'public' || !publicSelection) return false;
    return (
      publicStyleReferenceKey(defaultEntry.selection.ref) ===
        publicStyleReferenceKey(publicSelection.ref) &&
      overrideId === publicStyleReferenceKey(publicSelection.ref)
    );
  }
  return defaultEntry.kind === 'mock' && defaultEntry.presetId === overrideId;
}

export function canSetActiveStyleAsDefault(params: {
  dim: StyleDimensionId;
  mode: 'mock' | 'live';
  overrideId: string;
  customImage?: RefImageItem | null;
  publicSelection?: PublicStyleSelection | null;
  historyItems: readonly StyleReferenceHistoryItem[];
  expectedMarket?: PublicAssetMarket;
}): boolean {
  const { dim, mode, overrideId, customImage, publicSelection, historyItems } = params;
  const expectedMarket = params.expectedMarket ?? APP_PUBLIC_ASSET_MARKET;
  if (!overrideId || overrideId === FOLLOW_STYLE_OVERRIDE_ID) {
    return false;
  }
  if (overrideId === CUSTOM_STYLE_OVERRIDE_ID) {
    return Boolean(customImage?.id && historyItems.some((item) => item.id === customImage.id));
  }
  if (mode === 'live') {
    return Boolean(
      publicSelection &&
        publicSelection.market === expectedMarket &&
        publicSelection.ref.usage === PUBLIC_STYLE_USAGE[dim] &&
        publicStyleReferenceKey(publicSelection.ref) === overrideId,
    );
  }
  return true;
}

export function resolveDefaultStyleEntryFromActive(params: {
  dim: StyleDimensionId;
  mode: 'mock' | 'live';
  overrideId: string;
  customImage?: RefImageItem | null;
  publicSelection?: PublicStyleSelection | null;
  publicAsset?: PublicStyleAsset | null;
  historyItems: readonly StyleReferenceHistoryItem[];
  now?: number;
  expectedMarket?: PublicAssetMarket;
}): StyleDefaultEntry | null {
  const now = params.now ?? Date.now();
  if (
    !canSetActiveStyleAsDefault({
      dim: params.dim,
      mode: params.mode,
      overrideId: params.overrideId,
      customImage: params.customImage,
      publicSelection: params.publicSelection,
      historyItems: params.historyItems,
      expectedMarket: params.expectedMarket,
    })
  ) {
    return null;
  }

  if (params.overrideId === CUSTOM_STYLE_OVERRIDE_ID && params.customImage?.id) {
    return {
      kind: 'history',
      historyId: params.customImage.id,
      updatedAt: now,
    };
  }

  if (params.mode === 'live' && params.publicSelection) {
    return {
      kind: 'public',
      selection: params.publicSelection,
      ...(params.publicAsset ? { asset: params.publicAsset } : {}),
      updatedAt: now,
    };
  }

  return {
    kind: 'mock',
    presetId: params.overrideId,
    updatedAt: now,
  };
}

export function pinDefaultHistoryFirst(
  items: readonly StyleReferenceHistoryItem[],
  defaultEntry?: StyleDefaultEntry | null,
): StyleReferenceHistoryItem[] {
  if (defaultEntry?.kind !== 'history' || items.length <= 1) {
    return [...items];
  }
  const idx = items.findIndex((item) => item.id === defaultEntry.historyId);
  if (idx <= 0) {
    return [...items];
  }
  return [items[idx], ...items.slice(0, idx), ...items.slice(idx + 1)];
}

export function pinDefaultMockPresetFirst<T extends { id: string }>(
  presets: readonly T[],
  defaultEntry?: StyleDefaultEntry | null,
): T[] {
  if (defaultEntry?.kind !== 'mock' || presets.length <= 1) {
    return [...presets];
  }
  const idx = presets.findIndex((preset) => preset.id === defaultEntry.presetId);
  if (idx <= 0) {
    return [...presets];
  }
  return [presets[idx], ...presets.slice(0, idx), ...presets.slice(idx + 1)];
}

function buildSynthesizedPublicStyleCard(
  entry: Extract<StyleDefaultEntry, { kind: 'public' }>,
): PublicStyleCard {
  const { selection, asset } = entry;
  const variantKey = selection.ref.variant;
  if (
    asset &&
    asset.id === selection.ref.asset_id &&
    asset.revision === selection.ref.revision &&
    asset.variants.some((v) => v.key === variantKey)
  ) {
    return {
      asset,
      variant: variantKey,
      title: selection.title,
      key: publicStyleReferenceKey(selection.ref),
    };
  }

  const fallbackAsset: PublicStyleAsset = {
    id: selection.ref.asset_id,
    market: selection.market,
    usage: selection.ref.usage,
    revision: selection.ref.revision,
    title: selection.title,
    defaultVariant: variantKey,
    variants: [
      {
        key: variantKey,
        imageUrl: selection.imageUrl,
        ...(selection.width ? { width: selection.width } : {}),
        ...(selection.height ? { height: selection.height } : {}),
      },
    ],
  };
  return {
    asset: fallbackAsset,
    variant: variantKey,
    title: selection.title,
    key: publicStyleReferenceKey(selection.ref),
  };
}

export function pinDefaultLiveCardFirst(
  cards: readonly PublicStyleCard[],
  defaultEntry?: StyleDefaultEntry | null,
): PublicStyleCard[] {
  if (defaultEntry?.kind !== 'public') {
    return [...cards];
  }
  const idx = cards.findIndex((card) => isPublicCardDefault(defaultEntry, card));
  if (idx === 0) {
    return [...cards];
  }
  if (idx > 0) {
    return [cards[idx], ...cards.slice(0, idx), ...cards.slice(idx + 1)];
  }
  return [buildSynthesizedPublicStyleCard(defaultEntry), ...cards];
}
