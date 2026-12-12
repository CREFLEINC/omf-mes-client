import type { components, paths } from '@omf-mes/api-client';

import { destinationLocationLabel } from '../../patterns/system-location';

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

export type MaterialIssueCompletion = components['schemas']['PickingCompletionRecord'];
export type MaterialIssueRequestLineLot = NonNullable<MaterialIssueRequestLine['lots']>[number];

export type MaterialIssueRequestListQuery = NonNullable<
  paths['/logistics/material-issue-requests']['get']['parameters']['query']
>;
export type MaterialIssueRequestUpdate = components['schemas']['MaterialIssueRequestUpdate'];
export type MaterialIssueRequestCancel = components['schemas']['MaterialIssueRequestCancel'];
export type MaterialIssueRequestHistoryItem =
  components['schemas']['MaterialIssueRequestHistoryItem'];
