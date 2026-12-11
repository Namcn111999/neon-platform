import { describe, expect, it } from 'vitest';
import { coursePercent, isVideoComplete, mergeRanges, watchedSeconds } from './progress';

describe('BR-LRN-01/03 video progress', () => {
  it('merges overlapping and adjacent ranges idempotently', () => {
    const a = mergeRanges(
      [[0, 10]],
      [
        [5, 20],
        [20, 25],
      ],
    );
    expect(a).toEqual([[0, 25]]);
    expect(mergeRanges(a, [[0, 25]])).toEqual(a);
  });

  it('seeking to the end does not complete the lesson', () => {
    const ranges = mergeRanges(
      [],
      [
        [0, 10],
        [590, 600],
      ],
      600,
    );
    expect(watchedSeconds(ranges)).toBe(20);
    expect(isVideoComplete(ranges, 600)).toBe(false);
  });

  it('completes at 90% of real watch time and clamps to duration', () => {
    expect(isVideoComplete(mergeRanges([], [[0, 540]], 600), 600)).toBe(true);
    expect(mergeRanges([], [[590, 9999]], 600)).toEqual([[590, 600]]);
  });

  it('BR-LRN-02 course percent', () => {
    expect(coursePercent(0, 0)).toBe(0);
    expect(coursePercent(1, 3)).toBe(33);
    expect(coursePercent(3, 3)).toBe(100);
  });
});
