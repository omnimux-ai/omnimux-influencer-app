import { ChevronDown, ChevronUp, Copy } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, StyleSheet, Text, TextInput, View } from 'react-native';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';
import { SegmentedTrack } from '@/components/ui/SegmentedTrack';
import { SpringPressable } from '@/components/ui/SpringPressable';
import type { InfluencerTask } from '@/domain/influencer/types';
import {
  buildWorkCaptions,
  type CaptionPlatform,
  type WorkCaption,
} from '@/domain/influencer/work-caption';
import {
  CAPTION_CATEGORIES,
  captionSourceTitle,
  matchCaptionCategory,
} from '@/domain/influencer/work-caption-match';
import { useT } from '@/i18n';
import { copyTextToClipboard } from '@/services/share/template-share-service';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII, SQUIRCLE, TOUCH_TARGET_MIN, TYPOGRAPHY } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

interface WorkCaptionSheetProps {
  task: InfluencerTask;
  onClose: () => void;
}

type CaptionField = keyof WorkCaption;
type CopyTarget = CaptionField | 'all';

function CaptionCopyButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <SpringPressable
      haptic
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.copyField}
    >
      <Copy size={17} strokeWidth={1.8} color={COLORS.textSecondary} />
    </SpringPressable>
  );
}

export function WorkCaptionSheet({ task, onClose }: WorkCaptionSheetProps) {
  const t = useT();
  const accent = useThemeAccent();
  const showToast = useToastStore((state) => state.show);
  const [source] = useState(() => {
    const { works } = useWorkbenchStore.getState();
    return {
      category: matchCaptionCategory(task, works),
      title: captionSourceTitle(task, works),
    };
  });
  const [category, setCategory] = useState(source.category);
  const [categoryOpen, setCategoryOpen] = useState(!source.category);
  const [platform, setPlatform] = useState<CaptionPlatform>('douyin');
  const [currentVariants, setCurrentVariants] = useState<Record<string, number>>({});
  const [drafts, setDrafts] = useState<Record<string, Partial<WorkCaption>>>({});
  const isXiaohongshu = platform === 'xiaohongshu';
  const selectionKey = `${platform}:${category}`;
  const variant = currentVariants[selectionKey] ?? 0;
  const draftKey = `${selectionKey}:${variant}`;
  const captions = useMemo(
    () =>
      category
        ? buildWorkCaptions(category, category === source.category ? source.title : '', platform, task.task_id)
        : [],
    [category, platform, source, task.task_id],
  );
  const original = captions[variant];
  const draft = original ? { ...original, ...drafts[draftKey] } : null;
  const copying = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  function updateDraft(field: CaptionField, value: string) {
    setDrafts((all) => ({ ...all, [draftKey]: { ...all[draftKey], [field]: value } }));
  }

  async function copyCaption(target: CopyTarget) {
    if (!draft || copying.current) return;
    Keyboard.dismiss();

    const parts = target === 'all' ? [draft.title, draft.body] : [draft[target]];
    const trimmed = parts.map((part) => part.trim());
    if (trimmed.some((part) => !part)) {
      showToast(t('workCaption.emptyCopy'), 'error');
      return;
    }

    copying.current = true;
    try {
      const result = await copyTextToClipboard(trimmed.join('\n\n'));
      if (mounted.current) {
        if (result.ok) {
          showToast(t('common.copied'), 'success');
        } else {
          showToast(t('workCaption.copyFailed'), 'error');
        }
      }
    } finally {
      copying.current = false;
    }
  }

  function nextCaption() {
    Keyboard.dismiss();
    setCurrentVariants((all) => ({
      ...all,
      [selectionKey]: ((all[selectionKey] ?? 0) + 1) % captions.length,
    }));
  }

  return (
    <BottomSheetModal
      visible
      title={t('workCaption.title')}
      presentation="overlay"
      keyboardShouldPersistTaps="always"
      onClose={() => {
        Keyboard.dismiss();
        onClose();
      }}
      footer={
        draft && !categoryOpen ? (
          <>
            {captions.length > 1 ? (
              <InkButton
                label={t(isXiaohongshu ? 'workCaption.nextDraft' : 'workCaption.nextLine')}
                variant="secondary"
                onPress={nextCaption}
                style={styles.footerButton}
              />
            ) : null}
            <InkButton
              label={t(isXiaohongshu ? 'workCaption.copyAll' : 'workCaption.copyDescription')}
              onPress={() => void copyCaption(isXiaohongshu ? 'all' : 'body')}
              style={styles.footerButton}
            />
          </>
        ) : undefined
      }
    >
      <SegmentedTrack
        value={platform}
        options={[
          { value: 'douyin', label: t('workCaption.douyin') },
          { value: 'xiaohongshu', label: t('workCaption.xiaohongshu') },
        ]}
        onChange={(next) => {
          Keyboard.dismiss();
          setPlatform(next);
        }}
      />

      {category ? (
        <SpringPressable
          haptic
          accessibilityRole="button"
          accessibilityLabel={t('workCaption.changeCategory', {
            category: t(`workCaption.category.${category}`),
          })}
          accessibilityState={{ expanded: categoryOpen }}
          containerStyle={styles.categoryControl}
          style={styles.categoryButton}
          onPress={() => {
            Keyboard.dismiss();
            setCategoryOpen((open) => !open);
          }}
        >
          <Text style={styles.categoryText}>{t(`workCaption.category.${category}`)}</Text>
          {categoryOpen ? (
            <ChevronUp size={16} color={COLORS.textSecondary} />
          ) : (
            <ChevronDown size={16} color={COLORS.textSecondary} />
          )}
        </SpringPressable>
      ) : (
        <Text style={styles.fieldLabel}>{t('workCaption.chooseCategory')}</Text>
      )}

      {categoryOpen ? (
        <View style={styles.categoryChoices}>
          {CAPTION_CATEGORIES.map((option) => {
            const selected = category === option;
            return (
              <SpringPressable
                key={option}
                haptic
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                style={[styles.categoryButton, selected && { backgroundColor: accent.container }]}
                onPress={() => {
                  setCategory(option);
                  setCategoryOpen(false);
                }}
              >
                <Text style={[styles.categoryText, selected && { color: accent.onContainer }]}>
                  {t(`workCaption.category.${option}`)}
                </Text>
              </SpringPressable>
            );
          })}
        </View>
      ) : draft ? (
        <View key={draftKey} style={styles.editor}>
          {isXiaohongshu ? (
            <View>
              <View style={styles.fieldHeading}>
                <Text style={styles.fieldLabel}>{t('workCaption.postTitle')}</Text>
                <CaptionCopyButton label={t('workCaption.copyTitle')} onPress={() => void copyCaption('title')} />
              </View>
              <TextInput
                accessibilityLabel={t('workCaption.postTitle')}
                value={draft.title}
                onChangeText={(value) => updateDraft('title', value)}
                style={styles.input}
              />
            </View>
          ) : null}
          <View>
            <View style={styles.fieldHeading}>
              <Text style={styles.fieldLabel}>
                {t(isXiaohongshu ? 'workCaption.body' : 'workCaption.description')}
              </Text>
              {isXiaohongshu ? (
                <CaptionCopyButton label={t('workCaption.copyBody')} onPress={() => void copyCaption('body')} />
              ) : null}
            </View>
            <TextInput
              accessibilityLabel={t(isXiaohongshu ? 'workCaption.body' : 'workCaption.description')}
              value={draft.body}
              onChangeText={(value) => updateDraft('body', value)}
              multiline
              textAlignVertical="top"
              style={[styles.input, styles.bodyInput]}
            />
          </View>
        </View>
      ) : null}
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  categoryControl: {
    alignSelf: 'flex-start',
  },
  categoryButton: {
    minHeight: TOUCH_TARGET_MIN,
    backgroundColor: COLORS.surfaceControl,
    borderRadius: RADII.pill,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: 6,
  },
  categoryChoices: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  categoryText: {
    ...TYPOGRAPHY.label,
    color: COLORS.textPrimary,
  },
  editor: {
    gap: 8,
  },
  fieldHeading: {
    minHeight: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  fieldLabel: {
    ...TYPOGRAPHY.label,
    color: COLORS.textSecondary,
  },
  copyField: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    ...SQUIRCLE,
    backgroundColor: COLORS.surfaceControl,
    color: COLORS.textPrimary,
    borderRadius: RADII.sm,
    fontSize: 16,
    lineHeight: 23,
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  bodyInput: {
    minHeight: 78,
    maxHeight: 156,
  },
  footerButton: {
    flex: 1,
  },
});
