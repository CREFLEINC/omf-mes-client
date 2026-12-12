import { AlertBanner, Button, Chip, type Column, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { lookupDisplayLabelWithInactive } from '../../patterns/lookup-display';
import { ManagedTable } from '../../patterns/managed-table';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { LotTimeline } from '../lot-status-history/lot-timeline';
import { useLotStatusOptions } from '../lot-status-history/options';
import {
  useLotRejections,
  useRequestRejection,
  useResultDefectReasons,
  type DefectReasonRow,
  type LotRejection,
} from './history-queries';
import { useNonconformanceStatusLookup } from './lookups';

const t = messages.inspectionResultInsights.detail;
const DISPOSITION_TYPES: Readonly<Record<string, string>> =
  messages.dispositionDecision.values.dispositionType;
const EMPTY = t.unknown;
const dateTime = (value: string): string => formatPlantDateTime(value) ?? value;
const number = (value: number): string => new Intl.NumberFormat('ko-KR').format(value);

const Retry = ({ label, onRetry }: { label: string; onRetry: () => void }) => (
  <Button aria-label={t.retryOf(label)} size="sm" variant="outlined" onClick={onRetry}>
    {t.retry}
  </Button>
);

export const DefectReasonSection = ({
  inspectionResultId,
  uomCode = null,
}: {
  inspectionResultId: number;
  uomCode?: string | null;
}) => {
  const reasons = useResultDefectReasons(inspectionResultId);
  const columns: Column<DefectReasonRow>[] = [
    {
      key: 'defectCode',
      header: t.defects.columns.defectCode,
      render: (row) =>
        row.defectName === null ? (
          row.defectCodeLabel
        ) : (
          <>
            {row.defectName}
            <span className="result-detail-sub">({row.defectCode})</span>
          </>
        ),
    },
    {
      key: 'qty',
      header: t.defects.columns.qty,
      align: 'end',
      render: (row) => (uomCode === null ? number(row.qty) : `${number(row.qty)} ${uomCode}`),
    },
    ...((reasons.data ?? []).some(
      (row) => row.description !== null && row.description !== undefined,
    )
      ? [
          {
            key: 'description',
            header: t.defects.columns.description,
            render: (row: DefectReasonRow) => row.description ?? EMPTY,
          },
        ]
      : []),
  ];

  return (
    <section aria-labelledby="result-defects-title" className="result-detail-section">
      <div className="result-detail-section-head">
        <h3 id="result-defects-title">{t.defects.title}</h3>
      </div>
      {reasons.isPending && (
        <div role="status" aria-label={t.defects.loading}>
          <SkeletonText lines={2} />
        </div>
      )}
      {reasons.isError && (
        <AlertBanner
          variant="error"
          title={t.defects.failed}
          action={<Retry label={t.defects.retryTarget} onRetry={() => void reasons.refetch()} />}
        />
      )}
      {reasons.data !== undefined && (
        <ManagedTable
          storageKey="omf-mes:inspection-results:columns:defects"
          className="result-detail-table"
          caption={t.defects.caption}
          columns={columns}
          rows={reasons.data}
          getRowId={(row) => String(row.defectRecordId)}
          empty={<span className="result-detail-empty">{t.defects.empty}</span>}
        />
      )}
    </section>
  );
};

const DecisionTable = ({
  rejection,
  uomCode,
}: {
  rejection: LotRejection;
  uomCode: string | null;
}) => {
  const columns: Column<LotRejection['decisions'][number]>[] = [
    {
      key: 'dispositionType',
      header: t.rejections.columns.dispositionType,
      align: 'center',
      render: (row) => DISPOSITION_TYPES[row.dispositionTypeCode] ?? row.dispositionTypeCode,
    },
    {
      key: 'qty',
      header: t.rejections.columns.qty,
      align: 'end',
      render: (row) =>
        uomCode === null ? number(row.decisionQty) : `${number(row.decisionQty)} ${uomCode}`,
    },
    {
      key: 'decidedAt',
      header: t.rejections.columns.decidedAt,
      align: 'center',
      render: (row) => dateTime(row.decidedAt),
    },
    { key: 'reason', header: t.rejections.columns.reason, render: (row) => row.reason },
  ];

  return (
    <ManagedTable
      storageKey="omf-mes:inspection-results:columns:rejections"
      className="result-detail-table"
      caption={t.rejections.caption(rejection.nonconformance.nonconformanceNo)}
      columns={columns}
      rows={rejection.decisions}
      getRowId={(row) => String(row.dispositionDecisionId)}
      empty={<span className="result-detail-empty">{t.rejections.decisionsEmpty}</span>}
    />
  );
};

export type RejectionSource =
  | { kind: 'lot'; lotId: number }
  | {
      kind: 'request';
      nonconformanceId: number | null;
      isPending: boolean;
      isError: boolean;
      refetch: () => void;
    }
  | { kind: 'none' };

export const RejectionSection = ({
  source,
  uomCode = null,
}: {
  source: RejectionSource;
  uomCode?: string | null;
}) => {
  const byLot = useLotRejections(source.kind === 'lot' ? source.lotId : null);
  const byRequest = useRequestRejection(source.kind === 'request' ? source.nonconformanceId : null);
  const rejections =
    source.kind === 'lot'
      ? {
          data: byLot.data,
          isPending: byLot.isPending,
          isError: byLot.isError,
          refetch: () => void byLot.refetch(),
        }
      : source.kind === 'request'
        ? source.isError
          ? { data: undefined, isPending: false, isError: true, refetch: source.refetch }
          : source.isPending
            ? { data: undefined, isPending: true, isError: false, refetch: source.refetch }
            : source.nonconformanceId === null
              ? { data: [], isPending: false, isError: false, refetch: source.refetch }
              : {
                  data: byRequest.data,
                  isPending: byRequest.isPending,
                  isError: byRequest.isError,
                  refetch: () => void byRequest.refetch(),
                }
        : { data: undefined, isPending: false, isError: false, refetch: () => undefined };
  const list = rejections.data;
  const statuses = useNonconformanceStatusLookup();
  const statusChip = (statusCode: string) => (
    <Chip
      variant="status"
      status={statusCode === 'PENDING_DECISION' ? 'warning' : 'idle'}
      size="sm"
    >
      {statusCode === 'PENDING_DECISION'
        ? t.rejections.pendingStatus
        : lookupDisplayLabelWithInactive(statuses, statusCode)}
    </Chip>
  );

  return (
    <section aria-labelledby="result-rejections-title" className="result-detail-section">
      <div className="result-detail-section-head">
        <h3 id="result-rejections-title">{t.rejections.title}</h3>
        {rejections.data?.length === 1 && statusChip(rejections.data[0]!.nonconformance.statusCode)}
      </div>
      {source.kind === 'none' && <p className="field-note">{t.rejections.noLot}</p>}
      {rejections.isPending && (
        <div role="status" aria-label={t.rejections.loading}>
          <SkeletonText lines={2} />
        </div>
      )}
      {rejections.isError && (
        <AlertBanner
          variant="error"
          title={t.rejections.failed}
          action={<Retry label={t.rejections.retryTarget} onRetry={rejections.refetch} />}
        />
      )}
      {list !== undefined &&
        (list.length === 0 ? (
          <p className="field-note">
            {source.kind === 'request' ? t.rejections.emptyForRequest : t.rejections.empty}
          </p>
        ) : (
          list.map((rejection) => {
            return (
              <div key={rejection.nonconformance.nonconformanceId} className="result-detail-nc">
                {list.length > 1 && (
                  <div className="result-detail-nc-head">
                    {statusChip(rejection.nonconformance.statusCode)}
                  </div>
                )}
                <dl className="inspection-standard-facts-line">
                  <div>
                    <dt className="field-label">{t.rejections.numberLabel}</dt>
                    <dd>{rejection.nonconformance.nonconformanceNo}</dd>
                  </div>
                  <div>
                    <dt className="field-label">{t.rejections.openedAtLabel}</dt>
                    <dd>{dateTime(rejection.nonconformance.openedAt)}</dd>
                  </div>
                </dl>
                {rejection.decisions.length > 0 && (
                  <DecisionTable rejection={rejection} uomCode={uomCode} />
                )}
              </div>
            );
          })
        ))}
    </section>
  );
};

export const LotHistorySection = ({ lotId }: { lotId: number | null }) => {
  const statuses = useLotStatusOptions();
  if (lotId === null) return <p className="field-note">{t.lotHistoryNoLot}</p>;
  const statusOptions =
    statuses.data?.items.map((item) => ({ value: item.code, label: item.label })) ?? [];
  return (
    <LotTimeline
      lotId={lotId}
      statusOptions={statusOptions}
      embedded
      columnLabels={t.historyColumns}
    />
  );
};
