// Matches controller/influencer_cli.go: ^[A-Za-z0-9._:-]{8,128}$
const REQUEST_ID_RE = /^[A-Za-z0-9._:-]{8,128}$/;

export function isValidRequestId(id: string): boolean {
  return REQUEST_ID_RE.test(id);
}

export function createIdempotentRequestId(
  prefix: 'char' | 'mv' | 'vid' | 'rec' | 'styl' | 'up',
  randomHex: string,
  timestampSec: number = Math.floor(Date.now() / 1000),
): string {
  const safeHex = randomHex.replace(/[^A-Za-z0-9]/g, '').slice(0, 24) || '00000000';
  const id = `app_${prefix}_${timestampSec}_${safeHex}`;
  return id.slice(0, 128);
}
