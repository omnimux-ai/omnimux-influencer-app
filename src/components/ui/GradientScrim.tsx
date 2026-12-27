import { memo, useMemo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import {
  compileGradientScrimCss,
  type GradientScrimStop,
} from '@/domain/influencer/gradient-scrim';

export type GradientStop = GradientScrimStop;

interface GradientScrimProps {
  stops: readonly GradientStop[];
  direction?: 'vertical' | 'horizontal';
  style?: StyleProp<ViewStyle>;
}

/**
 * Zero-bitmap linear gradient overlay rendered by React Native 0.88 Fabric's
 * native `CAGradientLayer` on iOS (`RCTLinearGradient`) and CSS `linear-gradient` on Web.
 */
export const GradientScrim = memo(function GradientScrim(props: GradientScrimProps) {
  const direction = props.direction ?? 'vertical';
  const backgroundImage = useMemo(
    () => compileGradientScrimCss(props.stops, direction),
    [props.stops, direction],
  );
  if (!backgroundImage) {
    return null;
  }
  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        { backgroundImage } as unknown as ViewStyle,
        props.style,
      ]}
    />
  );
});
