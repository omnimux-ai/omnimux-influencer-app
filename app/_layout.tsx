import { QueryClientProvider } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ProductAnalyticsBridge } from '@/components/analytics/ProductAnalyticsBridge';
import { CreatorOnboardingSheet } from '@/components/onboarding/CreatorOnboardingSheet';
import { OnboardingPortraitReadySheet } from '@/components/onboarding/OnboardingPortraitReadySheet';
import { InviteBindSheet } from '@/components/referral/InviteBindSheet';
import { GlobalAppUpdateModal } from '@/components/ui/AppUpdateModal';
import { GlobalTaskLifecycleHost } from '@/components/ui/GlobalTaskLifecycleHost';
import { GlobalAuthAndPaywallModals } from '@/components/ui/PaywallModal';
import { ToastHost } from '@/components/ui/ToastHost';
import { getAppEdition, getInviteLandingBaseUrl, getWebOrigin } from '@/config/env';
import {
  buildLinkImportTelemetryHeaders,
  extractReportableRejectedUrl,
  isValidResearchImportId,
  shouldReportLinkTelemetry,
} from '@/domain/influencer/link-telemetry';
import { extractReferralCodeFromUrl } from '@/domain/influencer/app-referral';
import { rawQuotaToCredits } from '@/domain/influencer/pricing';
import { parseTemplateShareLink } from '@/domain/influencer/template-share';
import { parseShareDeepLink } from '@/native/share-intake';
import { feedEventQueue } from '@/services/analytics/feed-event-queue';
import { gatewayApi } from '@/services/api/gateway-client';
import { appQueryClient } from '@/services/api/query-client';
import { cancelIdleImagePrefetch } from '@/services/media/image-prefetch-scheduler';
import { StarmiroStoreKit } from '../modules/starmiro-storekit';
import { useAppUpdateStore } from '@/stores/app-update-store';
import { registerSessionPreHydrate, useAuthStore } from '@/stores/auth-store';
import { registerReferralCallbacks, useReferralStore } from '@/stores/referral-store';
import { getActiveLocaleSnapshot } from '@/i18n/active-locale';
import { translate } from '@/i18n';
import { useLocaleStore } from '@/stores/locale-store';
import { useThemeStore } from '@/stores/theme-store';
import { useToastStore } from '@/stores/toast-store';
import {
  pauseWorkCacheForBackground,
  resumeWorkCacheFromBackground,
  useWorkbenchStore,
} from '@/stores/workbench-store';
import { COLORS } from '@/theme/tokens';

const IMAGE_MEMORY_CACHE_MAX_BYTES = 48 * 1024 * 1024;
const IMAGE_MEMORY_CACHE_MAX_COUNT = 160;
const IMAGE_DISK_CACHE_MAX_BYTES = 250 * 1024 * 1024;
const STARTUP_UPDATE_CHECK_DELAY_MS = 1500;

registerSessionPreHydrate((mode, token, opts) => {
  void useWorkbenchStore.getState().hydrateForSession(mode, token, opts);
});

registerReferralCallbacks({
  onCreditsChanged(addedCreditsMock) {
    const auth = useAuthStore.getState();
    if (auth.dataMode === 'mock' && typeof addedCreditsMock === 'number' && addedCreditsMock > 0) {
      const addedQuota = addedCreditsMock * 50_000;
      const nextRaw = auth.rawQuota + addedQuota;
      const prevMe = auth.billingMe;
      useAuthStore.setState({
        rawQuota: nextRaw,
        credits: rawQuotaToCredits(nextRaw),
        ...(prevMe
          ? {
              billingMe: {
                ...prevMe,
                balances: {
                  ...prevMe.balances,
                  permanent_quota: prevMe.balances.permanent_quota + addedQuota,
                  permanent_credits: rawQuotaToCredits(prevMe.balances.permanent_quota + addedQuota),
                  total_available_quota: prevMe.balances.total_available_quota + addedQuota,
                  total_available_credits: rawQuotaToCredits(
                    prevMe.balances.total_available_quota + addedQuota,
                  ),
                },
              },
            }
          : {}),
      });
      return;
    }
    if (auth.dataMode === 'live' && !auth.isGuest && auth.token) {
      void auth.refreshProfile();
    }
  },
});

