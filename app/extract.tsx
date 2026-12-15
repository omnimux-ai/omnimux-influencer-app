import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Check, Download, Play } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { GradientScrim } from '@/components/ui/GradientScrim';
import { InkButton } from '@/components/ui/InkButton';
import { OverlayHeader } from '@/components/ui/OverlayHeader';
import { TaskVideoPlayer } from '@/components/ui/TaskVideoPlayer';
import {
  classifyExtractUrl,
  formatVariantLabel,
  isResearchMediaExpired,
} from '@/domain/influencer/research-video';
import { saveMediaToPhotoLibrary } from '@/services/api/media-save-service';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII } from '@/theme/tokens';

const DEMO_SAMPLE_URLS = [
  'https://v.douyin.com/starmiro-demo-kpop12s/',
  'https://weixin.qq.com/sph/APtsHSVBEW',
  'http://xhslink.com/starmiro-knit',
  'https://www.bilibili.com/video/BV1M1421t7hT',
];

const RESULT_SCRIM_STOPS = [
  { offset: '0%', color: COLORS.bgApp, opacity: 0 },
  { offset: '55%', color: COLORS.bgApp, opacity: 0 },
  { offset: '100%', color: COLORS.bgApp, opacity: 0.78 },
];

export default function ExtractModalScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    url?: string;
    from?: string;
    autoExtract?: string;
  }>();
  const dataMode = useAuthStore((s) => s.dataMode);
  const showToast = useToastStore((s) => s.show);

  const extractedVideo = useWorkbenchStore((s) => s.extractedVideo);
  const extracting = useWorkbenchStore((s) => s.extracting);
  const extractError = useWorkbenchStore((s) => s.extractError);
  const extractVideoFromUrl = useWorkbenchStore((s) => s.extractVideoFromUrl);
  const selectExtractedVariant = useWorkbenchStore((s) => s.selectExtractedVariant);
  const ensureExtractedVideoCached = useWorkbenchStore((s) => s.ensureExtractedVideoCached);
  const handoffExtractedToRemake = useWorkbenchStore((s) => s.handoffExtractedToRemake);
  const markExtractedSaved = useWorkbenchStore((s) => s.markExtractedSaved);
  const clearExtractError = useWorkbenchStore((s) => s.clearExtractError);

  const incomingParamUrl = typeof params.url === 'string' ? params.url.trim() : '';
  const [urlDraft, setUrlDraft] = useState<{ base: string; value: string }>(() => ({
    base: incomingParamUrl,
    value: incomingParamUrl,
  }));
  const urlInput = urlDraft.base === incomingParamUrl ? urlDraft.value : incomingParamUrl;
  const setUrlInput = useCallback(
    (next: string) => {
      setUrlDraft({ base: incomingParamUrl, value: next });
    },
    [incomingParamUrl],
  );

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [localBusy, setLocalBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [preparingRemake, setPreparingRemake] = useState(false);
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const [failedCoverKey, setFailedCoverKey] = useState<string | null>(null);
  const [sampleIdx, setSampleIdx] = useState(0);

  const handledAutoUrlRef = useRef<string | null>(null);

  const activeMediaKey = extractedVideo
    ? `${extractedVideo.id}:${extractedVideo.selectedQuality}`
    : '';
  const playingPreview = Boolean(activeMediaKey && playingKey === activeMediaKey);
  const coverFailed = Boolean(activeMediaKey && failedCoverKey === activeMediaKey);

  const runExtract = useCallback(
    async (raw: string) => {
      Keyboard.dismiss();
      const trimmed = raw.trim();
      if (!trimmed) {
        clearExtractError();
        setErrorMsg('请先输入或粘贴视频链接');
        return;
      }
      setErrorMsg(null);
      clearExtractError();
      setLocalBusy(true);
      try {
        const res = await extractVideoFromUrl(trimmed);
        if (!res.ok && res.reason) {
          setErrorMsg(res.reason);
        }
      } finally {
        setLocalBusy(false);
      }
    },
    [extractVideoFromUrl, clearExtractError],
  );

  useEffect(() => {
    return () => {
      clearExtractError();
    };
  }, [clearExtractError]);

  useEffect(() => {
    if (!incomingParamUrl || params.autoExtract !== '1') return;
    if (handledAutoUrlRef.current === incomingParamUrl) return;
    handledAutoUrlRef.current = incomingParamUrl;
    void extractVideoFromUrl(incomingParamUrl).then((res) => {
      if (!res.ok && res.reason) {
        setErrorMsg(res.reason);
      }
    });
  }, [incomingParamUrl, params.autoExtract, extractVideoFromUrl]);

  const recognizedPlatform = useMemo(() => {
    if (!urlInput.trim()) return null;
    const classified = classifyExtractUrl(urlInput);
    return classified.ok ? classified.label : null;
  }, [urlInput]);

  const busy = extracting || localBusy;

  const cachedLocalUri = extractedVideo
    ? extractedVideo.cachedLocalUris?.[extractedVideo.selectedQuality || 'default']
    : undefined;

  const playableUri = useMemo(() => {
    if (!extractedVideo || extractedVideo.isMock) return null;
    if (cachedLocalUri) return cachedLocalUri;
    if (
      extractedVideo.streamUrl &&
      (extractedVideo.platformKey === 'direct' || !isResearchMediaExpired(extractedVideo.expiresAt))
    ) {
      return extractedVideo.streamUrl;
    }
    return null;
  }, [extractedVideo, cachedLocalUri]);

  const metaLine = useMemo(() => {
    if (!extractedVideo) return '';
    const parts: string[] = [extractedVideo.platform];
    const shortSide =
      extractedVideo.width && extractedVideo.height
        ? Math.min(extractedVideo.width, extractedVideo.height)
        : null;
    if (shortSide) {
      parts.push(shortSide >= 1080 ? '1080p' : `${shortSide}p`);
    } else if (extractedVideo.isMock) {
      parts.push('1080p');
    }
    if (extractedVideo.durationSec != null) {
      parts.push(`${extractedVideo.durationSec}s`);
    }
    if (extractedVideo.platformKey !== 'direct') {
      parts.push('无水印');
    }
    return parts.join(' ');
  }, [extractedVideo]);

  const handleSaveToAlbum = async () => {
    if (!extractedVideo || saving || preparingRemake) return;
    setSaving(true);
    try {
      if (!extractedVideo.isMock && (dataMode === 'live' || extractedVideo.platformKey === 'direct')) {
        const cached = await ensureExtractedVideoCached();
        await saveMediaToPhotoLibrary({ source: cached.localUri, mediaKind: 'video' });
        markExtractedSaved(true);
        showToast('已将视频保存至系统相册', 'success');
      } else {
        await saveMediaToPhotoLibrary({
          source: extractedVideo.coverAsset,
          mediaKind: 'image',
        });
        markExtractedSaved(true);
        showToast('演示模式已将封面图保存至系统相册', 'success');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '保存失败，请重试', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUseForRemake = async () => {
    if (!extractedVideo || preparingRemake || saving) return;
    setPreparingRemake(true);
    try {
      const res = await handoffExtractedToRemake();
      if (res.ok) {
        if (params.from === 'remake') {
          router.back();
        } else {
          router.replace('/remake');
        }
      } else if (res.reason) {
        setErrorMsg(res.reason);
      }
    } finally {
      setPreparingRemake(false);
    }
  };

  const coverSource =
    extractedVideo && !coverFailed && extractedVideo.coverUrl
      ? { uri: extractedVideo.coverUrl }
      : extractedVideo?.coverAsset;

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.root}
    >
      <OverlayHeader
        title="视频提取"
        leftKind="close"
        onLeftPress={() => router.back()}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.panelCard}>
          <View style={styles.panelHead}>
            <View style={styles.titleWithBadge}>
              <Text style={styles.panelTitle}>视频链接</Text>
              {recognizedPlatform ? (
                <View style={styles.platformBadge}>
                  <Text style={styles.platformBadgeText}>{recognizedPlatform}</Text>
                </View>
              ) : null}
            </View>
            <View style={styles.headActions}>
              {urlInput.trim().length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setUrlInput('');
                    setErrorMsg(null);
                    clearExtractError();
                  }}
                  style={({ pressed }) => [styles.chipBtn, pressed && styles.pressed]}
                >
                  <Text style={styles.chipText}>清空</Text>
                </Pressable>
              ) : null}
              {dataMode === 'mock' ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    const nextUrl = DEMO_SAMPLE_URLS[sampleIdx % DEMO_SAMPLE_URLS.length];
                    setSampleIdx((i) => i + 1);
                    setUrlInput(nextUrl);
                    setErrorMsg(null);
                    clearExtractError();
                  }}
                  style={({ pressed }) => [styles.chipBtn, pressed && styles.pressed]}
                >
                  <Text style={styles.chipText}>示例链接</Text>
                </Pressable>
              ) : null}
            </View>
          </View>

          <TextInput
            value={urlInput}
            onChangeText={(txt) => {
              setUrlInput(txt);
              if (txt.trim().length > 0) {
                setErrorMsg(null);
                clearExtractError();
              }
            }}
            placeholder="粘贴抖音、视频号、小红书、TikTok 等链接或分享文案"
            placeholderTextColor={COLORS.textMuted}
            multiline
            style={styles.textarea}
          />

          {errorMsg || extractError ? (
            <Text style={styles.errorText}>{errorMsg || extractError}</Text>
          ) : null}

          <InkButton
            label={busy ? '提取中' : '提取视频'}
            loading={busy}
            disabled={busy}
            onPress={() => void runExtract(urlInput)}
          />
        </View>

        {extractedVideo ? (
          <View style={styles.panelCard}>
            <View style={styles.panelHead}>
              <Text style={styles.panelTitle}>提取成片</Text>
              <Text style={styles.panelHint}>{metaLine}</Text>
            </View>

            <View style={styles.resultCoverBox}>
              {playingPreview && playableUri ? (
                <>
                  <TaskVideoPlayer uri={playableUri} />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="返回封面"
                    hitSlop={8}
                    onPress={() => setPlayingKey(null)}
                    style={({ pressed }) => [styles.previewBackBtn, pressed && styles.pressed]}
                  >
                    <Text style={styles.glassBadgeText}>封面</Text>
                  </Pressable>
                </>
              ) : (
                <>
                  <Image
                    source={coverSource}
                    onError={() => setFailedCoverKey(activeMediaKey)}
                    style={styles.resultCoverMedia}
                    contentFit="contain"
                    contentPosition="center"
                  />
                  <GradientScrim stops={RESULT_SCRIM_STOPS} />
                  <View style={styles.resultOverlay}>
                    <View style={styles.badgeRow}>
                      {extractedVideo.durationSec != null ? (
                        <View style={styles.glassBadge}>
                          <Text style={styles.glassBadgeText}>{extractedVideo.durationSec}s</Text>
                        </View>
                      ) : (
                        <View />
                      )}
                      <View style={styles.glassBadge}>
                        <Text style={styles.glassBadgeText}>
                          {extractedVideo.platformKey === 'direct'
                            ? '直链原片'
                            : `${extractedVideo.platform}无水印`}
                        </Text>
                      </View>
                    </View>

                    {playableUri ? (
                      <View style={styles.playCenterWrap}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="播放试看"
                          onPress={() => setPlayingKey(activeMediaKey)}
                          style={({ pressed }) => [styles.playCircleBtn, pressed && styles.pressed]}
                        >
                          <Play size={20} color={COLORS.textPrimary} fill={COLORS.textPrimary} />
                        </Pressable>
                      </View>
                    ) : null}

                    <Text style={styles.resultTitle} numberOfLines={1}>
                      {extractedVideo.title}
                    </Text>
                  </View>
                </>
              )}
            </View>

            {extractedVideo.variants.length > 1 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.variantRow}
              >
                {extractedVideo.variants.map((variant) => {
                  const selected = variant.spec === extractedVideo.selectedQuality;
                  return (
                    <Pressable
                      key={variant.spec}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() => selectExtractedVariant(variant.spec)}
                      style={({ pressed }) => [
                        styles.variantChip,
                        selected && styles.variantChipActive,
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text
                        style={[
                          styles.variantChipText,
                          selected && styles.variantChipTextActive,
                        ]}
                      >
                        {formatVariantLabel(variant)}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}

            {extractedVideo.warnings.length > 0 ? (
              <View style={styles.warningBox}>
                <Text style={styles.warningText}>{extractedVideo.warnings[0]}</Text>
              </View>
            ) : null}

            <View style={styles.btnRow}>
              <InkButton
                label={preparingRemake ? '准备中' : '去拍同款'}
                variant="secondary"
                loading={preparingRemake}
                disabled={saving || preparingRemake}
                onPress={() => void handleUseForRemake()}
                style={{ flex: 1 }}
              />
              <InkButton
                label={extractedVideo.savedToAlbum ? '已存相册' : '保存到相册'}
                loading={saving}
                disabled={saving || preparingRemake}
                icon={
                  extractedVideo.savedToAlbum ? (
                    <Check size={16} color={COLORS.textOnInk} />
                  ) : (
                    <Download size={16} color={COLORS.textOnInk} />
                  )
                }
                onPress={() => void handleSaveToAlbum()}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bgApp,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    gap: 12,
  },
  panelCard: {
    padding: 14,
    borderRadius: RADII.card,
    backgroundColor: COLORS.surfaceCard,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    gap: 10,
  },
  panelHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleWithBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  platformBadge: {
    height: 22,
    paddingHorizontal: 8,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.brandRoseBg,
    borderWidth: 1,
    borderColor: COLORS.brandRoseBorder,
    justifyContent: 'center',
  },
  platformBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.brandRose,
  },
  panelTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  panelHint: {
    fontSize: 13,
    color: COLORS.textMuted,
    fontVariant: ['tabular-nums'],
  },
  headActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chipBtn: {
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    justifyContent: 'center',
  },
  chipText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  textarea: {
    minHeight: 78,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    backgroundColor: COLORS.surfaceSoft,
    color: COLORS.textPrimary,
    fontSize: 16,
    textAlignVertical: 'top',
  },
  errorText: {
    fontSize: 13,
    color: COLORS.error,
  },
  resultCoverBox: {
    height: 220,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceMedia,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  resultCoverMedia: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
  },
  resultOverlay: {
    flex: 1,
    padding: 10,
    justifyContent: 'space-between',
  },
  badgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  glassBadge: {
    height: 26,
    paddingHorizontal: 10,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(9, 9, 11, 0.68)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    justifyContent: 'center',
  },
  glassBadgeText: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  playCenterWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  playCircleBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(9, 9, 11, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewBackBtn: {
    position: 'absolute',
    top: 10,
    right: 10,
    height: 28,
    paddingHorizontal: 10,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(9, 9, 11, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    justifyContent: 'center',
  },
  resultTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  variantRow: {
    gap: 8,
  },
  variantChip: {
    minHeight: 32,
    paddingHorizontal: 12,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    justifyContent: 'center',
  },
  variantChipActive: {
    backgroundColor: COLORS.brandRoseBg,
    borderColor: COLORS.brandRoseBorder,
  },
  variantChipText: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  variantChipTextActive: {
    color: COLORS.brandRose,
    fontWeight: '600',
  },
  warningBox: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: COLORS.surfaceSoft,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  warningText: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
