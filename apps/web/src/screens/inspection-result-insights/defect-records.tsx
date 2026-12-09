import { AlertBanner, Button, type Column, EmptyState, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { Link } from 'react-router';

import { DetailHead } from '../../patterns/detail-head';
import { type LookupSource } from '../../patterns/lookup-display';
import { ManagedTable } from '../../patterns/managed-table';
import { formatPlantShortDateTime } from '../../patterns/plant-time';
import type { DistributionRow } from './distribution-rows';
import type { InspectionInsightFilters } from './filters';
import { useItemNames } from './item-names';
import { useDefectRecords, useLotBriefs, type DefectRecord } from './queries';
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

interface DefectRecordsDetailProps {
  row: DistributionRow;
  /** 분포와 같은 조건 — 날을 골랐으면 그 하루. */
  filters: InspectionInsightFilters;
  /** 조회 줄의 기간(날을 골랐어도 전체 기간) — 검사 결과 탭으로 넘어갈 때 쓴다. */
  period: { from: string; to: string };
  group: DistributionGroup;
  process: LookupSource;
  enabled: boolean;
}

/** 공정 이름 → 번호. 공정으로 묶은 분포 줄은 공정 이름만 싣는다(서버) — 이름이 하나로 풀릴 때만 그 공정으로 좁힌다. */
const processIdOf = (process: LookupSource, name: string): number | undefined => {
  const found = process.entries.filter(
    (entry) => entry.label === name || entry.label.endsWith(` · ${name}`),
  );
  return found.length === 1 ? Number(found[0]?.value) : undefined;
};

const processNameOf = (process: LookupSource, id: number): string => {
  const label = process.entries.find((entry) => entry.value === String(id))?.label;
  if (label === undefined) return EMPTY;
  const at = label.indexOf(' · ');
  return at < 0 ? label : label.slice(at + 3);
};

/**
 * 고른 불량의 기록 — 「불량 분석」 탭의 오른쪽(사용자 2026-12-09 개선안 A). 어느 LOT · 검사에서 나온 불량인지 본다.
 * 머리 격자 표(대분류 · 기간 · 건수 · 수량 · 비중) 아래에 기록 표, 최근 것부터. [보기]는 검사 결과 탭에서 그 결과를 연다.
 *
 * ⚠ 기록 목록은 품목 조건을 받지 않는다(계약) — 품목 조건이 있으면 LOT 의 품목으로 화면이 거른다.
 */
export const DefectRecordsDetail = ({
  row,
  filters,
  period,
  group,
  process,
  enabled,
}: DefectRecordsDetailProps) => {
  const scope: DefectRecordScope = { defectCodeId: row.defectCodeId };
  if (group !== 'defectCode') {
    const processId = processIdOf(process, row.group);
    if (processId !== undefined)
      scope[group === 'occurrenceProcess' ? 'occurrenceProcessId' : 'detectionProcessId'] =
        processId;
  }
  const records = useDefectRecords(filters, scope, enabled);
  const items = records.data?.items ?? [];
  const { lots, settled } = useLotBriefs(items.map((record) => record.lotId));
  const itemNames = useItemNames([...lots.values()].map((lot) => lot.itemId));
  const uomCodeOf = useUomCodeOf(items.length > 0);
  const itemFilter = filters.itemId === '' ? null : Number(filters.itemId);
  const shown =
    itemFilter === null
      ? items
      : items.filter(
          (record) => record.lotId !== undefined && lots.get(record.lotId)?.itemId === itemFilter,
        );
  const waitingLots = itemFilter !== null && !settled;
  const lotOf = (record: DefectRecord) =>
    record.lotId === undefined ? undefined : lots.get(record.lotId);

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
      align: 'start',
      width: '130px',
      render: (record) => {
        const lot = lotOf(record);
        return lot === undefined ? EMPTY : (itemNames.get(lot.itemId)?.code ?? EMPTY);
      },
    },
    {
      key: 'lotNo',
      header: t.records.columns.lotNo,
      align: 'start',
      width: '170px',
      render: (record) => lotOf(record)?.lotNo ?? EMPTY,
    },
    {
      key: 'defectQty',
      header: t.records.columns.qty,
      align: 'end',
      width: '90px',
      render: (record) => {
        const unit = uomCodeOf(record.uomId);
        return unit === null ? number(record.defectQty) : `${number(record.defectQty)} ${unit}`;
      },
    },
    {
      key: 'occurrenceProcessId',
      header: t.records.columns.occurrenceProcess,
      align: 'start',
      width: '120px',
      render: (record) => processNameOf(process, record.occurrenceProcessId),
    },
    {
      key: 'inspectionResultId',
      header: t.records.columns.result,
      align: 'center',
      width: '90px',
      /* 검사 결과에 붙지 않은 기록(현장 불량 등)은 넘어갈 곳이 없다. */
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
      {(records.isPending || waitingLots) && (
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
      {!records.isError && records.data !== undefined && !waitingLots && (
        <>
          <ManagedTable
            storageKey="omf-mes:inspection-results:columns:defect-records"
            className="inspection-results-table"
            caption={t.records.caption}
            columns={columns}
            rows={[...shown]}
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
