import type { MaterialLotTab } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { Fragment, type ReactNode, type RefObject } from 'react';

import { formatQty, packageUnitName } from '../../patterns/package-qty';
import { toPlantDateTimeParts } from '../../patterns/plant-time';
import { PuChip, PuIcon, puCx, type PuChipTone } from '../../patterns/pop-uniform';
import { rowStatusOf, type BatchSnapshot, type RowStatus } from './batch-view';
import { isVoided, isWaiting, type LabelLot } from './types';

const LotNoText = ({ lotNo }: { lotNo: string }) => (
  <span className="mll-lotno">
    {lotNo.split('|').map((part, index) => (
      <Fragment key={index}>
        {index === 0 ? null : (
          <>
            |<wbr />
          </>
        )}
        {part}
      </Fragment>
    ))}
  </span>
);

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
  fitRef: RefObject<HTMLDivElement | null>;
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

const statusText = (status: RowStatus): string => {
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

const statusTone = (status: RowStatus): PuChipTone => {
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

export const LotStateChip = ({ lot }: { lot: LabelLot }) => {
  if (isWaiting(lot)) return <PuChip>{tState.waiting}</PuChip>;
  if (isVoided(lot)) return <PuChip tone="bad">{tState.voided}</PuChip>;

  return (
    <PuChip tone={qualityTone(lot.statusCode)}>
      {tState.received(tState.quality[lot.statusCode] ?? lot.statusCode)}
    </PuChip>
  );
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
  fitRef,
  scannedLotId = null,
  defaultLotQty = null,
  hasMoreAfter = false,
  rowAction,
}: LabelTableProps) => {
  const hasCheck = tab !== 'VOIDED';
  const remainders =
    tab === 'UNPRINTED' ? remainderLotIds(lots, defaultLotQty, hasMoreAfter) : new Set<number>();
  const hasAction = rowAction !== undefined && !showResults;
  const packageCell = (lot: LabelLot): ReactNode => {
    if (lot.package === null) return t.noPackage;

    return (
      <>
        <span className="mll-pkg-unit">{packageUnitName(lot.package)}</span>{' '}
        <span className="mll-keep">{formatQty(lot.package.count)}</span>
      </>
    );
  };
  const modeChip = (lot: LabelLot): ReactNode =>
    lot.creationModeCode === undefined ? (
      t.none
    ) : (
      <PuChip tone={lot.creationModeCode === 'AUTO' ? 'info' : 'idle'}>
        {tp.mode[lot.creationModeCode]}
      </PuChip>
    );
  const printCount = (lot: LabelLot): string =>
    lot.lastIssue === null
      ? t.unprinted
      : lot.lastIssue.printOutcome === 'FAILED'
        ? t.printFailed(lot.lastIssue.issueSeq)
        : t.issuedSeq(lot.lastIssue.issueSeq);
  const when = (value: string | null | undefined): string =>
    value === null || value === undefined ? t.none : issuedWhen(value) || t.none;

  return (
    <div
      ref={fitRef}
      className={puCx('mll-table', `is-${tab.toLowerCase()}`)}
      role="group"
      aria-label={label}
    >
      <div className="pu-table-wrap">
        <table className="pu-table">
          <thead>
            <tr>
              {hasCheck && <th className="fit mid">{t.columns.check}</th>}
              {tab === 'UNPRINTED' && <th className="fit mid">{tp.columns.seq}</th>}
              <th className="mll-lotcol" title={t.columns.lotNo}>
                {t.columns.lotNo}
              </th>
              <th className="num fit">{t.columns.qty}</th>
              <th className="fit mll-pkgcol">{t.columns.package}</th>
              {tab === 'RECEIVED' ? (
                <>
                  <th className="mll-slotcol" title={t.columns.supplierLot}>
                    {t.columns.supplierLot}
                  </th>
                  <th className="fit mid">{t.columns.status}</th>
                  <th className="fit">{tp.columns.receivedAt}</th>
                  <th className="fit">{tp.columns.printCount}</th>
                </>
              ) : (
                <th className="fit mid mll-modecol">{tp.columns.mode}</th>
              )}
              {tab === 'PRINTED' && (
                <>
                  <th className="fit">{tp.columns.printCount}</th>
                  <th className="fit">{tp.columns.lastPrinted}</th>
                </>
              )}
              {tab === 'VOIDED' && (
                <>
                  <th className="fit mid">{t.columns.status}</th>
                  <th className="fit">{tp.columns.voidedAt}</th>
                  <th className="fit">{tp.columns.printCount}</th>
                </>
              )}
              {showResults && <th className="fit">{t.columns.result}</th>}
              {hasAction && <th className="fit mid mll-actcol" aria-label={t.columns.action} />}
            </tr>
          </thead>
          <tbody>
            {lots.map((lot) => {
              const status = showResults ? rowStatusOf(lot.lotId, batch) : null;
              const selectable = !showResults && isSelectableIn(tab, lot);
              const isChecked = checked.has(lot.lotId);
              const canToggle = selectable && !isLocked;
              const packageText =
                lot.package === null
                  ? t.noPackage
                  : `${packageUnitName(lot.package)} ${formatQty(lot.package.count)}`;
              const qtyText = `${formatQty(lot.labelQty)} ${lot.uomCode}`;
              const isRemainder = tab === 'UNPRINTED' && remainders.has(lot.lotId);

              return (
                <tr
                  key={lot.lotId}
                  className={puCx(
                    selectable && 'is-pick',
                    isChecked && selectable && 'is-selected',
                    !selectable && !showResults && 'mll-dis',
                  )}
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
                    <td className="fit mid">
                      {status !== null && status.kind !== 'notSelected' ? (
                        <span className="mll-mark" data-tone={statusTone(status)}>
                          {status.kind === 'printed' ? <PuIcon name="check" /> : null}
                          {status.kind === 'failed' ? <PuIcon name="x" /> : null}
                        </span>
                      ) : selectable ? (
                        <button
                          type="button"
                          role="checkbox"
                          className="mll-box"
                          aria-checked={isChecked}
                          aria-label={t.rowName(lot.lotNo, qtyText)}
                          disabled={isLocked}
                          onClick={(event) => {
                            event.stopPropagation();
                            onToggle(lot.lotId);
                          }}
                        >
                          {isChecked ? <PuIcon name="check" /> : null}
                        </button>
                      ) : (
                        <span className="mll-box is-off" aria-hidden="true" />
                      )}
                    </td>
                  )}
                  {tab === 'UNPRINTED' && (
                    <td className="fit mid">
                      <span className="mll-seq">{lot.seq ?? t.none}</span>
                    </td>
                  )}
                  <td className="pu-mono mll-lotcol" title={lot.lotNo}>
                    <LotNoText lotNo={lot.lotNo} />
                    {lot.lotId === scannedLotId ? (
                      <>
                        {' '}
                        <PuChip tone="info">{tp.lookup.chip}</PuChip>
                      </>
                    ) : null}
                    {isRemainder ? (
                      <>
                        {' '}
                        <PuChip tone="warn">{tp.remainder}</PuChip>
                      </>
                    ) : null}
                    {lot.labelQtyChanged ? (
                      <>
                        {' '}
                        <PuChip tone="warn">{tp.qtyChanged}</PuChip>
                      </>
                    ) : null}
                    {tab === 'UNPRINTED' && lot.lastIssue?.printOutcome === 'FAILED' ? (
                      <>
                        {' '}
                        <PuChip tone="warn">{t.printFailed(lot.lastIssue.issueSeq)}</PuChip>
                      </>
                    ) : null}
                  </td>
                  <td className="num fit">{qtyText}</td>
                  <td className="fit mll-pkgcol" title={packageText}>
                    {packageCell(lot)}
                  </td>
                  {tab === 'RECEIVED' ? (
                    <>
                      <td className="mll-slotcol" title={lot.supplierLotNo ?? undefined}>
                        {lot.supplierLotNo ?? t.none}
                      </td>
                      <td className="fit mid">
                        <LotStateChip lot={lot} />
                      </td>
                      <td className="fit">{when(lot.receivedAt)}</td>
                      <td className="fit">{printCount(lot)}</td>
                    </>
                  ) : (
                    <td className="fit mid mll-modecol">{modeChip(lot)}</td>
                  )}
                  {tab === 'PRINTED' && (
                    <>
                      <td className="fit">{printCount(lot)}</td>
                      <td className="fit">{when(lot.lastIssue?.issuedAt)}</td>
                    </>
                  )}
                  {tab === 'VOIDED' && (
                    <>
                      <td className="fit mid">
                        <LotStateChip lot={lot} />
                      </td>
                      <td className="fit">{when(lot.voidedAt)}</td>
                      <td className="fit">{printCount(lot)}</td>
                    </>
                  )}
                  {showResults && (
                    <td className="fit">
                      {status === null ? null : (
                        <PuChip tone={statusTone(status)}>{statusText(status)}</PuChip>
                      )}
                    </td>
                  )}
                  {hasAction && <td className="fit mid mll-actcol">{rowAction(lot)}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
