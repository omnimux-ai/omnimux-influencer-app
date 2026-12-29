import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import {
  normalizeReferralCode,
} from '@/domain/influencer/app-referral';
import {
  getReferralPrefsStorageFileName,
  getReferralPrefsStorageKey,
  type AccountStorageScope,
  type IdentityStorageScope,
} from '@/domain/influencer/identity-scope';
import {
  readWebStorage,
  removeWebStorage,
  writeWebStorage,
} from '@/services/web/web-storage';
import { deleteAtomicJsonFile, writeAtomicJsonFile } from './atomic-json-file';

export interface ReferralPromptPrefs {
  clipboardChecked: boolean;
  dismissedCode: string | null;
}

const DEFAULT_PROMPT_PREFS: ReferralPromptPrefs = {
  clipboardChecked: false,
  dismissedCode: null,
};

const PENDING_GUEST_CODE_KEY = 'starmiro-referral-pending-code-v1';

function getScopedStorageKey(scope: AccountStorageScope | IdentityStorageScope): string {
  return getReferralPrefsStorageKey(scope);
}

function getScopedFile(scope: AccountStorageScope | IdentityStorageScope): File {
  return new File(Paths.document, getReferralPrefsStorageFileName(scope));
}

function parsePromptPrefs(raw: string | null | undefined): ReferralPromptPrefs {
  if (!raw) return { ...DEFAULT_PROMPT_PREFS };
  try {
    const parsed = JSON.parse(raw) as Partial<ReferralPromptPrefs>;
    return {
      clipboardChecked: parsed.clipboardChecked === true,
      dismissedCode: normalizeReferralCode(parsed.dismissedCode),
    };
  } catch {
    return { ...DEFAULT_PROMPT_PREFS };
  }
}

export async function loadReferralPromptPrefs(
  scope: AccountStorageScope | IdentityStorageScope | null,
): Promise<ReferralPromptPrefs> {
  if (!scope) return { ...DEFAULT_PROMPT_PREFS };
  try {
    if (Platform.OS === 'web') {
      return parsePromptPrefs(readWebStorage(getScopedStorageKey(scope)));
    }
    const file = getScopedFile(scope);
    if (!file.exists) {
      return { ...DEFAULT_PROMPT_PREFS };
    }
    return parsePromptPrefs(await file.text());
  } catch {
    return { ...DEFAULT_PROMPT_PREFS };
  }
}

export async function saveReferralPromptPrefs(
  scope: AccountStorageScope | IdentityStorageScope | null,
  prefs: ReferralPromptPrefs,
): Promise<void> {
  if (!scope) return;
  const serialized = JSON.stringify({
    clipboardChecked: prefs.clipboardChecked === true,
    dismissedCode: normalizeReferralCode(prefs.dismissedCode),
  });
  try {
    if (Platform.OS === 'web') {
      writeWebStorage(getScopedStorageKey(scope), serialized);
      return;
    }
    const file = getScopedFile(scope);
    await writeAtomicJsonFile(file, serialized);
  } catch {
    // Best-effort persistence across restricted sandboxes.
  }
}

export async function savePendingGuestReferralCode(
  scope: IdentityStorageScope,
  code: string | null,
): Promise<void> {
  const normalized = normalizeReferralCode(code);
  const key = `${PENDING_GUEST_CODE_KEY}-${scope}`;
  try {
    if (Platform.OS === 'web') {
      if (!normalized) removeWebStorage(key);
      else writeWebStorage(key, normalized);
      return;
    }
    const file = new File(Paths.document, `${key}.txt`);
    if (!normalized) {
      await deleteAtomicJsonFile(file);
      return;
    }
    await writeAtomicJsonFile(file, normalized);
  } catch {
    // Best-effort persistence.
  }
}

export async function loadPendingGuestReferralCode(
  scope: IdentityStorageScope,
): Promise<string | null> {
  const key = `${PENDING_GUEST_CODE_KEY}-${scope}`;
  try {
    if (Platform.OS === 'web') {
      return normalizeReferralCode(readWebStorage(key));
    }
    const file = new File(Paths.document, `${key}.txt`);
    if (!file.exists) return null;
    return normalizeReferralCode(await file.text());
  } catch {
    return null;
  }
}
