import { Check } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SegmentedTrack } from '@/components/ui/SegmentedTrack';
import { SpringPressable } from '@/components/ui/SpringPressable';
import {
  formatBillingRenewalDisclosure,
  formatCnyFromCents,
  formatWeeklyEquivalentCny,
  type AppBillingProduct,
} from '@/domain/influencer/app-billing';
import { COLORS, RADII, SQUIRCLE, TOUCH_TARGET_MIN, TYPOGRAPHY } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

export type BillingTab = 'subscription' | 'addon_pack';

interface SubscriptionPaywallSheetProps {
  tab: BillingTab;
  onTabChange: (tab: BillingTab) => void;
  subscriptions: AppBillingProduct[];
  addonPacks: AppBillingProduct[];
  selectedSku: string;
  onSelectSku: (sku: string) => void;
  onRestorePurchases: () => void;
  onOpenTerms?: () => void;
  onOpenPrivacy?: () => void;
  emptyContent?: ReactNode;
  busy?: boolean;
}

function buildPlanPerks(product: AppBillingProduct): string[] {
  const perks: string[] = [];
  if (product.billing_period === 'weekly') {
    perks.push(`每周到账 ${product.grant_credits} 星钻`);
  } else {
    perks.push(`每月刷新 ${product.grant_credits} 星钻`);
  }
  if (product.benefits.daily_free_styling_1k > 0) {
    perks.push(`每日 ${product.benefits.daily_free_styling_1k} 次 1K 免费换装`);
  }
  if (product.benefits.unlimited_image_upscale) {
    perks.push('图片超清不限次');
  }
  if (product.benefits.quarterly_free_multiview > 0) {
    perks.push(`每季赠 ${product.benefits.quarterly_free_multiview} 次 2K 多视角`);
  }
  return perks;
}

export function SubscriptionPaywallSheet(props: SubscriptionPaywallSheetProps) {
  const accent = useThemeAccent();
  const {
    tab,
    onTabChange,
    subscriptions,
    addonPacks,
    selectedSku,
    onSelectSku,
    onRestorePurchases,
    onOpenTerms,
    onOpenPrivacy,
    emptyContent,
    busy,
  } = props;

  const items = tab === 'subscription' ? subscriptions : addonPacks;
  const activeProduct =
    items.find((p) => p.sku_code === selectedSku) ?? items[0] ?? null;

  return (
    <View style={styles.root}>
      <SegmentedTrack<BillingTab>
        value={tab}
        onChange={onTabChange}
        options={[
          { value: 'subscription', label: '会员订阅' },
          { value: 'addon_pack', label: '星钻加油' },
        ]}
      />

      <View style={styles.list}>
        {items.length === 0 && emptyContent ? emptyContent : null}
        {items.map((product) => {
          const selected = product.sku_code === (activeProduct?.sku_code ?? '');
          const isIntroWeekly =
            product.product_type === 'subscription' &&
            product.intro_price_cents > 0 &&
            product.intro_period === 'P1W';
          const primaryPrice = isIntroWeekly
            ? formatCnyFromCents(product.intro_price_cents)
            : formatCnyFromCents(product.price_cents);
          const periodSuffix =
            product.billing_period === 'weekly'
              ? isIntroWeekly
                ? '首周'
                : '/周'
              : product.billing_period === 'quarterly'
                ? '/季'
                : product.billing_period === 'yearly'
                  ? '/年'
                  : '';
          const metaText =
            product.product_type === 'addon_pack'
              ? `${product.grant_credits} 星钻 永久有效`
              : isIntroWeekly
                ? `次周起 ${formatCnyFromCents(product.price_cents)}/周`
                : formatWeeklyEquivalentCny(product);
          const perks =
            product.product_type === 'subscription' ? buildPlanPerks(product) : [];

          return (
            <SpringPressable
              key={product.sku_code}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected, disabled: Boolean(busy) }}
              disabled={busy}
              haptic
              pressScale={0.97}
              onPress={() => onSelectSku(product.sku_code)}
              style={[
                styles.card,
                selected && {
                  backgroundColor: accent.container,
                  borderColor: accent.border,
                },
              ]}
            >
              <View style={styles.cardTopRow}>
                <View style={styles.cardLeft}>
                  <Text style={styles.cardTitle}>{product.title}</Text>
                  <Text style={styles.cardMeta}>{metaText}</Text>
                </View>
                <View style={styles.priceWrap}>
                  <Text style={styles.priceValue}>{primaryPrice}</Text>
                  {periodSuffix ? (
                    <Text style={styles.priceSuffix}>{periodSuffix}</Text>
                  ) : null}
                </View>
              </View>
              {perks.length > 0 ? (
                <View style={styles.perkList}>
                  {perks.map((perk) => (
                    <View key={perk} style={styles.perkRow}>
                      <Check size={14} color={selected ? accent.primary : COLORS.textMuted} />
                      <Text style={styles.perkText}>{perk}</Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </SpringPressable>
          );
        })}
      </View>

      {activeProduct ? (
        <Text style={styles.disclosure}>
          {formatBillingRenewalDisclosure(activeProduct)}
        </Text>
      ) : null}

      <View style={styles.legalRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="恢复购买"
          disabled={busy}
          onPress={onRestorePurchases}
          style={({ pressed }) => [styles.legalLink, pressed && styles.pressed]}
        >
          <Text style={styles.legalLinkText}>恢复购买</Text>
        </Pressable>
        {onOpenTerms ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="服务条款"
            onPress={onOpenTerms}
            style={({ pressed }) => [styles.legalLink, pressed && styles.pressed]}
          >
            <Text style={styles.legalLinkText}>服务条款</Text>
          </Pressable>
        ) : null}
        {onOpenPrivacy ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="隐私政策"
            onPress={onOpenPrivacy}
            style={({ pressed }) => [styles.legalLink, pressed && styles.pressed]}
          >
            <Text style={styles.legalLinkText}>隐私政策</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: 14,
  },
  list: {
    gap: 10,
  },
  card: {
    ...SQUIRCLE,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: 'transparent',
    gap: 8,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  cardLeft: {
    flex: 1,
    gap: 4,
  },
  cardTitle: {
    ...TYPOGRAPHY.cardTitle,
    color: COLORS.textPrimary,
  },
  cardMeta: {
    fontSize: 13,
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  priceWrap: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
  },
  priceValue: {
    fontSize: 22,
    fontWeight: '600',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  priceSuffix: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  perkList: {
    gap: 5,
  },
  perkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  perkText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  disclosure: {
    fontSize: 12,
    lineHeight: 18,
    color: COLORS.textMuted,
    fontVariant: ['tabular-nums'],
  },
  legalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  legalLink: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  legalLinkText: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
