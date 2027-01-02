import { ChevronLeft, Copy, Download, Ellipsis, RotateCcw, Undo2 } from 'lucide-react-native';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Keyboard, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { BottomSheetModal } from '@/components/ui/BottomSheetModal';
import { InkButton } from '@/components/ui/InkButton';
import { SpringPressable } from '@/components/ui/SpringPressable';
import {
  openAfterVideoSave, WORK_SHARE_TARGETS, workCaptionPresentation, type WorkShareTarget,
} from '@/domain/influencer/work-post';
import { useT } from '@/i18n';
import { copyTextToClipboard, openExternalShareApp } from '@/services/share/template-share-service';
import { captureProductEvent } from '@/services/analytics/product-analytics';
import { useToastStore } from '@/stores/toast-store';
import { COLORS, RADII, SHARE_APP_TONES, SQUIRCLE, TOUCH_TARGET_MIN, TYPOGRAPHY } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';
import type { WorkCaptionController } from './WorkCaptionAction';

interface WorkCaptionSheetProps {
  mode: 'edit' | 'share';
  caption: WorkCaptionController;
  onClose: () => void;
  onSave: () => Promise<boolean>;
  onSystemShare: () => void;
  saved: boolean;
  saving: boolean;
  saveLabel: string;
  saveNotice: ReactNode;
}

function ShareDestinations({ onChoose, onSystemShare }: {
  onChoose: (app: WorkShareTarget) => void;
  onSystemShare: () => void;
}) {
  const t = useT();
  if (Platform.OS === 'web') {
    return <InkButton label={t('workCaption.systemShare')} variant="secondary" onPress={onSystemShare} />;
  }
  return (
    <View style={styles.apps}>
      {WORK_SHARE_TARGETS.map((app) => {
        const tone = SHARE_APP_TONES[app.id];
        const label = t(`workCaption.${app.id}`);
        return (
          <SpringPressable key={app.id} accessibilityRole="button" accessibilityLabel={label}
            onPress={() => onChoose(app)} containerStyle={styles.flex} style={styles.app}>
            <View style={[styles.badge, { backgroundColor: tone.bg }]}>
              <Text allowFontScaling={false} style={[styles.glyph, { color: tone.fg }]}>{app.badgeText}</Text>
            </View>
            <Text style={styles.appLabel}>{label}</Text>
          </SpringPressable>
        );
      })}
      <SpringPressable accessibilityRole="button" accessibilityLabel={t('workCaption.systemShare')}
        onPress={onSystemShare} containerStyle={styles.flex} style={styles.app}>
        <View style={[styles.badge, { backgroundColor: SHARE_APP_TONES.system.bg }]}>
          <Ellipsis size={23} color={SHARE_APP_TONES.system.fg} />
        </View>
        <Text style={styles.appLabel}>{t('common.more')}</Text>
      </SpringPressable>
    </View>
  );
}

