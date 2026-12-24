import { messages } from '@omf-mes/i18n';

import { formatQty } from '../../patterns/package-qty';
import { PopItemName } from '../../patterns/pop-lot-no';
import { PuChip, PuScrollList, puCx, type PuChipTone } from '../../patterns/pop-uniform';
import {
  lotOverviewOf,
  OPEN_STATUSES,
  overviewStatus,
  type LotOverview,
} from '../oqc-inspection/shipment-oqc';
import { overviewText } from '../oqc-inspection/shipment-oqc-parts';
import { toStatusBadge, type StatusTone } from '../oqc-inspection/status-badge';
import type { InspectionQueueRow } from '../oqc-inspection/types';
import { withUom, type UomLookup } from '../oqc-inspection/uom-lookup';
import { lotNoOfRequest } from './lot-model';

const t = messages.popOqcInspection.queue;
const detail = messages.popOqcInspection.detail;
const ps = messages.popOqcInspection.shipment;

const CHIP_TONE: Record<StatusTone, PuChipTone> = {
  idle: 'idle',
  info: 'info',
  success: 'ok',
  warning: 'warn',
  error: 'bad',
};

export const shipmentStateChip = (
  statusCode: string,
  overview: LotOverview,
): { text: string; tone: PuChipTone } =>
  overview.kind === 'none' && OPEN_STATUSES.includes(statusCode)
    ? { text: ps.cannotJudge, tone: 'bad' }
    : { text: overviewText(overview), tone: CHIP_TONE[overviewStatus(overview)] };

export const isUnjudgeable = (row: InspectionQueueRow): boolean => {
  const overview = lotOverviewOf(row);
  return overview !== null && overview.kind === 'none' && OPEN_STATUSES.includes(row.statusCode);
};

export interface PopQueueListProps {
  rows: InspectionQueueRow[];
  total: number;
  selectedId: number | null;
  onSelect: (inspectionRequestId: number) => void;
  onNearEnd?: () => void;
  uomOf: UomLookup['codeOf'];
}

export const PopQueueList = ({
  rows,
  total,
  selectedId,
  onSelect,
  onNearEnd,
  uomOf,
}: PopQueueListProps) => (
  <PuScrollList label={t.listName} total={total} revealKey={selectedId} onNearEnd={onNearEnd}>
    <div className="pu-list" role="group" aria-label={t.caption}>
      {rows.map((row) => (
        <QueueCard
          key={row.inspectionRequestId}
          row={row}
          isSelected={row.inspectionRequestId === selectedId}
          onSelect={onSelect}
          uomCode={row.uomCode ?? uomOf(row.uomId)}
        />
      ))}
    </div>
  </PuScrollList>
);

const QueueCard = ({
  row,
  isSelected,
  onSelect,
  uomCode,
}: {
  row: InspectionQueueRow;
  isSelected: boolean;
  onSelect: (inspectionRequestId: number) => void;
  uomCode: string | null;
}) => {
  const badge = toStatusBadge(row.statusCode);
  const overview = lotOverviewOf(row);
  const state = overview === null ? null : shipmentStateChip(row.statusCode, overview);
  const itemCode = row.itemCode ?? detail.idValue(row.itemId);
  const pickedLots = row.pickedLotCount ?? 0;

  return (
    <button
      type="button"
      data-scroll-row={row.inspectionRequestId}
      className={puCx('pu-item', 'oqc-item', isSelected && 'is-selected')}
      aria-pressed={isSelected}
      aria-label={t.selectRow(row.inspectionRequestNo)}
      onClick={() => {
        onSelect(row.inspectionRequestId);
      }}
    >
      <span className="top">
        <PopItemName text={row.itemName ?? itemCode} />
        {state === null ? (
          <PuChip tone={CHIP_TONE[badge.tone]}>{badge.label}</PuChip>
        ) : (
          <PuChip tone={state.tone}>{state.text}</PuChip>
        )}
      </span>
      <span className="sub">
        {row.itemName !== undefined && <span>{itemCode}</span>}
        {overview === null ? (
          <span>{withUom(formatQty(row.targetQty), uomCode)}</span>
        ) : (
          pickedLots > 0 && (
            <span>{ps.cardLots(pickedLots, withUom(formatQty(row.pickedQty ?? 0), uomCode))}</span>
          )
        )}
      </span>
      <span className="sub">
        <span>{row.shipmentRequestNo ?? lotNoOfRequest(row) ?? row.inspectionRequestNo}</span>
        {overview !== null && <span>{ps.cardStatus(badge.label)}</span>}
      </span>
    </button>
  );
};
