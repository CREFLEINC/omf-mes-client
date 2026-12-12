import { Button, Chip, EmptyState, Icon, IconButton, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { ListTable } from '../../patterns/list-table';
import { formatQty } from '../../patterns/package-qty';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { SERVER_STATUS_WORDS, type StatusWord, statusWord } from '../../patterns/status-words';
import { judgmentStatus, judgmentText } from '../parts-iqc-inspection/result-list';
import { RESULT_STATUS } from '../pqc-inspection/queries';
import type { InspectionResultResponse } from './queries';

const t = messages.pqcInspectionRegister.web.results;

export const ROUND_WORDS: Record<'noJudgment' | 'confirmed', StatusWord> = {
  noJudgment: 'None',
  confirmed: 'Final',
};

const judgmentWord = (code: string | null): string =>
  code === null
    ? ROUND_WORDS.noJudgment
    : statusWord(SERVER_STATUS_WORDS.INSPECTION_RESULT, code, judgmentText(code));

export interface PqcWebResultsProps {
  rounds: readonly InspectionResultResponse[];
  uomCode: string | null;
  confirmed: boolean;
  addBlockedReason: string | null;
  editDisabled: boolean;
  onAdd: () => void;
  onEdit: (round: InspectionResultResponse) => void;
}

export const PqcWebResults = ({
  rounds,
  uomCode,
  confirmed,
  addBlockedReason,
  editDisabled,
  onAdd,
  onEdit,
}: PqcWebResultsProps) => {
  const qty = (value: number): string =>
    uomCode === null ? formatQty(value) : `${formatQty(value)} ${uomCode}`;

  const baseColumns: Column<InspectionResultResponse>[] = [
    {
      key: 'round',
      align: 'end',
      header: t.columns.round,
      width: '100px',
      render: (row) => t.round(row.inspectionRound),
    },
    {
      key: 'judgment',
      align: 'center',
      header: t.columns.judgment,
      width: '110px',
      render: (row) => (
        <Chip size="sm" status={judgmentStatus(row.overallJudgmentCode ?? null)}>
          {judgmentWord(row.overallJudgmentCode ?? null)}
        </Chip>
      ),
    },
    {
      key: 'inspectedQty',
      align: 'end',
      header: t.columns.inspectedQty,
      width: '100px',
      render: (row) => qty(row.inspectedQty),
    },
    {
      key: 'accepted',
      align: 'end',
      header: t.columns.accepted,
      width: '100px',
      render: (row) => qty(row.acceptedQty),
    },
    {
      key: 'rejected',
      align: 'end',
      header: t.columns.rejected,
      width: '100px',
      render: (row) => qty(row.rejectedQty),
    },
    {
      key: 'held',
      align: 'end',
      header: t.columns.held,
      width: '100px',
      render: (row) => qty(row.heldQty),
    },
    {
      key: 'inspectedAt',
      align: 'center',
      header: t.columns.inspectedAt,
      width: '150px',
      render: (row) => formatPlantDateTime(row.inspectedAt) ?? row.inspectedAt,
    },
    {
      key: 'inspector',
      header: t.columns.inspector,
      width: '110px',
      render: (row) => row.inspectorName ?? '-',
    },
    {
      key: 'actions',
      align: 'center',
      header: t.columns.actions,
      width: '90px',
      render: (row) =>
        row.statusCode === RESULT_STATUS.draft && !confirmed ? (
          <span className="iqc-inbound-actions">
            <IconButton
              icon="edit"
              size="sm"
              disabled={editDisabled}
              title={t.edit}
              aria-label={`${t.round(row.inspectionRound)} ${t.edit}`}
              onClick={() => onEdit(row)}
            />
          </span>
        ) : (
          <Chip size="sm">{ROUND_WORDS.confirmed}</Chip>
        ),
    },
  ];

  const sorted = [...rounds].sort((a, b) => a.inspectionRound - b.inspectionRound);

  return (
    <section className="detail-section" aria-label={t.heading(rounds.length)}>
      <div className="detail-section-head">
        <h3>{t.title}</h3>
        <span className="detail-section-count">{t.count(rounds.length)}</span>
        {confirmed ? null : (
          <span className="detail-section-end" title={addBlockedReason ?? undefined}>
            <Button
              size="md"
              disabled={addBlockedReason !== null}
              leadingIcon={<Icon name="add" size={18} aria-hidden />}
              onClick={onAdd}
            >
              {t.add}
            </Button>
          </span>
        )}
      </div>
      <ListTable
        label={t.heading(rounds.length)}
        storageKey="omf-mes:pqc-web-results:columns"
        columns={baseColumns}
        rows={sorted}
        getRowId={(row) => String(row.inspectionResultId)}
        empty={
          <EmptyState
            size="sm"
            icon={
              <span className="inspection-standard-empty-icon">
                <Icon name="assignment" size={20} />
              </span>
            }
            title={t.empty}
          />
        }
      />
    </section>
  );
};
