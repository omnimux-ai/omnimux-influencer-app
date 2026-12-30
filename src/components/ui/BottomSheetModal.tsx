import { X } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  Animated,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  DEFAULT_OVERLAY_FULLSCREEN_OFFSET_PT,
  DEFAULT_OVERLAY_SHEET_OPEN_OFFSET_PT,
  computeFocusedInputScrollOffset,
  computeKeyboardSheetMaxHeight,
  computeOverlaySheetCloseTranslateY,
} from '@/domain/influencer/sheet-keyboard';
import { useT } from '@/i18n';
import { useToastStore } from '@/stores/toast-store';
import {
  COLORS,
  MOTION_SPRINGS,
  RADII,
  SQUIRCLE,
  TOUCH_TARGET_MIN,
  TYPOGRAPHY,
} from '@/theme/tokens';
import { SpringPressable } from './SpringPressable';
import { ToastHost } from './ToastHost';
import { useAccessibilityPrefs } from './useAccessibilityPrefs';

interface BottomSheetModalProps {
  visible: boolean;
  title: string;
  headerLeft?: ReactNode;
  onClose: () => void;
  onDismiss?: () => void;
  children: ReactNode;
  footerTop?: ReactNode;
  footer?: ReactNode;
  footerNotice?: ReactNode;
  overlay?: ReactNode;
  fullscreen?: boolean;
  presentation?: 'modal' | 'overlay';
  overlayZIndex?: number;
  dismissible?: boolean;
  scrollable?: boolean;
  sheetSize?: 'auto' | 'medium' | 'tall';
  /** Disable when an ancestor KeyboardAvoidingView already shrinks this overlay above the keyboard. */
  avoidKeyboard?: boolean;
  keyboardShouldPersistTaps?: 'always' | 'never' | 'handled';
}

type FocusedInputHandle = ReturnType<typeof TextInput.State.currentlyFocusedInput>;

