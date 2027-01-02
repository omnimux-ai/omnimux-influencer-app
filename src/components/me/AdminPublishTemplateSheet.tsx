import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { Check, CheckCircle2, X } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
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
  ADMIN_PUBLISH_EXTRACT_ELEMENTS,
  countActiveAdminPublishJobs,
  formatAdminPublishJobSourceLabel,
  formatAdminTagLabels,
  formatAdminTemplateMetaLine,
  getAdminPublishExtractElementLabel,
  getAdminPublishExtractElementStatusLabel,
  getAdminPublishJobStatusLabel,
  hasIngestedAdminPublishElements,
  isAdminPublishJobActive,
  sanitizeAdminCopyText,
  toggleAdminPublishExtractElement,
  type AdminPublishExtractedElementDto,
  type AdminPublishExtractElement,
  type AdminPublishedTemplateDto,
  type AdminPublishJobDto,
} from '@/domain/influencer/admin-template-publish';
import { useLocale, useT } from '@/i18n';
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
  const queryClient = useQueryClient();
  const accent = useThemeAccent();
  const t = useT();
  const locale = useLocale();
  const invalidatedJobIdsRef = useRef<Set<string>>(new Set());
  const dataMode = useAuthStore((s) => s.dataMode);
  const isAdmin = useAuthStore((s) => s.isAdmin);
  const canAccessAdminPublish = useAuthStore((s) => s.canAccessAdminPublish);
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
  const [selectedElements, setSelectedElements] = useState<AdminPublishExtractElement[]>([]);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [errorTone, setErrorTone] = useState<'error' | 'info'>('error');
  const [duplicateNotice, setDuplicateNotice] = useState<DuplicateNotice | null>(null);

  useEffect(() => {
    let shouldInvalidate = false;
    for (const job of jobs) {
      if (
        job.status === 'succeeded' &&
        hasIngestedAdminPublishElements(job) &&
        !invalidatedJobIdsRef.current.has(job.id)
      ) {
        invalidatedJobIdsRef.current.add(job.id);
        shouldInvalidate = true;
      }
    }
    if (shouldInvalidate) {
      void queryClient.invalidateQueries({ queryKey: ['public-style-assets'] });
    }
  }, [jobs, queryClient]);

  const activeCount = countActiveAdminPublishJobs(jobs);
  const hasSucceededJob = jobs.some((item) => item.status === 'succeeded');
  const hasFinishedJob = jobs.some((item) => !isAdminPublishJobActive(item.status));
  const needsScopeUpgrade =
    dataMode === 'live' &&
    isAdmin &&
    canAccessAdminPublish &&
    (!canPublishTemplates || scopeDeniedByServer);

  useEffect(() => {
    ensureScope();
    if (dataMode === 'live' && isAdmin && canAccessAdminPublish && canPublishTemplates) {
      void syncJobs();
    }
    const sub = AppState.addEventListener('change', (nextState) => {
      if (
        nextState === 'active' &&
        dataMode === 'live' &&
        isAdmin &&
        canAccessAdminPublish &&
        canPublishTemplates
      ) {
        void syncJobs();
      }
    });
    return () => {
      sub.remove();
    };
  }, [canAccessAdminPublish, canPublishTemplates, dataMode, ensureScope, isAdmin, syncJobs]);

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
      if (clearInputOnSuccess) {
        setUrlInput('');
        setSelectedElements([]);
      }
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
    const result = await enqueueLink(urlInput, selectedElements);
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

  const renderExtractedElementsRow = (elements: AdminPublishExtractedElementDto[] | undefined) => {
    if (!elements || elements.length === 0) return null;
    const reasonSummary = elements
      .filter((item) => (item.status === 'skipped' || item.status === 'failed') && item.reason)
      .map(
        (item) =>
          `${getAdminPublishExtractElementLabel(item.element, locale)} ${sanitizeAdminCopyText(item.reason ?? '')}`,
      )
      .slice(0, 2)
      .join(locale === 'en' ? '; ' : '；');
    const hasFailed = elements.some((item) => item.status === 'failed');
    return (
      <View style={styles.elemResultBlock}>
        <View style={styles.elemResultWrap}>
          {elements.map((item) => {
            const label = getAdminPublishExtractElementLabel(item.element, locale);
            const statusText = getAdminPublishExtractElementStatusLabel(item.status, locale);
            const isIngested = item.status === 'ingested';
            const isFailed = item.status === 'failed';
            const isSkipped = item.status === 'skipped';
            return (
              <View
                key={item.element}
                style={[
                  styles.elemBadge,
                  isIngested && styles.elemBadgeSuccess,
                  isFailed && styles.elemBadgeError,
                ]}
              >
                <Text
                  style={[
                    styles.elemBadgeText,
                    isIngested && styles.elemBadgeTextSuccess,
                    isFailed && styles.elemBadgeTextError,
                    isSkipped && styles.elemBadgeTextMuted,
                  ]}
                  numberOfLines={1}
                >
                  {`${label} ${statusText}`}
                </Text>
              </View>
            );
          })}
        </View>
        {reasonSummary ? (
          <Text
            style={[styles.elemReasonText, hasFailed && styles.jobError]}
            numberOfLines={2}
          >
            {reasonSummary}
          </Text>
        ) : null}
      </View>
    );
  };

  const renderCompactTemplate = (
    template: AdminPublishedTemplateDto,
    categoryLabel?: string,
    trailing?: React.ReactNode,
    extractedElements?: AdminPublishExtractedElementDto[],
  ) => {
    const metaLine = formatAdminTemplateMetaLine(
      {
        category: template.category,
        categoryLabel: categoryLabel ? sanitizeAdminCopyText(categoryLabel) : undefined,
        durationSec: template.durationSec,
      },
      locale,
    );
    const coverSource = template.thumbPath
      ? { uri: template.thumbPath }
      : (MEDIA_ASSETS.starmiroChineseStyle as number);
    const displayTitle = sanitizeAdminCopyText(template.title) || t('admin.defaultTitle');
    const tagsLine = formatAdminTagLabels(template.tags, locale).join(' ');

    return (
      <View style={styles.jobCardOuter}>
        <View style={styles.jobCardRow}>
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
        {renderExtractedElementsRow(extractedElements)}
      </View>
    );
  };

  const renderJobRow = (job: AdminPublishJobDto) => {
    if (isAdminPublishJobActive(job.status)) {
      if (job.stage === 'extracting_elements' && job.template) {
        return (
          <View key={job.id}>
            {renderCompactTemplate(
              job.template,
              job.category_label,
              <ActivityIndicator size="small" color={accent.primary} />,
              job.extracted_elements,
            )}
          </View>
        );
      }
      return (
        <View key={job.id} style={styles.jobCardOuter}>
          <View style={styles.jobCardRow}>
            <ActivityIndicator size="small" color={accent.primary} />
            <View style={styles.jobMeta}>
              <Text style={styles.jobTitle} numberOfLines={1}>
                {formatAdminPublishJobSourceLabel(job, locale)}
              </Text>
              <Text style={styles.jobSub}>
                {getAdminPublishJobStatusLabel(job.status, job.stage, locale)}
              </Text>
            </View>
          </View>
          {renderExtractedElementsRow(job.extracted_elements)}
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
              job.extracted_elements,
            )}
          </View>
        );
      }
      return (
        <View key={job.id} style={styles.jobCardOuter}>
          <View style={styles.jobCardRow}>
            <View style={styles.jobMeta}>
              <Text style={styles.jobTitle} numberOfLines={1}>
                {formatAdminPublishJobSourceLabel(job, locale)}
              </Text>
              <Text style={styles.jobSub}>
                {getAdminPublishJobStatusLabel(job.status, job.stage, locale)}
              </Text>
            </View>
            <CheckCircle2 size={18} color={COLORS.success} />
          </View>
          {renderExtractedElementsRow(job.extracted_elements)}
        </View>
      );
    }

    if (job.status === 'duplicate') {
      const existing = job.existing_template;
      const dismissBtn = (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('admin.dismissDuplicateA11y')}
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
                {sanitizeAdminCopyText(existing.title) || t('admin.publishedTitle')}
              </Text>
              <Text style={styles.jobSub}>{t('admin.duplicateExists')}</Text>
            </View>
            {dismissBtn}
          </View>
        );
      }
      return (
        <View key={job.id} style={styles.jobCard}>
          <View style={styles.jobMeta}>
            <Text style={styles.jobTitle} numberOfLines={1}>
              {formatAdminPublishJobSourceLabel(job, locale)}
            </Text>
            <Text style={styles.jobSub}>{t('admin.duplicateExists')}</Text>
          </View>
          {dismissBtn}
        </View>
      );
    }

    return (
      <View key={job.id} style={styles.jobCard}>
        <View style={styles.jobMeta}>
          <Text style={styles.jobTitle} numberOfLines={1}>
            {formatAdminPublishJobSourceLabel(job, locale)}
          </Text>
          <Text style={styles.jobError} numberOfLines={2}>
            {sanitizeAdminCopyText(job.error_message ?? '', t('admin.publishFailed'))}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('admin.retryLinkA11y')}
          accessibilityState={{ disabled: submitting }}
          disabled={submitting}
          onPress={() => void handleRetry(job.id)}
          style={({ pressed }) => [
            styles.retryPill,
            submitting && styles.disabledControl,
            pressed && !submitting && styles.pressed,
          ]}
        >
          <Text style={[styles.retryPillText, { color: accent.primary }]}>{t('common.retry')}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('admin.removeFailedA11y')}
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
        label={t('common.close')}
        variant="secondary"
        disabled={loginBusy}
        onPress={handleClose}
        style={{ flex: 1 }}
      />
      <InkButton
        label={loginBusy ? t('admin.awaitingAuth') : t('admin.authorizeWeb')}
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
        label={hasSucceededJob ? t('admin.viewOnHome') : t('common.close')}
        variant="secondary"
        disabled={submitting}
        onPress={hasSucceededJob ? handleViewHome : handleClose}
        style={{ flex: 1 }}
      />
      <InkButton
        label={t('admin.enqueue')}
        variant="primary"
        loading={submitting}
        disabled={submitting || !urlInput.trim()}
        onPress={() => void handleEnqueue()}
        style={{ flex: 1 }}
      />
    </>
  );

  const title = needsScopeUpgrade ? t('admin.titleAuth') : t('me.publishTemplate');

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
            {t('admin.authDesc')}
          </Text>
          {userCodePrompt ? (
            <View style={styles.codeBox}>
              <Text style={styles.codeLabel}>{t('admin.pairCode')}</Text>
              <Text style={styles.codeValue}>{userCodePrompt}</Text>
            </View>
          ) : null}
          {errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}
        </View>
      ) : (
        <View style={styles.body}>
          <View style={styles.inputWrap}>
            <TextInput
              accessibilityLabel={t('admin.urlInputA11y')}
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
              placeholder={t('admin.urlPlaceholder')}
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
                accessibilityLabel={t('workImport.clearLinkA11y')}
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

          <View style={styles.extractSection}>
            <View style={styles.extractHeader}>
              <Text style={styles.extractTitle}>{t('admin.extractTitle')}</Text>
              {selectedElements.length > 0 ? (
                <Text style={[styles.extractCount, { color: accent.primary }]}>
                  {t('admin.selectedCount', { count: selectedElements.length })}
                </Text>
              ) : null}
            </View>
            <View style={styles.extractGrid}>
              {ADMIN_PUBLISH_EXTRACT_ELEMENTS.map((item) => {
                const checked = selectedElements.includes(item.id);
                const itemLabel = getAdminPublishExtractElementLabel(item.id, locale);
                return (
                  <Pressable
                    key={item.id}
                    accessibilityRole="checkbox"
                    accessibilityLabel={t('admin.extractItemA11y', { label: itemLabel })}
                    accessibilityState={{ checked, disabled: submitting }}
                    disabled={submitting}
                    onPress={() =>
                      setSelectedElements((prev) => toggleAdminPublishExtractElement(prev, item.id))
                    }
                    style={({ pressed }) => [
                      styles.extractChip,
                      checked && {
                        backgroundColor: accent.container,
                        borderColor: accent.border,
                      },
                      submitting && styles.disabledControl,
                      pressed && !submitting && styles.pressed,
                    ]}
                  >
                    {checked ? <Check size={14} color={accent.onContainer} /> : null}
                    <Text
                      style={[
                        styles.extractChipText,
                        checked && { color: accent.onContainer, fontWeight: '600' },
                      ]}
                    >
                      {itemLabel}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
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
                  accessibilityLabel={t('admin.closeDuplicateA11y')}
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
                  <Text style={styles.queueTitle}>{t('admin.queueTitle')}</Text>
                  {activeCount > 0 ? (
                    <Text style={[styles.queueCount, { color: accent.primary }]}>
                      {t('admin.processingCount', { count: activeCount })}
                    </Text>
                  ) : null}
                </View>
                {hasFinishedJob ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t('admin.clearDoneA11y')}
                    onPress={clearFinishedJobs}
                    style={({ pressed }) => [styles.clearDoneBtn, pressed && styles.pressed]}
                  >
                    <Text style={styles.clearDoneText}>{t('admin.clearDone')}</Text>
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
  extractSection: {
    gap: SPACING.sm,
  },
  extractHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  extractTitle: {
    ...TYPOGRAPHY.caption,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  extractCount: {
    ...TYPOGRAPHY.micro,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  extractGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  extractChip: {
    minHeight: TOUCH_TARGET_MIN,
    width: '31%',
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  extractChipText: {
    ...TYPOGRAPHY.caption,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  jobCardOuter: {
    ...SQUIRCLE,
    gap: SPACING.sm,
    padding: SPACING.md,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceSoft,
  },
  jobCardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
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
  elemResultBlock: {
    gap: 6,
  },
  elemResultWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  elemBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
  },
  elemBadgeSuccess: {
    backgroundColor: COLORS.successBg,
  },
  elemBadgeError: {
    backgroundColor: COLORS.errorBg,
  },
  elemBadgeText: {
    ...TYPOGRAPHY.micro,
    color: COLORS.textSecondary,
  },
  elemBadgeTextSuccess: {
    color: COLORS.successText,
  },
  elemBadgeTextError: {
    color: COLORS.errorText,
  },
  elemBadgeTextMuted: {
    color: COLORS.textMuted,
  },
  elemReasonText: {
    ...TYPOGRAPHY.micro,
    color: COLORS.textMuted,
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
