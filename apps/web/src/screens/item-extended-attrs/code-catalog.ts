import { ensureOption } from './options';
import type { SelectOption } from './types';

export const FIFO_POLICY_CODES: readonly string[] = ['FIFO', 'FEFO'];

export const FREE_TEXT_CODES: readonly string[] = ['serialControlTypeCode', 'storageConditionCode'];

export const fifoPolicyOptions = (selected: string): SelectOption[] =>
  ensureOption(
    FIFO_POLICY_CODES.map((code) => ({ value: code, label: code })),
    selected,
  );