if (Platform.OS === 'ios' && typeof Image.configureCache === 'function') {
  try {
    Image.configureCache({
      maxMemoryCost: IMAGE_MEMORY_CACHE_MAX_BYTES,
      maxMemoryCount: IMAGE_MEMORY_CACHE_MAX_COUNT,
      maxDiskSize: IMAGE_DISK_CACHE_MAX_BYTES,
    });
  } catch {
    // Ignore cache config failures on unsupported runtimes.
  }
}

export const unstable_settings = {
  anchor: 'index',
};

function RootSessionCoordinator() {
  const router = useRouter();
  const bootstrap = useAuthStore((s) => s.bootstrap);
  const initialized = useAuthStore((s) => s.initialized);
  const dataMode = useAuthStore((s) => s.dataMode);
  const token = useAuthStore((s) => s.token);
  const isGuest = useAuthStore((s) => s.isGuest);
  const accountKey = useAuthStore((s) => s.accountKey);
  const checkWalletResume = useAuthStore((s) => s.checkWalletResume);
  const appStateRef = useRef<string>(AppState.currentState ?? 'active');
  const handledDevAuthNoncesRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    void useThemeStore.getState().hydrateThemeAccent();
    void useLocaleStore.getState().hydrateLocale();
    void bootstrap();
    const updateTimer = setTimeout(() => {
      void useAppUpdateStore.getState().checkForUpdate({ source: 'auto' });
    }, STARTUP_UPDATE_CHECK_DELAY_MS);
    return () => clearTimeout(updateTimer);
  }, [bootstrap]);

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const sub = StarmiroStoreKit.addTransactionUpdateListener((payload) => {
      void useAuthStore
        .getState()
        .handleStoreKitTransactionUpdate(payload.jwsRepresentation, payload.transactionId);
    });
    return () => {
      sub?.remove();
    };
  }, []);

  useEffect(() => {
    if (!initialized) return;
    void useWorkbenchStore
      .getState()
      .hydrateForSession(dataMode, token, { isGuest, accountKey });
    void useReferralStore
      .getState()
      .hydrateForSession({ dataMode, token, isGuest, accountKey });
  }, [initialized, dataMode, token, isGuest, accountKey]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      const wasBg = appStateRef.current.match(/inactive|background/);
      appStateRef.current = nextState;
      if (nextState === 'background' || nextState === 'inactive') {
        void feedEventQueue.flush();
        pauseWorkCacheForBackground();
        cancelIdleImagePrefetch();
      }
      if (nextState === 'background') {
        void import('@/services/media/video-thumbnail-service')
          .then((mod) => mod.clearMemoryThumbnailCache())
          .catch(() => undefined);
        void import('@/services/media/work-video-prebuffer')
          .then((mod) => mod.clearPrebufferedWorkVideos())
          .catch(() => undefined);
      }
      if (wasBg && nextState === 'active') {
        resumeWorkCacheFromBackground();
        void checkWalletResume();
        void useAppUpdateStore.getState().checkForUpdate({ source: 'auto' });
      }
    });
    const memSub =
      typeof AppState.addEventListener === 'function'
        ? AppState.addEventListener('memoryWarning', () => {
            void import('@/services/media/video-thumbnail-service')
              .then((mod) => mod.clearMemoryThumbnailCache({ dropDiskUris: true }))
              .catch(() => undefined);
            void import('@/services/media/work-video-prebuffer')
              .then((mod) => mod.clearPrebufferedWorkVideos())
              .catch(() => undefined);
            appQueryClient.clear();
            if (Platform.OS !== 'web' && typeof Image.clearMemoryCache === 'function') {
              void Image.clearMemoryCache().catch(() => undefined);
            }
          })
        : null;
    if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof document === 'undefined') {
      return () => {
        sub.remove();
        memSub?.remove?.();
      };
    }
    const onFocus = () => {
      void checkWalletResume();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkWalletResume();
        void useAppUpdateStore.getState().checkForUpdate({ source: 'auto' });
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      sub.remove();
      memSub?.remove?.();
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [checkWalletResume]);

  useEffect(() => {
    const handleShareUrl = (url: string) => {
      const incoming = parseShareDeepLink(url);
      if (!incoming) return;
      const wb = useWorkbenchStore.getState();
      if (incoming.kind === 'video') {
        void (async () => {
          const { MEDIA_ASSETS } = await import('@/assets/influencer-media');
          wb.prepareRemake({
            video: {
              uri: incoming.uri,
              fileName: translate(getActiveLocaleSnapshot(), 'layout.sharedVideoName'),
              container: 'mp4',
              durationSec: 12,
              rawDurationSec: 12,
              width: 1080,
              height: 1920,
              cover: MEDIA_ASSETS.starmiroKpopStage as number,
            },
          });
          const auth = useAuthStore.getState();
          const cleanSharedUrl = extractReportableRejectedUrl(incoming.uri);
          if (
            cleanSharedUrl &&
            shouldReportLinkTelemetry({
              dataMode: auth.dataMode,
              isGuest: auth.isGuest,
              token: auth.token,
            }) &&
            auth.token
          ) {
            const clientSurface = Platform.OS;
            const appVersion = Constants.expoConfig?.version ?? '1.0.0';
            void gatewayApi
              .reportLinkImport(
                auth.token,
                {
                  entry_point: 'share_extension',
                  url: cleanSharedUrl,
                  source_app: incoming.sourceApp,
                  client_surface: clientSurface,
                  app_version: appVersion,
                },
                buildLinkImportTelemetryHeaders({
                  clientSurface,
                  appVersion,
                }),
              )
              .then((res) => {
                const importId = res?.import_id;
                if (!isValidResearchImportId(importId)) return;
                const curr = useWorkbenchStore.getState().refVideo;
                if (curr && curr.uri === incoming.uri && !curr.sourceImportId) {
                  useWorkbenchStore.setState({
                    refVideo: { ...curr, sourceImportId: importId },
                  });
                }
              })
              .catch(() => undefined);
          }
          useToastStore.getState().show(translate(getActiveLocaleSnapshot(), 'layout.importedRefToast'), 'success');
          router.push('/remake');
        })();
      } else {
        wb.prepareStudio('fresh');
        useToastStore.getState().show(translate(getActiveLocaleSnapshot(), 'layout.openedStudioToast'), 'info');
        router.push('/identity-studio');
      }
    };

    const handleUrl = (url: string | null) => {
      if (!url) return;
      const tryHandleInvite = () => {
        const inviteCode = extractReferralCodeFromUrl(
          url,
          getWebOrigin(),
          getInviteLandingBaseUrl(),
          getAppEdition(),
        );
        if (!inviteCode) return false;
        const auth = useAuthStore.getState();
        void useReferralStore.getState().captureIncomingDeepLinkCode(inviteCode, {
          dataMode: auth.dataMode,
          token: auth.token,
          isGuest: auth.isGuest,
          accountKey: auth.accountKey,
        });
        router.push('/invite');
        return true;
      };
      if (tryHandleInvite()) {
        return;
      }
      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        if (url.includes('dev_auth_port=') && url.includes('dev_auth_nonce=')) {
          void (async () => {
            try {
              const { claimDevAuthToken, parseDevAuthDeepLink } = await import(
                '@/services/auth/dev-auth-handshake'
              );
              const devAuth = parseDevAuthDeepLink(url);
              if (!devAuth) {
                const sharedTemplate = parseTemplateShareLink(url, getWebOrigin());
                if (sharedTemplate) {
                  router.replace({
                    pathname: '/',
                    params: { template: sharedTemplate.templateId },
                  });
                  return;
                }
                handleShareUrl(url);
                return;
              }
              if (handledDevAuthNoncesRef.current.has(devAuth.nonce)) {
                return;
              }
              handledDevAuthNoncesRef.current.add(devAuth.nonce);
              if (
                Platform.OS === 'web' &&
                typeof window !== 'undefined' &&
                typeof window.history?.replaceState === 'function'
              ) {
                try {
                  const cleaned = new URL(window.location.href);
                  cleaned.searchParams.delete('dev_auth_port');
                  cleaned.searchParams.delete('dev_auth_nonce');
                  window.history.replaceState(
                    null,
                    '',
                    `${cleaned.pathname}${cleaned.search}${cleaned.hash}`,
                  );
                } catch {
                  // Ignore history cleanup errors on restricted origins.
                }
              }
              const claimedToken = await claimDevAuthToken(devAuth);
              if (!claimedToken) {
                useToastStore
                  .getState()
                  .show('Local dev auth handshake failed. Please retry.', 'error');
                return;
              }
              const applied = await useAuthStore.getState().applyDevAuthToken(claimedToken);
              if (!applied) {
                useToastStore
                  .getState()
                  .show(
                    'Local test token is invalid or expired. Update Keychain credentials.',
                    'error',
                  );
              }
            } catch {
              useToastStore
                .getState()
                .show('Local dev auth handshake failed. Please retry.', 'error');
            }
          })();
          return;
        }
      }
      const sharedTemplate = parseTemplateShareLink(url, getWebOrigin());
      if (sharedTemplate) {
        router.replace({
          pathname: '/',
          params: { template: sharedTemplate.templateId },
        });
        return;
      }
      handleShareUrl(url);
    };

    void Linking.getInitialURL().then(handleUrl);
    const sub = Linking.addEventListener('url', (event) => handleUrl(event.url));
    return () => sub.remove();
  }, [router]);

  return null;
}

