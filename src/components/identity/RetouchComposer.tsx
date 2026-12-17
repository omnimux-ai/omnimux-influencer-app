import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { ArrowUp, Gem, ImagePlus, SlidersHorizontal, X } from 'lucide-react-native';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  isRetouchPromptSuggestionActive,
  type RetouchChipsLayoutMode,
  type RetouchPromptSuggestion,
  type StylingCustomUploadItem,
} from '@/domain/influencer/styling';
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';

export interface RetouchComposerProps {
  prompt: string;
  onChangePrompt: (next: string) => void;
  reference: StylingCustomUploadItem | null;
  referenceSupported: boolean;
  onPickReference: () => void;
  onRemoveReference: () => void;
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
  const sendActive = props.canSubmit && !props.submitting;

  const renderSuggestionChip = (item: RetouchPromptSuggestion) => {
    const active = isRetouchPromptSuggestionActive(props.prompt, item.id);
    return (
      <Pressable
        key={item.id}
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        hitSlop={{ top: 3, bottom: 3, left: 0, right: 0 }}
        onPress={() => {
          void Haptics.selectionAsync().catch(() => undefined);
          props.onSelectSuggestion(item.id);
        }}
        style={({ pressed }) => [
          styles.suggestionChip,
          active && styles.suggestionChipActive,
          pressed && styles.pressed,
        ]}
      >
        <Text
          style={[styles.suggestionText, active && styles.suggestionTextActive]}
          numberOfLines={1}
        >
          {item.label}
        </Text>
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

      <View style={styles.card}>
        {props.referenceSupported ? (
          <View style={styles.refRow}>
            {props.reference ? (
              <View style={styles.refSlotWrap}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="更换参考图"
                  onPress={() => {
                    void Haptics.selectionAsync().catch(() => undefined);
                    props.onPickReference();
                  }}
                  style={({ pressed }) => [styles.refThumbBtn, pressed && styles.pressed]}
                >
                  <Image
                    source={props.reference.uri}
                    accessibilityLabel="已选参考图"
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                    contentPosition="top"
                  />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="移除参考图"
                  hitSlop={11}
                  onPress={() => {
                    void Haptics.selectionAsync().catch(() => undefined);
                    props.onRemoveReference();
                  }}
                  style={({ pressed }) => [styles.refRemoveBtn, pressed && styles.pressed]}
                >
                  <X size={12} color={COLORS.textPrimary} strokeWidth={2} />
                </Pressable>
              </View>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="添加参考图"
                onPress={() => {
                  void Haptics.selectionAsync().catch(() => undefined);
                  props.onPickReference();
                }}
                style={({ pressed }) => [styles.refAddBtn, pressed && styles.pressed]}
              >
                <ImagePlus size={22} color={COLORS.textSecondary} strokeWidth={1.75} />
              </Pressable>
            )}
          </View>
        ) : null}

        <TextInput
          value={props.prompt}
          onChangeText={props.onChangePrompt}
          placeholder="请输入修图、改图要求，支持添加参考图"
          placeholderTextColor={COLORS.textMuted}
          multiline
          maxLength={500}
          textAlignVertical="top"
          accessibilityLabel="修图要求输入框"
          style={styles.promptInput}
        />

        <View style={styles.actionRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`出图设置，当前 ${props.specResolution} ${props.specAspectRatio}，消耗 ${props.quotedCreditsLabel} 星钻`}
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
              <Gem size={12} color={COLORS.brandRose} />
              <Text style={styles.creditText}>{props.quotedCreditsLabel}</Text>
            </View>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="开始 AI 修图"
            accessibilityState={{
              disabled: !props.canSubmit || props.submitting,
              busy: props.submitting,
            }}
            disabled={!props.canSubmit || props.submitting}
            onPress={props.onSubmit}
            style={({ pressed }) => [
              styles.sendBtn,
              sendActive || props.submitting ? styles.sendBtnActive : styles.sendBtnDisabled,
              pressed && sendActive && styles.pressed,
            ]}
          >
            {props.submitting ? (
              <ActivityIndicator size="small" color={COLORS.textOnInk} />
            ) : (
              <ArrowUp
                size={20}
                color={sendActive ? COLORS.textOnInk : COLORS.textDisabled}
                strokeWidth={sendActive ? 2.25 : 2}
              />
            )}
          </Pressable>
        </View>
      </View>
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
    gap: 8,
  },
  chipsRow: {
    gap: 8,
    alignItems: 'center',
  },
  suggestionChip: {
    alignSelf: 'flex-start',
    minHeight: 38,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: COLORS.retouchChip,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    justifyContent: 'center',
  },
  suggestionChipActive: {
    backgroundColor: COLORS.retouchSurface,
    borderColor: COLORS.brandRoseBorder,
  },
  suggestionText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  suggestionTextActive: {
    color: COLORS.brandLight,
    fontWeight: '600',
  },
  card: {
    borderRadius: RADII.media,
    backgroundColor: COLORS.retouchSurface,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    padding: 10,
    gap: 10,
  },
  refRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  refSlotWrap: {
    width: 54,
    height: 54,
    position: 'relative',
  },
  refAddBtn: {
    width: 54,
    height: 54,
    borderRadius: RADII.track,
    backgroundColor: COLORS.surfaceTile,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  refThumbBtn: {
    width: 54,
    height: 54,
    borderRadius: RADII.track,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceTile,
    borderWidth: 1,
    borderColor: COLORS.brandRoseBorder,
  },
  refRemoveBtn: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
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
    backgroundColor: COLORS.surfaceControl,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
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
  sendBtnActive: {
    backgroundColor: COLORS.surfaceInk,
  },
  sendBtnDisabled: {
    backgroundColor: COLORS.surfaceControl,
    opacity: 0.42,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
