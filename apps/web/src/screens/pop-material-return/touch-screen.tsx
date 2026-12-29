import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState } from 'react';

import { useLotUnits } from '../../patterns/lot-unit';
import { formatBaseQty, isCountUom } from '../../patterns/package-qty';
import { PopMissedScans } from '../../patterns/pop-missed-scans';
import { popScanPendingText } from '../../patterns/pop-scan-queue';
import { PopTopPrinter } from '../../patterns/pop-top-status';
import {
  PuActionBar,
  PuBigQty,
  PuButton,
  PuChip,
  PuCols,
  PuEmpty,
  PuItemName,
  PuKeypad,
  PuLotNo,
  PuNote,
  PuRemoveButton,
  PuScanField,
  PuScreen,
  PuScrollList,
  PuSection,
  puCx,
  puPadInputProps,
  type PuKey,
} from '../../patterns/pop-uniform';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { LabelPrinterChip } from '../pop-material-lot-label/label-printer';
import { FindByWorkOrderDialog } from './find-by-wo';
import {
  blockedReasonOf,
  lineDefaultQtyText,
  destinationOf,
  isReady,
  qtyHintOf,
  totalsOf,
  typeQtyKey,
  type ReturnLine,
} from './lines';
import { ReturnLabels } from './return-labels';
import { useReturnWork } from './use-return-work';
import './uniform.css';

const words = () => messages.materialReturn;

export const TouchMaterialReturn = () => {
  const t = words().pop;
  const work = useReturnWork();
  const {
    workerNo,
    isBusy,
    isSubmittable,
    lines,
    selected,
    current,
    currentProblem,
    freshLotId,
    setFreshLotId,
    error,
    notice,
    pendingCount,
    terminalWarehouseId,
  } = work;
  const scanRef = useRef<HTMLInputElement>(null);
  const [isFindOpen, setFindOpen] = useState(false);

  const isDialogOpen = isFindOpen || work.labelLots !== null;
  useEffect(() => {
    if (!isBusy && !isDialogOpen) scanRef.current?.focus();
  }, [isBusy, isDialogOpen]);

  const changeQty = (text: string): void => {
    if (selected !== null) work.changeQtyAt(selected, text);
  };

  const leftQtyText =
    current === null
      ? ''
      : lineDefaultQtyText(current.fieldReturnQty, current.suggestedQty, current.returnableQty);
  const decimal = current === null ? true : !isCountUom(current.uomCode);
  const pressQtyKey = (key: PuKey): void => {
    if (current === null) return;
    changeQty(
      typeQtyKey(current.qtyText, key, {
        decimal,
        fresh: current.lotId === freshLotId,
      }),
    );
    setFreshLotId(null);
  };
  const clearQty = (): void => {
    changeQty('');
    setFreshLotId(null);
  };

  const actionBar = (
    <PuActionBar
      label={t.barLabel}
      lead={
        <span className="pu-lead">
          {workerNo === null ? t.block.worker : t.block[blockedReasonOf(lines)]}
        </span>
      }
    >
      <PuButton icon="reset" disabled={lines.length === 0 || isBusy} onClick={work.clearAll}>
        {t.clear}
      </PuButton>
      <PuButton variant="primary" icon="check" disabled={!isSubmittable} onClick={work.submit}>
        {work.isSubmitting ? t.submitting : t.submit(lines.length)}
      </PuButton>
    </PuActionBar>
  );

  return (
    <main className="pop-ui pu-wh pmr-screen" aria-label={words().title}>
      <h1 className="pmr-title">{words().title}</h1>
      <PopTopPrinter>
        <LabelPrinterChip printer={work.printer} isLocked={isBusy} />
      </PopTopPrinter>

      <PopWorkerMissingBanner workerNo={workerNo} />

      <PuScreen className="pmr-body" actionBar={actionBar}>
        <PuCols variant="k2">
          <PuSection label={words().title} className="pmr-work" bodyClassName="pmr-work-body">
            <div className="pmr-scan-row">
              <PuScanField
                bare
                className="pmr-scan"
                label={t.scanLabel}
                value={work.scanText}
                done={lines.length > 0}
                error={error}
                pendingText={popScanPendingText({
                  isWorking: work.isLooking,
                  waitingCount: work.waitingCount,
                })}
                disabled={work.isSubmitting}
                manual={{ label: t.manualLabel }}
                inputRef={scanRef}
                onChange={work.changeScan}
                onSubmit={work.submitScan}
              />
              <PuButton
                className="pmr-find"
                icon="search"
                disabled={isBusy}
                onClick={() => {
                  setFindOpen(true);
                }}
              >
                {t.byWorkOrder}
              </PuButton>
            </div>
            <PopMissedScans codes={work.missedCodes} onDismiss={work.dismissMissed} />
            {work.isLooking ? <PuNote live>{t.looking}</PuNote> : null}
            {notice === null ? null : (
              <PuNote tone={notice.tone} live>
                {notice.text}
              </PuNote>
            )}
            {pendingCount > 0 ? <PuNote tone="warn">{t.pending(pendingCount)}</PuNote> : null}

            {lines.length === 0 ? (
              <PuEmpty icon="scan" title={t.emptyTitle} hint={t.emptyHint} />
            ) : (
              <>
                <div className="pmr-list-head">
                  <h2>{t.listTitle}</h2>
                  <span>{t.sum(lines.length, totalsOf(lines))}</span>
                </div>
                <LineTable
                  lines={lines}
                  selected={selected}
                  terminalWarehouseId={terminalWarehouseId}
                  isLocked={isBusy}
                  onSelect={work.select}
                  onRemove={work.remove}
                />
              </>
            )}
          </PuSection>

          <PuSection title={t.qtyLabel} className="pmr-qty" bodyClassName="pmr-qty-body" split>
            {current === null ? (
              <PuNote>{t.noLine}</PuNote>
            ) : (
              <div className="pmr-qty-main">
                <PuItemName code={current.itemCode} name={current.itemName} />
                <PuBigQty
                  unit={current.uomCode}
                  value={current.qtyText}
                  aria-label={t.qtyLabel}
                  target
                  need={current.qtyText === '' || currentProblem !== null}
                  {...puPadInputProps({
                    onKey: pressQtyKey,
                    onClearAll: clearQty,
                    disabled: isBusy,
                  })}
                />
                <span className="pmr-hint">
                  {qtyHintOf(
                    current.suggestedQty,
                    current.returnableQty,
                    current.uomCode,
                    current.fieldReturnQty,
                  )}
                </span>
                {leftQtyText === '' ? null : (
                  <PuButton
                    disabled={isBusy || current.qtyText === leftQtyText}
                    onMouseDown={(event) => {
                      event.preventDefault();
                    }}
                    onClick={() => {
                      changeQty(leftQtyText);
                      setFreshLotId(current.lotId);
                    }}
                  >
                    {current.fieldReturnQty === null
                      ? t.fillLeft(formatBaseQty(Number(leftQtyText), current.uomCode))
                      : t.fillFieldReturn(formatBaseQty(Number(leftQtyText), current.uomCode))}
                  </PuButton>
                )}
                {currentProblem === null ? null : (
                  <PuNote tone="bad">
                    {currentProblem === 'integer'
                      ? t.qtyInteger
                      : t.qtyOver(formatBaseQty(current.returnableQty, current.uomCode))}
                  </PuNote>
                )}
              </div>
            )}
            <div
              onMouseDown={(event) => {
                event.preventDefault();
              }}
            >
              <PuKeypad
                targetLabel={current === null ? null : t.qtyLabel}
                showTarget={false}
                decimal={decimal}
                disabled={isBusy}
                onKey={pressQtyKey}
                onClearAll={clearQty}
              />
            </div>
          </PuSection>
        </PuCols>
      </PuScreen>

      {isFindOpen ? (
        <FindByWorkOrderDialog
          onClose={() => {
            setFindOpen(false);
          }}
          onAdd={(line) => {
            setFindOpen(false);
            work.putLines([line]);
          }}
        />
      ) : null}
      <ReturnLabels work={work} />
    </main>
  );
};

