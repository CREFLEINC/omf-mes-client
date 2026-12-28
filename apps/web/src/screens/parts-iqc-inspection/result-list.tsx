import { Chip, EmptyState, Icon, IconButton, type Column } from '@crefle/web-ui';
import type { InspectionLotForward, InspectionResultSummaryForward } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { CutHint } from '../../patterns/cut-hint';
import { ListTable } from '../../patterns/list-table';
import { formatQty } from '../../patterns/package-qty';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { LotNo } from './lot-match-field';

const t = messages.iqcInboundLot.results;

export interface ResultListText {
  columns: {
    seq: string;
    judgment: string;
    inspectedQty?: string;
    defects?: string;
    matched: string;
    inspector: string;
    confirmedAt?: string;
    inspectedAt?: string;
    actions: string;
  };
  seq: (seqNo: number) => string;
  noMatch: string;
  edit: string;
  remove: string;
  lockedRow: string;
  empty: string;
  heading: (count: number) => string;
  reason: (name: string) => string;
}
const judgmentLabel = messages.partsIqcInspection.judgment as Record<string, string | undefined>;

export const judgmentStatus = (code: string | null): 'error' | 'warning' | 'success' | 'idle' =>
  code === 'REJECTED'
    ? 'error'
    : code === 'HELD'
      ? 'warning'
      : code === 'ACCEPTED'
        ? 'success'
        : 'idle';

export const judgmentText = (code: string | null): string =>
  code === null ? t.noJudgment : (judgmentLabel[code] ?? code);

export const lotTail = (lotNo: string): string => lotNo.split('|').at(-1) ?? lotNo;

export interface ResultListProps {
  results: readonly InspectionResultSummaryForward[];
  lots: readonly InspectionLotForward[];
  uomCode: string;
  locked: boolean;
  confirmedAt: string | null;
  busy: boolean;
  onEdit: (result: InspectionResultSummaryForward) => void;
  onDelete: (result: InspectionResultSummaryForward) => void;
  text?: ResultListText;
  showQuantities?: boolean;
  showConfirmedAt?: boolean;
  showInspectedAt?: boolean;
  canDelete?: boolean;
  showLockedState?: boolean;
  /** 「작업」(연필) 열 — OQC 는 [검사 결과 추가]로 고치므로 숨긴다(#493). */
  showActions?: boolean;
  inactiveLotIds?: readonly number[];
  columnsStorageKey?: string;
}

