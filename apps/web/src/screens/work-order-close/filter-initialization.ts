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

/**
 * 처음 조회하는 상태 — 마감할 수 있는 작업지시가 실제로 머무는 진행·중단. W/O 를 완료로 옮기는
 * 동작이 없어 완료만 보면 늘 비고, 서버는 쉼표로 여러 상태를 받는다.
 */
export const DEFAULT_STATUS_FILTER = 'IN_PROGRESS,SUSPENDED';

/**
 * 「마감 상태」 체크 박스(사용자 결정 2026-12-10) — 마감할 수 있는 진행 · 중단과 끝난 마감 · 취소 넷만 둔다. 편성 · 확정 ·
 * 배포 · 완료는 마감할 수 없는 상태라 뺐다. 이름과 차례는 상태 코드 목록(WORK_ORDER_STATUS)을 따른다.
 */
export const STATUS_CHECK_CODES: readonly string[] = [
  'IN_PROGRESS',
  'SUSPENDED',
  'CLOSED',
  'CANCELLED',
];

/** 자재 정산 보기(「조건 더보기」) — '' 은 거르지 않는다. 마감만 체크했을 때만 고를 수 있다. */
export type WorkOrderCloseSettlementView =
  '' | typeof NOT_FINALIZED_STATUS_FILTER | typeof CONSUMPTION_MISMATCH_STATUS_FILTER;

/**
 * 조회 조건의 상태 값 → 체크한 상태 코드 · 자재 정산 보기. 상태 값은 쉼표로 이은 상태 코드이고, 자재 정산 보기를 고르면
 * 합성 값(「자재 정산 전」 · 「정산 대기」) 하나다 — 그 둘은 마감 하나를 체크한 것으로 읽는다.
 */
export const splitStatusFilter = (
  statusCode: string,
): { codes: string[]; settlement: WorkOrderCloseSettlementView } =>
  statusCode === NOT_FINALIZED_STATUS_FILTER || statusCode === CONSUMPTION_MISMATCH_STATUS_FILTER
    ? { codes: ['CLOSED'], settlement: statusCode }
    : {
        codes: statusCode
          .split(',')
          .map((code) => code.trim())
          .filter((code) => code !== ''),
        settlement: '',
      };

/** 자재 정산 보기는 마감 하나만 체크했을 때 고른다 — 다른 상태가 섞이면 뜻이 겹친다. */
export const canPickSettlement = (codes: readonly string[]): boolean =>
  codes.length === 1 && codes[0] === 'CLOSED';

/** 체크한 상태 코드(화면 차례) · 자재 정산 보기 → 조회 조건의 상태 값. */
export const joinStatusFilter = (
  codes: readonly string[],
  settlement: WorkOrderCloseSettlementView,
): string => (canPickSettlement(codes) && settlement !== '' ? settlement : codes.join(','));

/** 마감과 다른 상태를 함께 체크한 보기 — 목록에 마감된 줄과 아닌 줄이 섞인다. */
export const isMixedStatusView = (statusCode: string): boolean => {
  const { codes } = splitStatusFilter(statusCode);
  return codes.includes('CLOSED') && codes.length > 1;
};

/** 서버가 판정으로 거르는 것은 끝나지 않은 작업지시뿐이다 — 마감·취소가 섞이면 400 이다. */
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
