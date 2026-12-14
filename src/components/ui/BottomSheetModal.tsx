import { X } from 'lucide-react-native';
import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS, RADII, TOUCH_TARGET_MIN } from '@/theme/tokens';

interface BottomSheetModalProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  fullscreen?: boolean;
}

export function BottomSheetModal(props: BottomSheetModalProps) {
  return (
    <Modal
      visible={props.visible}
      transparent={!props.fullscreen}
      animationType="slide"
      presentationStyle={props.fullscreen ? 'fullScreen' : 'overFullScreen'}
      onRequestClose={props.onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <View style={[styles.backdrop, props.fullscreen && styles.backdropFull]}>
          {!props.fullscreen ? (
            <Pressable style={styles.dismissArea} onPress={props.onClose} accessibilityLabel="关闭弹窗" />
          ) : null}
          <SafeAreaView
            edges={props.fullscreen ? ['top', 'bottom'] : ['bottom']}
            style={[styles.sheet, props.fullscreen && styles.sheetFull]}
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
            <ScrollView
              style={styles.bodyScroll}
              contentContainerStyle={styles.bodyContent}
              keyboardShouldPersistTaps="handled"
            >
              {props.children}
            </ScrollView>
            {props.footer ? <View style={styles.footer}>{props.footer}</View> : null}
          </SafeAreaView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
  },
  backdropFull: {
    backgroundColor: COLORS.bgApp,
  },
  dismissArea: {
    flex: 1,
  },
  sheet: {
    maxHeight: '88%',
    backgroundColor: COLORS.surfaceCard,
    borderTopLeftRadius: RADII.input,
    borderTopRightRadius: RADII.input,
    borderTopWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  sheetFull: {
    flex: 1,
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
  bodyContent: {
    padding: 16,
    gap: 14,
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    backgroundColor: COLORS.surfaceCard,
  },
});
