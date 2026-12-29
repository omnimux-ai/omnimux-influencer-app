import { File } from 'expo-file-system';
import {
  createAtomicJsonFileCoordinator,
  type AtomicFileOp,
  type AtomicJsonFileCoordinator,
  type AtomicJsonFileOps,
} from '@/domain/influencer/atomic-file-coordinator';

export {
  createAtomicJsonFileCoordinator,
  type AtomicFileOp,
  type AtomicJsonFileCoordinator,
  type AtomicJsonFileOps,
};

let tempSeq = 0;

function makeTempSiblingFile(target: File): File {
  tempSeq = (tempSeq + 1) % 1_000_000;
  const nonce = `${Date.now()}-${tempSeq}-${Math.random().toString(16).slice(2, 8)}`;
  return new File(target.parentDirectory, `${target.name}.tmp-${nonce}`);
}

const nativeCoordinator = createAtomicJsonFileCoordinator({
  async writeTempAndReplace(targetUri: string, payload: string): Promise<void> {
    const target = new File(targetUri);
    target.parentDirectory.create({ intermediates: true, idempotent: true });
    const tmp = makeTempSiblingFile(target);
    try {
      tmp.create({ intermediates: true, overwrite: true });
      await tmp.write(payload);
      await tmp.move(target, { overwrite: true });
    } catch (err) {
      try {
        if (tmp.exists) {
          tmp.delete();
        }
      } catch {
        // Best-effort temp cleanup keeps existing target file intact.
      }
      throw err;
    }
  },
  async deleteTarget(targetUri: string): Promise<void> {
    const target = new File(targetUri);
    if (target.exists) {
      target.delete();
    }
  },
});

/**
 * Atomically writes a JSON/text payload to `file` via a sibling temporary file
 * and serialized per-path queue with latest-snapshot coalescing.
 */
export function writeAtomicJsonFile(file: File, payload: string): Promise<void> {
  return nativeCoordinator.enqueueWrite(file.uri, payload);
}

/**
 * Serializes deletion of `file` against any in-flight or queued atomic writes.
 */
export function deleteAtomicJsonFile(file: File): Promise<void> {
  return nativeCoordinator.enqueueDelete(file.uri);
}
