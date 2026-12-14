import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { Check, Download } from 'lucide-react-native';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { InkButton } from '@/components/ui/InkButton';
import { OverlayHeader } from '@/components/ui/OverlayHeader';
import { isDirectVideoDownloadUrl } from '@/domain/influencer/media-save';
import { saveMediaToPhotoLibrary } from '@/services/api/media-save-service';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS, RADII } from '@/theme/tokens';

export default function ExtractModalScreen() {
  const router = useRouter();
  const dataMode = useAuthStore((s) => s.dataMode);
  const token = useAuthStore((s) => s.token);
  const showToast = useToastStore((s) => s.show);
  const extractedVideo = useWorkbenchStore((s) => s.extractedVideo);
  const extractVideoFromUrl = useWorkbenchStore((s) => s.extractVideoFromUrl);
  const markExtractedSaved = useWorkbenchStore((s) => s.markExtractedSaved);
  const prepareRemake = useWorkbenchStore((s) => s.prepareRemake);

  const [urlInput, setUrlInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleExtract = () => {
    const trimmed = urlInput.trim();
    if (!trimmed) {
      setErrorMsg('请先输入或粘贴视频链接');
      return;
    }
    setErrorMsg(null);
    setBusy(true);
    setTimeout(() => {
      extractVideoFromUrl(trimmed);
      setBusy(false);
    }, 220);
  };

  const handleSaveToAlbum = async () => {
    if (!extractedVideo || saving) return;
    const raw = extractedVideo.url.trim();
    const isDirectVideo = isDirectVideoDownloadUrl(raw);
    if (!isDirectVideo && dataMode === 'live') {
      showToast('短链解析暂未接入，仅支持直链 MP4 或 MOV 保存', 'info');
      return;
    }

    setSaving(true);
    try {
      if (isDirectVideo) {
        await saveMediaToPhotoLibrary({ source: raw, mediaKind: 'video', token });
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

  const handleUseForRemake = () => {
    if (!extractedVideo) return;
    const raw = extractedVideo.url.trim();
    const isDirectVideoUrl = /^https?:\/\/.+\.(mp4|mov)(\?|#|$)/i.test(raw);
    prepareRemake({
      video: {
        uri: isDirectVideoUrl ? raw : `mock://extracted-${extractedVideo.title}.mp4`,
        fileName: extractedVideo.title,
        container: /\.mov(\?|#|$)/i.test(raw) ? 'mov' : 'mp4',
        durationSec: extractedVideo.durationSec,
        rawDurationSec: extractedVideo.durationSec,
        width: 1080,
        height: 1920,
        cover: extractedVideo.coverAsset,
      },
    });
    router.replace('/remake');
  };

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
            <Text style={styles.panelTitle}>视频链接</Text>
            <View style={styles.headActions}>
              {urlInput.trim().length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setUrlInput('');
                    setErrorMsg(null);
                  }}
                  style={({ pressed }) => [styles.chipBtn, pressed && styles.pressed]}
                >
                  <Text style={styles.chipText}>清空</Text>
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setUrlInput('https://v.douyin.com/starmiro-demo-kpop12s/');
                  setErrorMsg(null);
                }}
                style={({ pressed }) => [styles.chipBtn, pressed && styles.pressed]}
              >
                <Text style={styles.chipText}>示例链接</Text>
              </Pressable>
            </View>
          </View>

          <TextInput
            value={urlInput}
            onChangeText={(txt) => {
              setUrlInput(txt);
              if (txt.trim().length > 0) setErrorMsg(null);
            }}
            placeholder="粘贴抖音、小红书或快手视频链接"
            placeholderTextColor={COLORS.textMuted}
            multiline
            style={styles.textarea}
          />

          {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

          <InkButton
            label={busy ? '提取中' : '提取视频'}
            loading={busy}
            onPress={handleExtract}
          />
        </View>

        {extractedVideo ? (
          <View style={styles.panelCard}>
            <View style={styles.panelHead}>
              <Text style={styles.panelTitle}>提取成片</Text>
              <Text style={styles.panelHint}>
                {extractedVideo.platform} 1080p {extractedVideo.durationSec}s 无水印
              </Text>
            </View>

            <View style={styles.resultCoverBox}>
              <Image
                source={extractedVideo.coverAsset}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                contentPosition="top"
              />
              <View style={styles.resultOverlay}>
                <View style={styles.badgeRow}>
                  <View style={styles.glassBadge}>
                    <Text style={styles.glassBadgeText}>{extractedVideo.durationSec}s</Text>
                  </View>
                  <View style={styles.glassBadge}>
                    <Text style={styles.glassBadgeText}>
                      {extractedVideo.platform === '无水印' ? '无水印原片' : `${extractedVideo.platform}无水印`}
                    </Text>
                  </View>
                </View>
                <Text style={styles.resultTitle} numberOfLines={1}>
                  {extractedVideo.title}
                </Text>
              </View>
            </View>

            <View style={styles.btnRow}>
              <InkButton
                label="去拍同款"
                variant="secondary"
                onPress={handleUseForRemake}
                style={{ flex: 1 }}
              />
              <InkButton
                label={extractedVideo.savedToAlbum ? '已存相册' : '保存到相册'}
                loading={saving}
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
    height: 192,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: COLORS.surfaceMedia,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  resultOverlay: {
    flex: 1,
    padding: 10,
    backgroundColor: 'rgba(9, 9, 11, 0.36)',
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
  resultTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
  },
  pressed: {
    transform: [{ scale: 0.96 }],
  },
});
