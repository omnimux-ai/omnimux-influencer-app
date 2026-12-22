import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { X } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';
import {
  buildMockPublishedTemplate,
  classifyAdminPublishError,
  formatAdminTagLabels,
  formatAdminTemplateMetaLine,
  sanitizeAdminCopyText,
  validateAdminPublishLinkInput,
  type AdminPublishedTemplateDto,
} from '@/domain/influencer/admin-template-publish';
import { gatewayApi } from '@/services/api/gateway-client';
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

type SheetPhase =
  | { kind: 'input' }
  | { kind: 'success'; template: AdminPublishedTemplateDto; categoryLabel?: string }
  | { kind: 'duplicate'; template: AdminPublishedTemplateDto; message: string };

const mockPublishedByKey = new Map<string, AdminPublishedTemplateDto>();

function AdminPublishTemplateSheetContent({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const accent = useThemeAccent();
  const dataMode = useAuthStore((s) => s.dataMode);
  const token = useAuthStore((s) => s.token);
  const isAdmin = useAuthStore((s) => s.isAdmin);
  const canPublishTemplates = useAuthStore((s) => s.canPublishTemplates);
  const loginBusy = useAuthStore((s) => s.loginBusy);
  const userCodePrompt = useAuthStore((s) => s.userCodePrompt);
  const authorizeAdminTemplatePublish = useAuthStore((s) => s.authorizeAdminTemplatePublish);
  const setExploreCategory = useWorkbenchStore((s) => s.setExploreCategory);
  const loadExploreFeed = useWorkbenchStore((s) => s.loadExploreFeed);

  const [urlInput, setUrlInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [errorTone, setErrorTone] = useState<'error' | 'info'>('error');
  const [forceScopePrompt, setForceScopePrompt] = useState(false);
  const [phase, setPhase] = useState<SheetPhase>({ kind: 'input' });

  const needsScopeUpgrade =
    dataMode === 'live' && isAdmin && (!canPublishTemplates || forceScopePrompt);

  const handleClose = () => {
    if (submitting || loginBusy) return;
    setUrlInput('');
    setErrorText(null);
    setForceScopePrompt(false);
    setPhase({ kind: 'input' });
    onClose();
  };

  const handleResetToInput = () => {
    setUrlInput('');
    setErrorText(null);
    setPhase({ kind: 'input' });
  };

  const handleViewHome = () => {
    setExploreCategory('recommended');
    if (dataMode === 'live' && phase.kind !== 'success') {
      void loadExploreFeed({ category: 'recommended', refresh: true });
    }
    handleClose();
    router.replace('/');
  };

  const handleAuthorizeScope = async () => {
    if (loginBusy) return;
    setErrorText(null);
    const granted = await authorizeAdminTemplatePublish();
    if (granted) {
      setForceScopePrompt(false);
    }
  };

  const handlePublish = async () => {
    if (submitting || loginBusy) return;
    const validated = validateAdminPublishLinkInput(urlInput);
    if (!validated.ok) {
      setErrorText(validated.reason);
      return;
    }

    setErrorText(null);
    setSubmitting(true);

    try {
      if (dataMode === 'mock') {
        await new Promise((resolve) => setTimeout(resolve, 450));
        const existing = mockPublishedByKey.get(validated.dedupeKey);
        if (existing) {
          setPhase({
            kind: 'duplicate',
            template: existing,
            message: '该链接已发布过模板，无需重复发布',
          });
          return;
        }
        const mockRes = buildMockPublishedTemplate(validated);
        mockPublishedByKey.set(validated.dedupeKey, mockRes.template);
        setPhase({
          kind: 'success',
          template: mockRes.template,
          categoryLabel: mockRes.category_label,
        });
        return;
      }

      if (!token) {
        setErrorText('登录状态已过期，请重新登录');
        return;
      }

      const res = await gatewayApi.publishAdminExploreTemplateFromLink(token, {
        url: validated.url,
      });
      setExploreCategory('recommended');
      void loadExploreFeed({ category: 'recommended', refresh: true });
      setPhase({
        kind: 'success',
        template: res.template,
        categoryLabel: res.category_label,
      });
    } catch (err) {
      const outcome = classifyAdminPublishError(err);
      if (outcome.kind === 'duplicate') {
        setPhase({
          kind: 'duplicate',
          template: outcome.duplicate.existingTemplate,
          message: outcome.message,
        });
        return;
      }
      if (outcome.kind === 'scope_required') {
        setForceScopePrompt(true);
        setErrorTone('error');
        setErrorText(outcome.message);
        return;
      }
      setErrorTone(outcome.kind === 'in_progress' ? 'info' : 'error');
      setErrorText(outcome.message);
    } finally {
      setSubmitting(false);
    }
  };

  const renderTemplateSummary = (
    template: AdminPublishedTemplateDto,
    categoryLabel?: string,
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
      <View style={styles.resultCard}>
        <View style={styles.coverFrame}>
          <Image
            source={coverSource}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            contentPosition="top"
          />
        </View>
        <View style={styles.resultMeta}>
          <Text style={styles.resultTitle} numberOfLines={2}>
            {displayTitle}
          </Text>
          {metaLine ? <Text style={styles.resultSub}>{metaLine}</Text> : null}
          {tagsLine ? (
            <Text style={styles.resultTags} numberOfLines={2}>
              {tagsLine}
            </Text>
          ) : null}
        </View>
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
  ) : phase.kind === 'input' ? (
    <>
      <InkButton
        label="取消"
        variant="secondary"
        disabled={submitting}
        onPress={handleClose}
        style={{ flex: 1 }}
      />
      <InkButton
        label="立即发布"
        variant="primary"
        loading={submitting}
        disabled={submitting || !urlInput.trim()}
        onPress={() => void handlePublish()}
        style={{ flex: 1 }}
      />
    </>
  ) : phase.kind === 'duplicate' ? (
    <>
      <InkButton
        label="换一条链接"
        variant="secondary"
        onPress={handleResetToInput}
        style={{ flex: 1 }}
      />
      <InkButton
        label="去首页查看"
        variant="primary"
        onPress={handleViewHome}
        style={{ flex: 1 }}
      />
    </>
  ) : (
    <>
      <InkButton
        label="继续发布"
        variant="secondary"
        onPress={handleResetToInput}
        style={{ flex: 1 }}
      />
      <InkButton
        label="去首页查看"
        variant="primary"
        onPress={handleViewHome}
        style={{ flex: 1 }}
      />
    </>
  );

  const title = needsScopeUpgrade
    ? '授权发布权限'
    : phase.kind === 'success'
      ? '模板已发布'
      : phase.kind === 'duplicate'
        ? '已存在相同模板'
        : '发布模板';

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
      ) : phase.kind === 'input' ? (
        <View style={styles.body}>
          <View style={styles.inputWrap}>
            <TextInput
              accessibilityLabel="模板视频链接输入框"
              value={urlInput}
              editable={!submitting}
              onChangeText={(txt) => {
                setUrlInput(txt);
                if (errorText) setErrorText(null);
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
                hitSlop={6}
                onPress={() => {
                  setUrlInput('');
                  setErrorText(null);
                }}
                style={({ pressed }) => [styles.clearBtn, pressed && styles.pressed]}
              >
                <X size={14} color={COLORS.textSecondary} />
              </Pressable>
            ) : null}
          </View>
          {submitting ? (
            <View style={styles.progressRow}>
              <ActivityIndicator size="small" color={accent.primary} />
              <Text style={styles.progressText}>正在解析视频并自动识别标签</Text>
            </View>
          ) : null}
          {errorText ? (
            <Text style={[styles.errorText, errorTone === 'info' && styles.infoText]}>
              {errorText}
            </Text>
          ) : null}
        </View>
      ) : (
        <View style={styles.body}>
          {phase.kind === 'duplicate' ? (
            <Text style={styles.hintText}>{phase.message}</Text>
          ) : null}
          {renderTemplateSummary(
            phase.template,
            phase.kind === 'success' ? phase.categoryLabel : undefined,
          )}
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
    minHeight: 108,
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
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  progressText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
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
    color: COLORS.textSecondary,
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
  resultCard: {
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
    width: 72,
    aspectRatio: 3 / 4,
    borderRadius: 6,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.mediaEdge,
    backgroundColor: COLORS.surfaceMedia,
  },
  resultMeta: {
    flex: 1,
    gap: 6,
  },
  resultTitle: {
    ...TYPOGRAPHY.cardTitle,
    color: COLORS.textPrimary,
  },
  resultSub: {
    ...TYPOGRAPHY.caption,
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  resultTags: {
    ...TYPOGRAPHY.micro,
    color: COLORS.textMuted,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
