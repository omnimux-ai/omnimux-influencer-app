import { X } from 'lucide-react-native';
import { useEffect, useRef, type ReactNode } from 'react';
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
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';

interface BottomSheetModalProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  onDismiss?: () => void;
  children: ReactNode;
  footerTop?: ReactNode;
  footer?: ReactNode;
  fullscreen?: boolean;
  presentation?: 'modal' | 'overlay';
  scrollable?: boolean;
  sheetSize?: 'auto' | 'medium' | 'tall';
}

export function BottomSheetModal(props: BottomSheetModalProps) {
  const presentation = props.presentation ?? 'modal';
  const scrollable = props.scrollable ?? true;
  const sheetSize = props.sheetSize ?? 'auto';
  const insets = useSafeAreaInsets();
  const hasFooter = Boolean(props.footerTop || props.footer);
  const onCloseRef = useRef(props.onClose);
  useEffect(() => {
    onCloseRef.current = props.onClose;
  }, [props.onClose]);

  useEffect(() => {
    if (presentation !== 'overlay' || !props.visible || Platform.OS === 'web') return;
    Keyboard.dismiss();
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onCloseRef.current();
      return true;
    });
    return () => sub.remove();
  }, [presentation, props.visible]);

  if (presentation === 'overlay' && !props.visible) {
    return null;
  }

  const sheetBody = (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.flex}
    >
      <View style={[styles.backdrop, props.fullscreen && styles.backdropFull]}>
        {!props.fullscreen ? (
          <Pressable style={styles.dismissArea} onPress={props.onClose} accessibilityLabel="关闭弹窗" />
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
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="关闭"
              onPress={props.onClose}
              style={styles.closeBtn}
            >
              <X size={18} color={COLORS.textPrimary} />
            </Pressable>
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
          {hasFooter ? (
            <View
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
      <View style={[StyleSheet.absoluteFill, styles.overlayRoot]} accessibilityViewIsModal>
        {sheetBody}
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
      onRequestClose={props.onClose}
    >
      <View style={Platform.OS === 'web' ? StyleSheet.absoluteFill : styles.flex}>
        {sheetBody}
      </View>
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
