import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import type { StatusWord } from '../../patterns/status-words';

const t = messages.toolPmOrder;

type Mold = components['schemas']['Mold'];

export interface PageMeta {
  page: number;
  size: number;
  total: number;
}

export interface LookupEntry {
  value: string;
  label: string;
  isActive: boolean;
}

export interface SelectOption {
  value: string;
  label: string;
}

export const MOLD_TARGET = 'MOLD';

export const PM_DUE_TRIGGER = 'PM_DUE';

export const SHOT_AXIS = 'SHOT';
export const DATE_AXIS = 'DATE';

export const FULL_RATIO = 100;

export interface MoldView {
  moldId: number;
  moldCode: string;
  moldName: string;
  currentShotCount: number;
  guaranteedShotCount: number | null;
  availableShotCount: number | null;
  shotUsageRatio: number | null;
  nextPmDate: string | null;
  pmDue: boolean;
  pmDueAxisCode: NonNullable<Mold['pmDueAxisCode']> | null;
}

export interface MoldListResult {
  items: MoldView[];
  page: PageMeta;
}

const nullable = <T>(value: T | null | undefined): T | null => value ?? null;

export const toMoldView = (source: Mold): MoldView => ({
  moldId: source.moldId,
  moldCode: source.moldCode,
  moldName: source.moldName,
  currentShotCount: source.currentShotCount,
  guaranteedShotCount: nullable(source.guaranteedShotCount),
  availableShotCount: nullable(source.availableShotCount),
  shotUsageRatio: nullable(source.shotUsageRatio),
  nextPmDate: nullable(source.nextPmDate),
  pmDue: source.pmDue ?? false,
  pmDueAxisCode: nullable(source.pmDueAxisCode),
});

const groupThousands = (digits: string): string => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

export const formatCount = (value: number): string => groupThousands(String(Math.round(value)));

export const formatRatio = (value: number): string => {
  const rounded = Math.round(value * 10) / 10;
  const whole = Math.trunc(rounded);
  const fraction = Math.round((rounded - whole) * 10);

  return fraction === 0
    ? groupThousands(String(whole))
    : `${groupThousands(String(whole))}.${String(fraction)}`;
};

export const dueAxisWord = (view: MoldView): string => {
  if (!view.pmDue) return 'Not Due' satisfies StatusWord;

  switch (view.pmDueAxisCode) {
    case SHOT_AXIS:
      return 'Shots' satisfies StatusWord;
    case DATE_AXIS:
      return 'Date' satisfies StatusWord;
    default:
      return t.table.notAvailable;
  }
};

export const toProgressValue = (ratio: number | null): number => {
  if (ratio === null) return 0;

  return Math.max(0, Math.min(FULL_RATIO, ratio));
};

export const isOverLimit = (ratio: number | null): boolean => ratio !== null && ratio > FULL_RATIO;