export function BottomSheetModal(props: BottomSheetModalProps) {
  const presentation = props.presentation ?? 'modal';
  const dismissible = props.dismissible ?? true;
  const overlayZIndex = props.overlayZIndex ?? 900;
  const scrollable = props.scrollable ?? true;
  const sheetSize = props.sheetSize ?? 'auto';
  const avoidKeyboard = props.avoidKeyboard ?? true;
  const keyboardShouldPersistTaps = props.keyboardShouldPersistTaps ?? 'handled';
  const insets = useSafeAreaInsets();
  const { reduceMotion } = useAccessibilityPrefs();
  const registerModalToastHost = useToastStore((s) => s.registerModalToastHost);
  const t = useT();
  const unregisterModalToastHost = useToastStore((s) => s.unregisterModalToastHost);
  const hasFooter = Boolean(props.footerTop || props.footer);
  const [footerHeight, setFooterHeight] = useState(
    hasFooter ? (props.footerTop ? 124 : 74) : 0,
  );
  const [prevVisible, setPrevVisible] = useState(props.visible);
  const [closingOut, setClosingOut] = useState(false);
  const [keyboardVisibleRaw, setKeyboardVisible] = useState(false);
  const keyboardVisible = props.visible && keyboardVisibleRaw;
  const [backdropHeight, setBackdropHeight] = useState(0);
  const [backdropWindowY, setBackdropWindowY] = useState(0);

  const onCloseRef = useRef(props.onClose);
  const visibleRef = useRef(props.visible);
  const reduceMotionRef = useRef(reduceMotion);
  const keyboardVisibleRef = useRef(false);
  const backdropContainerRef = useRef<ComponentRef<typeof View>>(null);
  const backdropHeightRef = useRef(0);
  const scrollViewRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrollOffsetYRef = useRef(0);
  const scrollViewportHeightRef = useRef(0);
  const scrollContentHeightRef = useRef(0);
  const pendingFocusScrollRef = useRef(false);
  const lastScrolledInputRef = useRef<FocusedInputHandle>(null);
  const isDraggingScrollRef = useRef(false);
  const focusScrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusScrollRafRef = useRef<number | null>(null);
  const touchCheckRafRef = useRef<number | null>(null);
  const touchCheckTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closedOffset = props.fullscreen
    ? DEFAULT_OVERLAY_FULLSCREEN_OFFSET_PT
    : DEFAULT_OVERLAY_SHEET_OPEN_OFFSET_PT;
  // Always start closed so conditionally mounted overlay sheets animate cleanly on entrance.
  const [sheetTranslateY] = useState(() => new Animated.Value(closedOffset));
  const [backdropOpacity] = useState(() => new Animated.Value(0));

  if (presentation === 'overlay' && prevVisible !== props.visible) {
    setPrevVisible(props.visible);
    setClosingOut(!props.visible);
    if (!props.visible) {
      setKeyboardVisible(false);
    }
  } else if (presentation !== 'overlay' && prevVisible !== props.visible) {
    setPrevVisible(props.visible);
    if (!props.visible) {
      setKeyboardVisible(false);
    }
  }

  const clearScheduledFocusScroll = useCallback(() => {
    if (focusScrollTimerRef.current !== null) {
      clearTimeout(focusScrollTimerRef.current);
      focusScrollTimerRef.current = null;
    }
    if (focusScrollRafRef.current !== null) {
      cancelAnimationFrame(focusScrollRafRef.current);
      focusScrollRafRef.current = null;
    }
    if (touchCheckRafRef.current !== null) {
      cancelAnimationFrame(touchCheckRafRef.current);
      touchCheckRafRef.current = null;
    }
    if (touchCheckTimerRef.current !== null) {
      clearTimeout(touchCheckTimerRef.current);
      touchCheckTimerRef.current = null;
    }
  }, []);

  const scrollFocusedInputIntoView = useCallback(
    (animatedOverride?: boolean) => {
      if (!visibleRef.current || !scrollable || Platform.OS === 'web') return;
      const scrollView = scrollViewRef.current;
      const innerView = scrollView?.getInnerViewRef?.();
      const focusedInput = TextInput.State.currentlyFocusedInput?.();
      if (!scrollView || !innerView || !focusedInput) return;
      if (typeof focusedInput.measureLayout !== 'function') return;

      const animated = animatedOverride ?? !reduceMotionRef.current;
      focusedInput.measureLayout(
        innerView,
        (_left, top, _width, height) => {
          if (!visibleRef.current) return;
          const nextY = computeFocusedInputScrollOffset({
            inputTop: top,
            inputHeight: height,
            currentOffsetY: scrollOffsetYRef.current,
            viewportHeight: scrollViewportHeightRef.current,
            contentHeight: scrollContentHeightRef.current,
          });
          lastScrolledInputRef.current = focusedInput;
          if (nextY !== null) {
            scrollOffsetYRef.current = nextY;
            scrollView.scrollTo({ y: nextY, animated });
          }
        },
        () => undefined,
      );
    },
    [scrollable],
  );

  const scheduleFocusScroll = useCallback(
    (delayMs = 0) => {
      if (focusScrollTimerRef.current !== null) {
        clearTimeout(focusScrollTimerRef.current);
        focusScrollTimerRef.current = null;
      }
      if (focusScrollRafRef.current !== null) {
        cancelAnimationFrame(focusScrollRafRef.current);
        focusScrollRafRef.current = null;
      }
      const enqueueRaf = () => {
        focusScrollRafRef.current = requestAnimationFrame(() => {
          focusScrollRafRef.current = null;
          scrollFocusedInputIntoView();
        });
      };
      if (delayMs > 0) {
        focusScrollTimerRef.current = setTimeout(() => {
          focusScrollTimerRef.current = null;
          enqueueRaf();
        }, delayMs);
      } else {
        enqueueRaf();
      }
    },
    [scrollFocusedInputIntoView],
  );

  const measureBackdropWindowY = useCallback(() => {
    if (Platform.OS === 'web') return;
    backdropContainerRef.current?.measureInWindow((_x, y) => {
      if (Number.isFinite(y)) {
        setBackdropWindowY(y);
      }
    });
  }, []);

  const handleBackdropLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const nextHeight = Math.round(event.nativeEvent.layout.height);
      if (nextHeight > 0) {
        backdropHeightRef.current = nextHeight;
        setBackdropHeight((prev) => (prev === nextHeight ? prev : nextHeight));
      }
      measureBackdropWindowY();
    },
    [measureBackdropWindowY],
  );

  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollOffsetYRef.current = event.nativeEvent.contentOffset.y;
  }, []);

  const handleScrollLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const nextHeight = event.nativeEvent.layout.height;
      const prevHeight = scrollViewportHeightRef.current;
      scrollViewportHeightRef.current = nextHeight;
      if (
        keyboardVisibleRef.current &&
        nextHeight > 0 &&
        (pendingFocusScrollRef.current || (prevHeight > 0 && nextHeight < prevHeight - 1))
      ) {
        pendingFocusScrollRef.current = false;
        scheduleFocusScroll(0);
      }
    },
    [scheduleFocusScroll],
  );

  const handleScrollContentSizeChange = useCallback(
    (_width: number, nextHeight: number) => {
      const prevHeight = scrollContentHeightRef.current;
      scrollContentHeightRef.current = nextHeight;
      if (
        keyboardVisibleRef.current &&
        prevHeight > 0 &&
        nextHeight > prevHeight + 1 &&
        !isDraggingScrollRef.current
      ) {
        scheduleFocusScroll(0);
      }
    },
    [scheduleFocusScroll],
  );

  const handleScrollTouchEndCapture = useCallback(
    (event: GestureResponderEvent) => {
      if (
        !scrollable ||
        !keyboardVisibleRef.current ||
        isDraggingScrollRef.current ||
        Platform.OS === 'web'
      ) {
        return;
      }
      const touchTarget = event.target;
      if (touchCheckRafRef.current !== null) {
        cancelAnimationFrame(touchCheckRafRef.current);
      }
      if (touchCheckTimerRef.current !== null) {
        clearTimeout(touchCheckTimerRef.current);
      }
      const checkFocusedInput = () => {
        if (!visibleRef.current || isDraggingScrollRef.current) return;
        const focusedInput = TextInput.State.currentlyFocusedInput?.();
        if (!focusedInput) return;
        if (
          focusedInput !== lastScrolledInputRef.current ||
          (touchTarget != null && touchTarget === focusedInput)
        ) {
          scrollFocusedInputIntoView();
        }
      };
      touchCheckRafRef.current = requestAnimationFrame(() => {
        touchCheckRafRef.current = null;
        checkFocusedInput();
        touchCheckTimerRef.current = setTimeout(() => {
          touchCheckTimerRef.current = null;
          checkFocusedInput();
        }, 60);
      });
    },
    [scrollable, scrollFocusedInputIntoView],
  );

  useEffect(() => {
    onCloseRef.current = props.onClose;
    visibleRef.current = props.visible;
    reduceMotionRef.current = reduceMotion;
  }, [props.onClose, props.visible, reduceMotion]);

  useEffect(() => {
    if (!props.visible) {
      keyboardVisibleRef.current = false;
      pendingFocusScrollRef.current = false;
      lastScrolledInputRef.current = null;
      isDraggingScrollRef.current = false;
      scrollOffsetYRef.current = 0;
      clearScheduledFocusScroll();
    }
    return () => {
      clearScheduledFocusScroll();
    };
  }, [props.visible, clearScheduledFocusScroll]);

  useEffect(() => {
    if (!props.visible || Platform.OS === 'web') return;
    const handleShow = () => {
      keyboardVisibleRef.current = true;
      pendingFocusScrollRef.current = true;
      setKeyboardVisible(true);
      measureBackdropWindowY();
      if (Platform.OS !== 'ios') {
        scheduleFocusScroll(40);
      }
    };
    const handleDidShow = () => {
      keyboardVisibleRef.current = true;
      pendingFocusScrollRef.current = false;
      setKeyboardVisible(true);
      measureBackdropWindowY();
      scheduleFocusScroll(0);
    };
    const handleHide = () => {
      keyboardVisibleRef.current = false;
      pendingFocusScrollRef.current = false;
      lastScrolledInputRef.current = null;
      setKeyboardVisible(false);
      clearScheduledFocusScroll();
    };
    const subs =
      Platform.OS === 'ios'
        ? [
            Keyboard.addListener('keyboardWillShow', handleShow),
            Keyboard.addListener('keyboardDidShow', handleDidShow),
            Keyboard.addListener('keyboardWillHide', handleHide),
          ]
        : [
            Keyboard.addListener('keyboardDidShow', handleShow),
            Keyboard.addListener('keyboardDidHide', handleHide),
          ];
    return () => {
      subs.forEach((sub) => sub.remove());
    };
  }, [props.visible, clearScheduledFocusScroll, measureBackdropWindowY, scheduleFocusScroll]);

  useEffect(() => {
    if (presentation !== 'modal' || !props.visible) return;
    registerModalToastHost();
    return () => {
      unregisterModalToastHost();
    };
  }, [presentation, props.visible, registerModalToastHost, unregisterModalToastHost]);

  useEffect(() => {
    if (!props.visible && !closingOut) return;

    const useNativeDriver = Platform.OS !== 'web';
    const reopenOffset = props.fullscreen
      ? DEFAULT_OVERLAY_FULLSCREEN_OFFSET_PT
      : DEFAULT_OVERLAY_SHEET_OPEN_OFFSET_PT;

    sheetTranslateY.stopAnimation();
    backdropOpacity.stopAnimation();

    if (props.visible) {
      if (reduceMotion) {
        sheetTranslateY.setValue(0);
        backdropOpacity.setValue(1);
        return;
      }
      Animated.parallel([
        Animated.spring(sheetTranslateY, {
          toValue: 0,
          ...MOTION_SPRINGS.sheet,
          useNativeDriver,
        }),
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: 180,
          useNativeDriver,
        }),
      ]).start();
    } else if (presentation === 'overlay') {
      const closeToY = computeOverlaySheetCloseTranslateY({
        fullscreen: props.fullscreen,
        backdropHeight: backdropHeightRef.current,
      });
      Animated.parallel([
        Animated.timing(sheetTranslateY, {
          toValue: closeToY,
          duration: reduceMotion ? 0 : 170,
          useNativeDriver,
        }),
        Animated.timing(backdropOpacity, {
          toValue: 0,
          duration: reduceMotion ? 0 : 170,
          useNativeDriver,
        }),
      ]).start(({ finished }) => {
        if (finished && !visibleRef.current) {
          sheetTranslateY.setValue(reopenOffset);
          setClosingOut(false);
        }
      });
    } else {
      sheetTranslateY.setValue(reopenOffset);
      backdropOpacity.setValue(0);
    }
  }, [presentation, props.visible, props.fullscreen, closingOut, reduceMotion, sheetTranslateY, backdropOpacity]);

  const { onClose, fullscreen } = props;
  const grabberPanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !fullscreen && dismissible,
        onMoveShouldSetPanResponder: (_evt, g) =>
          !fullscreen && dismissible && g.dy > 4 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderMove: (_evt, g) => {
          if (g.dy > 0) {
            sheetTranslateY.setValue(g.dy);
          }
        },
        onPanResponderRelease: (_evt, g) => {
          if (g.dy > 64 || g.vy > 0.65) {
            onClose();
            return;
          }
          Animated.spring(sheetTranslateY, {
            toValue: 0,
            ...MOTION_SPRINGS.sheet,
            useNativeDriver: Platform.OS !== 'web',
          }).start();
        },
        onPanResponderTerminate: () => {
          Animated.spring(sheetTranslateY, {
            toValue: 0,
            ...MOTION_SPRINGS.sheet,
            useNativeDriver: Platform.OS !== 'web',
          }).start();
        },
      }),
    [dismissible, fullscreen, onClose, sheetTranslateY],
  );

  useEffect(() => {
    if (presentation !== 'overlay' || Platform.OS === 'web') return;
    if (!props.visible) {
      if (closingOut) {
        Keyboard.dismiss();
      }
      return;
    }
    Keyboard.dismiss();
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (dismissible) {
        onCloseRef.current();
      }
      return true;
    });
    return () => sub.remove();
  }, [closingOut, dismissible, presentation, props.visible]);

  if (presentation === 'overlay' && !props.visible && !closingOut) {
    return null;
  }

  const keyboardSheetMaxHeight =
    keyboardVisible && !props.fullscreen && sheetSize === 'auto'
      ? computeKeyboardSheetMaxHeight({
          backdropHeight,
          safeAreaTop: insets.top,
          containerWindowY: backdropWindowY,
        })
      : null;

  const noticeBottom = (hasFooter ? Math.max(footerHeight, 72) : Math.max(insets.bottom, 16)) + 10;

  const sheetCardContent = (
    <SafeAreaView
      edges={
        props.fullscreen
          ? hasFooter || keyboardVisible
            ? ['top']
            : ['top', 'bottom']
          : keyboardVisible
            ? []
            : ['bottom']
      }
      style={[
        styles.sheet,
        !props.fullscreen && presentation === 'modal' && styles.sheetModalMax,
        !props.fullscreen && presentation === 'modal' && sheetSize === 'auto' && styles.sheetAuto,
        !props.fullscreen && presentation === 'modal' && sheetSize === 'medium' && styles.sheetMedium,
        !props.fullscreen && presentation === 'modal' && sheetSize === 'tall' && styles.sheetTall,
        !props.fullscreen &&
          presentation === 'modal' &&
          keyboardSheetMaxHeight !== null && { maxHeight: keyboardSheetMaxHeight },
        !props.fullscreen && presentation === 'overlay' && sheetSize !== 'auto' && styles.flex,
        props.fullscreen && styles.sheetFull,
      ]}
    >
      {!props.fullscreen ? (
        <View
          {...(dismissible ? grabberPanResponder.panHandlers : {})}
          style={styles.grabberRow}
        >
          <View style={styles.grabber} />
        </View>
      ) : null}
      <View style={[styles.header, props.fullscreen && styles.headerFull]}>
        {props.headerLeft ? <View style={styles.headerLeft}>{props.headerLeft}</View> : null}
        <Text style={styles.title} numberOfLines={1}>
          {props.title}
        </Text>
        {dismissible ? (
          <SpringPressable
            accessibilityRole="button"
            accessibilityLabel={t('common.close')}
            haptic
            onPress={props.onClose}
            style={styles.closeBtn}
          >
            <X size={18} color={COLORS.textPrimary} strokeWidth={2} />
          </SpringPressable>
        ) : null}
      </View>
      {scrollable ? (
        <ScrollView
          ref={scrollViewRef}
          style={props.fullscreen ? styles.bodyScrollFull : styles.bodyScroll}
          contentContainerStyle={
            props.fullscreen ? styles.bodyContentFull : styles.bodyContent
          }
          keyboardShouldPersistTaps={keyboardShouldPersistTaps}
          keyboardDismissMode="on-drag"
          scrollEventThrottle={16}
          onScroll={handleScroll}
          onScrollBeginDrag={() => {
            isDraggingScrollRef.current = true;
          }}
          onScrollEndDrag={() => {
            isDraggingScrollRef.current = false;
          }}
          onMomentumScrollEnd={() => {
            isDraggingScrollRef.current = false;
          }}
          onLayout={handleScrollLayout}
          onContentSizeChange={handleScrollContentSizeChange}
          onTouchEndCapture={handleScrollTouchEndCapture}
        >
          {props.children}
        </ScrollView>
      ) : (
        <View style={styles.bodyFixed}>
          {props.children}
        </View>
      )}
      {props.footerNotice ? (
        <View
          pointerEvents="box-none"
          style={[styles.footerNoticeOverlay, { bottom: noticeBottom }]}
        >
          {props.footerNotice}
        </View>
      ) : null}
      {hasFooter ? (
        <View
          onLayout={(event) => {
            const nextHeight = Math.round(event.nativeEvent.layout.height);
            if (nextHeight > 0 && Math.abs(nextHeight - footerHeight) > 1) {
              setFooterHeight(nextHeight);
            }
          }}
          style={[
            styles.footerDock,
            props.fullscreen && {
              paddingBottom: keyboardVisible ? 14 : Math.max(insets.bottom + 8, 16),
            },
          ]}
        >
          {props.footerTop ? <View style={styles.footerRow}>{props.footerTop}</View> : null}
          {props.footer ? <View style={styles.footerRow}>{props.footer}</View> : null}
        </View>
      ) : null}
    </SafeAreaView>
  );

  const sheetBody = (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      enabled={avoidKeyboard}
      style={styles.flex}
    >
      <View
        ref={backdropContainerRef}
        onLayout={handleBackdropLayout}
        style={styles.flex}
      >
        <View style={styles.backdropContainer}>
          <Animated.View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              props.fullscreen ? styles.backdropFull : styles.backdropScrim,
              presentation === 'overlay' && { opacity: backdropOpacity },
            ]}
          />
          {!props.fullscreen ? (
            dismissible ? (
              <Pressable style={styles.dismissArea} onPress={props.onClose} accessibilityLabel={t('common.closeModal')} />
            ) : (
              <View style={styles.dismissArea} />
            )
          ) : null}
          {presentation === 'overlay' ? (
            <Animated.View
              style={[
                props.fullscreen ? styles.overlayFullWrap : styles.overlaySheetWrap,
                !props.fullscreen && sheetSize === 'auto' && styles.sheetAuto,
                !props.fullscreen && sheetSize === 'medium' && styles.sheetMedium,
                !props.fullscreen && sheetSize === 'tall' && styles.sheetTall,
                !props.fullscreen &&
                  keyboardSheetMaxHeight !== null && { maxHeight: keyboardSheetMaxHeight },
                props.fullscreen || reduceMotion
                  ? { opacity: backdropOpacity }
                  : null,
                !reduceMotion && { transform: [{ translateY: sheetTranslateY }] },
              ]}
            >
              {sheetCardContent}
            </Animated.View>
          ) : !props.fullscreen && !reduceMotion ? (
            <Animated.View
              style={[
                styles.overlaySheetWrap,
                sheetSize === 'auto' && styles.sheetAuto,
                sheetSize === 'medium' && styles.sheetMedium,
                sheetSize === 'tall' && styles.sheetTall,
                keyboardSheetMaxHeight !== null && { maxHeight: keyboardSheetMaxHeight },
                { transform: [{ translateY: sheetTranslateY }] },
              ]}
            >
              {sheetCardContent}
            </Animated.View>
          ) : (
            sheetCardContent
          )}
        </View>
      </View>
    </KeyboardAvoidingView>
  );

  if (presentation === 'overlay') {
    return (
      <View
        pointerEvents={props.visible ? 'auto' : 'none'}
        style={[
          StyleSheet.absoluteFill,
          styles.overlayRoot,
          { zIndex: overlayZIndex, elevation: overlayZIndex >= 920 ? 24 : 20 },
        ]}
        accessibilityViewIsModal={props.visible}
      >
        {sheetBody}
        {props.overlay}
      </View>
    );
  }

  return (
    <Modal
      visible={props.visible}
      transparent
      animationType={Platform.OS === 'web' ? 'none' : 'fade'}
      presentationStyle="overFullScreen"
      onDismiss={props.onDismiss}
      onRequestClose={dismissible ? props.onClose : () => undefined}
    >
      <GestureHandlerRootView
        style={Platform.OS === 'web' ? StyleSheet.absoluteFill : styles.flex}
      >
        {sheetBody}
        {props.overlay}
        <ToastHost
          inModal
          bottomOffset={
            hasFooter
              ? Math.max(footerHeight, 72) + (props.footerNotice ? 76 : 16)
              : undefined
          }
        />
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  overlayRoot: {
    zIndex: 900,
    elevation: 20,
  },
  overlaySheetWrap: {
    width: '100%',
    maxHeight: '88%',
    zIndex: 2,
  },
  overlayFullWrap: {
    flex: 1,
    zIndex: 2,
  },
  backdropContainer: {
    flex: 1,
    width: '100%',
    height: '100%',
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  backdropScrim: {
    backgroundColor: COLORS.backdropDim,
  },
  backdropFull: {
    backgroundColor: Platform.OS === 'web' ? COLORS.backdropFullWeb : COLORS.bgApp,
  },
  dismissArea: {
    flex: 1,
    zIndex: 1,
  },
  sheet: {
    ...SQUIRCLE,
    width: '100%',
    maxWidth: Platform.OS === 'web' ? 430 : undefined,
    alignSelf: 'center',
    maxHeight: '100%',
    backgroundColor: COLORS.surfaceCard,
    borderTopLeftRadius: RADII.sheet,
    borderTopRightRadius: RADII.sheet,
    overflow: 'hidden',
    zIndex: 2,
  },
  sheetModalMax: {
    maxHeight: '88%',
  },
  sheetAuto: {
    height: 'auto',
  },
  sheetMedium: {
    height: '68%',
  },
  sheetTall: {
    height: '86%',
  },
  sheetFull: {
    flex: 1,
    width: '100%',
    height: '100%',
    maxWidth: Platform.OS === 'web' ? 430 : undefined,
    alignSelf: 'center',
    maxHeight: '100%',
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    backgroundColor: COLORS.bgApp,
  },
  grabberRow: {
    paddingTop: 10,
    paddingBottom: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grabber: {
    width: 36,
    height: 4,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.grabber,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 10,
  },
  headerLeft: {
    flexShrink: 0,
  },
  headerFull: {
    paddingTop: 14,
  },
  title: {
    ...TYPOGRAPHY.titlePage,
    flex: 1,
    color: COLORS.textPrimary,
  },
  closeBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceControl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bodyScroll: {
    flexGrow: 0,
  },
  bodyScrollFull: {
    flex: 1,
  },
  bodyContent: {
    paddingHorizontal: 18,
    paddingTop: 6,
    paddingBottom: 18,
    gap: 14,
  },
  bodyContentFull: {
    padding: 18,
    gap: 14,
    flexGrow: 1,
    justifyContent: 'center',
  },
  bodyFixed: {
    flex: 1,
    minHeight: 0,
    paddingHorizontal: 18,
    paddingTop: 6,
    paddingBottom: 18,
    gap: 14,
  },
  footerNoticeOverlay: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 40,
  },
  footerDock: {
    gap: 10,
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 14,
    backgroundColor: COLORS.surfaceCard,
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10,
  },
});
