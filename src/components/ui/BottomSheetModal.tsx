import { X } from 'lucide-react-native';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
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
}

export function BottomSheetModal(props: BottomSheetModalProps) {
  const presentation = props.presentation ?? 'modal';
  const dismissible = props.dismissible ?? true;
  const overlayZIndex = props.overlayZIndex ?? 900;
  const scrollable = props.scrollable ?? true;
  const sheetSize = props.sheetSize ?? 'auto';
  const insets = useSafeAreaInsets();
  const { reduceMotion } = useAccessibilityPrefs();
  const registerModalToastHost = useToastStore((s) => s.registerModalToastHost);
  const unregisterModalToastHost = useToastStore((s) => s.unregisterModalToastHost);
  const hasFooter = Boolean(props.footerTop || props.footer);
  const [footerHeight, setFooterHeight] = useState(
    hasFooter ? (props.footerTop ? 124 : 74) : 0,
  );
  const [prevVisible, setPrevVisible] = useState(props.visible);
  const [closingOut, setClosingOut] = useState(false);

  const onCloseRef = useRef(props.onClose);
  const visibleRef = useRef(props.visible);
  const [sheetTranslateY] = useState(() => new Animated.Value(props.visible ? 0 : 48));
  const [backdropOpacity] = useState(() => new Animated.Value(props.visible ? 1 : 0));

  if (presentation === 'overlay' && prevVisible !== props.visible) {
    setPrevVisible(props.visible);
    setClosingOut(!props.visible);
  }

  useEffect(() => {
    onCloseRef.current = props.onClose;
    visibleRef.current = props.visible;
  }, [props.onClose, props.visible]);

  useEffect(() => {
    if (presentation !== 'modal' || !props.visible) return;
    registerModalToastHost();
    return () => {
      unregisterModalToastHost();
    };
  }, [presentation, props.visible, registerModalToastHost, unregisterModalToastHost]);

  useEffect(() => {
    if (presentation !== 'overlay') return;
    if (!props.visible && !closingOut) return;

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
        }),
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(sheetTranslateY, {
          toValue: props.fullscreen ? 24 : 48,
          duration: reduceMotion ? 0 : 170,
          useNativeDriver: true,
        }),
        Animated.timing(backdropOpacity, {
          toValue: 0,
          duration: reduceMotion ? 0 : 170,
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished && !visibleRef.current) {
          setClosingOut(false);
        }
      });
    }
  }, [presentation, props.visible, props.fullscreen, closingOut, reduceMotion, sheetTranslateY, backdropOpacity]);

  useEffect(() => {
    if (presentation !== 'overlay' || !props.visible || Platform.OS === 'web') return;
    Keyboard.dismiss();
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (dismissible) {
        onCloseRef.current();
      }
      return true;
    });
    return () => sub.remove();
  }, [dismissible, presentation, props.visible]);

  if (presentation === 'overlay' && !props.visible && !closingOut) {
    return null;
  }

  const noticeBottom = (hasFooter ? Math.max(footerHeight, 72) : Math.max(insets.bottom, 16)) + 10;

  const sheetCardContent = (
    <SafeAreaView
      edges={props.fullscreen ? (hasFooter ? ['top'] : ['top', 'bottom']) : ['bottom']}
      style={[
        styles.sheet,
        !props.fullscreen && presentation === 'modal' && styles.sheetModalMax,
        !props.fullscreen && presentation === 'modal' && sheetSize === 'medium' && styles.sheetMedium,
        !props.fullscreen && presentation === 'modal' && sheetSize === 'tall' && styles.sheetTall,
        !props.fullscreen && presentation === 'overlay' && sheetSize !== 'auto' && styles.flex,
        props.fullscreen && styles.sheetFull,
      ]}
    >
      {!props.fullscreen ? (
        <View pointerEvents="none" style={styles.grabberRow}>
          <View style={styles.grabber} />
        </View>
      ) : null}
      <View style={[styles.header, props.fullscreen && styles.headerFull]}>
        <Text style={styles.title} numberOfLines={1}>
          {props.title}
        </Text>
        {dismissible ? (
          <SpringPressable
            accessibilityRole="button"
            accessibilityLabel="关闭"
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
          style={props.fullscreen ? styles.bodyScrollFull : styles.bodyScroll}
          contentContainerStyle={
            props.fullscreen ? styles.bodyContentFull : styles.bodyContent
          }
          keyboardShouldPersistTaps="handled"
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
            props.fullscreen && { paddingBottom: Math.max(insets.bottom + 8, 16) },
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
      style={styles.flex}
    >
      <Animated.View
        style={[
          styles.backdrop,
          props.fullscreen && styles.backdropFull,
          presentation === 'overlay' && { opacity: backdropOpacity },
        ]}
      >
        {!props.fullscreen ? (
          dismissible ? (
            <Pressable style={styles.dismissArea} onPress={props.onClose} accessibilityLabel="关闭弹窗" />
          ) : (
            <View style={styles.dismissArea} />
          )
        ) : null}
        {presentation === 'overlay' ? (
          <Animated.View
            style={[
              props.fullscreen ? styles.flex : styles.overlaySheetWrap,
              !props.fullscreen && sheetSize === 'medium' && styles.sheetMedium,
              !props.fullscreen && sheetSize === 'tall' && styles.sheetTall,
              !reduceMotion && { transform: [{ translateY: sheetTranslateY }] },
            ]}
          >
            {sheetCardContent}
          </Animated.View>
        ) : (
          sheetCardContent
        )}
      </Animated.View>
    </KeyboardAvoidingView>
  );

  if (presentation === 'overlay') {
    return (
      <View
        style={[
          StyleSheet.absoluteFill,
          styles.overlayRoot,
          { zIndex: overlayZIndex, elevation: overlayZIndex >= 920 ? 24 : 20 },
        ]}
        accessibilityViewIsModal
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
      animationType={Platform.OS === 'web' ? 'none' : 'slide'}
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
  },
  backdrop: {
    flex: 1,
    width: '100%',
    height: '100%',
    justifyContent: 'flex-end',
    backgroundColor: COLORS.backdropDim,
  },
  backdropFull: {
    backgroundColor: Platform.OS === 'web' ? COLORS.backdropFullWeb : COLORS.bgApp,
  },
  dismissArea: {
    flex: 1,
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
  },
  sheetModalMax: {
    maxHeight: '88%',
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
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 10,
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
