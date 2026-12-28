import { AlertBanner, Button, type Column, EmptyState, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { Link } from 'react-router';

import { CutHint } from '../../patterns/cut-hint';
import { DetailHead } from '../../patterns/detail-head';
import { itemNameColumn, itemSpecColumn } from '../../patterns/item-spec';
import { ListTable } from '../../patterns/list-table';
import { formatPlantShortDateTime } from '../../patterns/plant-time';
import type { DistributionRow } from './distribution-rows';
import type { InspectionInsightFilters } from './filters';
import { useDefectRecords, type DefectRecord } from './queries';
import {
  DEFECT_RECORD_FETCH_SIZE,
  type DefectRecordScope,
  type DistributionGroup,
} from './request-queries';
import { useUomCodeOf } from './uoms';

const t = messages.inspectionResultInsights.analysis;
const groupNames = messages.inspectionResultInsights.tabs.groups;
const EMPTY = '—';
const number = (value: number): string => new Intl.NumberFormat('ko-KR').format(value);
const SOURCES = new Map<string, string>(Object.entries(t.sources));
const oneLine = (text: string) => (
  <CutHint className="cut-hint-text" text={text}>
    {text}
  </CutHint>
);

interface DefectRecordsDetailProps {
  row: DistributionRow;
  filters: InspectionInsightFilters;
  period: { from: string; to: string };
  group: DistributionGroup;
  enabled: boolean;
}

export const DefectRecordsDetail = ({
  row,
  filters,
  period,
  group,
  enabled,
}: DefectRecordsDetailProps) => {
  const scope: DefectRecordScope = { defectCodeId: row.defectCodeId };
  if (group !== 'defectCode' && row.processId !== undefined)
    scope[group === 'occurrenceProcess' ? 'occurrenceProcessId' : 'detectionProcessId'] =
      row.processId;
  const records = useDefectRecords(filters, scope, enabled);
  const items = records.data?.items ?? [];
  const uomCodeOf = useUomCodeOf(items.length > 0);

  const columns: Column<DefectRecord>[] = [
    {
      key: 'detectedAt',
      header: t.records.columns.detectedAt,
      align: 'center',
      width: '150px',
      render: (record) => formatPlantShortDateTime(record.detectedAt) ?? EMPTY,
    },
    {
      key: 'sourceCode',
      header: t.records.columns.source,
      align: 'center',
      width: '70px',
      render: (record) =>
        record.sourceCode === undefined
          ? EMPTY
          : (SOURCES.get(record.sourceCode) ?? record.sourceCode),
    },
    {
      key: 'itemCode',
      header: t.records.columns.itemCode,
      width: '130px',
      render: (record) => oneLine(record.itemCode ?? EMPTY),
    },
    itemNameColumn((record) => ({ itemCode: record.itemCode })),
    itemSpecColumn((record) => ({ itemCode: record.itemCode })),
    {
      key: 'lotNo',
      header: t.records.columns.lotNo,
      width: '170px',
      align: 'center',
      render: (record) => oneLine(record.lotNo ?? EMPTY),
    },
    {
      key: 'defectQty',
      header: t.records.columns.qty,
      align: 'center',
      width: '90px',
      render: (record) => {
        const unit = uomCodeOf(record.uomId);
        return unit === null ? number(record.defectQty) : `${number(record.defectQty)} ${unit}`;
      },
    },
    {
      key: 'occurrenceProcessId',
      header: t.records.columns.occurrenceProcess,
      width: '120px',
      align: 'center',
      render: (record) => oneLine(record.occurrenceProcessName ?? EMPTY),
    },
    {
      key: 'inspectionResultId',
      header: t.records.columns.result,
      align: 'center',
      width: '90px',
      render: (record) =>
        record.inspectionResultId === undefined ? (
          EMPTY
        ) : (
          <Link
            className="link-cell"
            aria-label={t.records.openResultOf(
              formatPlantShortDateTime(record.detectedAt) ?? String(record.inspectionResultId),
            )}
            to={{
              pathname: '/quality/inspection-results',
              search: new URLSearchParams({
                from: period.from,
                to: period.to,
                selected: String(record.inspectionResultId),
              }).toString(),
            }}
          >
            {t.records.openResult}
          </Link>
        ),
    },
  ];

  return (
    <>
      <div className="po-board-list-head inspection-results-pane-head">
        <h2 className="pane-title">{row.name === '' ? row.group : row.name}</h2>
      </div>
      <DetailHead
        label={t.head.label}
        cells={[
          {
            key: 'group',
            label: group === 'defectCode' ? t.columns.category : groupNames[group],
            value: row.group === '' ? EMPTY : row.group,
          },
          {
            key: 'period',
            label: t.head.period,
            value: filters.from === filters.to ? filters.from : `${filters.from} ~ ${filters.to}`,
          },
          { key: 'share', label: t.head.share, value: `${row.share.toFixed(1)}%` },
          { key: 'recordCount', label: t.head.recordCount, value: number(row.recordCount) },
          { key: 'defectQty', label: t.head.defectQty, value: number(row.defectQty) },
        ]}
      />
      {records.isPending && (
        <div role="status" aria-label={t.records.loading}>
          <SkeletonText lines={3} />
        </div>
      )}
      {records.isError && (
        <AlertBanner
          variant="error"
          title={t.records.failed}
          action={
            <Button size="sm" variant="outlined" onClick={() => void records.refetch()}>
              {t.records.retry}
            </Button>
          }
        />
      )}
      {!records.isError && records.data !== undefined && (
        <>
          <ListTable
            label={t.records.caption}
            storageKey="omf-mes:inspection-results:columns:defect-records"
            scrollX={false}
            columns={columns}
            rows={[...items]}
            getRowId={(record) => String(record.defectRecordId)}
            empty={<EmptyState size="sm" title={t.records.empty} />}
          />
          {records.data.page.total > items.length && (
            <p className="defect-distribution-total">
              {t.records.truncated(
                Math.min(items.length, DEFECT_RECORD_FETCH_SIZE),
                records.data.page.total,
              )}
            </p>
          )}
        </>
      )}
    </>
  );
};
