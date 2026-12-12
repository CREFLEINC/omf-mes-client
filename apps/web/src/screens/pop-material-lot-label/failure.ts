import type { ApiError } from '@omf-mes/api-client';

import type { IssueRunResult } from './mutations';

export type IssueFailure =
  | 'issueForbidden'
  | 'printFailed'
  | 'reportFailedAfterPrint'
  | 'labelStateLocked'
  | 'labelOverflow'
  | 'other';

const PERMISSION_DENIED = 'PERMISSION_DENIED';

const isForbidden = (error: ApiError): boolean => {
  if (error.kind === 'http') return error.status === 403;
  if (error.kind === 'validation' || error.kind === 'stateLocked')
    return error.errors.some((item) => item.code === PERMISSION_DENIED);

  return false;
};

const LABEL_STATE_LOCKED_MESSAGE = '자재 LOT 라벨을 발행할 수 없는 상태입니다';

const isLabelStateLocked = (error: ApiError): boolean =>
  error.kind === 'stateLocked' &&
  error.errors.some((item) => item.message.startsWith(LABEL_STATE_LOCKED_MESSAGE));

export const toIssueFailure = (result: IssueRunResult): IssueFailure | null => {
  const { isPrinted, failedAt, error } = result;

  if (isPrinted || failedAt === null) return null;
  if (result.labelOverflow === true) return 'labelOverflow';
  if (failedAt === 'print') return 'printFailed';
  if (failedAt === 'report')
    return result.hasPrintedLabel ? 'reportFailedAfterPrint' : 'printFailed';
  if (error === null) return 'other';
  if (failedAt === 'issue' && isLabelStateLocked(error)) return 'labelStateLocked';
  if (isForbidden(error)) return 'issueForbidden';

  return 'other';
};
