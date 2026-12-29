import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import {
  getLikenessConsentStorageFileName,
  type IdentityStorageScope,
} from '@/domain/influencer/identity-scope';
import {
  LIKENESS_CONSENT_VERSION,
  parseStoredLikenessConsent,
  type StoredLikenessConsent,
} from '@/domain/influencer/likeness-consent';
import { readWebStorage, writeWebStorage } from '@/services/web/web-storage';
import { writeAtomicJsonFile } from './atomic-json-file';

function storageKey(scope: IdentityStorageScope): string {
  return getLikenessConsentStorageFileName(scope);
}

function getConsentFile(scope: IdentityStorageScope): File {
  return new File(Paths.document, storageKey(scope));
}

export async function loadLikenessConsent(
  scope: IdentityStorageScope,
): Promise<StoredLikenessConsent> {
  try {
    if (Platform.OS === 'web') {
      return parseStoredLikenessConsent(readWebStorage(storageKey(scope)));
    }
    const file = getConsentFile(scope);
    if (!file.exists) {
      return { accepted: false, version: 0 };
    }
    return parseStoredLikenessConsent(await file.text());
  } catch {
    return { accepted: false, version: 0 };
  }
}

export async function saveLikenessConsentAccepted(
  scope: IdentityStorageScope,
): Promise<StoredLikenessConsent> {
  const record: StoredLikenessConsent = {
    accepted: true,
    version: LIKENESS_CONSENT_VERSION,
    acceptedAt: Date.now(),
  };
  try {
    const payload = JSON.stringify(record);
    if (Platform.OS === 'web') {
      writeWebStorage(storageKey(scope), payload);
      return record;
    }
    const file = getConsentFile(scope);
    await writeAtomicJsonFile(file, payload);
  } catch {
    // Persistence is best-effort across storage sandboxes.
  }
  return record;
}
