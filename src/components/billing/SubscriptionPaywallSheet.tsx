import {
  Gem,
  ImageUp,
  Rotate3d,
  Sparkles,
  Users,
  Zap,
} from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SegmentedTrack } from '@/components/ui/SegmentedTrack';
import { SpringPressable } from '@/components/ui/SpringPressable';
import {
  buildSubscriptionBenefitGrid,
  formatBillingRenewalDisclosure,
  formatCnyFromCents,
  formatPlanCardFooterLabel,
  formatPlanCardSubLabel,
  type AppBillingProduct,
  type PlanBenefitIconKey,
} from '@/domain/influencer/app-billing';
import { COLORS, RADII, SPACING, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';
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

function renderBenefitIcon(id: PlanBenefitIconKey, color: string) {
  switch (id) {
    case 'credits':
      return <Gem size={19} color={color} strokeWidth={1.8} />;
    case 'styling':
      return <Sparkles size={19} color={color} strokeWidth={1.8} />;
    case 'upscale':
      return <ImageUp size={19} color={color} strokeWidth={1.8} />;
    case 'identities':
      return <Users size={19} color={color} strokeWidth={1.8} />;
    case 'multiview':
      return <Rotate3d size={19} color={color} strokeWidth={1.8} />;
    case 'priority':
      return <Zap size={19} color={color} strokeWidth={1.8} />;
  }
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
  const benefitItems =
    tab === 'subscription' && activeProduct
      ? buildSubscriptionBenefitGrid(activeProduct)
      : [];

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

      {benefitItems.length > 0 ? (
        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.headerHairline} />
            <Text style={styles.sectionHeaderTitle}>专享权益</Text>
            <View style={styles.headerHairline} />
          </View>
          <View style={styles.benefitPanel}>
            <View style={styles.benefitGrid}>
              {benefitItems.map((item) => {
                const iconColor = item.included
                  ? item.highlighted
                    ? accent.primary
                    : COLORS.textPrimary
                  : COLORS.textMuted;
                const titleColor = item.included ? COLORS.textPrimary : COLORS.textMuted;
                const valueColor = item.highlighted
                  ? accent.light
                  : item.included
                    ? COLORS.textSecondary
                    : COLORS.textMuted;

                return (
                  <View key={item.id} style={styles.benefitCell}>
                    <View style={styles.benefitIconSlot}>
                      {renderBenefitIcon(item.id, iconColor)}
                    </View>
                    <Text style={[styles.benefitTitle, { color: titleColor }]} numberOfLines={1}>
                      {item.title}
                    </Text>
                    <Text style={[styles.benefitValue, { color: valueColor }]} numberOfLines={1}>
                      {item.value}
                    </Text>
                  </View>
                );
              })}
            </View>
          </View>
        </View>
      ) : null}

      <View style={styles.sectionBlock}>
        <View style={styles.sectionHeaderRow}>
          <View style={styles.headerHairline} />
          <Text style={styles.sectionHeaderTitle}>
            {tab === 'subscription' ? '选择套餐' : '选择加油包'}
          </Text>
          <View style={styles.headerHairline} />
        </View>

        {items.length === 0 && emptyContent ? emptyContent : null}

        {items.length > 0 ? (
          <View style={styles.planGrid}>
            {items.map((product) => {
              const selected = product.sku_code === (activeProduct?.sku_code ?? '');
              const isIntroWeekly =
                product.product_type === 'subscription' &&
                product.intro_price_cents > 0 &&
                product.intro_period === 'P1W';
              const rawPrice = isIntroWeekly
                ? formatCnyFromCents(product.intro_price_cents)
                : formatCnyFromCents(product.price_cents);
              const numericPrice = rawPrice.replace(/^¥/, '');
              const cardTitle =
                product.product_type === 'addon_pack'
                  ? `${product.grant_credits} 星钻`
                  : product.title;
              const subLabel = formatPlanCardSubLabel(product);
              const footerLabel = formatPlanCardFooterLabel(product);

              return (
                <SpringPressable
                  key={product.sku_code}
                  accessibilityRole="radio"
                  accessibilityLabel={`${cardTitle} ${rawPrice} ${subLabel}${footerLabel ? ` ${footerLabel}` : ''}`}
                  accessibilityState={{ checked: selected, disabled: Boolean(busy) }}
                  disabled={busy}
                  haptic
                  pressScale={0.97}
                  onPress={() => onSelectSku(product.sku_code)}
                  containerStyle={styles.planCell}
                  style={[
                    styles.planCard,
                    selected && {
                      backgroundColor: accent.container,
                      borderColor: accent.border,
                    },
                  ]}
                >
                  <View style={styles.planBody}>
                    <Text
                      style={[
                        styles.planTitle,
                        selected && { color: accent.onContainer },
                      ]}
                      numberOfLines={1}
                    >
                      {cardTitle}
                    </Text>

                    <View style={styles.planPriceRow}>
                      <Text
                        style={[
                          styles.planCurrency,
                          selected && { color: accent.onContainer },
                        ]}
                      >
                        ¥
                      </Text>
                      <Text
                        style={[
                          styles.planPriceNum,
                          selected && { color: accent.onContainer },
                        ]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.78}
                      >
                        {numericPrice}
                      </Text>
                    </View>

                    <Text
                      style={[
                        styles.planSubLabel,
                        selected ? styles.planSubLabelActive : styles.planSubLabelIdle,
                      ]}
                      numberOfLines={1}
                    >
                      {subLabel}
                    </Text>
                  </View>

                  {footerLabel ? (
                    <View
                      style={[
                        styles.planFooterStrip,
                        {
                          backgroundColor: selected ? accent.primary : COLORS.surfaceControl,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.planFooterText,
                          { color: selected ? accent.onPrimary : COLORS.textSecondary },
                        ]}
                        numberOfLines={1}
                      >
                        {footerLabel}
                      </Text>
                    </View>
                  ) : null}
                </SpringPressable>
              );
            })}
          </View>
        ) : null}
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
    gap: 12,
  },
  sectionBlock: {
    gap: SPACING.sm,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 4,
  },
  headerHairline: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: COLORS.borderLight,
  },
  sectionHeaderTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  benefitPanel: {
    ...SQUIRCLE,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    paddingVertical: 11,
    paddingHorizontal: 10,
  },
  benefitGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 10,
  },
  benefitCell: {
    width: '33.33%',
    alignItems: 'center',
    paddingHorizontal: 4,
    gap: 4,
  },
  benefitIconSlot: {
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  benefitTitle: {
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  benefitValue: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 16,
    fontVariant: ['tabular-nums'],
  },
  planGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  planCell: {
    flex: 1,
    minWidth: 100,
  },
  planCard: {
    ...SQUIRCLE,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1.5,
    borderColor: COLORS.borderLight,
    overflow: 'hidden',
    justifyContent: 'space-between',
    minHeight: 118,
  },
  planBody: {
    paddingTop: 12,
    paddingBottom: 10,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 5,
  },
  planTitle: {
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
    color: COLORS.textPrimary,
  },
  planPriceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    gap: 1,
    maxWidth: '100%',
  },
  planCurrency: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  planPriceNum: {
    fontSize: 24,
    fontWeight: '700',
    lineHeight: 28,
    letterSpacing: -0.4,
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  planSubLabel: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 16,
    fontVariant: ['tabular-nums'],
  },
  planSubLabelActive: {
    color: COLORS.textSecondary,
  },
  planSubLabelIdle: {
    color: COLORS.textMuted,
  },
  planFooterStrip: {
    paddingVertical: 6,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  planFooterText: {
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 16,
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
