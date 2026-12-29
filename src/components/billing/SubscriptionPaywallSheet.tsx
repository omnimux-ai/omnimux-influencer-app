import {
  Gem,
  ImageUp,
  Rotate3d,
  Sparkles,
  Users,
  Zap,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, type ComponentRef, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SegmentedTrack } from '@/components/ui/SegmentedTrack';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { useAccessibilityPrefs } from '@/components/ui/useAccessibilityPrefs';
import { getDefaultCurrency } from '@/config/env';
import {
  buildSubscriptionBenefitGrid,
  buildSubscriptionPlanCards,
  estimateFastRemakeVideosFromCredits,
  findMonthlyPeerPlan,
  formatBillingRenewalDisclosure,
  formatPlanCardFooterLabel,
  formatPlanCardSubLabel,
  formatPlanCardTitle,
  isNonRenewingSubscription,
  partitionSubscriptionCatalog,
  resolveConsistentStorePrices,
  resolveProductPrimaryDisplayPrice,
  shouldUseTierSplitBillingTabs,
  splitDisplayPrice,
  type AppBillingMe,
  type AppBillingProduct,
  type PlanBenefitIconKey,
  type StorePriceMap,
} from '@/domain/influencer/app-billing';
import { useLocale, useT } from '@/i18n';
import { COLORS, RADII, SPACING, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

export type BillingTab = 'subscription' | 'creator' | 'studio' | 'addon_pack';

const PLAN_RAIL_CARD_WIDTH = 136;
const PLAN_CARD_GAP = 10;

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

export function SubscriptionPaywallSheet(props: SubscriptionPaywallSheetProps) {
  const accent = useThemeAccent();
  const t = useT();
  const locale = useLocale();
  const fallbackCurrency = getDefaultCurrency();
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

  const railRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const railWidthRef = useRef(0);
  const hasScrolledInitialRef = useRef(false);
  const { reduceMotion } = useAccessibilityPrefs();
  const reduceMotionRef = useRef(reduceMotion);

  useEffect(() => {
    reduceMotionRef.current = reduceMotion;
  }, [reduceMotion]);

  const partitioned = useMemo(
    () => partitionSubscriptionCatalog(subscriptions, billingMe),
    [billingMe, subscriptions],
  );
  const tierSplitMode = useMemo(
    () => shouldUseTierSplitBillingTabs(subscriptions, billingMe),
    [billingMe, subscriptions],
  );
  const subscriptionCards = useMemo(
    () => buildSubscriptionPlanCards(subscriptions, billingMe),
    [subscriptions, billingMe],
  );
  const isTierScopedTab = tab === 'creator' || tab === 'studio';
  const items =
    tab === 'addon_pack'
      ? addonPacks
      : tab === 'creator'
        ? partitioned.tiers.find((tier) => tier.id === 'weekly')?.plans ?? []
        : tab === 'studio'
          ? partitioned.tiers.find((tier) => tier.id === 'daily')?.plans ?? []
          : subscriptionCards;
  const priceResolution = useMemo(
    () =>
      resolveConsistentStorePrices(
        [...subscriptions, ...addonPacks],
        storePrices,
        fallbackCurrency,
      ),
    [addonPacks, fallbackCurrency, storePrices, subscriptions],
  );
  const activeProduct: AppBillingProduct | null =
    items.find((p) => p.sku_code === selectedSku) ?? items[0] ?? null;
  const activeProductUnavailable = Boolean(
    activeProduct && priceResolution.unpricedProductSkus.has(activeProduct.sku_code),
  );
  const activeIndex = activeProduct
    ? items.findIndex((p) => p.sku_code === activeProduct.sku_code)
    : -1;

  const benefitItems =
    tab !== 'addon_pack' && activeProduct
      ? buildSubscriptionBenefitGrid(activeProduct, locale)
      : [];
  const activeVideoEstimate =
    tab !== 'addon_pack' && activeProduct
      ? estimateFastRemakeVideosFromCredits(activeProduct.grant_credits)
      : 0;
  const activeVideoEstimateLabel =
    activeProduct && activeVideoEstimate > 0
      ? isNonRenewingSubscription(activeProduct)
        ? t('billing.videoEstimateOnce', {
            count: activeVideoEstimate,
            days: activeProduct.benefits.duration_days || 7,
          })
        : activeProduct.billing_period === 'weekly'
          ? t('billing.videoEstimateWeekly', { count: activeVideoEstimate })
          : t('billing.videoEstimateMonthly', { count: activeVideoEstimate })
      : '';

  const scrollCardIntoView = useCallback((index: number, count: number, animated: boolean) => {
    if (index < 0 || count <= 3 || railWidthRef.current <= 0) {
      return;
    }
    const cardCenter =
      SPACING.lg + index * (PLAN_RAIL_CARD_WIDTH + PLAN_CARD_GAP) + PLAN_RAIL_CARD_WIDTH / 2;
    const totalWidth =
      SPACING.lg * 2 + count * PLAN_RAIL_CARD_WIDTH + (count - 1) * PLAN_CARD_GAP;
    const maxX = Math.max(0, totalWidth - railWidthRef.current);
    const targetX = Math.max(0, Math.min(maxX, cardCenter - railWidthRef.current / 2));
    railRef.current?.scrollTo({ x: targetX, animated: animated && !reduceMotionRef.current });
  }, []);

  useEffect(() => {
    hasScrolledInitialRef.current = false;
  }, [tab]);

  useEffect(() => {
    if (hasScrolledInitialRef.current && activeIndex >= 0 && items.length > 3) {
      scrollCardIntoView(activeIndex, items.length, true);
    }
  }, [activeIndex, items.length, scrollCardIntoView]);

  const handleSelectPlan = (product: AppBillingProduct) => {
    onSelectSku(product.sku_code);
  };

  const handleRailLayout = useCallback(
    (event: { nativeEvent: { layout: { width: number } } }) => {
      railWidthRef.current = event.nativeEvent.layout.width;
      if (!hasScrolledInitialRef.current && activeIndex >= 0) {
        hasScrolledInitialRef.current = true;
        scrollCardIntoView(activeIndex, items.length, false);
      }
    },
    [activeIndex, items.length, scrollCardIntoView],
  );

  const renderPlanCard = (product: AppBillingProduct, isRail: boolean) => {
    const selected = product.sku_code === (activeProduct?.sku_code ?? '');
    const isUnavailable = priceResolution.unpricedProductSkus.has(product.sku_code);
    const primaryPrice = isUnavailable
      ? null
      : resolveProductPrimaryDisplayPrice(product, storePrices, fallbackCurrency);
    const displayPriceText = primaryPrice ? primaryPrice.displayPrice : '--';
    const priceParts = primaryPrice
      ? splitDisplayPrice(primaryPrice.displayPrice)
      : { raw: '--', prefix: '', amount: '--', suffix: '' };
    const cardTitle = formatPlanCardTitle(product, locale, isTierScopedTab);
    const monthlyPeer =
      tab !== 'addon_pack' ? findMonthlyPeerPlan(product, subscriptions) : null;
    const subLabel = formatPlanCardSubLabel(product, storePrices, locale, fallbackCurrency);
    const footerLabel = isUnavailable
      ? t('billing.priceUnavailableShort')
      : formatPlanCardFooterLabel(
          product,
          monthlyPeer,
          storePrices,
          locale,
          fallbackCurrency,
        );

    return (
      <SpringPressable
        key={product.sku_code}
        accessibilityRole="radio"
        accessibilityLabel={`${cardTitle} ${displayPriceText} ${subLabel}${footerLabel ? ` ${footerLabel}` : ''}`}
        accessibilityState={{ checked: selected, disabled: Boolean(busy) }}
        disabled={busy}
        haptic
        pressScale={0.97}
        onPress={() => handleSelectPlan(product)}
        containerStyle={isRail ? styles.planRailCell : styles.planCell}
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
              adjustsFontSizeToFit
              minimumFontScale={0.78}
            >
              {footerLabel}
            </Text>
          </View>
        ) : null}
      </SpringPressable>
    );
  };

  return (
    <View style={styles.root}>
      <SegmentedTrack<BillingTab>
        value={tab}
        onChange={onTabChange}
        options={
          tierSplitMode
            ? [
                { value: 'creator', label: t('billing.tabCreator') },
                { value: 'studio', label: t('billing.tabStudio') },
                { value: 'addon_pack', label: t('billing.tabAddon') },
              ]
            : [
                { value: 'subscription', label: t('billing.tabSubscription') },
                { value: 'addon_pack', label: t('billing.tabAddon') },
              ]
        }
      />

      {benefitItems.length > 0 ? (
        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.headerHairline} />
            <Text style={styles.sectionHeaderTitle}>{t('billing.benefitsTitle')}</Text>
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
            {activeVideoEstimateLabel ? (
              <View style={styles.videoEstimateRow}>
                <Text style={styles.videoEstimateText} numberOfLines={1}>
                  {activeVideoEstimateLabel}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
      ) : null}

      <View style={styles.sectionBlock}>
        <View style={styles.sectionHeaderRow}>
          <View style={styles.headerHairline} />
          <Text style={styles.sectionHeaderTitle}>
            {tab !== 'addon_pack' ? t('billing.selectPlan') : t('billing.selectAddon')}
          </Text>
          <View style={styles.headerHairline} />
        </View>

        {items.length === 0 && emptyContent ? emptyContent : null}
        {items.length > 3 ? (
          <ScrollView
            key={tab}
            ref={railRef}
            accessibilityRole="radiogroup"
            horizontal
            showsHorizontalScrollIndicator={false}
            decelerationRate="fast"
            onLayout={handleRailLayout}
            style={styles.planRail}
            contentContainerStyle={styles.planRailContent}
          >
            {items.map((product) => renderPlanCard(product, true))}
          </ScrollView>
        ) : items.length > 0 ? (
          <View accessibilityRole="radiogroup" style={styles.planGrid}>
            {items.map((product) => renderPlanCard(product, false))}
          </View>
        ) : null}
      </View>

      {activeProduct ? (
        <Text style={styles.disclosure}>
          {activeProductUnavailable
            ? t('billing.priceUnavailableDisclosure')
            : formatBillingRenewalDisclosure(activeProduct, storePrices, locale, fallbackCurrency)}
        </Text>
      ) : null}

      <View style={styles.legalRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('billing.restorePurchases')}
          disabled={busy}
          onPress={onRestorePurchases}
          style={({ pressed }) => [styles.legalLink, pressed && styles.pressed]}
        >
          <Text style={styles.legalLinkText}>{t('billing.restorePurchases')}</Text>
        </Pressable>
        {onOpenTerms ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('auth.terms')}
            onPress={onOpenTerms}
            style={({ pressed }) => [styles.legalLink, pressed && styles.pressed]}
          >
            <Text style={styles.legalLinkText}>{t('auth.terms')}</Text>
          </Pressable>
        ) : null}
        {onOpenPrivacy ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('auth.privacy')}
            onPress={onOpenPrivacy}
            style={({ pressed }) => [styles.legalLink, pressed && styles.pressed]}
          >
            <Text style={styles.legalLinkText}>{t('auth.privacy')}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: 8,
  },
  sectionBlock: {
    gap: 6,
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
    paddingVertical: 7,
    paddingHorizontal: 10,
  },
  benefitGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 6,
  },
  benefitCell: {
    width: '33.33%',
    alignItems: 'center',
    paddingHorizontal: 4,
    gap: 2,
  },
  benefitIconSlot: {
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 1,
  },
  benefitTitle: {
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 17,
  },
  benefitValue: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 16,
    fontVariant: ['tabular-nums'],
  },
  videoEstimateRow: {
    marginTop: 6,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.borderLight,
    alignItems: 'center',
  },
  videoEstimateText: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 16,
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  planRail: {
    marginHorizontal: -SPACING.lg,
  },
  planRailContent: {
    paddingHorizontal: SPACING.lg,
    gap: PLAN_CARD_GAP,
  },
  planRailCell: {
    width: PLAN_RAIL_CARD_WIDTH,
  },
  planGrid: {
    flexDirection: 'row',
    gap: PLAN_CARD_GAP,
  },
  planCell: {
    flex: 1,
    minWidth: 0,
  },
  planCard: {
    ...SQUIRCLE,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1.5,
    borderColor: COLORS.borderLight,
    overflow: 'hidden',
    justifyContent: 'space-between',
    minHeight: 100,
  },
  planBody: {
    paddingTop: 7,
    paddingBottom: 6,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 3,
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
    lineHeight: 16,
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
