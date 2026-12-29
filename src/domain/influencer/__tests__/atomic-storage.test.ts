import { describe, expect, it } from 'bun:test';
import { createAtomicJsonFileCoordinator } from '../atomic-file-coordinator';

function createDeferred() {
  let resolve!: () => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('atomic-json-file coordinator', () => {
  it('serializes concurrent writes and coalesces stale intermediate snapshots', async () => {
    const writes: { uri: string; payload: string }[] = [];
    const firstGate = createDeferred();

    const coordinator = createAtomicJsonFileCoordinator({
      async writeTempAndReplace(uri, payload) {
        writes.push({ uri, payload });
        if (writes.length === 1) {
          await firstGate.promise;
        }
      },
      async deleteTarget() {
        // Unused in this test.
      },
    });

    const p1 = coordinator.enqueueWrite('file:///doc/a.json', 'v1');
    const p2 = coordinator.enqueueWrite('file:///doc/a.json', 'v2');
    const p3 = coordinator.enqueueWrite('file:///doc/a.json', 'v3');
    const p4 = coordinator.enqueueWrite('file:///doc/a.json', 'v4');

    expect(writes).toEqual([{ uri: 'file:///doc/a.json', payload: 'v1' }]);
    firstGate.resolve();
    await Promise.all([p1, p2, p3, p4]);

    expect(writes).toEqual([
      { uri: 'file:///doc/a.json', payload: 'v1' },
      { uri: 'file:///doc/a.json', payload: 'v4' },
    ]);
    expect(coordinator.getPendingCountForTest()).toBe(0);
  });

  it('orders delete after an in-flight write and supports writing again afterwards', async () => {
    const events: string[] = [];
    const firstGate = createDeferred();

    const coordinator = createAtomicJsonFileCoordinator({
      async writeTempAndReplace(_uri, payload) {
        events.push(`write:${payload}`);
        if (payload === 'v1') {
          await firstGate.promise;
        }
      },
      async deleteTarget() {
        events.push('delete');
      },
    });

    const p1 = coordinator.enqueueWrite('file:///doc/a.json', 'v1');
    const p2 = coordinator.enqueueDelete('file:///doc/a.json');
    firstGate.resolve();
    await Promise.all([p1, p2]);
    await coordinator.enqueueWrite('file:///doc/a.json', 'v2');

    expect(events).toEqual(['write:v1', 'delete', 'write:v2']);
  });

  it('preserves existing committed content when a temp write fails and recovers on next write', async () => {
    let committed = '{"saved":true}';
    let shouldFail = true;

    const coordinator = createAtomicJsonFileCoordinator({
      async writeTempAndReplace(_uri, payload) {
        if (shouldFail) {
          throw new Error('disk full');
        }
        committed = payload;
      },
      async deleteTarget() {
        committed = '';
      },
    });

    await expect(
      coordinator.enqueueWrite('file:///doc/a.json', '{"broken":true}'),
    ).rejects.toThrow('disk full');
    expect(committed).toBe('{"saved":true}');

    shouldFail = false;
    await coordinator.enqueueWrite('file:///doc/a.json', '{"updated":true}');
    expect(committed).toBe('{"updated":true}');
  });
});
