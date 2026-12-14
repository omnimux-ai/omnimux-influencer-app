import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GlobalAuthAndPaywallModals } from '@/components/ui/PaywallModal';
import { ToastHost } from '@/components/ui/ToastHost';
import { MEDIA_ASSETS } from '@/assets/influencer-media';
import { parseShareDeepLink } from '@/native/share-intake';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';
import { useWorkbenchStore } from '@/stores/workbench-store';
import { COLORS } from '@/theme/tokens';

const queryClient = new QueryClient();

export default function RootLayout() {
  const router = useRouter();
  const bootstrap = useAuthStore((s) => s.bootstrap);
  const checkWalletResume = useAuthStore((s) => s.checkWalletResume);
  const appStateRef = useRef<string>(AppState.currentState ?? 'active');

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      const wasBg = appStateRef.current.match(/inactive|background/);
      appStateRef.current = nextState;
      if (wasBg && nextState === 'active') {
        void checkWalletResume();
      }
    });
    return () => sub.remove();
  }, [checkWalletResume]);

  useEffect(() => {
    const handleUrl = (url: string | null) => {
      if (!url) return;
      const incoming = parseShareDeepLink(url);
      if (!incoming) return;
      const wb = useWorkbenchStore.getState();
      wb.setSurface('video');
      if (incoming.kind === 'video') {
        wb.setMotionMode('recreate');
        wb.setRefVideo({
          uri: incoming.uri,
          fileName: '分享导入视频.mp4',
          container: 'mp4',
          durationSec: 12,
          rawDurationSec: 12,
          width: 1080,
          height: 1920,
          cover: MEDIA_ASSETS.motionSelfie as number,
        });
        useToastStore.getState().show('已导入参考视频并进入爆款复刻', 'success');
      } else {
        wb.addRefImage({
          id: `share-${Date.now()}`,
          label: '分享参考图',
          uri: incoming.uri,
        });
      }
      router.replace('/(tabs)/create');
    };

    void Linking.getInitialURL().then(handleUrl);
    const sub = Linking.addEventListener('url', (event) => handleUrl(event.url));
    return () => sub.remove();
  }, [router]);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: COLORS.bgApp }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <StatusBar style="light" />
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: COLORS.bgApp } }}>
            <Stack.Screen name="(tabs)" />
          </Stack>
          <GlobalAuthAndPaywallModals />
          <ToastHost />
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
