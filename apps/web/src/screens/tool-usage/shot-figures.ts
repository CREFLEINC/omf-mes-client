
export type ShotFigure =
  { kind: 'value'; value: number } | { kind: 'guaranteedMissing' } | { kind: 'offline' };

export interface FigureInput {
  currentShotCount: number;
  guaranteedShotCount: number | null | undefined;
  increment: number | null;
  isOnline: boolean;
}

const usableGuaranteed = (value: number | null | undefined): value is number =>
  value !== null && value !== undefined && value > 0;

export const projectedTotal = (input: FigureInput): ShotFigure => {
  if (!input.isOnline) return { kind: 'offline' };

  return { kind: 'value', value: input.currentShotCount + (input.increment ?? 0) };
};

export const availableShots = (input: FigureInput): ShotFigure => {
  const projected = projectedTotal(input);

  if (projected.kind !== 'value') return projected;
  if (!usableGuaranteed(input.guaranteedShotCount)) return { kind: 'guaranteedMissing' };

  return { kind: 'value', value: input.guaranteedShotCount - projected.value };
};

export const usagePercent = (input: FigureInput): ShotFigure => {
  const projected = projectedTotal(input);

  if (projected.kind !== 'value') return projected;
  if (!usableGuaranteed(input.guaranteedShotCount)) return { kind: 'guaranteedMissing' };

  return { kind: 'value', value: (projected.value / input.guaranteedShotCount) * 100 };
};

export const isOverGuaranteed = (input: FigureInput): boolean => {
  const available = availableShots(input);

  return available.kind === 'value' && available.value < 0;
};

export const formatShots = (value: number): string => value.toLocaleString('ko-KR');
