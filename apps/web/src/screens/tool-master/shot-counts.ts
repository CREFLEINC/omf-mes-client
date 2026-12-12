import type { Mold } from './types';

export type ShotFigure =
  { kind: 'value'; value: number } | { kind: 'guaranteedMissing' } | { kind: 'notCalculable' };

export type ShotTarget = Pick<
  Mold,
  'guaranteedShotCount' | 'availableShotCount' | 'shotUsageRatio'
>;

const arrived = (value: number | null | undefined): value is number =>
  value !== null && value !== undefined;

const figureOf = (tool: ShotTarget, value: number | null | undefined): ShotFigure => {
  if (arrived(value)) return { kind: 'value', value };

  return arrived(tool.guaranteedShotCount)
    ? { kind: 'notCalculable' }
    : { kind: 'guaranteedMissing' };
};

export const availableShots = (tool: ShotTarget): ShotFigure =>
  figureOf(tool, tool.availableShotCount);

export const shotUsage = (tool: ShotTarget): ShotFigure => figureOf(tool, tool.shotUsageRatio);

export const FULL_USAGE_PERCENT = 100;

export const isOverUsed = (figure: ShotFigure): boolean =>
  figure.kind === 'value' && figure.value >= FULL_USAGE_PERCENT;
