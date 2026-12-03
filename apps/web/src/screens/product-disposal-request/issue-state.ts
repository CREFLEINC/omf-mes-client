import type { IssueRow } from './types';

/**
 * 폐기 전표 하나의 상태(omf-all-around#395 · 명세 5장). 「폐기」 탭과 [일괄 폐기] 팝업이 같은 기준을 쓴다.
 *
 * 출고 목록에는 결재 요청 번호만 있어, 결재 상태는 전표마다 결재 요청을 한 번 더 읽어 정한다. 결재 상태 값은 계약에서
 * 대기 · 승인 · 반려(PENDING · APPROVED · REJECTED) 셋이다. 못 읽었으면 단추를 세우지 않는다.
 */
export type IssueState =
  | 'posted'
  | 'notSubmitted'
  | 'loading'
  | 'failed'
  | 'waiting'
  | 'approved'
  | 'rejected'
  | 'other';

/** 출고가 끝난 전표 — 결재와 관계없이 다음 단추가 없다. */
export const ISSUE_STATUS_POSTED = 'POSTED';
/** 등록만 된 전표 — 결재가 돌거나 끝났지만 아직 출고 전이다. */
export const ISSUE_STATUS_REGISTERED = 'REGISTERED';

export type ApprovalStatusQuery =
  | { kind: 'pending' }
  | { kind: 'failed' }
  | { kind: 'loaded'; statusCode: string };

/**
 * 체크할 수 있는 전표 — 기타출고(승인 · 출고 전) 또는 폐기 요청(반려, 같은 판정으로 아직 다시 요청하지 않음)을 할 수 있는 것
 * (사용자 지시 · omf-all-around#395). `reRequested` 는 그 판정에 살아 있는 폐기 요청이 있는가 — 모르면 `null`(체크 안 함).
 */
export const isActionableIssue = (state: IssueState, reRequested: boolean | null): boolean =>
  state === 'approved' || (state === 'rejected' && reRequested === false);

export const issueStateOf = (row: IssueRow, approval: ApprovalStatusQuery | null): IssueState => {
  if (row.statusCode === ISSUE_STATUS_POSTED) return 'posted';
  /* 처분 판정에서 온 전표가 아니면 이 화면의 일이 아니다 — 질의가 이미 거르지만 마지막 겹으로 둔다. */
  if (row.sourceDocumentTypeCode !== 'DISPOSITION_DECISION') return 'other';
  if (row.statusCode !== ISSUE_STATUS_REGISTERED) return 'other';
  if (row.approvalRequestId === null) return 'notSubmitted';
  if (approval === null || approval.kind === 'pending') return 'loading';
  if (approval.kind === 'failed') return 'failed';

  switch (approval.statusCode) {
    case 'PENDING':
      return 'waiting';
    case 'APPROVED':
      return 'approved';
    case 'REJECTED':
      return 'rejected';
    default:
      return 'other';
  }
};
