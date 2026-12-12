import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

import type { LabelMedia, MediaKind } from './label-media';

export interface LabelSize {
  widthMm: number;
  heightMm: number;
}

export interface LabelSettings {
  size: LabelSize | null;
  kind: MediaKind;
  gapMm: number;
  offsetMm: number;
  speed: number;
  density: number;
  linerWidthMm: number | null;
}

export type LabelSizeSource = 'saved' | 'env' | 'driver' | 'label' | 'default';

export const LABEL_SETTING_LIMITS = {
  widthMm: { min: 10, max: 120 },
  heightMm: { min: 5, max: 300 },
  gapMm: { min: 0, max: 20 },
  offsetMm: { min: 0, max: 20 },
  speed: { min: 1, max: 6 },
  density: { min: 0, max: 15 },
  linerWidthMm: { min: 10, max: 120 },
} as const;

type LimitKey = keyof typeof LABEL_SETTING_LIMITS;

const inRange = (key: LimitKey, value: unknown): value is number =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  value >= LABEL_SETTING_LIMITS[key].min &&
  value <= LABEL_SETTING_LIMITS[key].max;

const isKind = (value: unknown): value is MediaKind =>
  value === 'gap' || value === 'bline' || value === 'continuous';

export const parseLabelSettings = (value: unknown): LabelSettings | null => {
  if (typeof value !== 'object' || value === null) return null;

  const raw = value as Record<string, unknown>;
  const size = raw.size;
  let parsedSize: LabelSize | null = null;

  if (size !== null) {
    if (typeof size !== 'object' || size === undefined) return null;
    const { widthMm, heightMm } = size as Record<string, unknown>;
    if (!inRange('widthMm', widthMm) || !inRange('heightMm', heightMm)) return null;
    parsedSize = { widthMm, heightMm };
  }

  if (
    !isKind(raw.kind) ||
    !inRange('gapMm', raw.gapMm) ||
    !inRange('offsetMm', raw.offsetMm) ||
    !inRange('speed', raw.speed) ||
    !inRange('density', raw.density)
  ) {
    return null;
  }

  const linerWidthMm = parseLinerWidth(raw, parsedSize);
  if (linerWidthMm === undefined) return null;

  return {
    size: parsedSize,
    kind: raw.kind,
    gapMm: raw.gapMm,
    offsetMm: raw.offsetMm,
    speed: raw.speed,
    density: raw.density,
    linerWidthMm,
  };
};

const parseLinerWidth = (
  raw: Record<string, unknown>,
  size: LabelSize | null,
): number | null | undefined => {
  if (size === null) return null;

  const legacyShift = raw.shiftXMm;
  const liner =
    raw.linerWidthMm === undefined
      ? typeof legacyShift === 'number' && Number.isFinite(legacyShift) && legacyShift > 0
        ? Math.round((size.widthMm + legacyShift) * 10) / 10
        : null
      : raw.linerWidthMm;

  if (liner === null) return null;

  return inRange('linerWidthMm', liner) && liner >= size.widthMm ? liner : undefined;
};

export const readLabelSettings = (path: string): LabelSettings | null => {
  if (!existsSync(path)) return null;

  try {
    return parseLabelSettings(JSON.parse(readFileSync(path, 'utf8')));
  } catch {
    return null;
  }
};

export const writeLabelSettings = (path: string, settings: LabelSettings | null): void => {
  mkdirSync(dirname(path), { recursive: true });
  const temp = `${path}.tmp`;
  writeFileSync(temp, JSON.stringify(settings), 'utf8');
  renameSync(temp, path);
};

export const resolveLabelMedia = ({
  saved,
  envMedia,
  envPinned,
  driver,
  declared,
}: {
  saved: LabelSettings | null;
  envMedia: LabelMedia;
  envPinned: boolean;
  driver: LabelSize | null;
  declared: LabelSize | null;
}): { media: LabelMedia; sizeSource: LabelSizeSource } => {
  const base: LabelMedia =
    saved === null
      ? envMedia
      : {
          ...envMedia,
          kind: saved.kind,
          gapMm: saved.gapMm,
          offsetMm: saved.offsetMm,
          speed: saved.speed,
          density: saved.density,
        };

  if (saved !== null && saved.size !== null) {
    return {
      media: { ...base, ...saved.size, linerWidthMm: saved.linerWidthMm },
      sizeSource: 'saved',
    };
  }
  if (envPinned) return { media: base, sizeSource: 'env' };
  if (driver !== null) return { media: { ...base, ...driver }, sizeSource: 'driver' };
  if (declared !== null) return { media: { ...base, ...declared }, sizeSource: 'label' };

  return { media: base, sizeSource: 'default' };
};

export const needsDriverSize = (saved: LabelSettings | null, envPinned: boolean): boolean =>
  (saved === null || saved.size === null) && !envPinned;
