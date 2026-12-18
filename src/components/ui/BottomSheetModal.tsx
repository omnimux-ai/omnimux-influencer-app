import { X } from 'lucide-react-native';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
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
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useToastStore } from '@/stores/toast-store';
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';
import { ToastHost } from './ToastHost';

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
  const registerModalToastHost = useToastStore((s) => s.registerModalToastHost);
  const unregisterModalToastHost = useToastStore((s) => s.unregisterModalToastHost);
  const hasFooter = Boolean(props.footerTop || props.footer);
  const [footerHeight, setFooterHeight] = useState(
    hasFooter ? (props.footerTop ? 124 : 74) : 0,
  );
  const onCloseRef = useRef(props.onClose);
  useEffect(() => {
    onCloseRef.current = props.onClose;
  }, [props.onClose]);

  useEffect(() => {
    if (presentation !== 'modal' || !props.visible) return;
    registerModalToastHost();
    return () => {
      unregisterModalToastHost();
    };
  }, [presentation, props.visible, registerModalToastHost, unregisterModalToastHost]);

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

  if (presentation === 'overlay' && !props.visible) {
    return null;
  }

  const noticeBottom = (hasFooter ? Math.max(footerHeight, 72) : Math.max(insets.bottom, 16)) + 10;

  const sheetBody = (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.flex}
    >
      <View style={[styles.backdrop, props.fullscreen && styles.backdropFull]}>
        {!props.fullscreen ? (
          dismissible ? (
            <Pressable style={styles.dismissArea} onPress={props.onClose} accessibilityLabel="关闭弹窗" />
          ) : (
            <View style={styles.dismissArea} />
          )
        ) : null}
        <SafeAreaView
          edges={props.fullscreen ? (hasFooter ? ['top'] : ['top', 'bottom']) : ['bottom']}
          style={[
            styles.sheet,
            !props.fullscreen && sheetSize === 'medium' && styles.sheetMedium,
            !props.fullscreen && sheetSize === 'tall' && styles.sheetTall,
            props.fullscreen && styles.sheetFull,
          ]}
        >
          <View style={styles.header}>
            <Text style={styles.title} numberOfLines={1}>
              {props.title}
            </Text>
            {dismissible ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="关闭"
                onPress={props.onClose}
                style={styles.closeBtn}
              >
                <X size={18} color={COLORS.textPrimary} />
              </Pressable>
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
      </View>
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
  backdrop: {
    flex: 1,
    width: '100%',
    height: '100%',
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
  },
  backdropFull: {
    backgroundColor: Platform.OS === 'web' ? '#050507' : COLORS.bgApp,
  },
  dismissArea: {
    flex: 1,
  },
  sheet: {
    width: '100%',
    maxWidth: Platform.OS === 'web' ? 430 : undefined,
    alignSelf: 'center',
    maxHeight: '88%',
    backgroundColor: COLORS.surfaceCard,
    borderTopLeftRadius: RADII.input,
    borderTopRightRadius: RADII.input,
    borderTopWidth: 1,
    borderColor: COLORS.borderStrong,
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
    borderTopWidth: 0,
    backgroundColor: COLORS.bgApp,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  title: {
    flex: 1,
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  closeBtn: {
    width: TOUCH_TARGET_MIN,
    height: TOUCH_TARGET_MIN,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceSoft,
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
    padding: 16,
    gap: 14,
  },
  bodyContentFull: {
    padding: 16,
    gap: 14,
    flexGrow: 1,
    justifyContent: 'center',
  },
  bodyFixed: {
    flex: 1,
    minHeight: 0,
    padding: 16,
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
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    backgroundColor: COLORS.surfaceCard,
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10,
  },
});
