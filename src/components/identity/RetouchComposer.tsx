import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { ArrowUp, Gem, ImagePlus, SlidersHorizontal, X } from 'lucide-react-native';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { AmbientMediaImage } from '@/components/ui/AmbientMediaImage';
import { GlassSurface } from '@/components/ui/GlassSurface';
import { SpringPressable } from '@/components/ui/SpringPressable';
import {
  isRetouchPromptSuggestionActive,
  type RetouchChipsLayoutMode,
  type RetouchPromptSuggestion,
  type StylingCustomUploadItem,
} from '@/domain/influencer/styling';
import { getRetouchSuggestionLabelLocalized } from '@/domain/influencer/styling-labels-en';
import { useLocale, useT } from '@/i18n';
import { COLORS, RADII, SQUIRCLE, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

export interface RetouchComposerProps {
  prompt: string;
  onChangePrompt: (next: string) => void;
  onSubmitPrompt?: (latestPrompt: string) => void;
  references: readonly StylingCustomUploadItem[];
  referenceSupported: boolean;
  maxReferences: number;
  maxRetouchReferences: number;
  maxTotalImages: number;
  supportsMultipleReferences: boolean;
  pickingReferences?: boolean;
  onPickReferences: () => void;
  onRemoveReference: (index: number) => void;
  suggestions: readonly RetouchPromptSuggestion[];
  chipsLayout: RetouchChipsLayoutMode;
  onSelectSuggestion: (suggestionId: string) => void;
  specResolution: string;
  specAspectRatio: string;
  quotedCreditsLabel: string;
  onOpenSpecSheet: () => void;
  canSubmit: boolean;
  submitting: boolean;
  onSubmit: () => void;
}

export function RetouchComposer(props: RetouchComposerProps) {
  const accent = useThemeAccent();
  const t = useT();
  const locale = useLocale();
  const refRowScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const prevRefCountRef = useRef(props.references.length);
  const [draftPrompt, setDraftPrompt] = useState(props.prompt);
  const [prevPropPrompt, setPrevPropPrompt] = useState(props.prompt);
  if (prevPropPrompt !== props.prompt) {
    setPrevPropPrompt(props.prompt);
    setDraftPrompt(props.prompt);
  }
  const hasPromptText = draftPrompt.trim().length > 0;
  const overflowCount = Math.max(0, props.references.length - props.maxReferences);
  const canAddMore = props.references.length < props.maxReferences;
  const effectiveCanSubmit =
    !props.submitting &&
    overflowCount === 0 &&
    (hasPromptText || props.references.length > 0);
  const sendActive = effectiveCanSubmit;

  useEffect(() => {
    if (props.references.length > prevRefCountRef.current) {
      requestAnimationFrame(() => {
        refRowScrollRef.current?.scrollToEnd({ animated: true });
      });
    }
    prevRefCountRef.current = props.references.length;
  }, [props.references.length]);
  const showCapHint =
    props.referenceSupported &&
    props.references.length > 0 &&
    overflowCount === 0 &&
    !canAddMore;
  const isLegacyMultiRefError = !props.supportsMultipleReferences && props.references.length > 1;
  const isRetouchOwnCapError =
    props.supportsMultipleReferences && props.references.length > props.maxRetouchReferences;
  const retouchOwnOverflowCount = Math.max(0, props.references.length - props.maxRetouchReferences);

  const renderSuggestionChip = (item: RetouchPromptSuggestion) => {
    const active = isRetouchPromptSuggestionActive(draftPrompt, item.id);
    return (
      <Pressable
        key={item.id}
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        hitSlop={{ top: 3, bottom: 3, left: 0, right: 0 }}
        onPress={() => {
          void Haptics.selectionAsync().catch(() => undefined);
          props.onChangePrompt(draftPrompt);
          props.onSelectSuggestion(item.id);
        }}
        style={({ pressed }) => [
          styles.suggestionChip,
          pressed && styles.pressed,
        ]}
      >
        <View
          style={[
            styles.suggestionChipPill,
            active && { backgroundColor: accent.container },
          ]}
        >
          <Text
            style={[
              styles.suggestionText,
              active && { color: accent.onContainer, fontWeight: '600' },
            ]}
            numberOfLines={1}
          >
            {item.label ? getRetouchSuggestionLabelLocalized(item.id, item.label, locale) : ''}
          </Text>
        </View>
      </Pressable>
    );
  };

  return (
    <View style={styles.wrap}>
      {props.chipsLayout === 'stacked' ? (
        <View style={styles.chipsStack}>{props.suggestions.map(renderSuggestionChip)}</View>
      ) : props.chipsLayout === 'horizontal' ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.chipsRow}
        >
          {props.suggestions.map(renderSuggestionChip)}
        </ScrollView>
      ) : null}

      <GlassSurface variant="floating" style={styles.card}>
        {props.referenceSupported ? (
          <View style={styles.refBlock}>
            <ScrollView
              ref={refRowScrollRef}
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.refRow}
            >
              {props.references.map((ref, idx) => {
                const isOverflow = idx >= props.maxReferences;
                const refKey = ref.publicAsset
                  ? `pub-${ref.publicAsset.asset_id}-${ref.publicAsset.revision}-${ref.publicAsset.variant}`
                  : ref.id
                    ? `id-${ref.id}`
                    : `${String(ref.uri)}-${idx}`;
                return (
                  <View key={refKey} style={styles.refSlotWrap}>
                    <View
                      style={[
                        styles.refThumbFrame,
                        ref.isStudioGrey && styles.refThumbStudioGrey,
                        { borderColor: isOverflow ? COLORS.errorBorder : accent.border },
                      ]}
                    >
                      {ref.isContain || ref.isStudioGrey ? (
                        <AmbientMediaImage
                          source={ref.uri}
                          accessibilityLabel={t('retouch.selectedRefA11y', { index: idx + 1 })}
                          fit="ambient-contain"
                          contentPosition="center"
                          studioBackgroundColor={
                            ref.isStudioGrey ? COLORS.surfaceStudioGrey : undefined
                          }
                          loadingPlaceholder="none"
                          blurRadius={8}
                        />
                      ) : (
                        <Image
                          source={ref.uri}
                          accessibilityLabel={t('retouch.selectedRefA11y', { index: idx + 1 })}
                          style={StyleSheet.absoluteFill}
                          contentFit="cover"
                          contentPosition="top"
                          cachePolicy="disk"
                          enforceEarlyResizing
                        />
                      )}
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t('retouch.removeRefA11y', { index: idx + 1 })}
                      hitSlop={11}
                      onPress={() => {
                        void Haptics.selectionAsync().catch(() => undefined);
                        props.onRemoveReference(idx);
                      }}
                      style={({ pressed }) => [styles.refRemoveBtn, pressed && styles.pressed]}
                    >
                      <X size={12} color={COLORS.textPrimary} strokeWidth={2} />
                    </Pressable>
                  </View>
                );
              })}
              {canAddMore ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('retouch.addRefA11y')}
                  accessibilityState={{
                    disabled: Boolean(props.pickingReferences),
                    busy: Boolean(props.pickingReferences),
                  }}
                  disabled={props.pickingReferences}
                  onPress={() => {
                    void Haptics.selectionAsync().catch(() => undefined);
                    props.onPickReferences();
                  }}
                  style={({ pressed }) => [
                    styles.refAddBtn,
                    props.pickingReferences && styles.refAddBtnDisabled,
                    pressed && !props.pickingReferences && styles.pressed,
                  ]}
                >
                  {props.pickingReferences ? (
                    <ActivityIndicator size="small" color={COLORS.textSecondary} />
                  ) : (
                    <ImagePlus size={22} color={COLORS.textSecondary} strokeWidth={1.75} />
                  )}
                </Pressable>
              ) : null}
            </ScrollView>
            {overflowCount > 0 ? (
              <Text style={styles.refErrorText}>
                {isLegacyMultiRefError
                  ? t('retouch.legacyMultiRefError')
                  : isRetouchOwnCapError
                    ? t('retouch.retouchOwnCapError', {
                        max: props.maxRetouchReferences,
                        overflow: retouchOwnOverflowCount,
                      })
                    : t('retouch.totalCapError', {
                        max: props.maxTotalImages,
                        overflow: overflowCount,
                      })}
              </Text>
            ) : showCapHint ? (
              <Text style={styles.refCapHintText}>
                {!props.supportsMultipleReferences && props.maxReferences <= 1
                  ? t('retouch.legacyMultiRefHint')
                  : props.references.length >= props.maxRetouchReferences
                    ? t('retouch.retouchOwnCapHint', { max: props.maxRetouchReferences })
                    : t('retouch.totalCapHint', { max: props.maxTotalImages })}
              </Text>
            ) : null}
          </View>
        ) : null}

        <TextInput
          value={draftPrompt}
          onChangeText={setDraftPrompt}
          onBlur={() => {
            if (draftPrompt !== props.prompt) {
              props.onChangePrompt(draftPrompt);
            }
          }}
          placeholder={t('retouch.promptPlaceholder')}
          placeholderTextColor={COLORS.textMuted}
          multiline
          maxLength={500}
          textAlignVertical="top"
          accessibilityLabel={t('retouch.promptA11y')}
          style={styles.promptInput}
        />

        <View style={styles.actionRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('retouch.specBtnA11y', {
              resolution: props.specResolution,
              ratio: props.specAspectRatio,
              credits: props.quotedCreditsLabel,
            })}
            onPress={() => {
              void Haptics.selectionAsync().catch(() => undefined);
              props.onOpenSpecSheet();
            }}
            style={({ pressed }) => [styles.specPill, pressed && styles.pressed]}
          >
            <SlidersHorizontal size={14} color={COLORS.textSecondary} strokeWidth={1.75} />
            <Text style={styles.specText}>{props.specResolution}</Text>
            <Text style={styles.specText}>{props.specAspectRatio}</Text>
            <View style={styles.creditWrap}>
              <Gem size={12} color={accent.primary} />
              <Text style={styles.creditText}>{props.quotedCreditsLabel}</Text>
            </View>
          </Pressable>

          <SpringPressable
            accessibilityRole="button"
            accessibilityLabel={t('retouch.submitA11y')}
            accessibilityState={{
              disabled: !effectiveCanSubmit || props.submitting,
              busy: props.submitting,
            }}
            disabled={!effectiveCanSubmit || props.submitting}
            onPress={() => {
              if (draftPrompt !== props.prompt) {
                props.onChangePrompt(draftPrompt);
              }
              if (props.onSubmitPrompt) {
                props.onSubmitPrompt(draftPrompt);
              } else {
                props.onSubmit();
              }
            }}
            style={[
              styles.sendBtn,
              sendActive || props.submitting
                ? { backgroundColor: accent.primary }
                : styles.sendBtnDisabled,
            ]}
          >
            {props.submitting ? (
              <ActivityIndicator size="small" color={accent.onPrimary} />
            ) : (
              <ArrowUp
                size={20}
                color={sendActive ? accent.onPrimary : COLORS.textDisabled}
                strokeWidth={sendActive ? 2.25 : 2}
              />
            )}
          </SpringPressable>
        </View>
      </GlassSurface>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 10,
    paddingHorizontal: 12,
    paddingBottom: 12,
  },
  chipsStack: {
    alignItems: 'flex-start',
    gap: 2,
  },
  chipsRow: {
    gap: 6,
    alignItems: 'center',
  },
  suggestionChip: {
    alignSelf: 'flex-start',
    minHeight: TOUCH_TARGET_MIN,
    justifyContent: 'center',
  },
  suggestionChipPill: {
    height: 32,
    paddingHorizontal: 10,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.retouchChip,
    justifyContent: 'center',
  },
  suggestionText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  card: {
    ...SQUIRCLE,
    borderRadius: RADII.input,
    padding: 10,
    gap: 10,
  },
  refBlock: {
    gap: 6,
  },
  refRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    paddingTop: 8,
    paddingRight: 8,
  },
  refSlotWrap: {
    width: 54,
    height: 54,
    position: 'relative',
  },
  refAddBtn: {
    ...SQUIRCLE,
    width: 54,
    height: 54,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surfaceTile,
    alignItems: 'center',
    justifyContent: 'center',
  },
  refAddBtnDisabled: {
    opacity: 0.42,
  },
  refThumbFrame: {
    ...SQUIRCLE,
    width: 54,
    height: 54,
    borderRadius: RADII.sm,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceTile,
    borderWidth: 1,
  },
  refThumbStudioGrey: {
    backgroundColor: COLORS.surfaceStudioGrey,
  },
  refErrorText: {
    fontSize: 12,
    color: COLORS.errorText,
    fontVariant: ['tabular-nums'],
  },
  refCapHintText: {
    fontSize: 12,
    color: COLORS.textMuted,
    fontVariant: ['tabular-nums'],
  },
  refRemoveBtn: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  promptInput: {
    minHeight: 48,
    maxHeight: 96,
    paddingHorizontal: 4,
    paddingVertical: 2,
    color: COLORS.textPrimary,
    fontSize: 16,
    lineHeight: 22,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  specPill: {
    minHeight: TOUCH_TARGET_MIN,
    paddingLeft: 10,
    paddingRight: 12,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceTile,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  specText: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  creditWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  creditText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  sendBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    backgroundColor: COLORS.surfaceControl,
    opacity: 0.42,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