export function WorkCaptionSheet(props: WorkCaptionSheetProps) {
  const { caption, onClose, onSave, saving, saved, saveNotice, mode } = props;
  const t = useT();
  const accent = useThemeAccent();
  const toast = useToastStore((s) => s.show);
  const [destination, setDestination] = useState<WorkShareTarget | null>(null);
  const [opening, setOpening] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const session = useRef(0);
  const launching = useRef(false);
  useEffect(() => () => { session.current += 1; }, []);
  const share = mode === 'share';
  const view = workCaptionPresentation(caption);
  const pending = caption.status === 'generating';
  const editor = view === 'edit';
  const text = caption.draft.trim();
  const app = destination ? t(`workCaption.${destination.id}`) : '';
  const handoff = saved ? t('workCaption.launch', { app }) : t('workCaption.launchAfterSave', { app });
  const saveLabel = saving ? props.saveLabel : saved ? t('workCaption.saved') : t('workCaption.save');
  const error = caption.error === 'in_progress' ? t('workCaption.busy')
    : caption.error === 'unavailable' ? t('workCaption.unavailable')
    : caption.error === 'revision_conflict' ? t('workCaption.revision') : t('workCaption.failed');

  function close() {
    session.current += 1;
    onClose();
  }

  async function copy() {
    if (!text) return;
    Keyboard.dismiss();
    const run = session.current;
    const result = await copyTextToClipboard(text);
    if (session.current === run) {
      if (result.ok) {
        captureProductEvent('work_exported', { media_type: 'video', destination: 'copy_caption' });
      }
      toast(result.ok ? t('common.copied') : t('workCaption.copyFailed'), result.ok ? 'success' : 'error');
    }
  }

  async function openApp() {
    if (!destination || launching.current || saving) return;
    const run = session.current;
    launching.current = true;
    setOpening(true);
    setUnavailable(false);
    try {
      const outcome = await openAfterVideoSave({
        saved, save: onSave, isCurrent: () => run === session.current,
        open: () => openExternalShareApp(destination),
      });
      if (run === session.current && outcome === 'unavailable') {
        setUnavailable(true);
      } else if (run === session.current && outcome === 'opened') {
        captureProductEvent('work_exported', { media_type: 'video', destination: destination.id });
      }
    } finally {
      launching.current = false;
      if (run === session.current) setOpening(false);
    }
  }

  const saveButton = (
    <InkButton label={saveLabel} variant="secondary" disabled={saved} loading={saving}
      loadingLabel={saveLabel} onPress={() => void onSave()} style={styles.flex} />
  );
  const primaryAction = destination ? (
    <InkButton style={styles.flex} label={handoff} loading={opening || saving} loadingLabel={saving ? saveLabel : undefined}
      onPress={() => void openApp()} />
  ) : editor ? (
    <>
      {caption.canGenerate ? (
        <InkButton label={caption.hasGenerated ? t('workCaption.nextLine') : t('workCaption.generate')} variant="secondary" loading={pending}
          icon={<RotateCcw size={16} color={COLORS.textPrimary} />}
          onPress={() => void (caption.status === 'error' ? caption.retry() : caption.hasGenerated ? caption.replace() : caption.generate())}
          style={styles.flex} />
      ) : null}
      <InkButton label={t('workCaption.copyDescription')} icon={<Copy size={16} color={accent.onPrimary} />}
        disabled={!text} onPress={() => void copy()} style={styles.flex} />
    </>
  ) : (
    <>
      {saveButton}
      {view !== 'hidden' ? (
        <InkButton label={view === 'retry' ? t('workCaption.retry') : t('workCaption.generate')}
          style={styles.flex} loading={pending} loadingLabel={t('workCaption.generating')}
          onPress={() => void (view === 'retry' ? caption.retry() : caption.generate())} />
      ) : null}
    </>
  );

  return (
    <BottomSheetModal visible presentation="overlay" onClose={close}
      title={destination ? t('workCaption.launch', { app }) : share ? t('workCaption.share') : t('workCaption.title')}
      headerLeft={destination ? (
        <SpringPressable accessibilityRole="button" accessibilityLabel={t('common.back')} style={styles.back}
          onPress={() => { session.current += 1; setOpening(false); setUnavailable(false); setDestination(null); }}>
          <ChevronLeft size={23} color={COLORS.textPrimary} />
        </SpringPressable>
      ) : undefined}
      footer={primaryAction} footerNotice={share ? saveNotice : undefined}
    >
      {destination ? (
        <View style={styles.block}>
          <Text style={styles.hint}>{saved ? t('workCaption.savedHint', { app }) : t('workCaption.launchHint', { app })}</Text>
          {text ? (
            <View style={[styles.row, styles.ready]}>
              <Text selectable style={[styles.body, styles.flex]}>{text}</Text>
              <SpringPressable onPress={() => void copy()} accessibilityRole="button" style={styles.textButton}>
                <Text style={[styles.link, { color: accent.primary }]}>{t('workCaption.copyDescription')}</Text>
              </SpringPressable>
            </View>
          ) : null}
          {unavailable ? <Text accessibilityRole="alert" style={styles.error}>{t('workCaption.openFailed', { app })}</Text> : null}
        </View>
      ) : (
        <View style={styles.block}>
          {share ? (
            <ShareDestinations onChoose={(target) => { Keyboard.dismiss(); setDestination(target); }}
              onSystemShare={() => { Keyboard.dismiss(); props.onSystemShare(); }} />
          ) : null}
          {editor ? (
            <View>
              {share || caption.hasPrevious ? (
                <View style={styles.editorHeader}>
                  {share ? <Text style={styles.heading}>{t('workCaption.title')}</Text> : null}
                  {caption.hasPrevious ? (
                    <SpringPressable accessibilityRole="button" disabled={pending} style={styles.textButton}
                      onPress={caption.restorePrevious}>
                      <Undo2 size={15} color={accent.primary} />
                      <Text style={[styles.link, { color: accent.primary }]}>{t('workCaption.previous')}</Text>
                    </SpringPressable>
                  ) : null}
                  {share ? (
                    <SpringPressable accessibilityRole="button" disabled={saving || saved}
                      containerStyle={styles.trailing} style={styles.textButton} onPress={() => void onSave()}>
                      {saving ? <ActivityIndicator size="small" color={accent.primary} /> : <Download size={15} color={accent.primary} />}
                      <Text style={[styles.link, { color: accent.primary }]}>{saveLabel}</Text>
                    </SpringPressable>
                  ) : null}
                </View>
              ) : null}
              <TextInput accessibilityLabel={t('workCaption.title')} style={styles.input} multiline
                scrollEnabled value={caption.draft} onChangeText={caption.setDraft}
                placeholder={t('workCaption.placeholder')} placeholderTextColor={COLORS.textMuted}
                selectionColor={accent.primary} textAlignVertical="top" />
            </View>
          ) : null}
          {caption.status === 'error' && caption.canGenerate ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          {caption.storageError ? <Text accessibilityRole="alert" style={styles.error}>{t('workCaption.storage')}</Text> : null}
        </View>
      )}
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  block: { gap: 12 },
  flex: { flex: 1 },
  trailing: { marginLeft: 'auto' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  apps: { flexDirection: 'row', gap: 6, paddingBottom: 10, borderBottomColor: COLORS.borderLight, borderBottomWidth: StyleSheet.hairlineWidth },
  app: { alignItems: 'center', justifyContent: 'center', gap: 7, minHeight: 82 },
  badge: { height: 54, width: 54, borderRadius: RADII.pill, alignItems: 'center', justifyContent: 'center' },
  glyph: { ...TYPOGRAPHY.titleHero, color: COLORS.textPrimary, textAlign: 'center' },
  appLabel: { ...TYPOGRAPHY.caption, color: COLORS.textPrimary, textAlign: 'center' },
  heading: { ...TYPOGRAPHY.label, color: COLORS.textSecondary },
  link: { ...TYPOGRAPHY.caption, fontWeight: '600' },
  editorHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  textButton: { flexDirection: 'row', alignItems: 'center', gap: 4, minWidth: TOUCH_TARGET_MIN, minHeight: TOUCH_TARGET_MIN, justifyContent: 'center' },
  back: { height: TOUCH_TARGET_MIN, width: TOUCH_TARGET_MIN, alignItems: 'center', justifyContent: 'center' },
  ready: { backgroundColor: COLORS.surfaceControl, borderRadius: RADII.card, paddingHorizontal: 14, paddingVertical: 10, ...SQUIRCLE },
  body: { ...TYPOGRAPHY.body, color: COLORS.textPrimary },
  hint: { ...TYPOGRAPHY.body, color: COLORS.textSecondary },
  error: { ...TYPOGRAPHY.label, color: COLORS.errorText },
  input: {
    ...TYPOGRAPHY.body, fontSize: 17, lineHeight: 25, color: COLORS.textPrimary,
    backgroundColor: COLORS.surfaceControl, borderRadius: RADII.card, ...SQUIRCLE,
    paddingHorizontal: 14, paddingVertical: 13, minHeight: 98, maxHeight: 160,
  },
});
