import { Button, type Column, EmptyState, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { itemNameColumn, itemSpecColumn } from '../../patterns/item-spec';
import { splitCodeName } from '../../patterns/split-code-name';
import {
  describeReference,
  toReference,
  useItemNames,
  useLocationOptions,
  useUomOptions,
} from './lookups';
import { REGISTERED_STATUS_CODE } from './queries';
import { CancelReturnDialog, ConfirmReturnDialog } from './return-issue-dialogs';
import { formatDateTime, type ReturnIssueLineView, type ReturnIssueView } from './types';

const t = messages.supplierReturn.history;

const POSTED_STATUS_CODE = 'POSTED';

const toFacts = (
  issue: ReturnIssueView,
  names: { status: string; warehouse: string; reason: string },
): DetailHeadCell[] =>
  [
    { key: 'goodsIssueNo', label: t.facts.goodsIssueNo, value: issue.goodsIssueNo },
    { key: 'status', label: t.facts.status, value: names.status },
    { key: 'supplier', label: t.facts.supplier, value: issue.supplierName ?? '' },
    { key: 'warehouse', label: t.facts.warehouse, value: names.warehouse },
    { key: 'reason', label: t.facts.reason, value: names.reason },
    { key: 'issuedAt', label: t.facts.issuedAt, value: formatDateTime(issue.issuedAt) },
    {
      key: 'postedAt',
      label: t.facts.postedAt,
      value: issue.postedAt === null ? '' : formatDateTime(issue.postedAt),
    },
    { key: 'postedBy', label: t.facts.postedBy, value: issue.postedByName ?? '' },
    { key: 'remarks', label: t.facts.remarks, value: issue.remarks },
  ].filter((fact) => fact.value !== '');

export interface ReturnIssueDetailProps {
  issue: ReturnIssueView;
  lines: ReturnIssueLineView[];
  statusName: string;
  warehouseName: string;
  reasonName: string;
  onRejected: () => void;
}

export const ReturnIssueDetail = ({
  issue,
  lines,
  statusName,
  warehouseName,
  reasonName,
  onRejected,
}: ReturnIssueDetailProps) => {
  const [dialog, setDialog] = useState<'confirm' | 'cancel' | null>(null);
  const items = useItemNames(
    lines.map((line) => line.itemId),
    true,
  );
  const uoms = useUomOptions(true);
  const locations = useLocationOptions(issue.sourceWarehouseId);
  const isRegistered = issue.statusCode === REGISTERED_STATUS_CODE;
  const itemRef = (row: ReturnIssueLineView) => ({ itemId: row.itemId });

  const columns: Column<ReturnIssueLineView>[] = [
    { key: 'lotNo', header: messages.supplierReturn.lineTable.lot, align: 'center' },
    {
      key: 'issueQty',
      header: t.lines.qty,
      align: 'center',
      width: '104px',
      render: (row) =>
        messages.supplierReturn.lineTable.returnQtyPair(
          row.issueQty,
          describeReference(toReference(uoms, row.uomId)),
        ),
    },
    {
      key: 'location',
      header: messages.supplierReturn.lineTable.location,
      width: '136px',
      align: 'center',
      render: (row) => describeReference(toReference(locations, row.sourceLocationId)),
    },
    {
      key: 'item',
      header: t.table.itemCode,
      width: '120px',
      render: (row) =>
        splitCodeName(describeReference(items.of(row.itemId)), messages.common.reference.empty)
          .code,
    },
    itemNameColumn(itemRef),
    itemSpecColumn(itemRef),
  ];

  const closeDialog = (): void => {
    setDialog(null);
  };

  return (
    <>
      <DetailHead
        label={t.facts.label}
        cells={toFacts(issue, {
          status: statusName,
          warehouse: warehouseName,
          reason: reasonName,
        })}
      />

      <section className="wide-table" aria-label={t.lines.label}>
        <Table
          density="compact"
          columns={columns}
          rows={lines}
          getRowId={(row) => String(row.goodsIssueLineId)}
          empty={<EmptyState size="sm" live title={t.empty.noLinesTitle} />}
        />
      </section>

      {isRegistered && (
        <>
          <p className="field-note">{t.notes.registered}</p>
          <div className="form-actions">
            {issue.versionNo !== null && (
              <Button
                variant="outlined"
                onClick={() => {
                  setDialog('cancel');
                }}
              >
                {t.actions.cancel}
              </Button>
            )}
            <Button
              onClick={() => {
                setDialog('confirm');
              }}
            >
              {t.actions.confirm}
            </Button>
          </div>
        </>
      )}

      {issue.statusCode === POSTED_STATUS_CODE && (
        <p className="field-note">{t.notes.posted(messages.documentProgress.title)}</p>
      )}

      {dialog === 'confirm' && (
        <ConfirmReturnDialog
          issue={issue}
          lotCount={new Set(lines.map((line) => line.lotId)).size}
          isRegistered={isRegistered}
          onRejected={onRejected}
          onClose={closeDialog}
        />
      )}
      {dialog === 'cancel' && issue.versionNo !== null && (
        <CancelReturnDialog
          issue={issue}
          versionNo={issue.versionNo}
          isRegistered={isRegistered}
          onRejected={onRejected}
          onClose={closeDialog}
        />
      )}
    </>
  );
};