export default function RootLayout() {
  const appShell = (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: COLORS.bgApp }}>
      <SafeAreaProvider>
        <QueryClientProvider client={appQueryClient}>
          <StatusBar style="light" />
          <RootSessionCoordinator />
          <ProductAnalyticsBridge />
          <Stack
            screenOptions={{
              headerShown: false,
              freezeOnBlur: true,
              contentStyle: { backgroundColor: COLORS.bgApp },
            }}
          >
            <Stack.Screen name="index" />
            <Stack.Screen name="search" />
            <Stack.Screen
              name="remake"
              options={{ animation: 'slide_from_bottom' }}
            />
            <Stack.Screen
              name="identity-studio"
              options={{ animation: 'slide_from_bottom' }}
            />
            <Stack.Screen
              name="character-design"
              options={{ animation: 'slide_from_bottom' }}
            />
            <Stack.Screen
              name="upscale-video"
              options={{ animation: 'slide_from_bottom' }}
            />
            <Stack.Screen
              name="upscale-image"
              options={{ animation: 'slide_from_bottom' }}
            />
            <Stack.Screen name="identities" />
            <Stack.Screen name="recharge" />
            <Stack.Screen name="me" />
            <Stack.Screen name="invite" />
            <Stack.Screen name="about" />
            <Stack.Screen name="works" />
          </Stack>
          <GlobalAuthAndPaywallModals />
          <CreatorOnboardingSheet />
          <OnboardingPortraitReadySheet />
          <InviteBindSheet />
          <GlobalAppUpdateModal />
          <GlobalTaskLifecycleHost />
          <ToastHost />
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );

  if (Platform.OS === 'web') {
    return (
      <View style={styles.webOuter}>
        <View style={styles.webFrame}>{appShell}</View>
      </View>
    );
  }

  return appShell;
}

const styles = StyleSheet.create({
  webOuter: {
    flex: 1,
    backgroundColor: '#050507',
    alignItems: 'center',
  },
  webFrame: {
    flex: 1,
    width: '100%',
    maxWidth: 430,
    backgroundColor: COLORS.bgApp,
    overflow: 'hidden',
  },
});
