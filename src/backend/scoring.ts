/**
 * Pure client-side mirror of the scoring in src/game/rules.ts.
 * DISPLAY / PREVIEW ONLY — the database is the authoritative scorer.
 */

export function clampScore(v: number): number {
  return Math.max(0, Math.min(100, Math.round(v)));
}

export function previewScores(input: {
  actionPoints: number;
  choiceDeltaSum: number;
  penalty: number;
  disposedTrash: number;
  completedWipes: number;
  completedTidies: number;
  completedReturns: number;
  completedSpots: number;
}): {
  responsibility: number;
  cleanliness: number;
  total: number;
  grade: 'S' | 'A' | 'B' | 'C' | 'D';
} {
  const actionRatio = Math.max(0, Math.min(1, input.actionPoints / 388));
  const responsibility = clampScore(30 + actionRatio * 40 + input.choiceDeltaSum);

  const trashGain = (Math.min(input.disposedTrash, 26) / 26) * 32;
  const wipeGain = (Math.min(input.completedWipes, 3) / 3) * 7;
  const tidyGain = (Math.min(input.completedTidies, 8) / 8) * 8;
  const returnGain = (Math.min(input.completedReturns, 4) / 4) * 8;
  const spotGain = (Math.min(input.completedSpots, 6) / 6) * 15;
  const cleanliness = clampScore(
    30 + trashGain + wipeGain + tidyGain + returnGain + spotGain - input.penalty,
  );

  const total = Math.round((responsibility + cleanliness) / 2);
  const grade: 'S' | 'A' | 'B' | 'C' | 'D' =
    total >= 90 ? 'S' : total >= 80 ? 'A' : total >= 65 ? 'B' : total >= 50 ? 'C' : 'D';

  return { responsibility, cleanliness, total, grade };
}
