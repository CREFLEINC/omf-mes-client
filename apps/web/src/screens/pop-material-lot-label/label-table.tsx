import type { MaterialLotTab } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { formatQty, packageUnitName } from '../../patterns/package-qty';
import { toPlantDateTimeParts } from '../../patterns/plant-time';
import { PuChip, PuIcon, PuLotNo, PuTick, puCx, type PuChipTone } from '../../patterns/pop-uniform';
import { rowStatusOf, type BatchSnapshot, type RowStatus } from './batch-view';
import { isVoided, isWaiting, type LabelLot } from './types';

const t = messages.popMaterialLotLabel.table;
const tState = messages.popMaterialLotLabel.lotState;
const tStatus = messages.popMaterialLotLabel.status;
const tp = messages.popMaterialLotLabel.precreate;

export interface LabelTableProps {
  tab: MaterialLotTab;
  lots: readonly LabelLot[];
  checked: ReadonlySet<number>;
  onToggle: (lotId: number) => void;
  isLocked: boolean;
  showResults: boolean;
  batch: BatchSnapshot;
  label: string;
  scannedLotId?: number | null;
  defaultLotQty?: number | null;
  hasMoreAfter?: boolean;
  rowAction?: (lot: LabelLot) => ReactNode;
}

export const remainderLotIds = (
  lots: readonly LabelLot[],
  defaultLotQty: number | null,
  hasMoreAfter: boolean,
): Set<number> => {
  const result = new Set<number>();
  if (defaultLotQty === null) return result;

  const seqOf = (lot: LabelLot): number => lot.seq ?? 0;
  const pageLastSeq = Math.max(0, ...lots.map(seqOf));
  const lastOfLine = new Map<number, LabelLot>();

  for (const lot of lots) {
    const line = lot.purchaseOrderLine;
    if (lot.creationModeCode !== 'AUTO' || line === null || line === undefined) continue;
    const found = lastOfLine.get(line.purchaseOrderLineId);
    if (found === undefined || seqOf(lot) > seqOf(found)) {
      lastOfLine.set(line.purchaseOrderLineId, lot);
    }
  }

  for (const lot of lastOfLine.values()) {
    if (lot.lotQty >= defaultLotQty) continue;
    if (hasMoreAfter && seqOf(lot) === pageLastSeq) continue;
    result.add(lot.lotId);
  }

  return result;
};

export const isSelectableIn = (tab: MaterialLotTab, lot: LabelLot): boolean => {
  if (tab === 'VOIDED') return false;
  if (tab === 'RECEIVED') return !isVoided(lot);

  return isWaiting(lot);
};

export const issuedWhen = (value: string): string => {
  const parts = toPlantDateTimeParts(value);

  return parts === null ? '' : `${parts.date.slice(5)} ${parts.time}`;
};

export const statusText = (status: RowStatus): string => {
  switch (status.kind) {
    case 'printed':
      return tStatus.printed;
    case 'failed':
      return tStatus.failed[status.failure];
    case 'running':
      return tStatus.running;
    case 'waiting':
      return tStatus.waiting;
    case 'stopped':
      return tStatus.stopped;
    case 'alreadyIssued':
      return tStatus.alreadyIssued;
    case 'notSelected':
      return tStatus.notSelected;
  }
};

export const statusTone = (status: RowStatus): PuChipTone => {
  if (status.kind === 'printed') return 'ok';
  if (status.kind === 'failed') return status.failure === 'reportFailedAfterPrint' ? 'warn' : 'bad';

  return status.kind === 'running' ? 'info' : 'idle';
};

const qualityTone = (statusCode: string): PuChipTone =>
  statusCode === 'NORMAL'
    ? 'ok'
    : statusCode === 'DEFECTIVE' || statusCode === 'SCRAPPED'
      ? 'bad'
      : 'info';

export const lotStateText = (lot: LabelLot): string =>
  isWaiting(lot)
    ? tState.waiting
    : isVoided(lot)
      ? tState.voided
      : tState.received(tState.quality[lot.statusCode] ?? lot.statusCode);

export const LotStateChip = ({ lot }: { lot: LabelLot }) => {
  if (isWaiting(lot)) return <PuChip>{lotStateText(lot)}</PuChip>;
  if (isVoided(lot)) return <PuChip tone="bad">{lotStateText(lot)}</PuChip>;

  return <PuChip tone={qualityTone(lot.statusCode)}>{lotStateText(lot)}</PuChip>;
};

