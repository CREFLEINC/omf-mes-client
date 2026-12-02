import { messages } from '@omf-mes/i18n';

import type { SelectOption } from './types';

/**
 * 승인 유형은 고정 OpenAPI가 닫은 enum 에서 없어진 IQC 생략(omf-all-around#353)을 뺀 8개를 쓴다. 요청 상태는 운영 공통코드 조회
 * 대상이라 값 목록을 발명하지 않고 비워 둔다. 이 화면이 소유하며 다른 화면의 목록을 빌리지 않는다.
 */

/** OpenAPI가 고객 확장 불가 enum으로 닫은 승인 유형 값 목록. */
export const PLACEHOLDER_APPROVAL_TYPE_CODES = [
  'GOODS_ISSUE_DISPOSAL',
  'INVENTORY_ADJUSTMENT',
  'PURCHASE_ORDER',
  'INBOUND_RECEIPT_CANCEL',
  'GOODS_RECEIPT_CANCEL',
  'GOODS_ISSUE_CANCEL',
  'SHIPMENT_CANCEL',
  'PRODUCTION_RESULT_CORRECT',
  'STOCK_DIRECT_REGISTRATION',
] as const;

/** 요청 상태 값 목록 — 같은 사정이다. 계약이 「값 목록은 공통코드 소관」이라고 적었다. */
export const PLACEHOLDER_REQUEST_STATUS_CODES: readonly string[] = [];

/** 승인 유형 코드 → 사람이 읽는 이름. 목록에 없는 코드는 코드 그대로 보인다. */
export const approvalTypeLabelOf = (code: string): string =>
  messages.approvalInbox.approvalTypeNames[code] ?? code;

/** 요청 상태 이름(결재 대기 · 승인 · 반려) — 모르는 코드는 그대로(omf-all-around#353). */
export const requestStatusLabelOf = (code: string): string =>
  messages.approvalInbox.requestStatusNames[code] ?? code;

/** 요청 상태 라벨 색(#361) — 결재 대기 파랑 · 승인 초록 · 반려 빨강, 모르는 코드는 회색. */
export const requestStatusToneOf = (code: string): 'info' | 'success' | 'error' | 'idle' =>
  code === 'PENDING'
    ? 'info'
    : code === 'APPROVED'
      ? 'success'
      : code === 'REJECTED'
        ? 'error'
        : 'idle';

/**
 * 값 목록을 선택지로 옮긴다 — 요청 상태처럼 이름을 줄 곳이 아직 없는 값 목록에 쓴다.
 *
 * 코드값을 그대로 라벨로 쓴다. 승인 유형은 이 함수가 아니라 `toApprovalTypeOptions`를 쓴다.
 *
 * **차례를 바꾸지 않는다.** 값 목록이 어떤 차례로 오는지가 뜻일 수 있다(자주 쓰는 것부터 등).
 */
export const toCodeOptions = (values: readonly string[]): SelectOption[] =>
  values.map((code) => ({ value: code, label: code }));

/**
 * 승인 유형 값 목록을 선택지로 옮긴다.
 *
 * **라벨은 사람이 읽는 이름이다(#353, 사용자 지시).** 코드값만으로는 무슨 결재인지 읽히지 않아
 * 서버 알림 이름과 같은 이름을 붙인다(`approvalTypeLabelOf`). 값은 코드 그대로 보낸다. 차례는 바꾸지 않는다.
 */
export const toApprovalTypeOptions = (values: readonly string[]): SelectOption[] =>
  values.map((code) => ({ value: code, label: approvalTypeLabelOf(code) }));

/** 선택지가 왜 비어 있는지 밝히는 안내. **차면 거둔다** — 남으면 화면이 거짓말을 한다. */
export const codeNote = (options: readonly SelectOption[]): string | undefined =>
  options.length === 0 ? messages.pendingCode.note : undefined;

/** 선택칸 트리거에 보이는 자리표시 문구. */
export const codePlaceholder = (): string => messages.pendingCode.placeholder;
