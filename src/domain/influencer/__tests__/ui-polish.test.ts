import { describe, expect, it } from 'bun:test';

interface BunFileReader {
  file: (u: URL) => {
    text: () => Promise<string>;
    exists: () => Promise<boolean>;
  };
}

function readRepoFile(relPath: string) {
  return (globalThis as unknown as { Bun: BunFileReader }).Bun.file(
    new URL(`../../../../${relPath}`, import.meta.url),
  );
}

describe('wave 3 UI polish contracts (#331)', () => {
  it('initializes BottomSheetModal closed, fades modal backdrop, adds grabber swipe, and guards focus-scroll timers', async () => {
    const src = await readRepoFile('src/components/ui/BottomSheetModal.tsx').text();
    expect(src).toContain('useState(() => new Animated.Value(closedOffset))');
    expect(src).toContain('useState(() => new Animated.Value(0))');
    expect(src).toContain("animationType={Platform.OS === 'web' ? 'none' : 'fade'}");
    expect(src).toContain('grabberPanResponder');
    expect(src).toContain('!keyboardVisibleRef.current');
  });

  it('removes dead FreeMultiviewGuideSheet wrapper and adds Skip on onboarding Welcome and Step 1', async () => {
    expect(await readRepoFile('src/components/onboarding/FreeMultiviewGuideSheet.tsx').exists()).toBe(false);
    const [layoutSrc, onboardingSrc, readySrc] = await Promise.all([
      readRepoFile('app/_layout.tsx').text(),
      readRepoFile('src/components/onboarding/CreatorOnboardingSheet.tsx').text(),
      readRepoFile('src/components/onboarding/OnboardingPortraitReadySheet.tsx').text(),
    ]);
    expect(layoutSrc).not.toContain('FreeMultiviewGuideSheet');
    expect(layoutSrc).toContain('<CreatorOnboardingSheet />');
    expect(onboardingSrc.match(/t\('onboarding\.skip'\)/g)?.length ?? 0).toBeGreaterThanOrEqual(4);
    expect(readySrc).toContain("pathname === '/'");
    expect(readySrc).toContain('loadExploreFeed');
  });

  it('gates Me dev menu strictly behind __DEV__ and formats credits with subscription status', async () => {
    const meSrc = await readRepoFile('app/me.tsx').text();
    expect(meSrc).toContain("typeof __DEV__ !== 'undefined' && __DEV__");
    expect(meSrc).toContain('formattedCredits');
    expect(meSrc).toContain("t('me.subscriptionActive')");
    expect(meSrc).not.toContain('onLongPress={() => setDevPanelOpen((v) => !v)}');
  });

  it('hardens AuthLoginSheet, native auth timeout/window, InvitePosterCard base64 write, and ArchivedAssetSheet continuation', async () => {
    const [authSrc, appleSwift, wechatSwift, posterSrc, inviteSrc, archivedSrc, videoUpSrc, imgUpSrc] =
      await Promise.all([
        readRepoFile('src/components/ui/AuthLoginSheet.tsx').text(),
        readRepoFile('modules/starmiro-apple-auth/ios/StarmiroAppleAuthModule.swift').text(),
        readRepoFile('modules/starmiro-wechat-auth/ios/StarmiroWeChatAuthModule.swift').text(),
        readRepoFile('src/components/referral/InvitePosterCard.tsx').text(),
        readRepoFile('app/invite.tsx').text(),
        readRepoFile('src/components/remake/ArchivedAssetSheet.tsx').text(),
        readRepoFile('app/upscale-video.tsx').text(),
        readRepoFile('app/upscale-image.tsx').text(),
      ]);

    expect(authSrc).toContain('dismissible={!loginBusy && !sendingCode}');
    expect(authSrc).toContain('otpInputRef.current?.focus()');
    expect(appleSwift).toContain('cancelPending');
    expect(appleSwift).toContain('120_000_000_000');
    expect(wechatSwift).toContain('4_000_000_000');
    expect(posterSrc).toContain("file.write(stripBase64DataUrlPrefix(base64), { encoding: 'base64' })");
    expect(posterSrc).not.toContain('decodeBase64ToBytes');
    expect(inviteSrc).toContain('<KeyboardAvoidingView');
    expect(archivedSrc).toMatch(/if \(props\.onContinueGenerate\)/);
    expect(videoUpSrc).toContain("t('upscale.videoPrePickHint')");
    expect(imgUpSrc).toContain("t('upscale.imagePrePickHint')");
  });

  it('caches first album page, loads lazily per tab, pre-resolves video URI, and keeps close unlocked during iCloud fetch', async () => {
    const src = await readRepoFile('src/components/remake/RecentProjectPickerSheet.tsx').text();
    expect(src).toContain('let cachedAlbumSnapshot: AlbumSnapshot | null = null;');
    expect(src).toContain("if (primaryTab !== 'album' || Platform.OS === 'web') return;");
    expect(src).toContain('preResolvedRef');
    expect(src).toContain('resolveSeqRef');
    expect(src).toContain('disabled={linkImporting}');
    expect(src).not.toContain('disabled={linkImporting || resolvingSelection}');
  });
});
