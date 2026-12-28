import { getActiveLocale } from '@/domain/i18n';
import * as Linking from 'expo-linking';
import { Platform, Share } from 'react-native';
import type { NativeShareAppTarget } from '@/domain/influencer/template-share';

export interface ClipboardCopyResult {
  ok: boolean;
  error?: string;
}

export interface ExternalAppOpenResult {
  opened: boolean;
  reason?: 'unavailable' | 'failed';
}

export type SystemShareResult = 'shared' | 'dismissed' | 'unavailable' | 'failed';

export function canUseWebNativeShare(): boolean {
  return (
    Platform.OS === 'web' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function'
  );
}

function copyTextViaWebFallback(text: string): boolean {
  if (typeof document === 'undefined' || !document.body) {
    return false;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '-9999px';
  textarea.style.left = '-9999px';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  try {
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    return typeof document.execCommand === 'function' && document.execCommand('copy');
  } catch {
    return false;
  } finally {
    document.body.removeChild(textarea);
  }
}

export async function copyTextToClipboard(text: string): Promise<ClipboardCopyResult> {
  const value = typeof text === 'string' ? text : '';
  if (!value.trim()) {
    return {
      ok: false,
      error: getActiveLocale() === 'en' ? 'No link available to copy' : '当前没有可复制的链接内容',
    };
  }

  if (Platform.OS === 'web') {
    const nav = typeof navigator !== 'undefined' ? navigator : undefined;
    if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
      try {
        await nav.clipboard.writeText(value);
        return { ok: true };
      } catch {
        // Fallback to execCommand below for restricted clipboard contexts.
      }
    }
    if (copyTextViaWebFallback(value)) {
      return { ok: true };
    }
    return {
      ok: false,
      error:
        getActiveLocale() === 'en'
          ? 'Auto-copy is unavailable in this browser. Long press the link to copy.'
          : '当前浏览器不支持自动复制，请长按链接手动复制',
    };
  }

  try {
    const Clipboard = await import('expo-clipboard');
    await Clipboard.setStringAsync(value);
    return { ok: true };
  } catch {
    return {
      ok: false,
      error:
        getActiveLocale() === 'en'
          ? 'Could not copy to clipboard. Retry or use Share.'
          : '未能写入剪贴板，请重试或使用更多应用分享',
    };
  }
}

export async function openExternalShareApp(
  target: NativeShareAppTarget,
): Promise<ExternalAppOpenResult> {
  if (Platform.OS === 'web') {
    return { opened: false, reason: 'unavailable' };
  }
  try {
    // Call openURL directly without gating on canOpenURL so older binaries without
    // updated LSApplicationQueriesSchemes still attempt launch.
    await Linking.openURL(target.launchUrl);
    return { opened: true };
  } catch {
    return { opened: false, reason: 'unavailable' };
  }
}

export async function invokeSystemShare(payload: {
  title: string;
  message: string;
  url: string;
}): Promise<SystemShareResult> {
  if (Platform.OS === 'web') {
    if (!canUseWebNativeShare()) {
      return 'unavailable';
    }
    try {
      await navigator.share({
        title: payload.title,
        text: payload.message,
        url: payload.url,
      });
      return 'shared';
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      return name === 'AbortError' ? 'dismissed' : 'failed';
    }
  }

  try {
    const result =
      Platform.OS === 'ios'
        ? await Share.share({
            title: payload.title,
            message: payload.message,
            url: payload.url,
          })
        : await Share.share({
            title: payload.title,
            message: payload.message,
          });
    if (result.action === Share.dismissedAction) {
      return 'dismissed';
    }
    return 'shared';
  } catch {
    return 'failed';
  }
}
