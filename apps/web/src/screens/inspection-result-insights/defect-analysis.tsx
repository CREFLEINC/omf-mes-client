import { AlertBanner, Button, type Column, EmptyState, Icon, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { ManagedTable } from '../../patterns/managed-table';
import { PaneListHead, type PaneCollapse } from '../../patterns/po-board';
import { ROW_PICK_CLASS, rowPickHandlers } from '../../patterns/row-pick';
import { Segmented } from '../../patterns/segmented';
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
  /** 수입검사만 고르면 서버가 분포를 따로 내지 못한다 — 표 대신 안내를 둔다. */
  iqcOnly: boolean;
  group: DistributionGroup;
  onGroupChange: (group: DistributionGroup) => void;
  /** 추이에서 고른 날 — 그 날의 분포만 보이는 중이다. */
  pickedDay: string | null;
  onClearDay: () => void;
  pickedKey: string | null;
  /** 줄을 고른다. 고른 줄을 다시 누르면 `null`. */
  onPick: (key: string | null) => void;
  collapse: PaneCollapse;
  /** 좌우 배치 — 열을 줄이지 않고 표 안에서 가로로 구른다. */
  scrollX: boolean;
}

/**
 * 「불량 분포」 목록 — 「불량 분석」 탭의 왼쪽(사용자 2026-12-09 개선안 A + C).
 * - 묶음 기준은 제목 줄의 붙임 단추(종전에는 이름표가 달린 선택 칸 한 줄이었다).
 * - 대분류 합계 줄 없이 상세 줄만 — 같은 수가 두 줄로 보이지 않는다(`toDistributionRows`). 비중 칸에 막대.
 * - 줄을 고르면 오른쪽에 그 불량의 기록이 보인다. 추이에서 날을 고르면 그 날의 분포만 보인다.
 */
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
      /* 줄 아무 곳이나 눌러 고른다 — 키보드는 이 단추로(Tab · Enter · 위아래). */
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
      /* 막대는 가장 큰 줄을 꽉 채운 길이로 — 순위가 길이로 읽힌다. 수는 소수 한 자리. */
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
  const duplicateWarning =
    group !== 'defectCode' ||
    distribution.data?.nodes.some((node) => node.duplicateRisk === true) === true;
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
          {/* 공정별 중복 계상 경고는 그대로다(사용자 2026-10-30). */}
          {duplicateWarning && distribution.data !== undefined && rows.length > 0 && (
            <div className="inspection-results-banner-stack">
              <AlertBanner variant="warning">{t.duplicateWarning}</AlertBanner>
            </div>
          )}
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
