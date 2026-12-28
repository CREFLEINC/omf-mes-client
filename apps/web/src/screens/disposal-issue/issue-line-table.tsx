import { Button, Chip, type Column, EmptyState, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { itemSpecColumn } from '../../patterns/item-spec';
import { splitCodeName } from '../../patterns/split-code-name';
import { isLinePosted } from './approval-progress';
import {
  describeReference,
  isLotHeld,
  toReference,
  type ItemNameLookup,
  type LotReferenceSource,
  type ReferenceSource,
} from './lookups';
import type { IssueLineView } from './types';

const t = messages.disposalIssue;

export const ISSUE_LINE_TABLE_MIN_WIDTH_PX = 1108;

export interface IssueLineColumnsInput {
  itemNames: ItemNameLookup;
  uomLookup: ReferenceSource;
  lotLookup: LotReferenceSource;
  locationLookup: ReferenceSource;
}

const itemCodeNameOf = (
  itemNames: ItemNameLookup,
  itemId: number,
): { code: string; name: string } =>
  splitCodeName(describeReference(itemNames.of(itemId)), messages.common.reference.empty);

export const buildIssueLineColumns = ({
  itemNames,
  uomLookup,
  lotLookup,
  locationLookup,
}: IssueLineColumnsInput): Column<IssueLineView>[] => [
  {
    key: 'item',
    header: t.issueLineTable.itemCode,
    width: '120px',
    render: (row) => itemCodeNameOf(itemNames, row.itemId).code,
  },
  {
    key: 'itemName',
    header: t.issueLineTable.itemName,
    render: (row) => itemCodeNameOf(itemNames, row.itemId).name,
  },
  itemSpecColumn((row) => ({ itemId: row.itemId })),
  {
    key: 'lot',
    header: t.issueLineTable.lot,
    width: '168px',
    align: 'center',
    render: (row) => (
      <span className="disposal-issue-lot">
        {describeReference(toReference(lotLookup, row.lotId))}
        {isLotHeld(lotLookup, row.lotId) && (
          <Chip variant="status" size="sm">
            {t.values.lotHeld}
          </Chip>
        )}
      </span>
    ),
  },
  {
    key: 'location',
    header: t.issueLineTable.location,
    width: '136px',
    align: 'center',
    render: (row) => describeReference(toReference(locationLookup, row.sourceLocationId)),
  },
  {
    key: 'issueQty',
    align: 'center',
    header: t.issueLineTable.issueQty,
    width: '120px',
    render: (row) =>
      t.issueLineTable.issueQtyPair(
        row.issueQty,
        describeReference(toReference(uomLookup, row.uomId)),
      ),
  },
  {
    key: 'posted',
    header: t.issueLineTable.posted,
    width: '112px',
    align: 'center',
    render: (row) => (isLinePosted(row) ? t.values.posted : t.values.notPosted),
  },
];

export interface IssueLineTableProps extends IssueLineColumnsInput {
  rows: IssueLineView[];
  hasReferenceError: boolean;
  onRetryReferences: () => void;
}

export const IssueLineTable = ({
  rows,
  itemNames,
  uomLookup,
  lotLookup,
  locationLookup,
  hasReferenceError,
  onRetryReferences,
}: IssueLineTableProps) => {
  const columns = buildIssueLineColumns({ itemNames, uomLookup, lotLookup, locationLookup });

  return (
    <>
      <div className="wide-table disposal-issue-line-table">
        <Table
          density="compact"
          columns={columns}
          rows={rows}
          getRowId={(row) => String(row.goodsIssueLineId)}
          empty={
            <EmptyState
              size="sm"
              live
              title={t.empty.noIssueLinesTitle}
              description={t.empty.noIssueLinesDescription}
            />
          }
        />
      </div>

      {hasReferenceError && (
        <div className="field-cell">
          <span className="field-note">{t.reasons.lineReferencesFailed}</span>
          <Button variant="outlined" size="sm" onClick={onRetryReferences}>
            {messages.common.retry}
          </Button>
        </div>
      )}
    </>
  );
};
