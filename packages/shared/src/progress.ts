/** Watched ranges in whole seconds, [start, end) and non-overlapping after merge. */
export type Range = [number, number];

export const COMPLETE_RATIO = 0.9; // BR-LRN-01 default threshold

/** BR-LRN-03: merging is idempotent, so replayed heartbeats never inflate progress. */
export function mergeRanges(existing: Range[], incoming: Range[], duration?: number): Range[] {
  const all = [...existing, ...incoming]
    .map(([a, b]): Range => {
      let s = Math.max(0, Math.floor(a));
      let e = Math.max(0, Math.ceil(b));
      if (duration !== undefined) {
        s = Math.min(s, duration);
        e = Math.min(e, duration);
      }
      return [s, e];
    })
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0]);
  const merged: Range[] = [];
  for (const r of all) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([r[0], r[1]]);
  }
  return merged;
}

export function watchedSeconds(ranges: Range[]): number {
  return ranges.reduce((sum, [a, b]) => sum + (b - a), 0);
}

/** BR-LRN-01: complete when really watched time reaches the threshold, not when seeking to the end. */
export function isVideoComplete(
  ranges: Range[],
  duration: number,
  ratio = COMPLETE_RATIO,
): boolean {
  if (duration <= 0) return false;
  return watchedSeconds(ranges) >= Math.ceil(duration * ratio);
}

/** BR-LRN-02: course progress = completed required lessons / required lessons (0..100). */
export function coursePercent(completed: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.floor((completed * 100) / total));
}
