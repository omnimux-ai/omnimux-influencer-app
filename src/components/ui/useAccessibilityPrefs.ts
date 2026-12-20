import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

export interface AccessibilityPrefs {
  reduceMotion: boolean;
  reduceTransparency: boolean;
}

/**
 * Subscribes to system Reduce Motion and Reduce Transparency preferences with safe unmount guards.
 */
export function useAccessibilityPrefs(): AccessibilityPrefs {
  const [reduceMotion, setReduceMotion] = useState(false);
  const [reduceTransparency, setReduceTransparency] = useState(false);

  useEffect(() => {
    let active = true;

    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) setReduceMotion(Boolean(enabled));
      })
      .catch(() => undefined);

    if (typeof AccessibilityInfo.isReduceTransparencyEnabled === 'function') {
      AccessibilityInfo.isReduceTransparencyEnabled()
        .then((enabled) => {
          if (active) setReduceTransparency(Boolean(enabled));
        })
        .catch(() => undefined);
    }

    const motionSub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (enabled) => {
      setReduceMotion(Boolean(enabled));
    });
    const transparencySub = AccessibilityInfo.addEventListener?.(
      'reduceTransparencyChanged',
      (enabled) => {
        setReduceTransparency(Boolean(enabled));
      },
    );

    return () => {
      active = false;
      motionSub?.remove?.();
      transparencySub?.remove?.();
    };
  }, []);

  return { reduceMotion, reduceTransparency };
}
