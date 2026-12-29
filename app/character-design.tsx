import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  CharacterDesignWorkbench,
  type CharacterDesignWorkbenchHandle,
} from '@/components/character-design/CharacterDesignWorkbench';
import { OverlayHeader } from '@/components/ui/OverlayHeader';
import { SpringPressable } from '@/components/ui/SpringPressable';
import { useSafeBack } from '@/components/ui/useSafeBack';
import { useT } from '@/i18n';
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { useThemeAccent } from '@/theme/use-theme-accent';

export default function CharacterDesignScreen() {
  const accent = useThemeAccent();
  const t = useT();
  const goBack = useSafeBack('/');
  const workbenchRef = useRef<CharacterDesignWorkbenchHandle>(null);
  const [resultMode, setResultMode] = useState(false);

  const headerActionLabel = resultMode
    ? t('studio.continueTweak')
    : t('common.generate');

  return (
    <View style={styles.root}>
      <OverlayHeader
        title={t('charDesign.title')}
        leftKind="back"
        onLeftPress={() => {
          if (!workbenchRef.current?.handleBackPress()) {
            goBack();
          }
        }}
        rightAccessory={
          <SpringPressable
            accessibilityRole="button"
            accessibilityLabel={headerActionLabel}
            haptic
            onPress={() => workbenchRef.current?.handleHeaderAction()}
            style={
              resultMode
                ? styles.headerSoftPill
                : [styles.headerPrimaryPill, { backgroundColor: accent.primary }]
            }
          >
            <Text
              style={
                resultMode
                  ? styles.headerSoftPillText
                  : [styles.headerPrimaryPillText, { color: accent.onPrimary }]
              }
            >
              {headerActionLabel}
            </Text>
          </SpringPressable>
        }
      />

      <CharacterDesignWorkbench
        workbenchRef={workbenchRef}
        onResultModeChange={setResultMode}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bgApp,
  },
  headerPrimaryPill: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 18,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerPrimaryPillText: {
    fontSize: 14,
    fontWeight: '600',
  },
  headerSoftPill: {
    minHeight: TOUCH_TARGET_MIN,
    paddingHorizontal: 14,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerSoftPillText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
});
