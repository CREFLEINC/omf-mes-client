import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

export type BatchResult = components['schemas']['BatchResult'];
export type BatchFailure = components['schemas']['BatchFailure'];

const t = messages.toolMaster.import;

export const dataRowNumber = (index: number): number => index + 1;

export const failureReason = (failure: BatchFailure): string =>
  failure.errors
    .map((item) => item.message)
    .filter((message) => message.trim() !== '')
    .join(' ');

export const failureKey = (failure: BatchFailure): string => {
  const key = failure.key;

  return key === undefined || key.trim() === '' ? t.keyUnknown : key;
};

export const resultSummary = (result: BatchResult): string[] => {
  const lines = [result.succeeded === 0 ? t.noneSucceeded : t.succeeded(result.succeeded)];

  lines.push(result.failed.length === 0 ? t.allSucceeded : t.failed(result.failed.length));

  return lines;
};
