import { activityRefs, activityFit } from './garmin.js';
import { marksFromFit } from './prs.js';
let pending;
export function recalculate(store) {
  if (pending) return pending;
  pending=(async()=>{
    const refs=await activityRefs(30);
    const result={scanned:0,skipped:0,failed:0};
    for (const ref of refs) {
      if (store.scanned(ref.id)) { result.skipped++; continue; }
      try {
        const bytes=await activityFit(ref.remoteId);
        if (!bytes) { result.failed++; continue; }
        const marks=marksFromFit(bytes,ref);
        await store.saveScan(ref.id,marks);
        result.scanned++;
      } catch { result.failed++; }
    }
    return result;
  })().finally(()=>{pending=undefined;});
  return pending;
}
