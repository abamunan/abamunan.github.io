const RETENTION_MS = 400 * 24 * 60 * 60 * 1000;

// Keep id-only legacy tombstones unchanged; expire only entries with a real removal timestamp.
export function pruneTombstones(deleted, deletedAt = {}, now = Date.now()) {
  const times = {}, at = deletedAt && typeof deletedAt === 'object' && !Array.isArray(deletedAt) ? deletedAt : {};
  const put = (id, value) => {
    const stamp = Number(value);
    const time = Number.isFinite(stamp) && stamp > 1 ? stamp : 1;
    times[id] = Math.max(times[id] || 0, time);
  };
  for (const id of Array.isArray(deleted) ? deleted : []) put(id, at[id]);
  for (const [id, stamp] of Object.entries(at)) put(id, stamp);
  const cutoff = now - RETENTION_MS;
  const retained = Object.entries(times).filter(([, stamp]) => stamp === 1 || stamp >= cutoff);
  return {
    deleted: retained.map(([id]) => id),
    deletedAt: Object.fromEntries(retained.filter(([, stamp]) => stamp > 1))
  };
}