export const LabelTable = ({
  tab,
  lots,
  checked,
  onToggle,
  isLocked,
  showResults,
  batch,
  label,
  scannedLotId = null,
  defaultLotQty = null,
  hasMoreAfter = false,
  rowAction,
}: LabelTableProps) => {
  const hasCheck = tab !== 'VOIDED';
  const remainders =
    tab === 'UNPRINTED' ? remainderLotIds(lots, defaultLotQty, hasMoreAfter) : new Set<number>();
  const hasAction = rowAction !== undefined && !showResults;
  const printCount = (lot: LabelLot): string =>
    lot.lastIssue === null
      ? t.unprinted
      : lot.lastIssue.printOutcome === 'FAILED'
        ? t.printFailed(lot.lastIssue.issueSeq)
        : t.issuedSeq(lot.lastIssue.issueSeq);
  const when = (value: string | null | undefined): string =>
    value === null || value === undefined ? t.none : issuedWhen(value) || t.none;

  const wide = tab === 'UNPRINTED' ? 0 : tab === 'PRINTED' ? 1 : 2;

  return (
    <div role="group" aria-label={label}>
      <table className="pu-table lg pick">
        <colgroup>
          {hasCheck && <col className="mll-col-pick" />}
          <col />
          <col className="mll-col-qty" />
          {wide > 0 && <col className="mll-col-info" />}
          {wide > 1 && <col className="mll-col-count" />}
          {showResults && <col className="mll-col-result" />}
          {hasAction && <col className="mll-col-action" />}
        </colgroup>
        <thead>
          <tr>
            {hasCheck && <th>{t.columns.check}</th>}
            <th>{t.columns.lotNo}</th>
            <th>{t.columns.qty}</th>
            {tab === 'PRINTED' && <th>{tp.columns.lastPrinted}</th>}
            {tab === 'RECEIVED' && <th>{t.columns.status}</th>}
            {tab === 'VOIDED' && <th>{tp.columns.voidedAt}</th>}
            {wide > 1 && <th>{tp.columns.printCount}</th>}
            {showResults && <th>{t.columns.result}</th>}
            {hasAction && <th>{tp.revise.action}</th>}
          </tr>
        </thead>
        <tbody>
          {lots.map((lot) => {
            const status = showResults ? rowStatusOf(lot.lotId, batch) : null;
            const selectable = !showResults && isSelectableIn(tab, lot);
            const isChecked = checked.has(lot.lotId);
            const canToggle = selectable && !isLocked;
            const qtyText = `${formatQty(lot.labelQty)} ${lot.uomCode}`;
            const isRemainder = tab === 'UNPRINTED' && remainders.has(lot.lotId);
            const hasFailed = tab === 'UNPRINTED' && lot.lastIssue?.printOutcome === 'FAILED';

            return (
              <tr
                key={lot.lotId}
                data-scroll-row={lot.lotId}
                className={puCx(isChecked && selectable && 'is-on', !selectable && 'mll-fixed')}
                data-voided={isVoided(lot) || undefined}
                onClick={
                  canToggle
                    ? () => {
                        onToggle(lot.lotId);
                      }
                    : undefined
                }
              >
                {hasCheck && (
                  <td className="mid">
                    {status !== null && status.kind !== 'notSelected' ? (
                      <span className="mll-mark" data-tone={statusTone(status)}>
                        {status.kind === 'printed' ? <PuIcon name="check" /> : null}
                        {status.kind === 'failed' ? <PuIcon name="x" /> : null}
                      </span>
                    ) : selectable ? (
                      <PuTick
                        checked={isChecked}
                        label={t.rowName(lot.lotNo, qtyText)}
                        disabled={isLocked}
                        onToggle={() => {
                          onToggle(lot.lotId);
                        }}
                      />
                    ) : null}
                  </td>
                )}
                <td>
                  <PuLotNo lotNo={lot.lotNo} />
                  {tab === 'RECEIVED' && lot.supplierLotNo !== null ? (
                    <div className="mll-sub">{t.supplierLotNo(lot.supplierLotNo)}</div>
                  ) : null}
                  {lot.lotId === scannedLotId || isRemainder || lot.labelQtyChanged || hasFailed ? (
                    <div className="mll-chips">
                      {lot.lotId === scannedLotId ? (
                        <PuChip tone="info">{tp.lookup.chip}</PuChip>
                      ) : null}
                      {isRemainder ? <PuChip tone="warn">{tp.remainder}</PuChip> : null}
                      {lot.labelQtyChanged ? <PuChip tone="warn">{tp.qtyChanged}</PuChip> : null}
                      {hasFailed ? (
                        <PuChip tone="warn">{t.printFailed(lot.lastIssue?.issueSeq ?? 1)}</PuChip>
                      ) : null}
                    </div>
                  ) : null}
                </td>
                <td className="num big">
                  {qtyText}
                  {lot.package === null ? null : (
                    <div className="mll-sub">
                      {`${packageUnitName(lot.package)} ${formatQty(lot.package.count)}`}
                    </div>
                  )}
                </td>
                {tab === 'PRINTED' && (
                  <td className="mid">
                    {when(lot.lastIssue?.issuedAt)}
                    <div className="mll-sub">{printCount(lot)}</div>
                  </td>
                )}
                {tab === 'RECEIVED' && (
                  <td className="mid">
                    <LotStateChip lot={lot} />
                    <div className="mll-sub">{when(lot.receivedAt)}</div>
                  </td>
                )}
                {tab === 'VOIDED' && <td className="mid">{when(lot.voidedAt)}</td>}
                {wide > 1 && <td className="mid">{printCount(lot)}</td>}
                {showResults && (
                  <td className="mid">
                    {status === null ? null : (
                      <PuChip tone={statusTone(status)}>{statusText(status)}</PuChip>
                    )}
                  </td>
                )}
                {hasAction && <td className="mid">{rowAction(lot)}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
