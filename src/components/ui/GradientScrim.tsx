import { useId } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

export interface GradientStop {
  offset: string;
  color: string;
  opacity: number;
}

interface GradientScrimProps {
  stops: GradientStop[];
  direction?: 'vertical' | 'horizontal';
  style?: ViewStyle;
}

export function GradientScrim(props: GradientScrimProps) {
  const gradId = useId();
  const isHorizontal = props.direction === 'horizontal';
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, props.style]}>
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient
            id={gradId}
            x1="0%"
            y1="0%"
            x2={isHorizontal ? '100%' : '0%'}
            y2={isHorizontal ? '0%' : '100%'}
          >
            {props.stops.map((s) => (
              <Stop
                key={s.offset}
                offset={s.offset}
                stopColor={s.color}
                stopOpacity={s.opacity}
              />
            ))}
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${gradId})`} />
      </Svg>
    </View>
  );
}
