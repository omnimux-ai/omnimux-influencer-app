import { describe, expect, it } from 'bun:test';
import { createPendingSubmission, evaluateWalletResume } from '../wallet-recovery';

describe('wallet topup auto-resume', () => {
  it('resumes only once when quota strictly increases above baseline', () => {
    const pending = createPendingSubmission('req-1', 100_000, 35);

    const unchanged = evaluateWalletResume(pending, 100_000);
    expect(unchanged.shouldResume).toBe(false);

    const increased = evaluateWalletResume(pending, 5_100_000);
    expect(increased.shouldResume).toBe(true);
    expect(increased.nextPending?.resumed).toBe(true);

    const secondPass = evaluateWalletResume(increased.nextPending, 6_000_000);
    expect(secondPass.shouldResume).toBe(false);
  });
});
