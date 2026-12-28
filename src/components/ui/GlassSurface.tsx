import { BlurView } from 'expo-blur';
import {
  GlassView,
  isGlassEffectAPIAvailable,
  isLiquidGlassAvailable,
} from 'expo-glass-effect';
import { memo, type ReactNode } from 'react';
import {
  Platform,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { MATERIALS, SQUIRCLE, type GlassMaterialVariant } from '@/theme/tokens';
import { useAccessibilityPrefs } from './useAccessibilityPrefs';

interface GlassSurfaceProps {
  variant?: GlassMaterialVariant;
  interactive?: boolean;
  /**
   * Set to false whenever this surface sits inside an ancestor animated to `opacity: 0`,
   * because native iOS 26 GlassView breaks rendering after zero-opacity transitions.
   */
  allowLiquidGlass?: boolean;
  tintColor?: string;
  style?: StyleProp<ViewStyle>;
  onLayout?: (event: LayoutChangeEvent) => void;
  children?: ReactNode;
}

let cachedLiquidGlassSupport: boolean | null = null;

function canUseNativeLiquidGlass(): boolean {
  if (Platform.OS !== 'ios') return false;
  if (cachedLiquidGlassSupport !== null) return cachedLiquidGlassSupport;
  try {
    const apiOk =
      typeof isGlassEffectAPIAvailable === 'function' ? isGlassEffectAPIAvailable() : false;
    const liquidOk =
      typeof isLiquidGlassAvailable === 'function' ? isLiquidGlassAvailable() : false;
    cachedLiquidGlassSupport = Boolean(apiOk && liquidOk);
  } catch {
    cachedLiquidGlassSupport = false;
  }
  return cachedLiquidGlassSupport;
}

/**
 * Floating-chrome-only optical material container.
 * Uses iOS 26+ Liquid Glass -> older iOS BlurView -> Web backdrop-filter -> Android / Reduce Transparency solid fallback.
 * Never mount over ordinary content cards, list rows, or full-screen backgrounds.
 */
export const GlassSurface = memo(function GlassSurface(props: GlassSurfaceProps) {
  const variant = props.variant ?? 'chrome';
  const allowLiquidGlass = props.allowLiquidGlass ?? true;
  const { reduceTransparency } = useAccessibilityPrefs();
  const spec = MATERIALS[variant];

  if (reduceTransparency || Platform.OS === 'android') {
    return (
      <View
        onLayout={props.onLayout}
        style={[
          SQUIRCLE,
          styles.clip,
          { backgroundColor: spec.solidFallback },
          props.style,
        ]}
      >
        {props.children}
      </View>
    );
  }

  if (Platform.OS === 'web') {
    const webGlassStyle = {
      backgroundColor: spec.webTint,
      backdropFilter: spec.webBackdrop,
      WebkitBackdropFilter: spec.webBackdrop,
    } as unknown as ViewStyle;

    return (
      <View onLayout={props.onLayout} style={[SQUIRCLE, styles.clip, webGlassStyle, props.style]}>
        {props.children}
      </View>
    );
  }

  if (allowLiquidGlass && canUseNativeLiquidGlass()) {
    return (
      <GlassView
        onLayout={props.onLayout}
        colorScheme="dark"
        glassEffectStyle={spec.liquidGlassStyle}
        isInteractive={Boolean(props.interactive)}
        tintColor={props.tintColor ?? spec.glassTint}
        style={[SQUIRCLE, styles.clip, props.style]}
      >
        {props.children}
      </GlassView>
    );
  }

  return (
    <View onLayout={props.onLayout} style={[SQUIRCLE, styles.clip, props.style]}>
      <BlurView
        intensity={spec.blurIntensity}
        tint="systemChromeMaterialDark"
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: props.tintColor ?? spec.tintOverlay }]}
      />
      {props.children}
    </View>
  );
});

const styles = StyleSheet.create({
  clip: {
    overflow: 'hidden',
  },
});
