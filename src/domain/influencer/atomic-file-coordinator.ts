export type AtomicFileOp = { kind: 'write'; payload: string } | { kind: 'delete' };

export interface AtomicJsonFileOps {
  writeTempAndReplace(targetUri: string, payload: string): Promise<void>;
  deleteTarget(targetUri: string): Promise<void>;
}

export interface AtomicJsonFileCoordinator {
  enqueueWrite(targetUri: string, payload: string): Promise<void>;
  enqueueDelete(targetUri: string): Promise<void>;
  getPendingCountForTest(): number;
}

/**
 * Coordinates per-path serialized file writes and deletes with latest-snapshot coalescing.
 * When multiple writes arrive while a flush is active, intermediate stale snapshots are skipped
 * and only the most recent operation executes next.
 */
export function createAtomicJsonFileCoordinator(
  ops: AtomicJsonFileOps,
): AtomicJsonFileCoordinator {
  const activeChains = new Map<string, Promise<void>>();
  const pendingOps = new Map<string, AtomicFileOp>();
  const pendingWaiters = new Map<
    string,
    { resolve: () => void; reject: (err: unknown) => void }[]
  >();

  function schedule(targetUri: string, op: AtomicFileOp): Promise<void> {
    pendingOps.set(targetUri, op);
    return new Promise<void>((resolve, reject) => {
      const list = pendingWaiters.get(targetUri);
      if (list) {
        list.push({ resolve, reject });
      } else {
        pendingWaiters.set(targetUri, [{ resolve, reject }]);
      }
      if (!activeChains.has(targetUri)) {
        const runner = flushPath(targetUri).finally(() => {
          activeChains.delete(targetUri);
        });
        activeChains.set(targetUri, runner);
      }
    });
  }

  async function flushPath(targetUri: string): Promise<void> {
    while (pendingOps.has(targetUri)) {
      const op = pendingOps.get(targetUri)!;
      pendingOps.delete(targetUri);
      const waiters = pendingWaiters.get(targetUri) ?? [];
      pendingWaiters.delete(targetUri);

      try {
        if (op.kind === 'write') {
          await ops.writeTempAndReplace(targetUri, op.payload);
        } else {
          await ops.deleteTarget(targetUri);
        }
        for (const waiter of waiters) {
          waiter.resolve();
        }
      } catch (err) {
        for (const waiter of waiters) {
          waiter.reject(err);
        }
      }
    }
  }

  return {
    enqueueWrite(targetUri: string, payload: string): Promise<void> {
      return schedule(targetUri, { kind: 'write', payload });
    },
    enqueueDelete(targetUri: string): Promise<void> {
      return schedule(targetUri, { kind: 'delete' });
    },
    getPendingCountForTest(): number {
      return pendingOps.size + activeChains.size;
    },
  };
}
