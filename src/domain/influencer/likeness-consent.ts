import type { AppEdition } from './app-edition';

export const LIKENESS_CONSENT_STORAGE_KEY = 'starmiro_likeness_consent_v1';
export const LIKENESS_CONSENT_VERSION = 1;

export interface StoredLikenessConsent {
  accepted: boolean;
  version: number;
  acceptedAt?: number;
}

export function shouldRequireLikenessConsentPrompt(params: {
  edition: AppEdition;
  consent: StoredLikenessConsent | null | undefined;
}): boolean {
  if (params.edition !== 'global') {
    return false;
  }
  return !(
    params.consent?.accepted === true &&
    params.consent.version >= LIKENESS_CONSENT_VERSION
  );
}

export function parseStoredLikenessConsent(raw: string | null | undefined): StoredLikenessConsent {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { accepted: false, version: 0 };
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const rec = parsed as Partial<StoredLikenessConsent>;
      if (rec.accepted === true && typeof rec.version === 'number' && Number.isFinite(rec.version)) {
        return {
          accepted: true,
          version: rec.version,
          ...(typeof rec.acceptedAt === 'number' ? { acceptedAt: rec.acceptedAt } : {}),
        };
      }
    }
    return { accepted: false, version: 0 };
  } catch {
    return { accepted: false, version: 0 };
  }
}
