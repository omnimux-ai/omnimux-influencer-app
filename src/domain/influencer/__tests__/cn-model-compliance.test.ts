import { describe, expect, it } from 'bun:test';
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

    expect(getIdentityModelMeta('gpt-image-2.6', 'en').label).toBe('Studio Image 2.6');
    expect(getIdentityModelMeta('nano-banana-3', 'en').label).toBe('Nano Banana 3');

    expect(resolveModelDisplayLabel('om-image-2.6-cn', { locale: 'zh-CN' })).toBe('Om Image 2.6');
    expect(resolveModelDisplayLabel('om-banana-3-cn', { locale: 'en', globalLabel: 'Nano Banana 3' })).toBe(
      'Nano Banana 3',
    );
    expect(resolveModelDisplayLabel('mj-v8-2', { locale: 'zh-CN' })).toBe('Om Journey V8.2');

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

  it('detects gateway wire-alias support for full envelopes and unwrapped data arrays', () => {
    expect(detectCnWireAliasesSupport({ cn_wire_aliases_supported: true, data: [] })).toBe(true);
    expect(
      detectCnWireAliasesSupport([
        { model_name: 'gpt-image-2.6', wire_model_name: 'om-image-2.6-cn' },
      ]),
    ).toBe(true);
    expect(detectCnWireAliasesSupport([{ model_name: 'om-banana-3-cn' }])).toBe(true);
    expect(
      detectCnWireAliasesSupport([{ model_name: 'gpt-image-2.6' }, { model_name: 'seedream-5-5' }]),
    ).toBe(false);
    expect(detectCnWireAliasesSupport(null)).toBe(false);
  });

  it('normalizes inbound om-*-cn wire IDs in pricing, capabilities, and tasks', () => {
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
});
