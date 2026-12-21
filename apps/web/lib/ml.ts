/** ML Lab: a tiny nearest-neighbours classifier. Pure and deterministic. */
export interface Example { x: number; y: number; label: string }

/** Predict by letting the k closest examples vote. Ties go to the closest example's label. */
export function predict(train: Example[], p: { x: number; y: number }, k = 3): { label: string; neighbours: (Example & { d: number })[]; votes: Record<string, number> } | null {
  if (train.length === 0) return null;
  const sorted = train.map((e) => ({ ...e, d: Math.hypot(e.x - p.x, e.y - p.y) })).sort((a, b) => a.d - b.d);
  const neighbours = sorted.slice(0, Math.max(1, Math.min(k, sorted.length)));
  const votes: Record<string, number> = {};
  for (const n of neighbours) votes[n.label] = (votes[n.label] ?? 0) + 1;
  const best = Math.max(...Object.values(votes));
  const label = neighbours.find((n) => votes[n.label] === best)!.label; // neighbours are sorted nearest first
  return { label, neighbours, votes };
}

/** Share of test examples the model gets right (0 to 1). */
export function accuracy(train: Example[], test: Example[], k = 3): number {
  if (test.length === 0 || train.length === 0) return 0;
  return test.filter((t) => predict(train, t, k)?.label === t.label).length / test.length;
}

export interface Dataset { key: string; name: string; xName: string; yName: string; labels: [string, string]; why: string; train: Example[]; test: Example[] }

/** Made-up practice data. */
export const DATASETS: Dataset[] = [
  {
    key: 'fruit', name: 'Mango or pawpaw?', xName: 'Weight (hundreds of grams)', yName: 'Sweetness (0 to 10)', labels: ['mango', 'pawpaw'],
    why: 'Sorting machines in packing houses use measurements like these to separate ripe fruit from unripe fruit, so less food is wasted.',
    train: [
      { x: 3, y: 8, label: 'mango' }, { x: 3.5, y: 7, label: 'mango' }, { x: 4, y: 9, label: 'mango' }, { x: 2.5, y: 6.5, label: 'mango' }, { x: 4.5, y: 7.5, label: 'mango' },
      { x: 9, y: 4, label: 'pawpaw' }, { x: 10, y: 5, label: 'pawpaw' }, { x: 8, y: 3, label: 'pawpaw' }, { x: 11, y: 4.5, label: 'pawpaw' }, { x: 9.5, y: 2.5, label: 'pawpaw' },
    ],
    test: [{ x: 3.2, y: 7.5, label: 'mango' }, { x: 4.2, y: 8.2, label: 'mango' }, { x: 9.8, y: 3.5, label: 'pawpaw' }, { x: 8.5, y: 4.5, label: 'pawpaw' }],
  },
  {
    key: 'weather', name: 'Rain or sun?', xName: 'Humidity (%)', yName: 'Cloud cover (%)', labels: ['rain', 'sun'],
    why: 'Weather apps learn from thousands of past days to warn farmers when rain is likely, so they know when to plant and harvest.',
    train: [
      { x: 85, y: 90, label: 'rain' }, { x: 90, y: 80, label: 'rain' }, { x: 80, y: 95, label: 'rain' }, { x: 88, y: 70, label: 'rain' }, { x: 78, y: 85, label: 'rain' },
      { x: 40, y: 20, label: 'sun' }, { x: 50, y: 10, label: 'sun' }, { x: 35, y: 30, label: 'sun' }, { x: 55, y: 25, label: 'sun' }, { x: 45, y: 40, label: 'sun' },
    ],
    test: [{ x: 82, y: 88, label: 'rain' }, { x: 75, y: 80, label: 'rain' }, { x: 42, y: 22, label: 'sun' }, { x: 60, y: 35, label: 'sun' }],
  },
];
