import type { components, paths } from '@omf-mes/api-client';

import { destinationLocationLabel } from '../../patterns/system-location';

/**
 * W-02-11 이 쓰는 계약 타입(생성 타입, 서버 main 7cf18d3e 전달본)과 화면용 모양.
 *
 * 생성 타입은 003 의 표시 칸(`displayStatus` · `versionNo` · 이름 칸 · 부족 합)을 선택으로 둔다 — 서버 스키마의
 * `required` 에 없어서다. 서버는 목록 · 상세 · PUT · cancel 응답에 늘 싣는다(계약 §1 「화면 이름 칸」). 화면은
 * 받는 자리에서 한 번 채워(`toRequestView`) 쓴다 — 쓰는 곳마다 빈 값을 다시 판정하지 않게.
 */
type MaterialIssueRequest = components['schemas']['MaterialIssueRequest'];
type MaterialIssueRequestLine = components['schemas']['MaterialIssueRequestLine'];
type MaterialIssueRequestDetailResponse =
  components['schemas']['MaterialIssueRequestDetailResponse'];

export type MaterialIssueDisplayStatus = NonNullable<MaterialIssueRequest['displayStatus']>;

export type MaterialIssueRequestView = MaterialIssueRequest &
  Required<
    Pick<
      MaterialIssueRequest,
      | 'displayStatus'
      | 'versionNo'
      | 'workOrderNo'
      | 'destinationLocationName'
      | 'lineCount'
      | 'shortageQtyTotal'
      | 'dynamicShortageQtyTotal'
    >
  > & {
    productionPlanNo: string | null;
    /** 입고지 글 — 「코드 · 별칭」, 서버가 둔 위치는 역할 이름(omf-all-around#268). */
    destinationLabel: string;
  };

export type MaterialIssueRequestLineView = MaterialIssueRequestLine &
  Required<Pick<MaterialIssueRequestLine, 'itemCode' | 'itemName' | 'uomCode'>>;

export interface MaterialIssueRequestDetailView {
  materialIssueRequest: MaterialIssueRequestView;
  lines: MaterialIssueRequestLineView[];
}

export const toRequestView = (raw: MaterialIssueRequest): MaterialIssueRequestView => ({
  ...raw,
  displayStatus: raw.displayStatus ?? 'WAITING',
  versionNo: raw.versionNo ?? 0,
  workOrderNo: raw.workOrderNo ?? String(raw.workOrderId),
  destinationLocationName: raw.destinationLocationName ?? String(raw.destinationLocationId),
  lineCount: raw.lineCount ?? 0,
  shortageQtyTotal: raw.shortageQtyTotal ?? 0,
  dynamicShortageQtyTotal: raw.dynamicShortageQtyTotal ?? 0,
  productionPlanNo: raw.productionPlanNo ?? null,
  destinationLabel: destinationLocationLabel(raw),
});

export const toLineView = (raw: MaterialIssueRequestLine): MaterialIssueRequestLineView => ({
  ...raw,
  itemCode: raw.itemCode ?? String(raw.itemId),
  itemName: raw.itemName ?? '',
  uomCode: raw.uomCode ?? '',
});

export const toDetailView = (
  raw: MaterialIssueRequestDetailResponse,
): MaterialIssueRequestDetailView => ({
  materialIssueRequest: toRequestView(raw.materialIssueRequest),
  lines: raw.lines.map(toLineView),
});

/** 피처 021 — LOT 통째 요청의 출고 완료 기록(피킹 지시와 같은 모양 · contracts/whole-lot-api.md §4). */
export type MaterialIssueCompletion = components['schemas']['PickingCompletionRecord'];
export type MaterialIssueRequestLineLot = NonNullable<MaterialIssueRequestLine['lots']>[number];

export type MaterialIssueRequestListQuery = NonNullable<
  paths['/logistics/material-issue-requests']['get']['parameters']['query']
>;
export type MaterialIssueRequestUpdate = components['schemas']['MaterialIssueRequestUpdate'];
export type MaterialIssueRequestCancel = components['schemas']['MaterialIssueRequestCancel'];
export type MaterialIssueRequestHistoryItem =
  components['schemas']['MaterialIssueRequestHistoryItem'];