const LineTable = ({
  lines,
  selected,
  terminalWarehouseId,
  isLocked,
  onSelect,
  onRemove,
}: {
  lines: readonly ReturnLine[];
  selected: number | null;
  terminalWarehouseId: number | null;
  isLocked: boolean;
  onSelect: (index: number) => void;
  onRemove: (index: number) => void;
}) => {
  const t = words().pop;
  const unitOf = useLotUnits(lines);

  return (
    <PuScrollList
      className="table"
      label={t.table.label}
      revealKey={selected === null ? null : (lines[selected]?.lotId ?? null)}
    >
      <div role="group" aria-label={t.table.label}>
        <table className="pu-table lg pick pmr-table">
          <colgroup>
            <col />
            <col className="pmr-col-lot" />
            <col className="pmr-col-dest" />
            <col className="pmr-col-qty" />
            <col className="pmr-col-remove" />
          </colgroup>
          <thead>
            <tr>
              <th>{t.table.item}</th>
              <th>{t.table.lotNo}</th>
              <th>{t.table.destination}</th>
              <th>{t.table.qty}</th>
              <th>{t.table.removeColumn}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line, index) => {
              const destination = destinationOf(line, terminalWarehouseId);

              return (
                <tr
                  key={line.lotId}
                  data-scroll-row={line.lotId}
                  className={index === selected ? 'is-open' : undefined}
                  aria-selected={index === selected}
                  onClick={
                    isLocked
                      ? undefined
                      : () => {
                          onSelect(index);
                        }
                  }
                >
                  <td>
                    <PuItemName code={line.itemCode} name={line.itemName} />
                  </td>
                  <td>
                    <PuLotNo lotNo={line.lotNo} unit={unitOf(line)} />
                    {line.pickedWorkOrderId === null ? null : (
                      <div>
                        <PuChip tone="info">{t.byWorkOrderChip}</PuChip>
                      </div>
                    )}
                  </td>
                  <td className="pmr-dest">
                    {destination.kind === 'staging' ? (
                      t.staging
                    ) : destination.kind === 'other' ? (
                      <PuChip tone="warn">{t.otherWarehouse(destination.warehouseName)}</PuChip>
                    ) : (
                      t.stagingOf(destination.warehouseName)
                    )}
                  </td>
                  <td className={puCx('num big', !isReady(line) && 'pmr-need')}>
                    {line.qtyText === ''
                      ? t.table.noQty
                      : formatBaseQty(Number(line.qtyText), line.uomCode)}
                  </td>
                  <td className="mid">
                    <PuRemoveButton
                      label={t.table.remove(line.lotNo)}
                      disabled={isLocked}
                      onClick={(event) => {
                        event.stopPropagation();
                        onRemove(index);
                      }}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </PuScrollList>
  );
};
