import { describe, expect, it } from 'bun:test';
import {
  gatewayApi,
  isCnWireAliasesEnabled,
  setCnWireAliasesEnabledForTest,
} from '../../../services/api/gateway-client';
import {
  CN_MODEL_DISPLAY_BY_ID,
  CN_MODEL_WIRE_BY_ID,
  CN_RETIRED_DISPLAY_TERMS,
  detectCnWireAliasesSupport,
  fromCnWireModelId,
  isCnWireModelId,
  resolveModelDisplayLabel,
  toCnWireModelId,
} from '../cn-model-compliance';
import {
  extractGatewayImageModelPrices,
  extractGatewayPricing,
  normalizeGatewayTask,
  parseGatewayCapabilities,
} from '../live-adapters';
import { getIdentityModelMeta } from '../pricing';

describe('CN Om model compliance naming & bidirectional wire aliases', () => {
  it('isolates CN Om display labels from Global EN labels and preserves domestic names', () => {
    expect(getIdentityModelMeta('gpt-image-2.6', 'zh-CN').label).toBe('Om Image 2.6');
    expect(getIdentityModelMeta('nano-banana-3', 'zh-CN').label).toBe('Om Banana 3');
    expect(getIdentityModelMeta('gpt-image-2.5-sunburst', 'zh-CN').label).toBe('Om Image 2.5 Classic');
    expect(getIdentityModelMeta('seedream-5-5', 'zh-CN').label).toBe('Seedream 5.5');
    expect(getIdentityModelMeta('om-image-2.6-cn@eco', 'zh-CN').label).toBe('Om Image 2.6');
    expect(getIdentityModelMeta('GPT-IMAGE-2.6', 'en').label).toBe('Studio Image 2.6');

    expect(getIdentityModelMeta('gpt-image-2.6', 'en').label).toBe('Studio Image 2.6');
    expect(getIdentityModelMeta('nano-banana-3', 'en').label).toBe('Nano Banana 3');

    expect(resolveModelDisplayLabel('om-image-2.6-cn', { locale: 'zh-CN' })).toBe('Om Image 2.6');
    expect(resolveModelDisplayLabel('om-image-2.6-cn@eco', { locale: 'zh-CN' })).toBe('Om Image 2.6');
    expect(resolveModelDisplayLabel('om-banana-3-cn', { locale: 'en', globalLabel: 'Nano Banana 3' })).toBe(
      'Nano Banana 3',
    );
    expect(resolveModelDisplayLabel('mj-v8-2', { locale: 'zh-CN' })).toBe('Om Journey V8.2');

    // Prototype keys must pass through safely without returning functions/objects.
    expect(resolveModelDisplayLabel('toString', { locale: 'zh-CN' })).toBe('toString');
    expect(toCnWireModelId('constructor')).toBe('constructor');
    expect(fromCnWireModelId('hasOwnProperty')).toBe('hasOwnProperty');
    expect(getIdentityModelMeta('toString', 'zh-CN').label).toBe('toString');

    for (const label of Object.values(CN_MODEL_DISPLAY_BY_ID)) {
      for (const retired of CN_RETIRED_DISPLAY_TERMS) {
        expect(label.includes(retired)).toBe(false);
      }
    }
    expect(Object.keys(CN_MODEL_DISPLAY_BY_ID).sort()).toEqual(
      Object.keys(CN_MODEL_WIRE_BY_ID).sort(),
    );
  });

  it('round-trips om-*-cn wire IDs including group suffixes and leaves domestic IDs unchanged', () => {
    expect(toCnWireModelId('gpt-image-2.6')).toBe('om-image-2.6-cn');
    expect(toCnWireModelId('gpt-image-2.6@eco')).toBe('om-image-2.6-cn@eco');
    expect(toCnWireModelId('nano-banana-2-1')).toBe('om-banana-2.1-cn');
    expect(toCnWireModelId('seedream-5-5')).toBe('seedream-5-5');

    expect(fromCnWireModelId('om-image-2.6-cn')).toBe('gpt-image-2.6');
    expect(fromCnWireModelId('OM-IMAGE-2.6-CN@eco')).toBe('gpt-image-2.6@eco');
    expect(fromCnWireModelId('om-banana-3-cn')).toBe('nano-banana-3');
    expect(fromCnWireModelId('seedream-5-5')).toBe('seedream-5-5');
    expect(isCnWireModelId('om-image-2.6-cn')).toBe(true);
    expect(isCnWireModelId('om-image-2.6-cn@eco')).toBe(true);
    expect(isCnWireModelId('gpt-image-2.6')).toBe(false);
  });

  it('detects gateway wire-alias support for full envelopes and valid wire rows only', () => {
    expect(detectCnWireAliasesSupport({ cn_wire_aliases_supported: true, data: [] })).toBe(true);
    expect(
      detectCnWireAliasesSupport([
        { model_name: 'gpt-image-2.6', wire_model_name: 'om-image-2.6-cn' },
      ]),
    ).toBe(true);
    expect(detectCnWireAliasesSupport([{ model_name: 'om-banana-3-cn' }])).toBe(true);
    expect(
      detectCnWireAliasesSupport([
        { model_name: 'gpt-image-2.6', wire_model_name: 'gpt-image-2.6' },
      ]),
    ).toBe(false);
    expect(
      detectCnWireAliasesSupport([{ model_name: 'gpt-image-2.6' }, { model_name: 'seedream-5-5' }]),
    ).toBe(false);
    expect(detectCnWireAliasesSupport(null)).toBe(false);
  });

  it('normalizes inbound om-*-cn wire IDs in pricing, capabilities, defaults, and tasks', () => {
    const pricingRows = [
      {
        model_name: 'om-image-2.6-cn',
        wire_model_name: 'om-image-2.6-cn',
        billing_quote: { kind: 'linear', unit: 'image', base_usd: 0.06 },
      },
      {
        model_name: 'om-banana-3-cn',
        billing_quote: { kind: 'linear', unit: 'image', base_usd: 0.05 },
      },
    ];
    const imagePrices = extractGatewayImageModelPrices(pricingRows, null, 1);
    expect(imagePrices['gpt-image-2.6']?.defaultUsd).toBe(0.06);
    expect(imagePrices['nano-banana-3']?.defaultUsd).toBe(0.05);

    const summary = extractGatewayPricing(pricingRows, { default: { ratio: 1 } });
    expect(summary.characterUnitPriceUsd).toBe(0.06);

    const caps = parseGatewayCapabilities({
      character: {
        view_modes: ['dual_sheet'],
        models: [{ id: 'om-image-2.6-cn', available: true }],
      },
      styling: {
        default_model: 'om-image-2.6-cn',
        models: [{ id: 'om-image-2.6-cn', available: true }],
      },
      style_extract: {
        model: 'om-image-2.6-cn',
        dimensions: ['accessory'],
      },
      upscale: {
        image: {
          default_model: 'om-banana-3-cn',
          models: [{ id: 'om-banana-3-cn', available: true }],
        },
      },
    });
    expect(caps.identityModels?.[0]).toMatchObject({
      id: 'gpt-image-2.6',
      label: 'Om Image 2.6',
    });
    expect(caps.styling?.defaultModel).toBe('gpt-image-2.6');
    expect(caps.styling?.models[0]?.id).toBe('gpt-image-2.6');
    expect(caps.styleExtract?.model).toBe('gpt-image-2.6');
    expect(caps.imageUpscale?.defaultModel).toBe('nano-banana-3');
    expect(caps.imageUpscale?.models[0]?.id).toBe('nano-banana-3');

    const task = normalizeGatewayTask({
      task_id: 'task_wire_1',
      kind: 'styling',
      status: 'succeeded',
      progress: 100,
      title: '',
      input: {
        model: 'om-image-2.6-cn',
        resolution: '1K',
      },
      artifacts: [{ key: 'image', type: 'image', content_url: 'https://media.example.com/a.png' }],
    });
    expect(task.input?.model).toBe('gpt-image-2.6');
    expect(task.params).toEqual(['真人妆造', 'Om Image 2.6', '1K']);
  });

  it('negotiates wire aliases from full unwrapped envelopes on CN and rewrites outbound payloads without mutating callers', async () => {
    const prevEdition = process.env.EXPO_PUBLIC_APP_EDITION;
    const prevFetch = globalThis.fetch;
    const recorded: { url: string; headers: Record<string, string>; body?: Record<string, unknown> }[] = [];

    const mockFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = Object.fromEntries(
        Object.entries((init?.headers ?? {}) as Record<string, string>).map(([k, v]) => [k, v]),
      );
      const body =
        typeof init?.body === 'string'
          ? (JSON.parse(init.body) as Record<string, unknown>)
          : undefined;
      recorded.push({ url, headers, body });

      if (url.endsWith('/api/pricing')) {
        return new Response(
          JSON.stringify({
            success: true,
            cn_wire_aliases_supported: true,
            data: [{ model_name: 'gpt-image-2.6' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ success: true, data: { task_id: 't1', status: 'queued' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    try {
      setCnWireAliasesEnabledForTest(false);
      process.env.EXPO_PUBLIC_APP_EDITION = 'cn';
      globalThis.fetch = mockFetch as unknown as typeof fetch;

      // Before negotiation, outbound requests stay canonical.
      const prePayload = {
        request_id: 'r0',
        model: 'gpt-image-2.6',
        subject_images: ['https://media.example.com/a.png'],
      };
      await gatewayApi.createStyling('tok', prePayload);
      expect(recorded[0]?.body?.model).toBe('gpt-image-2.6');

      // Full-envelope cn_wire_aliases_supported: true enables negotiation even when data rows are canonical.
      const pricingRows = await gatewayApi.fetchPricing('tok');
      expect(Array.isArray(pricingRows)).toBe(true);
      expect(recorded[1]?.headers['X-Omnimux-Wire-Alias']).toBe('1');
      expect(isCnWireAliasesEnabled()).toBe(true);

      const charPayload = {
        request_id: 'r1',
        model: 'gpt-image-2.6',
      };
      const stylePayload = {
        request_id: 'r2',
        model: 'gpt-image-2.6',
        subject_images: ['https://media.example.com/a.png'],
      };
      const upscalePayload = {
        request_id: 'r3',
        media_type: 'image' as const,
        model: 'nano-banana-3',
        image_url: 'https://media.example.com/a.png',
      };
      await gatewayApi.createCharacter('tok', charPayload);
      await gatewayApi.createStyling('tok', stylePayload);
      await gatewayApi.createUpscale('tok', upscalePayload);

      expect(recorded[2]?.body?.model).toBe('om-image-2.6-cn');
      expect(recorded[3]?.body?.model).toBe('om-image-2.6-cn');
      expect(recorded[4]?.body?.model).toBe('om-banana-3-cn');
      // Caller payload objects must not be mutated.
      expect(charPayload.model).toBe('gpt-image-2.6');
      expect(stylePayload.model).toBe('gpt-image-2.6');
      expect(upscalePayload.model).toBe('nano-banana-3');

      // Global edition resets negotiation and does not send X-Omnimux-Wire-Alias.
      process.env.EXPO_PUBLIC_APP_EDITION = 'global';
      await gatewayApi.fetchPricing('tok');
      expect(recorded[5]?.headers['X-Omnimux-Wire-Alias']).toBeUndefined();
      expect(isCnWireAliasesEnabled()).toBe(false);
    } finally {
      setCnWireAliasesEnabledForTest(false);
      globalThis.fetch = prevFetch;
      if (prevEdition === undefined) {
        delete process.env.EXPO_PUBLIC_APP_EDITION;
      } else {
        process.env.EXPO_PUBLIC_APP_EDITION = prevEdition;
      }
    }
  });
});
