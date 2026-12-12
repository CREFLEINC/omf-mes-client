import { messages } from '@omf-mes/i18n';

import type { BatchResult } from './types';

const t = messages.integrationSync;

export interface RequestedMessage {
  id: number;
  label: string;
}

export interface BatchFailureView {
  label: string;
  reasons: string[];
}

export interface BatchResultView {
  summary: string | null;
  failed: BatchFailureView[];
  isAllSucceeded: boolean;
}

const toFailureView = (
  failure: BatchResult['failed'][number],
  requested: readonly RequestedMessage[],
): BatchFailureView => {
  const target = requested[failure.index];

  const reasons = failure.errors.map((item) => item.message).filter((message) => message !== '');

  return {
    label: target === undefined ? t.batch.unknownItem : target.label,
    reasons: reasons.length > 0 ? reasons : [t.batch.noReason],
  };
};

export const toBatchResultView = (
  result: BatchResult,
  requested: readonly RequestedMessage[],
): BatchResultView => {
  const failed = result.failed.map((failure) => toFailureView(failure, requested));

  const summary = (): string | null => {
    if (result.succeeded === 0) return null;

    return failed.length === 0
      ? t.batch.allSucceeded(result.succeeded)
      : t.batch.partial(result.succeeded, failed.length);
  };

  return { summary: summary(), failed, isAllSucceeded: failed.length === 0 };
};
