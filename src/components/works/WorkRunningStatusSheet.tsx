import * as Haptics from 'expo-haptics';
import { Check } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';
import { localizeTaskTitle } from '@/domain/influencer/mock-catalog-en';
import { getRunningTaskStageIndex } from '@/domain/influencer/task-lifecycle';
import {
  computeTaskElapsedSec,
  formatElapsedDuration,
  getTaskExpectedDurationRange,
} from '@/domain/influencer/task-wait-guidance';
import type { InfluencerTask } from '@/domain/influencer/types';
import { formatActiveTaskStatusLabel } from '@/domain/influencer/work-preview';
import { useLocale, useT } from '@/i18n';
import { COLORS, RADII, SQUIRCLE } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

interface WorkRunningStatusSheetProps {
  task: InfluencerTask | null;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  canRefresh: boolean;
}

export function WorkRunningStatusSheet({
  task,
  onClose,
  onRefresh,
  canRefresh,
}: WorkRunningStatusSheetProps) {
  const accent = useThemeAccent();
  const t = useT();
  const locale = useLocale();
  const [refreshing, setRefreshing] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const isOpen = Boolean(task);

  useEffect(() => {
    if (!isOpen) return;
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [isOpen, task?.task_id]);

  const stageMeta = task ? getRunningTaskStageIndex(task, locale) : null;
  const statusLabel = task ? formatActiveTaskStatusLabel(task, { locale }) : '';
  const localizedTitle = task ? localizeTaskTitle(task.title, locale) : '';
  const elapsedSec = task ? computeTaskElapsedSec(task.created_at, nowMs) : null;
  const expectedRange =
    task && task.status !== 'reconciling' ? getTaskExpectedDurationRange(task, locale) : null;

  const handleRefresh = async () => {
    if (refreshing || !canRefresh) return;
    void Haptics.selectionAsync().catch(() => undefined);
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <BottomSheetModal
      visible={Boolean(task)}
      title={localizedTitle}
      fullscreen={false}
      onClose={onClose}
      footer={
        <InkButton
          label={canRefresh ? t('workStatus.refreshProgress') : t('common.gotIt')}
          variant="secondary"
          loading={refreshing}
          disabled={refreshing}
          onPress={() => {
            if (!canRefresh) {
              onClose();
              return;
            }
            void handleRefresh();
          }}
          style={{ flex: 1 }}
        />
      }
    >
      {task && stageMeta ? (
        <View style={styles.body}>
          <View style={styles.statusCard}>
            <View style={styles.statusTopRow}>
              <Text style={[styles.statusLabel, { color: accent.light }]} numberOfLines={1}>
                {statusLabel}
              </Text>
              <ActivityIndicator size="small" color={accent.primary} />
            </View>
            {expectedRange ? (
              <View style={styles.timingRow}>
                {elapsedSec !== null ? (
                  <Text style={styles.timingText} numberOfLines={1}>
                    {t('workStatus.elapsedLabel', {
                      elapsed: formatElapsedDuration(elapsedSec, locale),
                    })}
                  </Text>
                ) : null}
                <Text style={styles.timingText} numberOfLines={1}>
                  {t('workStatus.expectedRangeLabel', { range: expectedRange.label })}
                </Text>
              </View>
            ) : null}
            <Text style={styles.hintText}>{stageMeta.hint}</Text>
            <Text style={styles.autoHintText}>{t('workStatus.autoUpdatingHint')}</Text>
          </View>

          <View style={styles.stepsCard}>
            {stageMeta.steps.map((stepLabel, idx) => {
              const completed = idx < stageMeta.stageIndex;
              const current = idx === stageMeta.stageIndex;
              return (
                <View key={stepLabel} style={styles.stepRow}>
                  <View style={styles.stepIndicatorCol}>
                    <View
                      style={[
                        styles.stepNode,
                        completed && { backgroundColor: accent.primary },
                        current && {
                          backgroundColor: accent.container,
                          borderWidth: 1,
                          borderColor: accent.border,
                        },
                      ]}
                    >
                      {completed ? (
                        <Check size={12} color={accent.onPrimary} strokeWidth={2.5} />
                      ) : current ? (
                        <View style={[styles.stepInnerDot, { backgroundColor: accent.primary }]} />
                      ) : null}
                    </View>
                    {idx < stageMeta.steps.length - 1 ? (
                      <View
                        style={[
                          styles.stepConnector,
                          completed && { backgroundColor: accent.primary },
                        ]}
                      />
                    ) : null}
                  </View>
                  <Text
                    style={[
                      styles.stepLabel,
                      idx < stageMeta.steps.length - 1 && styles.stepLabelSpaced,
                      (completed || current) && styles.stepLabelActive,
                      current && { color: accent.onContainer },
                    ]}
                  >
                    {stepLabel}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>
      ) : null}
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: 12,
  },
  statusCard: {
    ...SQUIRCLE,
    padding: 14,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    gap: 6,
  },
  statusTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  statusLabel: {
    fontSize: 15,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  hintText: {
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.textSecondary,
  },
  timingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  timingText: {
    fontSize: 12,
    lineHeight: 16,
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  autoHintText: {
    fontSize: 12,
    lineHeight: 16,
    color: COLORS.textMuted,
  },
  stepsCard: {
    ...SQUIRCLE,
    padding: 14,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  stepIndicatorCol: {
    alignItems: 'center',
    width: 20,
  },
  stepNode: {
    width: 20,
    height: 20,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceTile,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepInnerDot: {
    width: 6,
    height: 6,
    borderRadius: RADII.pill,
  },
  stepConnector: {
    width: 2,
    height: 20,
    backgroundColor: COLORS.surfaceTile,
    marginVertical: 2,
  },
  stepLabel: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400',
    color: COLORS.textMuted,
  },
  stepLabelSpaced: {
    paddingBottom: 20,
  },
  stepLabelActive: {
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
});
