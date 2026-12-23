import {
  Gem,
  ImageUp,
  Rotate3d,
  Sparkles,
  Users,
  Zap,
} from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SegmentedTrack } from '@/components/ui/SegmentedTrack';
import { SpringPressable } from '@/components/ui/SpringPressable';
import {
  buildSubscriptionBenefitGrid,
  formatBillingRenewalDisclosure,
  formatPlanCardFooterLabel,
  formatPlanCardSubLabel,
  isNonRenewingSubscription,
  partitionSubscriptionCatalog,
  resolveProductPrimaryDisplayPrice,
  splitDisplayPrice,
  type AppBillingMe,
  type AppBillingProduct,
  type PlanBenefitIconKey,
  type StorePriceMap,
} from '@/domain/influencer/app-billing';
import { COLORS, RADII, SPACING, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

export type BillingTab = 'subscription' | 'addon_pack';

interface SubscriptionPaywallSheetProps {
  tab: BillingTab;
  onTabChange: (tab: BillingTab) => void;
  subscriptions: AppBillingProduct[];
  addonPacks: AppBillingProduct[];
  billingMe?: AppBillingMe | null;
  storePrices?: StorePriceMap | null;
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

function getTierCardTitle(product: AppBillingProduct): string {
  if (product.billing_period === 'yearly') return '连续包年';
  if (product.billing_period === 'monthly') return '连续包月';
  if (product.billing_period === 'quarterly') return '连续包季';
  return product.title;
}

export function SubscriptionPaywallSheet(props: SubscriptionPaywallSheetProps) {
  const accent = useThemeAccent();
  const {
    tab,
    onTabChange,
    subscriptions,
    addonPacks,
    billingMe,
    storePrices,
    selectedSku,
    onSelectSku,
    onRestorePurchases,
    onOpenTerms,
    onOpenPrivacy,
    emptyContent,
    busy,
  } = props;

  const partitioned = partitionSubscriptionCatalog(subscriptions, billingMe);
  const { starterPass, tiers, legacyPlans } = partitioned;
  const hasTieredCatalog = tiers.length > 0;

  const selectedSub = subscriptions.find((p) => p.sku_code === selectedSku) ?? null;
  const [preferredTierId, setPreferredTierId] = useState<'weekly' | 'daily'>('weekly');
  const [preferredPeriod, setPreferredPeriod] = useState<'monthly' | 'yearly'>('monthly');

  const activeTierId: 'weekly' | 'daily' =
    selectedSub?.benefits.tier_code === 'daily'
      ? 'daily'
      : selectedSub?.benefits.tier_code === 'weekly'
        ? 'weekly'
        : tiers.some((t) => t.id === preferredTierId)
          ? preferredTierId
          : tiers[0]?.id ?? 'weekly';

  const activeTier = tiers.find((t) => t.id === activeTierId) ?? tiers[0] ?? null;
  const visibleSubscriptionItems = hasTieredCatalog ? (activeTier?.plans ?? []) : legacyPlans;
  const items = tab === 'subscription' ? visibleSubscriptionItems : addonPacks;

  const activeProduct: AppBillingProduct | null =
    tab === 'subscription'
      ? (starterPass && starterPass.sku_code === selectedSku
          ? starterPass
          : visibleSubscriptionItems.find((p) => p.sku_code === selectedSku) ??
            starterPass ??
            visibleSubscriptionItems[0] ??
            null)
      : addonPacks.find((p) => p.sku_code === selectedSku) ?? addonPacks[0] ?? null;

  const monthlyPeer =
    activeTier?.plans.find((p) => p.billing_period === 'monthly') ?? null;

  const benefitItems =
    tab === 'subscription' && activeProduct
      ? buildSubscriptionBenefitGrid(activeProduct)
      : [];

  const handleSelectTier = (tierId: 'weekly' | 'daily') => {
    setPreferredTierId(tierId);
    const tier = tiers.find((t) => t.id === tierId);
    if (!tier || tier.plans.length === 0) return;
    const desiredPeriod =
      selectedSub?.billing_period === 'yearly' || selectedSub?.billing_period === 'monthly'
        ? selectedSub.billing_period
        : preferredPeriod;
    const match =
      tier.plans.find((p) => p.billing_period === desiredPeriod) ?? tier.plans[0];
    if (match) {
      onSelectSku(match.sku_code);
    }
  };

  const handleSelectPlan = (product: AppBillingProduct) => {
    if (product.billing_period === 'monthly' || product.billing_period === 'yearly') {
      setPreferredPeriod(product.billing_period);
    }
    if (product.benefits.tier_code === 'weekly' || product.benefits.tier_code === 'daily') {
      setPreferredTierId(product.benefits.tier_code);
    }
    onSelectSku(product.sku_code);
  };

  const renderPlanCards = (
    cards: AppBillingProduct[],
    compactTitle: boolean,
    peerForYearly?: AppBillingProduct | null,
  ) => (
    <View style={styles.planGrid}>
      {cards.map((product) => {
        const selected = product.sku_code === (activeProduct?.sku_code ?? '');
        const primaryPrice = resolveProductPrimaryDisplayPrice(product, storePrices);
        const priceParts = splitDisplayPrice(primaryPrice.displayPrice);
        const cardTitle =
          product.product_type === 'addon_pack'
            ? `${product.grant_credits} 星钻`
            : compactTitle
              ? getTierCardTitle(product)
              : product.title;
        const subLabel = formatPlanCardSubLabel(product, storePrices);
        const footerLabel = formatPlanCardFooterLabel(
          product,
          product.billing_period === 'yearly' ? peerForYearly : null,
          storePrices,
        );

        return (
          <SpringPressable
            key={product.sku_code}
            accessibilityRole="radio"
            accessibilityLabel={`${cardTitle} ${primaryPrice.displayPrice} ${subLabel}${footerLabel ? ` ${footerLabel}` : ''}`}
            accessibilityState={{ checked: selected, disabled: Boolean(busy) }}
            disabled={busy}
            haptic
            pressScale={0.97}
            onPress={() => handleSelectPlan(product)}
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
                style={[styles.planTitle, selected && { color: accent.onContainer }]}
                numberOfLines={1}
              >
                {cardTitle}
              </Text>

              <View style={styles.planPriceRow}>
                {priceParts.prefix ? (
                  <Text
                    style={[styles.planCurrency, selected && { color: accent.onContainer }]}
                    numberOfLines={1}
                  >
                    {priceParts.prefix}
                  </Text>
                ) : null}
                <Text
                  style={[styles.planPriceNum, selected && { color: accent.onContainer }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.72}
                >
                  {priceParts.amount}
                </Text>
                {priceParts.suffix ? (
                  <Text
                    style={[styles.planCurrency, selected && { color: accent.onContainer }]}
                    numberOfLines={1}
                  >
                    {priceParts.suffix}
                  </Text>
                ) : null}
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
  );

  const hasAnySubscriptionItem = Boolean(starterPass) || items.length > 0;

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

        {tab === 'subscription' ? (
          <>
            {!hasAnySubscriptionItem && emptyContent ? emptyContent : null}

            {starterPass ? (() => {
              const selected = starterPass.sku_code === (activeProduct?.sku_code ?? '');
              const days = starterPass.benefits.duration_days || 7;
              const primaryPrice = resolveProductPrimaryDisplayPrice(starterPass, storePrices);
              const priceParts = splitDisplayPrice(primaryPrice.displayPrice);
              const metaText = `${days} 天 ${starterPass.grant_credits} 星钻  ${isNonRenewingSubscription(starterPass) ? '不自动续费' : '限时体验'}`;

              return (
                <SpringPressable
                  key={starterPass.sku_code}
                  accessibilityRole="radio"
                  accessibilityLabel={`${starterPass.title} ${primaryPrice.displayPrice} ${metaText} 限购 1 次`}
                  accessibilityState={{ checked: selected, disabled: Boolean(busy) }}
                  disabled={busy}
                  haptic
                  pressScale={0.98}
                  onPress={() => handleSelectPlan(starterPass)}
                  style={[
                    styles.starterPassCard,
                    selected && {
                      backgroundColor: accent.container,
                      borderColor: accent.border,
                    },
                  ]}
                >
                  <View style={styles.starterLeft}>
                    <Text
                      style={[
                        styles.starterTitle,
                        selected && { color: accent.onContainer },
                      ]}
                      numberOfLines={1}
                    >
                      {starterPass.title}
                    </Text>
                    <Text
                      style={[
                        styles.starterMeta,
                        selected ? styles.planSubLabelActive : styles.planSubLabelIdle,
                      ]}
                      numberOfLines={1}
                    >
                      {metaText}
                    </Text>
                  </View>
                  <View style={styles.starterRight}>
                    <View style={styles.starterPriceRow}>
                      {priceParts.prefix ? (
                        <Text
                          style={[
                            styles.planCurrency,
                            selected && { color: accent.onContainer },
                          ]}
                          numberOfLines={1}
                        >
                          {priceParts.prefix}
                        </Text>
                      ) : null}
                      <Text
                        style={[
                          styles.starterPriceNum,
                          selected && { color: accent.onContainer },
                        ]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.72}
                      >
                        {priceParts.amount}
                      </Text>
                      {priceParts.suffix ? (
                        <Text
                          style={[
                            styles.planCurrency,
                            selected && { color: accent.onContainer },
                          ]}
                          numberOfLines={1}
                        >
                          {priceParts.suffix}
                        </Text>
                      ) : null}
                    </View>
                    <Text
                      style={[
                        styles.starterLimitText,
                        selected && styles.planSubLabelActive,
                      ]}
                    >
                      限购 1 次
                    </Text>
                  </View>
                </SpringPressable>
              );
            })() : null}

            {tiers.length >= 2 ? (
              <View style={styles.cadenceRow} accessibilityRole="tablist">
                {tiers.map((tier) => {
                  const isActiveTier = tier.id === activeTierId;
                  return (
                    <SpringPressable
                      key={tier.id}
                      accessibilityRole="tab"
                      accessibilityLabel={`${tier.label} ${tier.cadence}`}
                      accessibilityState={{ selected: isActiveTier, disabled: Boolean(busy) }}
                      disabled={busy}
                      haptic
                      pressScale={0.98}
                      onPress={() => handleSelectTier(tier.id)}
                      containerStyle={styles.cadenceCell}
                      style={[
                        styles.cadencePill,
                        isActiveTier && styles.cadencePillActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.cadenceLabel,
                          isActiveTier && styles.cadenceLabelActive,
                        ]}
                        numberOfLines={1}
                      >
                        {tier.label}
                      </Text>
                      <Text
                        style={[
                          styles.cadenceSub,
                          isActiveTier && styles.cadenceSubActive,
                        ]}
                        numberOfLines={1}
                      >
                        {tier.cadence}
                      </Text>
                    </SpringPressable>
                  );
                })}
              </View>
            ) : null}

            {items.length > 0
              ? renderPlanCards(items, hasTieredCatalog, monthlyPeer)
              : null}
          </>
        ) : (
          <>
            {items.length === 0 && emptyContent ? emptyContent : null}
            {items.length > 0 ? renderPlanCards(items, false) : null}
          </>
        )}
      </View>

      {activeProduct ? (
        <Text style={styles.disclosure}>
          {formatBillingRenewalDisclosure(activeProduct, storePrices)}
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
    gap: 10,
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
    paddingVertical: 9,
    paddingHorizontal: 10,
  },
  benefitGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 8,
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
  starterPassCard: {
    ...SQUIRCLE,
    minHeight: 56,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1.5,
    borderColor: COLORS.borderLight,
    paddingVertical: 8,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  starterLeft: {
    flex: 1,
    gap: 2,
  },
  starterTitle: {
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 20,
    color: COLORS.textPrimary,
  },
  starterMeta: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 16,
    fontVariant: ['tabular-nums'],
  },
  starterRight: {
    alignItems: 'flex-end',
    flexShrink: 1,
    gap: 1,
  },
  starterPriceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'flex-end',
    flexShrink: 1,
    gap: 1,
  },
  starterPriceNum: {
    fontSize: 22,
    fontWeight: '700',
    lineHeight: 25,
    letterSpacing: -0.4,
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  starterLimitText: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 16,
    color: COLORS.textMuted,
  },
  cadenceRow: {
    flexDirection: 'row',
    gap: 8,
  },
  cadenceCell: {
    flex: 1,
  },
  cadencePill: {
    ...SQUIRCLE,
    minHeight: TOUCH_TARGET_MIN,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: 'transparent',
    paddingVertical: 5,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
  cadencePillActive: {
    backgroundColor: COLORS.surfaceElevated,
    borderColor: COLORS.borderStrong,
  },
  cadenceLabel: {
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 18,
    color: COLORS.textSecondary,
  },
  cadenceLabelActive: {
    color: COLORS.textPrimary,
  },
  cadenceSub: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 16,
    color: COLORS.textMuted,
  },
  cadenceSubActive: {
    color: COLORS.textSecondary,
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
    minHeight: 106,
  },
  planBody: {
    paddingTop: 9,
    paddingBottom: 7,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 4,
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
    flexShrink: 1,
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
