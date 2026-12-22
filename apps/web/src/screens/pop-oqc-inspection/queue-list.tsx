import { messages } from '@omf-mes/i18n';
import type { Ref } from 'react';

import { formatQty } from '../../patterns/package-qty';
import { PuChip, puCx, type PuChipTone } from '../../patterns/pop-uniform';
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
  selectedId: number | null;
  onSelect: (inspectionRequestId: number) => void;
  listRef: Ref<HTMLDivElement>;
  uomOf: UomLookup['codeOf'];
}

export const PopQueueList = ({ rows, selectedId, onSelect, listRef, uomOf }: PopQueueListProps) => (
  <div ref={listRef} className="pu-list pu-fit" role="group" aria-label={t.caption}>
    {rows.map((row) => {
      const selected = row.inspectionRequestId === selectedId;
      const badge = toStatusBadge(row.statusCode);

      const overview = lotOverviewOf(row);
      const lotNo = lotNoOfRequest(row);
      const itemLabel = row.itemCode ?? detail.idValue(row.itemId);
      const state = overview === null ? null : shipmentStateChip(row.statusCode, overview);

      return (
        <button
          key={row.inspectionRequestId}
          type="button"
          className={puCx('pu-item', 'oqc-item', selected && 'is-selected')}
          aria-pressed={selected}
          aria-label={t.selectRow(row.inspectionRequestNo)}
          onClick={() => {
            onSelect(row.inspectionRequestId);
          }}
        >
          <span className="pu-item-top">
            <span className="no">{row.shipmentRequestNo ?? row.inspectionRequestNo}</span>
            <span className="chips">
              {state === null ? (
                <PuChip tone={CHIP_TONE[badge.tone]}>{badge.label}</PuChip>
              ) : (
                <>
                  <PuChip tone="idle">{ps.cardStatus(badge.label)}</PuChip>
                  <PuChip tone={state.tone}>{state.text}</PuChip>
                </>
              )}
            </span>
          </span>
          {overview === null ? (
            <span className="pu-item-sub">
              <span>
                {t.columns.item} <b>{itemLabel}</b>
              </span>
              {lotNo !== null && (
                <span className="oqc-item-lot">
                  {detail.fields.lot} <b>{lotNo}</b>
                </span>
              )}
              <span>
                {t.columns.qty} <b>{withUom(String(row.targetQty), uomOf(row.uomId))}</b>
              </span>
            </span>
          ) : (
            <span className="pu-item-sub">
              <b className="oqc-item-code">{itemLabel}</b>
              {(row.pickedLotCount ?? 0) > 0 && (
                <span>
                  {ps.cardLots(
                    row.pickedLotCount ?? 0,
                    withUom(formatQty(row.pickedQty ?? 0), row.uomCode || null),
                  )}
                </span>
              )}
            </span>
          )}
        </button>
      );
    })}
  </div>
);