export const ResultList = ({
  results,
  lots,
  uomCode,
  locked,
  confirmedAt,
  busy,
  onEdit,
  onDelete,
  text = t,
  showQuantities = true,
  showConfirmedAt = true,
  showInspectedAt = false,
  canDelete = true,
  showLockedState = true,
  showActions = true,
  inactiveLotIds = [],
  columnsStorageKey = 'omf-mes:iqc-inbound-results:columns',
}: ResultListProps) => {
  const lotNoOf = (lotId: number): string =>
    lots.find((lot) => lot.lotId === lotId)?.lotNo ?? String(lotId);

  const baseColumns: Column<InspectionResultSummaryForward>[] = [
    {
      key: 'seq',
      align: 'center',
      header: text.columns.seq,
      width: '110px',
      render: (row) => text.seq(row.seqNo),
    },
    {
      key: 'judgment',
      header: text.columns.judgment,
      width: '160px',
      align: 'center',
      render: (row) => {
        const reason = row.reinspectionReasonName ?? row.reinspectionReasonCode ?? null;

        return (
          <span className="iqc-inbound-judgment-cell">
            <Chip size="sm" status={judgmentStatus(row.overallJudgmentCode)}>
              {judgmentText(row.overallJudgmentCode)}
            </Chip>
            {reason === null ? null : (
              <CutHint className="cut-hint-text parts-iqc-muted" text={text.reason(reason)}>
                {text.reason(reason)}
              </CutHint>
            )}
          </span>
        );
      },
    },
    {
      key: 'inspectedQty',
      header: text.columns.inspectedQty ?? '',
      width: '110px',
      align: 'center',
      render: (row) => `${formatQty(row.inspectedQty)} ${uomCode}`,
    },
    {
      key: 'defects',
      header: text.columns.defects ?? '',
      width: '180px',
      render: (row) => {
        const defects =
          row.rejectedQty === 0 && row.defectNames.length === 0
            ? t.noDefects
            : [formatQty(row.rejectedQty), ...row.defectNames].join(' · '); // ui-check-ignore: C-13 설계 확정 표기 「불량 · 유형」(screens/W-01-01.md)

        return (
          <CutHint className="cut-hint-text" text={defects}>
            {defects}
          </CutHint>
        );
      },
    },
    {
      key: 'matched',
      header: text.columns.matched,
      width: '300px',
      align: 'center',
      render: (row) =>
        row.matchedLotIds.length === 0 ? (
          <span className="parts-iqc-muted">{text.noMatch}</span>
        ) : (
          <CutHint
            className="cut-hint-text iqc-inbound-attach-lots"
            text={row.matchedLotIds.map((lotId) => lotNoOf(lotId)).join(' ')}
          >
            {row.matchedLotIds.map((lotId) =>
              inactiveLotIds.includes(lotId) ? (
                <span key={lotId} className="iqc-inbound-lot-inactive">
                  <LotNo lotNo={lotNoOf(lotId)} />
                </span>
              ) : (
                <LotNo key={lotId} lotNo={lotNoOf(lotId)} />
              ),
            )}
          </CutHint>
        ),
    },
    {
      key: 'inspector',
      header: text.columns.inspector,
      width: '110px',
      align: 'center',
      render: (row) => row.inspectorName ?? '—',
    },
    {
      key: 'confirmedAt',
      align: 'center',
      header: text.columns.confirmedAt ?? '',
      width: '150px',
      render: (row) =>
        row.statusCode === 'CONFIRMED' && confirmedAt !== null
          ? (formatPlantDateTime(confirmedAt) ?? '-')
          : '-',
    },
    {
      key: 'inspectedAt',
      align: 'center',
      header: text.columns.inspectedAt ?? '',
      width: '150px',
      render: (row) => formatPlantDateTime(row.inspectedAt) ?? row.inspectedAt,
    },
    {
      key: 'actions',
      align: 'center',
      header: text.columns.actions,
      width: '100px',
      render: (row) =>
        locked ? (
          <Chip size="sm">{text.lockedRow}</Chip>
        ) : (
          <span className="iqc-inbound-actions">
            <IconButton
              icon="edit"
              size="sm"
              disabled={busy}
              title={text.edit}
              aria-label={`${text.seq(row.seqNo)} ${text.edit}`}
              onClick={() => onEdit(row)}
            />
            {canDelete ? (
              <IconButton
                icon="delete"
                size="sm"
                disabled={busy}
                title={text.remove}
                aria-label={`${text.seq(row.seqNo)} ${text.remove}`}
                onClick={() => onDelete(row)}
              />
            ) : null}
          </span>
        ),
    },
  ];

  const hidden = new Set<string>([
    ...(showQuantities ? [] : ['inspectedQty', 'defects']),
    ...(showConfirmedAt ? [] : ['confirmedAt']),
    ...(showInspectedAt ? [] : ['inspectedAt']),
    ...((locked && !showLockedState) || !showActions ? ['actions'] : []),
  ]);
  const shown = baseColumns.filter((column) => !hidden.has(String(column.key)));

  return (
    <ListTable
      label={text.heading(results.length)}
      storageKey={columnsStorageKey}
      columns={shown}
      rows={[...results].sort((a, b) => a.seqNo - b.seqNo)}
      getRowId={(row) => String(row.inspectionResultId)}
      empty={
        <EmptyState
          size="sm"
          icon={
            <span className="inspection-standard-empty-icon">
              <Icon name="assignment" size={20} />
            </span>
          }
          title={text.empty}
        />
      }
    />
  );
};
