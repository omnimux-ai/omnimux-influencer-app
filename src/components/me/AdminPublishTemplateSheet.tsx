import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { CheckCircle2, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';
import {
  countActiveAdminPublishJobs,
  formatAdminPublishJobSourceLabel,
  formatAdminTagLabels,
  formatAdminTemplateMetaLine,
  getAdminPublishJobStatusLabel,
  isAdminPublishJobActive,
  sanitizeAdminCopyText,
  type AdminPublishedTemplateDto,
  type AdminPublishJobDto,
} from '@/domain/influencer/admin-template-publish';
import { useAdminPublishStore, type EnqueueAdminPublishResult } from '@/stores/admin-publish-store';
import { useAuthStore } from '@/stores/auth-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import {
  COLORS,
  RADII,
  SPACING,
  SQUIRCLE,
  TOUCH_TARGET_MIN,
  TYPOGRAPHY,
} from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

export interface AdminPublishTemplateSheetProps {
  visible: boolean;
  onClose: () => void;
}

interface DuplicateNotice {
  template: AdminPublishedTemplateDto;
  message: string;
}

function AdminPublishTemplateSheetContent({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const accent = useThemeAccent();
  const dataMode = useAuthStore((s) => s.dataMode);
  const isAdmin = useAuthStore((s) => s.isAdmin);
  const canPublishTemplates = useAuthStore((s) => s.canPublishTemplates);
  const loginBusy = useAuthStore((s) => s.loginBusy);
  const userCodePrompt = useAuthStore((s) => s.userCodePrompt);
  const authorizeAdminTemplatePublish = useAuthStore((s) => s.authorizeAdminTemplatePublish);
  const setExploreCategory = useWorkbenchStore((s) => s.setExploreCategory);
  const loadExploreFeed = useWorkbenchStore((s) => s.loadExploreFeed);

  const jobs = useAdminPublishStore((s) => s.jobs);
  const submitting = useAdminPublishStore((s) => s.submitting);
  const scopeDeniedByServer = useAdminPublishStore((s) => s.scopeDeniedByServer);
  const ensureScope = useAdminPublishStore((s) => s.ensureScope);
  const clearScopeDeniedByServer = useAdminPublishStore((s) => s.clearScopeDeniedByServer);
  const enqueueLink = useAdminPublishStore((s) => s.enqueueLink);
  const syncJobs = useAdminPublishStore((s) => s.syncJobs);
  const retryJob = useAdminPublishStore((s) => s.retryJob);
  const dismissJob = useAdminPublishStore((s) => s.dismissJob);
  const clearFinishedJobs = useAdminPublishStore((s) => s.clearFinishedJobs);

  const [urlInput, setUrlInput] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [errorTone, setErrorTone] = useState<'error' | 'info'>('error');
  const [duplicateNotice, setDuplicateNotice] = useState<DuplicateNotice | null>(null);

  const activeCount = countActiveAdminPublishJobs(jobs);
  const hasSucceededJob = jobs.some((item) => item.status === 'succeeded');
  const hasFinishedJob = jobs.some((item) => !isAdminPublishJobActive(item.status));
  const needsScopeUpgrade =
    dataMode === 'live' && isAdmin && (!canPublishTemplates || scopeDeniedByServer);

  useEffect(() => {
    ensureScope();
    if (dataMode === 'live' && isAdmin && canPublishTemplates) {
      void syncJobs();
    }
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && dataMode === 'live' && isAdmin && canPublishTemplates) {
        void syncJobs();
      }
    });
    return () => {
      sub.remove();
    };
  }, [canPublishTemplates, dataMode, ensureScope, isAdmin, syncJobs]);

  const handleClose = () => {
    if (submitting || loginBusy) return;
    setErrorText(null);
    setErrorTone('error');
    setDuplicateNotice(null);
    onClose();
  };

  const handleViewHome = () => {
    setExploreCategory('recommended');
    if (dataMode === 'live') {
      void loadExploreFeed({ category: 'recommended', refresh: true });
    }
    handleClose();
    router.replace('/');
  };

  const handleAuthorizeScope = async () => {
    if (loginBusy) return;
    setErrorText(null);
    setErrorTone('error');
    const granted = await authorizeAdminTemplatePublish();
    if (granted) {
      clearScopeDeniedByServer();
      void syncJobs();
    }
  };

  const applyEnqueueResult = (result: EnqueueAdminPublishResult, clearInputOnSuccess: boolean) => {
    if (result.kind === 'enqueued') {
      if (clearInputOnSuccess) setUrlInput('');
      setErrorText(null);
      setErrorTone('error');
      setDuplicateNotice(null);
      return;
    }
    if (result.kind === 'duplicate') {
      setErrorText(null);
      setErrorTone('error');
      setDuplicateNotice({ template: result.template, message: result.message });
      return;
    }
    if (result.kind === 'in_progress') {
      setDuplicateNotice(null);
      setErrorTone('info');
      setErrorText(result.message);
      return;
    }
    setDuplicateNotice(null);
    setErrorTone('error');
    setErrorText(result.message);
  };

  const handleEnqueue = async () => {
    if (submitting || loginBusy) return;
    setErrorTone('error');
    setErrorText(null);
    setDuplicateNotice(null);
    const result = await enqueueLink(urlInput);
    applyEnqueueResult(result, true);
  };

  const handleRetry = async (jobId: string) => {
    if (submitting || loginBusy) return;
    setErrorTone('error');
    setErrorText(null);
    setDuplicateNotice(null);
    const result = await retryJob(jobId);
    applyEnqueueResult(result, false);
  };

  const renderCompactTemplate = (
    template: AdminPublishedTemplateDto,
    categoryLabel?: string,
    trailing?: React.ReactNode,
  ) => {
    const metaLine = formatAdminTemplateMetaLine({
      category: template.category,
      categoryLabel: categoryLabel ? sanitizeAdminCopyText(categoryLabel) : undefined,
      durationSec: template.durationSec,
    });
    const coverSource = template.thumbPath
      ? { uri: template.thumbPath }
      : (MEDIA_ASSETS.starmiroChineseStyle as number);
    const displayTitle = sanitizeAdminCopyText(template.title) || '新发布模板';
    const tagsLine = formatAdminTagLabels(template.tags).join(' ');

    return (
      <View style={styles.jobCard}>
        <View style={styles.coverFrame}>
          <Image
            source={coverSource}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            contentPosition="top"
            cachePolicy="disk"
            enforceEarlyResizing
          />
        </View>
        <View style={styles.jobMeta}>
          <Text style={styles.jobTitle} numberOfLines={1}>
            {displayTitle}
          </Text>
          {metaLine ? <Text style={styles.jobSub}>{metaLine}</Text> : null}
          {tagsLine ? (
            <Text style={styles.jobTags} numberOfLines={1}>
              {tagsLine}
            </Text>
          ) : null}
        </View>
        {trailing}
      </View>
    );
  };

  const renderJobRow = (job: AdminPublishJobDto) => {
    if (isAdminPublishJobActive(job.status)) {
      return (
        <View key={job.id} style={styles.jobCard}>
          <ActivityIndicator size="small" color={accent.primary} />
          <View style={styles.jobMeta}>
            <Text style={styles.jobTitle} numberOfLines={1}>
              {formatAdminPublishJobSourceLabel(job)}
            </Text>
            <Text style={styles.jobSub}>{getAdminPublishJobStatusLabel(job.status)}</Text>
          </View>
        </View>
      );
    }

    if (job.status === 'succeeded') {
      if (job.template) {
        return (
          <View key={job.id}>
            {renderCompactTemplate(
              job.template,
              job.category_label,
              <CheckCircle2 size={18} color={COLORS.success} />,
            )}
          </View>
        );
      }
      return (
        <View key={job.id} style={styles.jobCard}>
          <View style={styles.jobMeta}>
            <Text style={styles.jobTitle} numberOfLines={1}>
              {formatAdminPublishJobSourceLabel(job)}
            </Text>
            <Text style={styles.jobSub}>{getAdminPublishJobStatusLabel(job.status)}</Text>
          </View>
          <CheckCircle2 size={18} color={COLORS.success} />
        </View>
      );
    }

    if (job.status === 'duplicate') {
      const existing = job.existing_template;
      const dismissBtn = (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="移除重复提示"
          hitSlop={10}
          onPress={() => dismissJob(job.id)}
          style={({ pressed }) => [styles.dismissBtn, pressed && styles.pressed]}
        >
          <X size={14} color={COLORS.textMuted} />
        </Pressable>
      );
      if (existing) {
        return (
          <View key={job.id} style={styles.jobCard}>
            <View style={styles.coverFrame}>
              <Image
                source={
                  existing.thumbPath
                    ? { uri: existing.thumbPath }
                    : (MEDIA_ASSETS.starmiroChineseStyle as number)
                }
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                contentPosition="top"
                cachePolicy="disk"
                enforceEarlyResizing
              />
            </View>
            <View style={styles.jobMeta}>
              <Text style={styles.jobTitle} numberOfLines={1}>
                {sanitizeAdminCopyText(existing.title) || '已发布模板'}
              </Text>
              <Text style={styles.jobSub}>已存在相同模板</Text>
            </View>
            {dismissBtn}
          </View>
        );
      }
      return (
        <View key={job.id} style={styles.jobCard}>
          <View style={styles.jobMeta}>
            <Text style={styles.jobTitle} numberOfLines={1}>
              {formatAdminPublishJobSourceLabel(job)}
            </Text>
            <Text style={styles.jobSub}>已存在相同模板</Text>
          </View>
          {dismissBtn}
        </View>
      );
    }

    return (
      <View key={job.id} style={styles.jobCard}>
        <View style={styles.jobMeta}>
          <Text style={styles.jobTitle} numberOfLines={1}>
            {formatAdminPublishJobSourceLabel(job)}
          </Text>
          <Text style={styles.jobError} numberOfLines={2}>
            {sanitizeAdminCopyText(job.error_message ?? '', '发布失败，请稍后重试')}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="重试发布该链接"
          accessibilityState={{ disabled: submitting }}
          disabled={submitting}
          onPress={() => void handleRetry(job.id)}
          style={({ pressed }) => [
            styles.retryPill,
            submitting && styles.disabledControl,
            pressed && !submitting && styles.pressed,
          ]}
        >
          <Text style={[styles.retryPillText, { color: accent.primary }]}>重试</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="移除失败任务"
          hitSlop={10}
          onPress={() => dismissJob(job.id)}
          style={({ pressed }) => [styles.dismissBtn, pressed && styles.pressed]}
        >
          <X size={14} color={COLORS.textMuted} />
        </Pressable>
      </View>
    );
  };

  const footer = needsScopeUpgrade ? (
    <>
      <InkButton
        label="关闭"
        variant="secondary"
        disabled={loginBusy}
        onPress={handleClose}
        style={{ flex: 1 }}
      />
      <InkButton
        label={loginBusy ? '等待授权' : '去网页授权'}
        variant="primary"
        loading={loginBusy}
        disabled={loginBusy}
        onPress={() => void handleAuthorizeScope()}
        style={{ flex: 1 }}
      />
    </>
  ) : (
    <>
      <InkButton
        label={hasSucceededJob ? '去首页查看' : '关闭'}
        variant="secondary"
        disabled={submitting}
        onPress={hasSucceededJob ? handleViewHome : handleClose}
        style={{ flex: 1 }}
      />
      <InkButton
        label="加入发布"
        variant="primary"
        loading={submitting}
        disabled={submitting || !urlInput.trim()}
        onPress={() => void handleEnqueue()}
        style={{ flex: 1 }}
      />
    </>
  );

  const title = needsScopeUpgrade ? '授权发布权限' : '发布模板';

  return (
    <BottomSheetModal
      visible
      title={title}
      presentation="overlay"
      dismissible={!submitting && !loginBusy}
      onClose={handleClose}
      footer={footer}
    >
      {needsScopeUpgrade ? (
        <View style={styles.body}>
          <Text style={styles.hintText}>
            当前登录凭证暂未包含模板发布权限，需在网页端完成一次管理员授权确认。
          </Text>
          {userCodePrompt ? (
            <View style={styles.codeBox}>
              <Text style={styles.codeLabel}>配对码</Text>
              <Text style={styles.codeValue}>{userCodePrompt}</Text>
            </View>
          ) : null}
          {errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}
        </View>
      ) : (
        <View style={styles.body}>
          <View style={styles.inputWrap}>
            <TextInput
              accessibilityLabel="模板视频链接输入框"
              value={urlInput}
              editable={!submitting}
              onChangeText={(txt) => {
                setUrlInput(txt);
                if (errorText) {
                  setErrorText(null);
                  setErrorTone('error');
                }
                if (duplicateNotice) setDuplicateNotice(null);
              }}
              placeholder="粘贴视频号、抖音、小红书等视频链接"
              placeholderTextColor={COLORS.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              multiline
              textAlignVertical="top"
              style={styles.input}
            />
            {urlInput.trim().length > 0 && !submitting ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="清空链接输入"
                hitSlop={8}
                onPress={() => {
                  setUrlInput('');
                  setErrorText(null);
                  setErrorTone('error');
                  setDuplicateNotice(null);
                }}
                style={({ pressed }) => [styles.clearBtn, pressed && styles.pressed]}
              >
                <X size={14} color={COLORS.textSecondary} />
              </Pressable>
            ) : null}
          </View>

          {errorText ? (
            <Text style={[styles.errorText, errorTone === 'info' && styles.infoText]}>
              {errorText}
            </Text>
          ) : null}

          {duplicateNotice ? (
            <View style={styles.duplicateWrap}>
              <Text style={styles.infoText}>{duplicateNotice.message}</Text>
              {renderCompactTemplate(
                duplicateNotice.template,
                undefined,
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="关闭重复提示"
                  hitSlop={8}
                  onPress={() => setDuplicateNotice(null)}
                  style={({ pressed }) => [styles.dismissBtn, pressed && styles.pressed]}
                >
                  <X size={14} color={COLORS.textMuted} />
                </Pressable>,
              )}
            </View>
          ) : null}

          {jobs.length > 0 ? (
            <View style={styles.queueSection}>
              <View style={styles.queueHeader}>
                <View style={styles.queueTitleRow}>
                  <Text style={styles.queueTitle}>后台任务</Text>
                  {activeCount > 0 ? (
                    <Text style={[styles.queueCount, { color: accent.primary }]}>
                      {`处理中 ${activeCount}`}
                    </Text>
                  ) : null}
                </View>
                {hasFinishedJob ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="清除已完成任务"
                    onPress={clearFinishedJobs}
                    style={({ pressed }) => [styles.clearDoneBtn, pressed && styles.pressed]}
                  >
                    <Text style={styles.clearDoneText}>清除已完成</Text>
                  </Pressable>
                ) : null}
              </View>
              <View style={styles.queueList}>{jobs.map(renderJobRow)}</View>
            </View>
          ) : null}
        </View>
      )}
    </BottomSheetModal>
  );
}

