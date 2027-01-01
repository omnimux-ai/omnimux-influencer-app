import * as Haptics from 'expo-haptics';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, Platform } from 'react-native';
import { useExclusiveGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import {
  beginFrameDrag,
  frameTimeAtX,
  frameXAtTime,
  moveFrameDrag,
  type FrameDrag,
} from '@/domain/influencer/frame-scrub';
import type { createFrameScrubPlayback } from '@/services/media/frame-scrub-playback';
import { MOTION_SPRINGS } from '@/theme/tokens';
import { useAccessibilityPrefs } from './useAccessibilityPrefs';

type TouchPoint = { x: number; y: number };

// RNGH v3 sends Animated updates nested under handlerData, while state events are flat.
function useAnimatedPanUpdate(fingerX: Animated.Value, preview: (point: TouchPoint) => void) {
  return useMemo(
    () =>
      Animated.event<{ handlerData: TouchPoint }>(
        [{ nativeEvent: { handlerData: { x: fingerX } } }],
        {
          useNativeDriver: Platform.OS !== 'web',
          listener: ({ nativeEvent }) => preview(nativeEvent.handlerData),
        },
      ),
    [fingerX, preview],
  );
}

export function useFrameScrubGesture(
  playback: ReturnType<typeof createFrameScrubPlayback>,
  timeSec: number,
  durationSec: number,
) {
  const [width, setWidth] = useState(0);
  const [fine, setFine] = useState(false);
  const { reduceMotion } = useAccessibilityPrefs();
  const start = useRef<TouchPoint | null>(null);
  const active = useRef<FrameDrag | null>(null);
  const [fingerX] = useState(() => new Animated.Value(0));
  const [offset] = useState(() => new Animated.Value(0));
  const [rate] = useState(() => new Animated.Value(1));
  const [lift] = useState(() => new Animated.Value(0));

  // Keep the playhead on the native event path, even when decoding is behind.
  const translateX = useMemo(
    () =>
      Animated.add(Animated.multiply(fingerX, rate), offset).interpolate({
        inputRange: [0, Math.max(1, width)],
        outputRange: [0, Math.max(0, width - 5)],
        extrapolate: 'clamp',
      }),
    [fingerX, offset, rate, width],
  );

  useLayoutEffect(() => {
    if (!active.current) fingerX.setValue(frameXAtTime(timeSec, width, durationSec));
  }, [durationSec, fingerX, timeSec, width]);

  const animateGrip = (held: boolean) => {
    lift.stopAnimation();
    if (reduceMotion) {
      lift.setValue(0);
      return;
    }
    Animated.spring(lift, { ...MOTION_SPRINGS.tactile, toValue: held ? 1 : 0 }).start();
  };

  const preview = useCallback(({ x, y }: TouchPoint) => {
    const drag = active.current;
    if (!drag || !Number.isFinite(x) || !Number.isFinite(y)) return;
    const next = moveFrameDrag(drag, x, y, width);
    if (next.drag !== drag) {
      active.current = next.drag;
      rate.setValue(next.drag.rate);
      offset.setValue(next.drag.offset);
      setFine(next.drag.rate < 1);
      void Haptics.selectionAsync().catch(() => undefined);
    }
    playback.preview(frameTimeAtX(next.x, width, playback.durationSec));
  }, [offset, playback, rate, width]);

  const onUpdate = useAnimatedPanUpdate(fingerX, preview);
  const pan = usePanGesture({
    enabled: width > 0,
    useAnimated: true,
    maxPointers: 1,
    activeOffsetX: [-3, 3],
    failOffsetY: [-8, 8],
    shouldCancelWhenOutside: false,
    onBegin: ({ x, y }) => {
      start.current = { x, y };
    },
    onActivate: (event) => {
      const down = start.current ?? event;
      playback.beginScrub();
      const head = frameXAtTime(playback.timeSec, width, playback.durationSec);
      active.current = beginFrameDrag(down.x, down.y, head);
      offset.setValue(active.current.offset);
      animateGrip(true);
      void Haptics.selectionAsync().catch(() => undefined);
      preview(event);
    },
    onUpdate,
    onFinalize: (event) => {
      start.current = null;
      const drag = active.current;
      if (!drag) return;
      active.current = null;
      // A lift can arrive beyond the last move. Cancellation coordinates are unreliable.
      const target = event.canceled || !Number.isFinite(event.x)
        ? undefined
        : frameTimeAtX(moveFrameDrag(drag, event.x, event.y, width).x, width, playback.durationSec);
      playback.commit(target);
      rate.setValue(1);
      offset.setValue(0);
      fingerX.setValue(frameXAtTime(playback.timeSec, width, playback.durationSec));
      animateGrip(false);
      setFine(false);
    },
  });
  const tap = useTapGesture({
    enabled: width > 0,
    disableReanimated: true,
    maxDistance: 8,
    onDeactivate: ({ x, canceled }) => {
      if (canceled || !Number.isFinite(x)) return;
      playback.commit(frameTimeAtX(x, width, playback.durationSec));
      void Haptics.selectionAsync().catch(() => undefined);
    },
  });

  const gesture = useExclusiveGestures(pan, tap);
  return { gesture, translateX, lift, fine, setWidth };
}
