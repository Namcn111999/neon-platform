/** Universal indicator colour stops used by the home hero (Main.dc.html). */
const STOPS: Array<[number, [number, number, number]]> = [
  [0, [200, 30, 58]],
  [2, [232, 69, 44]],
  [4, [242, 153, 58]],
  [5.5, [244, 208, 63]],
  [7, [63, 174, 90]],
  [8.5, [29, 161, 168]],
  [10, [47, 91, 217]],
  [12, [91, 63, 209]],
  [14, [106, 31, 168]],
];

export function indicatorColor(ph: number): string {
  const clamped = Math.min(14, Math.max(0, ph));
  for (let i = 1; i < STOPS.length; i++) {
    const [x1, c1] = STOPS[i]!;
    if (clamped <= x1) {
      const [x0, c0] = STOPS[i - 1]!;
      const t = (clamped - x0) / (x1 - x0);
      return `rgb(${c0.map((c, j) => Math.round(c + (c1[j]! - c) * t)).join(',')})`;
    }
  }
  return 'rgb(106,31,168)';
}

export type Medium = 'acid' | 'neutral' | 'base';

export function mediumOf(ph: number): Medium {
  if (ph < 7) return 'acid';
  if (ph > 7) return 'base';
  return 'neutral';
}