export function AdminPublishTemplateSheet(props: AdminPublishTemplateSheetProps) {
  if (!props.visible) return null;
  return <AdminPublishTemplateSheetContent onClose={props.onClose} />;
}

const styles = StyleSheet.create({
  body: {
    gap: SPACING.md,
    paddingBottom: 4,
  },
  inputWrap: {
    position: 'relative',
  },
  input: {
    ...SQUIRCLE,
    minHeight: 96,
    padding: 14,
    paddingRight: 44,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    color: COLORS.textPrimary,
    fontSize: 16,
    lineHeight: 22,
  },
  clearBtn: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: TOUCH_TARGET_MIN - 16,
    height: TOUCH_TARGET_MIN - 16,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceTile,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hintText: {
    ...TYPOGRAPHY.body,
    color: COLORS.textSecondary,
  },
  errorText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.error,
  },
  infoText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
  },
  duplicateWrap: {
    gap: SPACING.xs,
  },
  codeBox: {
    ...SQUIRCLE,
    padding: SPACING.lg,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
    alignItems: 'center',
    gap: 6,
  },
  codeLabel: {
    ...TYPOGRAPHY.micro,
    color: COLORS.textMuted,
  },
  codeValue: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: 3,
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  queueSection: {
    gap: SPACING.xs,
  },
  queueHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: TOUCH_TARGET_MIN,
  },
  queueTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  queueTitle: {
    ...TYPOGRAPHY.caption,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  queueCount: {
    ...TYPOGRAPHY.micro,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  clearDoneBtn: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 8,
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  clearDoneText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textMuted,
  },
  queueList: {
    gap: SPACING.sm,
  },
  jobCard: {
    ...SQUIRCLE,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
  },
  coverFrame: {
    ...SQUIRCLE,
    width: 48,
    aspectRatio: 3 / 4,
    borderRadius: 6,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.mediaEdge,
    backgroundColor: COLORS.surfaceMedia,
  },
  jobMeta: {
    flex: 1,
    gap: 3,
  },
  jobTitle: {
    ...TYPOGRAPHY.caption,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  jobSub: {
    ...TYPOGRAPHY.micro,
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  jobTags: {
    ...TYPOGRAPHY.micro,
    color: COLORS.textMuted,
  },
  jobError: {
    ...TYPOGRAPHY.micro,
    color: COLORS.error,
  },
  dismissBtn: {
    width: TOUCH_TARGET_MIN - 16,
    height: TOUCH_TARGET_MIN - 16,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryPill: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 14,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceTile,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryPillText: {
    ...TYPOGRAPHY.caption,
    fontWeight: '600',
  },
  disabledControl: {
    opacity: 0.42,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
