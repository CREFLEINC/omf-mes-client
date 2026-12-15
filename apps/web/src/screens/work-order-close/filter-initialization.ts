import { messages } from '@omf-mes/i18n';

import type { WorkOrderCloseFilterValues } from './filter-bar';
import {
  CONSUMPTION_MISMATCH_STATUS_FILTER,
  NOT_FINALIZED_STATUS_FILTER,
} from './final-close-model';

export interface WorkOrderCloseStatusValueSnapshot {
  code: string;
  isActive: boolean;
}

export interface WorkOrderCloseStatusLookupSnapshot {
  data:
    | {
        items: readonly WorkOrderCloseStatusValueSnapshot[];
        truncated: boolean;
      }
    | undefined;
  isError: boolean;
  isPending: boolean;
}

export const DEFAULT_STATUS_FILTER =
  `IN_PROGRESS,SUSPENDED,${NOT_FINALIZED_STATUS_FILTER}` as const;

export const STATUS_CHECK_CODES: readonly string[] = [
  'IN_PROGRESS',
  'SUSPENDED',
  'CLOSED',
  'CANCELLED',
];

export type WorkOrderCloseSettlementView =
  '' | typeof NOT_FINALIZED_STATUS_FILTER | typeof CONSUMPTION_MISMATCH_STATUS_FILTER;

const isSettlementToken = (
  token: string,
): token is typeof NOT_FINALIZED_STATUS_FILTER | typeof CONSUMPTION_MISMATCH_STATUS_FILTER =>
  token === NOT_FINALIZED_STATUS_FILTER || token === CONSUMPTION_MISMATCH_STATUS_FILTER;

export const splitStatusFilter = (
  statusCode: string,
): { codes: string[]; settlement: WorkOrderCloseSettlementView } => {
  const tokens = statusCode
    .split(',')
    .map((code) => code.trim())
    .filter((code) => code !== '');
  const settlement = tokens.find(isSettlementToken) ?? '';
  return {
    codes: tokens.map((token) => (isSettlementToken(token) ? 'CLOSED' : token)),
    settlement,
  };
};

export const canPickSettlement = (codes: readonly string[]): boolean => codes.includes('CLOSED');

export const canPickConsumptionMismatch = (codes: readonly string[]): boolean =>
  codes.length === 1 && codes[0] === 'CLOSED';

export const joinStatusFilter = (
  codes: readonly string[],
  settlement: WorkOrderCloseSettlementView,
): string => {
  const kept =
    settlement === CONSUMPTION_MISMATCH_STATUS_FILTER && !canPickConsumptionMismatch(codes)
      ? ''
      : settlement;
  return codes.map((code) => (code === 'CLOSED' && kept !== '' ? kept : code)).join(',');
};

export const isMixedStatusView = (statusCode: string): boolean => {
  const { codes } = splitStatusFilter(statusCode);
  return codes.includes('CLOSED') && codes.length > 1;
};

export const canFilterByJudgment = (statusCode: string): boolean =>
  !statusCode
    .split(',')
    .some(
      (code) =>
        code === 'CLOSED' ||
        code === 'CANCELLED' ||
        code === NOT_FINALIZED_STATUS_FILTER ||
        code === CONSUMPTION_MISMATCH_STATUS_FILTER,
    );

type WorkOrderCloseInitialFilters<StatusCode extends '' | typeof DEFAULT_STATUS_FILTER> = Omit<
  WorkOrderCloseFilterValues,
  'statusCode'
> & { statusCode: StatusCode };

interface WorkOrderCloseFilterInitializationBase {
  canLoadCandidates: boolean;
  statusUnavailableReason: string | null;
}

export type WorkOrderCloseFilterInitialization =
  | (WorkOrderCloseFilterInitializationBase & {
      kind: 'CHECKING';
      initialFilters: WorkOrderCloseInitialFilters<''>;
      canLoadCandidates: false;
      statusUnavailableReason: string;
    })
  | (WorkOrderCloseFilterInitializationBase & {
      kind: 'UNAVAILABLE';
      initialFilters: WorkOrderCloseInitialFilters<''>;
      canLoadCandidates: false;
      statusUnavailableReason: string;
    })
  | (WorkOrderCloseFilterInitializationBase & {
      kind: 'READY';
      initialFilters: WorkOrderCloseInitialFilters<typeof DEFAULT_STATUS_FILTER>;
      canLoadCandidates: true;
      statusUnavailableReason: null;
    });

const emptyInitialFilters = (): WorkOrderCloseInitialFilters<''> => ({
  productionOrderId: '',
  itemQ: '',
  plannedStartFrom: '',
  plannedStartTo: '',
  statusCode: '',
  judgmentCode: '',
});

const unavailable = (statusUnavailableReason: string): WorkOrderCloseFilterInitialization => ({
  kind: 'UNAVAILABLE',
  initialFilters: emptyInitialFilters(),
  canLoadCandidates: false,
  statusUnavailableReason,
});

export const toWorkOrderCloseFilterInitialization = (
  snapshot: WorkOrderCloseStatusLookupSnapshot,
): WorkOrderCloseFilterInitialization => {
  const t = messages.workOrderClose.filter;

  if (snapshot.isError) return unavailable(t.statusLookupFailed);

  if (snapshot.isPending) {
    return {
      kind: 'CHECKING',
      initialFilters: emptyInitialFilters(),
      canLoadCandidates: false,
      statusUnavailableReason: t.statusLookupLoading,
    };
  }

  if (snapshot.data === undefined) return unavailable(t.statusLookupEmpty);
  if (snapshot.data.truncated) return unavailable(t.statusLookupTruncated);

  const activeValues = snapshot.data.items.filter((value) => value.isActive);
  if (activeValues.length === 0) return unavailable(t.statusLookupEmpty);
  if (!activeValues.some((value) => value.code === 'IN_PROGRESS')) {
    return unavailable(t.inProgressStatusMissing);
  }

  return {
    kind: 'READY',
    initialFilters: { ...emptyInitialFilters(), statusCode: DEFAULT_STATUS_FILTER },
    canLoadCandidates: true,
    statusUnavailableReason: null,
  };
};
