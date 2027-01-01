import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import type { AppEdition } from '@/domain/influencer/app-edition';
import type { IdentityStorageScope } from '@/domain/influencer/identity-scope';
import {
  getWorkCaptionStorageKey,
  parseStoredWorkCaptionDraft,
  type WorkCaptionDraft,
} from '@/domain/influencer/work-caption-draft';
import { readWebStorage, writeWebStorage } from '@/services/web/web-storage';
import { writeAtomicJsonFile } from './atomic-json-file';

export async function loadWorkCaptionDraft(
  edition: AppEdition,
  scope: IdentityStorageScope,
  taskId: string,
): Promise<WorkCaptionDraft | null> {
  const key = getWorkCaptionStorageKey(edition, scope, taskId);
  if (Platform.OS === 'web') {
    const raw = readWebStorage(key);
    return raw === null ? null : parseStoredWorkCaptionDraft(raw);
  }
  const file = new File(Paths.document, key);
  return file.exists ? parseStoredWorkCaptionDraft(await file.text()) : null;
}

export async function saveWorkCaptionDraft(
  edition: AppEdition,
  scope: IdentityStorageScope,
  taskId: string,
  draft: WorkCaptionDraft,
): Promise<void> {
  const key = getWorkCaptionStorageKey(edition, scope, taskId);
  const payload = JSON.stringify(draft);
  if (Platform.OS === 'web') {
    if (!writeWebStorage(key, payload)) throw new Error('Work caption is only available in memory');
    return;
  }
  await writeAtomicJsonFile(new File(Paths.document, key), payload);
}
