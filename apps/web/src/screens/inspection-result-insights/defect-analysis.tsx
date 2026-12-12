import { AlertBanner, Button, type Column, EmptyState, Icon, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { ManagedTable } from '../../patterns/managed-table';
import { PaneListHead, type PaneCollapse } from '../../patterns/po-board';
import { ROW_PICK_CLASS, rowPickHandlers } from '../../patterns/row-pick';
import { Segmented } from '../../patterns/segmented';
import { InfoTip, LONG_TIP_MS } from './aggregation-basis';
import type { DistributionRow } from './distribution-rows';
import type { DefectDistribution } from './queries';
import type { DistributionGroup } from './request-queries';
import type { UseQueryResult } from '@tanstack/react-query';

const t = messages.inspectionResultInsights.tabs;
const a = messages.inspectionResultInsights.analysis;
const EMPTY = '—';
const GROUPS: readonly DistributionGroup[] = [
  'defectCode',
  'occurrenceProcess',
  'detectionProcess',
];
const number = (value: number): string => new Intl.NumberFormat('ko-KR').format(value);

interface DefectDistributionListProps {
  distribution: UseQueryResult<DefectDistribution>;
  rows: readonly DistributionRow[];
  iqcOnly: boolean;
  group: DistributionGroup;
  onGroupChange: (group: DistributionGroup) => void;
  pickedDay: string | null;
  onClearDay: () => void;
  pickedKey: string | null;
  onPick: (key: string | null) => void;
  collapse: PaneCollapse;
  scrollX: boolean;
}

export const DefectDistributionList = ({
  distribution,
  rows,
  iqcOnly,
  group,
  onGroupChange,
  pickedDay,
  onClearDay,
  pickedKey,
  onPick,
  collapse,
  scrollX,
}: DefectDistributionListProps) => {
  const top = rows[0]?.share ?? 0;
  const columns: Column<DistributionRow>[] = [
    {
      key: 'group',
      header: group === 'defectCode' ? a.columns.category : t.groups[group],
      align: 'start',
      width: '150px',
      render: (row) => (row.group === '' ? EMPTY : row.group),
    },
    {
      key: 'name',
      header: a.columns.defectCode,
      align: 'start',
      width: '200px',
      render: (row) => (
        <button
          type="button"
          className={ROW_PICK_CLASS}
          aria-pressed={row.key === pickedKey}
          onClick={() => onPick(row.key === pickedKey ? null : row.key)}
        >
          {row.name === '' ? (row.group === '' ? EMPTY : row.group) : row.name}
        </button>
      ),
    },
    {
      key: 'recordCount',
      header: a.columns.recordCount,
      align: 'end',
      width: '80px',
      render: (row) => number(row.recordCount),
    },
    {
      key: 'defectQty',
      header: a.columns.defectQty,
      align: 'end',
      width: '100px',
      render: (row) => number(row.defectQty),
    },
    {
      key: 'share',
      header: a.columns.share,
      align: 'end',
      width: '180px',
      render: (row) => (
        <span className="defect-share">
          <span className="defect-share-track" aria-hidden="true">
            <span style={{ width: `${String(top > 0 ? (row.share / top) * 100 : 0)}%` }} />
          </span>
          {`${row.share.toFixed(1)}%`}
        </span>
      ),
    },
  ];
  const totalCount = rows.reduce((sum, row) => sum + row.recordCount, 0);
  const totalQty = rows.reduce((sum, row) => sum + row.defectQty, 0);

  return (
    <section className="pane inspection-results-pane" aria-labelledby="defect-distribution-title">
      <PaneListHead
        title={t.distribution}
        titleId="defect-distribution-title"
        collapse={
          iqcOnly || distribution.data === undefined
            ? collapse
            : { ...collapse, count: rows.length }
        }
        className="inspection-results-pane-head defect-distribution-head"
      >
        <span className="defect-analysis-basis">{a.distributionBasis}</span>
        {!iqcOnly && group !== 'defectCode' && (
          <InfoTip
            label={a.processTotal.label}
            text={a.processTotal.text}
            durationMs={LONG_TIP_MS}
          />
        )}
        {pickedDay !== null && (
          <span className="defect-distribution-day">
            {pickedDay}
            <Button size="sm" variant="text" onClick={onClearDay}>
              {a.wholePeriod}
            </Button>
          </span>
        )}
        {!iqcOnly && (
          <Segmented
            label={a.groupLabel}
            options={GROUPS.map((value) => ({ value, label: t.groups[value] }))}
            value={group}
            onChange={onGroupChange}
          />
        )}
      </PaneListHead>
      {iqcOnly ? (
        <p className="iqc-inspection-action-note" data-tone="info" role="status">
          <Icon name="info" size={14} aria-hidden />
          {t.iqcDistributionUnavailable}
        </p>
      ) : (
        <>
          {distribution.isPending && <SkeletonText lines={3} />}
          {distribution.isError && (
            <AlertBanner
              variant="error"
              title={t.failed}
              action={
                <Button size="sm" variant="outlined" onClick={() => void distribution.refetch()}>
                  {t.retry}
                </Button>
              }
            />
          )}
          {!distribution.isError && distribution.data !== undefined && (
            <>
              <div className="row-pick-box" {...rowPickHandlers}>
                <ManagedTable
                  storageKey="omf-mes:inspection-results:columns:distribution:v2"
                  className="inspection-results-table"
                  caption={t.caption}
                  columns={columns}
                  rows={[...rows]}
                  getRowId={(row) => row.key}
                  scrollX={scrollX}
                  empty={<EmptyState size="sm" title={t.empty} />}
                />
              </div>
              {rows.length > 0 && (
                <p className="defect-distribution-total">
                  {a.total(number(totalCount), number(totalQty))}
                </p>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
};
