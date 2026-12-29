import { activityRefs as defaultActivityRefs, activityFit as defaultActivityFit } from './garmin.js';
import { marksFromFit } from './prs.js';

const pendingByUser = new Map();

export function recalculate(store, garminClient = null) {
  const key = store?.userId || '__default__';
  if (pendingByUser.has(key)) return pendingByUser.get(key);

  const refsFn = garminClient ? (p => garminClient.activityRefs(p)) : defaultActivityRefs;
  const fitFn = garminClient ? (id => garminClient.activityFit(id)) : defaultActivityFit;

  const task = (async () => {
    const refs = await refsFn(30);
    const result = { scanned: 0, skipped: 0, failed: 0 };
    for (const ref of refs) {
      if (store.scanned(ref.id)) { result.skipped++; continue; }
      try {
        const bytes = await fitFn(ref.remoteId);
        if (!bytes) { result.failed++; continue; }
        const marks = marksFromFit(bytes, ref);
        await store.saveScan(ref.id, marks);
        result.scanned++;
      } catch { result.failed++; }
    }
    return result;
  })().finally(() => { pendingByUser.delete(key); });

  pendingByUser.set(key, task);
  return task;
}
