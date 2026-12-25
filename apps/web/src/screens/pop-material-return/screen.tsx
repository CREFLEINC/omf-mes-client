import { isForbidden, type ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router';

import { useApiClient } from '../../patterns/api-context';
import { formatBaseQty, isCountUom } from '../../patterns/package-qty';
import { useAccessiblePopScreens } from '../../patterns/pop-access';
import { usePopIdentity } from '../../patterns/pop-identity';
import { POP_HOME_PATH } from '../../patterns/pop-screen-catalog';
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
import { toApiError } from '../../patterns/request';
import { PrinterChip } from '../pop-material-lot-label/printer-chip';
import {
  choosePrinter,
  rememberPrinterName,
  storedPrinterName,
} from '../pop-material-lot-label/printer-choice';
import { usePrinters, useShellSelectsPrinter } from '../pop-material-lot-label/queries';
import { FindByWorkOrderDialog } from './find-by-wo';
import { ReturnLabelDialog, type LabelOutcome } from './label-dialog';
import { RelabelDialog, relabelOutcomeOf } from './relabel-dialog';
import { useReturnLabelPrint, type ReturnLabelLot } from '../../patterns/return-label-print';
import {
  addLine,
  canSubmit,
  blockedReasonOf,
  lineDefaultQtyText,
  destinationOf,
  isReady,
  lineIndexOfField,
  lineOf,
  qtyHintOf,
  relabelLotsOf,
  qtyProblemOf,
  removeLine,
  totalsOf,
  typeQtyKey,
  type ReturnLine,
} from './lines';
import { useReceiveMaterialReturn } from './mutations';
import { drainMaterialReturns, pendingMaterialReturnCount } from './outbox';
import { useReturnLookup, useTerminalWarehouse } from './queries';
import { returnReasonOf } from './reason';
import './uniform.css';

const words = () => messages.materialReturn;

interface Notice {
  tone: 'ok' | 'warn' | 'bad';
  text: string;
}

const lookupErrorOf = (error: ApiError, lotNo: string): string => {
  const t = words().pop;
  if (isForbidden(error)) return t.forbidden;
  if (error.kind !== 'network' && error.status === 404) return t.notFound(lotNo);

  return returnReasonOf(error) ?? t.lookupFailed;
};

export const receivedWarehousesOf = (lines: readonly ReturnLine[]): string =>
  [...new Set(lines.map((line) => line.issueWarehouse.warehouseName))].join(', ');

export const doneTextOf = (
  sent: readonly ReturnLine[],
  resultLines: readonly { lotId: number; putawayTaskId?: number | null }[],
  count: number,
): string => {
  const t = words().pop;
  /* 한 LOT 이 W/O 몫마다 반납 줄 여럿으로 나뉘면 적치 지시는 첫 줄에만 걸린다(서버 #489) — 지시가 한 줄도 없는 LOT 만 창고 전체다. */
  const staged = new Set(
    resultLines.filter((line) => (line.putawayTaskId ?? null) !== null).map((line) => line.lotId),
  );
  const whole = new Set(
    resultLines.filter((line) => !staged.has(line.lotId)).map((line) => line.lotId),
  );
  const stagedIn = receivedWarehousesOf(sent.filter((line) => !whole.has(line.lotId)));
  const wholeIn = receivedWarehousesOf(sent.filter((line) => whole.has(line.lotId)));
  if (wholeIn === '') return stagedIn === '' ? t.done(count) : t.doneIn(count, stagedIn);
  return stagedIn === '' ? t.doneWhole(count, wholeIn) : t.doneMixed(count, wholeIn, stagedIn);
};

/**
 * 반납 응답 줄을 LOT 하나씩으로 모은다 — 일부 넘긴 LOT 은 반납 한 줄이 가진 W/O 마다 응답 줄 여럿이 된다(서버 #489).
 * 건수·라벨 미발행 안내는 LOT 단위다(수량은 그 LOT 줄들의 합).
 */
export const returnedLotsOf = (
  resultLines: readonly { lotId: number; returnQty: number; labelUnprinted?: boolean | null }[],
): { lotId: number; qty: number; labelUnprinted: boolean }[] => {
  const byLot = new Map<number, { lotId: number; qty: number; labelUnprinted: boolean }>();
  for (const line of resultLines) {
    const seen = byLot.get(line.lotId);
    byLot.set(line.lotId, {
      lotId: line.lotId,
      qty: (seen?.qty ?? 0) + line.returnQty,
      labelUnprinted: (seen?.labelUnprinted ?? false) || line.labelUnprinted === true,
    });
  }
  return [...byLot.values()];
};

const rejectedLineOf = (error: ApiError): number | null =>
  error.kind === 'validation' || error.kind === 'stateLocked'
    ? (error.errors.map((item) => lineIndexOfField(item.field)).find((index) => index !== null) ??
      null)
    : null;

export const PopMaterialReturnScreen = () => {
  const access = useAccessiblePopScreens();
  const decided = access.state === 'ready' || access.state === 'empty';

  if (decided && !access.screens.some((screen) => screen.code === RETURN_SCREEN_CODE)) {
    return <Navigate to={POP_HOME_PATH} replace />;
  }

  return <ReturnWork />;
};

const RETURN_SCREEN_CODE = 'P-01-03';

const ReturnWork = () => {
  const t = words().pop;
  const { client } = useApiClient();
  const { workerNo, terminalId, plantId = null } = usePopIdentity();

  const printers = usePrinters();
  const printerSelectable = useShellSelectsPrinter();
  const isPrinterSelectable = printerSelectable.data === true;
  const [pickedPrinter, setPickedPrinter] = useState<string | null>(null);
  const [rememberedPrinter] = useState(storedPrinterName);
  const headPrinter = choosePrinter(
    printers.data ?? [],
    pickedPrinter,
    isPrinterSelectable ? rememberedPrinter : null,
  ).printer;

  const terminal = useTerminalWarehouse(terminalId);
  const terminalWarehouseId = terminal.data?.warehouseId ?? null;

  const lookup = useReturnLookup();
  const receive = useReceiveMaterialReturn();

  const [scanText, setScanText] = useState('');
  const scanRef = useRef<HTMLInputElement>(null);
  const [lines, setLines] = useState<ReturnLine[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [freshLotId, setFreshLotId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [isFindOpen, setFindOpen] = useState(false);
  const [labelLots, setLabelLots] = useState<{ lotId: number; qty: number }[] | null>(null);
  const [pendingCount, setPendingCount] = useState(pendingMaterialReturnCount);
  /** 받은 수량이 생산 POP 반납 라벨과 다른 LOT(#2772) — 미발행 라벨 창이 닫힌 뒤 띄운다. */
  const [relabel, setRelabel] = useState<{
    lots: ReturnLabelLot[];
    uomCodes: ReadonlyMap<number, string>;
  } | null>(null);
  const relabelPrint = useReturnLabelPrint(workerNo, plantId);

  const isBusy = lookup.isPending || receive.isPending;
  const current = selected === null ? null : (lines[selected] ?? null);
  const currentProblem = current === null ? null : qtyProblemOf(current);
  const isSubmittable = canSubmit(lines) && workerNo !== null && !isBusy;

  const isDialogOpen = isFindOpen || labelLots !== null;
  useEffect(() => {
    if (!isBusy && !isDialogOpen) scanRef.current?.focus();
  }, [isBusy, isDialogOpen]);

  const drain = useCallback(() => {
    if (pendingMaterialReturnCount() === 0) return;
    void drainMaterialReturns(client)
      .then((result) => {
        setPendingCount(pendingMaterialReturnCount());
        if (result.lastRejection !== null) {
          const reason = returnReasonOf(result.lastRejection);
          setNotice({
            tone: 'bad',
            text: reason === null ? words().pop.rejectedNoReason : words().pop.rejected(reason),
          });
        }
      })
      .catch(() => {
        setPendingCount(pendingMaterialReturnCount());
      });
  }, [client]);

  useEffect(() => {
    if (globalThis.navigator.onLine) drain();
    globalThis.addEventListener('online', drain);
    return () => {
      globalThis.removeEventListener('online', drain);
    };
  }, [drain]);

  const putLine = (line: ReturnLine): void => {
    const next = addLine(lines, line);
    setLines(next.lines);
    setSelected(next.selected);
  };

  const submitScan = (value: string): void => {
    const lotNo = value.trim();
    if (lotNo === '' || isBusy) return;

    setScanText('');
    setError(null);
    setNotice(null);
    lookup.mutate(lotNo, {
      onSuccess: (found) => {
        const line = lineOf(found);
        if (line.qtyText !== '' && !lines.some((each) => each.lotId === line.lotId)) {
          setFreshLotId(line.lotId);
        }
        putLine(line);
      },
      onError: (cause) => {
        setError(lookupErrorOf(toApiError(cause), lotNo));
      },
    });
  };

  const changeQty = (text: string): void => {
    if (selected === null) return;
    setLines((all) => all.map((line, at) => (at === selected ? { ...line, qtyText: text } : line)));
    setError(null);
  };

  const clearAll = (): void => {
    setLines([]);
    setSelected(null);
    setError(null);
  };

  const submit = (): void => {
    if (!isSubmittable || workerNo === null) return;

    setError(null);
    setNotice(null);
    const sent = lines;
    receive.mutate(
      { lines: sent, workerNo },
      {
        onSuccess: (outcome) => {
          clearAll();
          setScanText('');
          if (outcome.kind === 'queued') {
            setPendingCount(pendingMaterialReturnCount());
            setNotice({ tone: 'warn', text: t.queued });
            return;
          }
          const resultLines = outcome.result.lines ?? [];
          const returned = returnedLotsOf(resultLines);
          const count = returned.length || sent.length;
          setNotice({ tone: 'ok', text: doneTextOf(sent, resultLines, count) });
          const unprinted = returned
            .filter((lot) => lot.labelUnprinted)
            .map((lot) => ({ lotId: lot.lotId, qty: lot.qty }));
          if (unprinted.length > 0) setLabelLots(unprinted);
          const unprintedIds = new Set(unprinted.map((lot) => lot.lotId));
          const changed = relabelLotsOf(sent, returned).filter(
            (lot) => !unprintedIds.has(lot.lotId),
          );
          if (changed.length > 0) {
            setRelabel({
              lots: changed,
              uomCodes: new Map(sent.map((line) => [line.lotId, line.uomCode])),
            });
          }
        },
        onError: (cause) => {
          const apiError = toApiError(cause);
          if (isForbidden(apiError)) {
            setError(t.forbidden);
            return;
          }
          const index = rejectedLineOf(apiError);
          if (index !== null && index < lines.length) setSelected(index);
          setError(
            returnReasonOf(apiError, (at) => (at === null ? '' : (sent[at]?.uomCode ?? ''))) ??
              t.submitFailed,
          );
        },
      },
    );
  };

  const printRelabel = async (lots: readonly ReturnLabelLot[]): Promise<void> => {
    const r = words().relabel;
    const outcome = relabelOutcomeOf(await relabelPrint.print(lots));
    setRelabel(null);
    if (outcome.kind === 'printed') setNotice({ tone: 'ok', text: r.printed(outcome.count) });
    if (outcome.kind === 'failed') {
      setNotice({
        tone: 'bad',
        text: outcome.reason === null ? r.failedNoReason : r.failed(outcome.reason),
      });
    }
  };

  const finishLabels = (outcome: LabelOutcome): void => {
    const l = words().label;
    setLabelLots(null);
    if (outcome.kind === 'printed') setNotice({ tone: 'ok', text: l.printed(outcome.count) });
    if (outcome.kind === 'failed') {
      setNotice({
        tone: 'bad',
        text: outcome.reason === null ? l.failedNoReason : l.failed(outcome.reason),
      });
    }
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
      <PuButton icon="reset" disabled={lines.length === 0 || isBusy} onClick={clearAll}>
        {t.clear}
      </PuButton>
      <PuButton variant="primary" icon="check" disabled={!isSubmittable} onClick={submit}>
        {receive.isPending ? t.submitting : t.submit(lines.length)}
      </PuButton>
    </PuActionBar>
  );

  return (
    <main className="pop-ui pu-wh pmr-screen" aria-label={words().title}>
      <h1 className="pmr-title">{words().title}</h1>
      <PopTopPrinter>
        <PrinterChip
          printers={printers.data}
          selected={headPrinter}
          isLoading={printers.isPending}
          isError={printers.isError}
          isLocked={isBusy}
          onRetry={() => {
            void printers.refetch();
          }}
          onSelect={(name) => {
            setPickedPrinter(name);
            rememberPrinterName(name);
          }}
        />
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
                value={scanText}
                done={lines.length > 0}
                error={error}
                disabled={isBusy}
                manual={{ label: t.manualLabel }}
                inputRef={scanRef}
                onChange={(value) => {
                  setScanText(value);
                  setError(null);
                }}
                onSubmit={submitScan}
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
            {lookup.isPending ? <PuNote live>{t.looking}</PuNote> : null}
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
                  onSelect={setSelected}
                  onRemove={(index) => {
                    const next = removeLine(lines, index, selected);
                    setLines(next.lines);
                    setSelected(next.selected);
                  }}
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
            setError(null);
            setNotice(null);
            putLine(line);
          }}
        />
      ) : null}
      {labelLots === null ? null : (
        <ReturnLabelDialog
          lots={labelLots}
          plantId={plantId}
          workerNo={workerNo}
          printer={{
            printerName: headPrinter?.printerName ?? null,
            shellPrinterName: isPrinterSelectable ? (headPrinter?.printerName ?? null) : null,
          }}
          onDone={finishLabels}
        />
      )}
      {labelLots === null && relabel !== null ? (
        <RelabelDialog
          lots={relabel.lots}
          uomCodeOf={(lotId) => relabel.uomCodes.get(lotId) ?? ''}
          isPrinting={relabelPrint.isPrinting}
          canPrint={workerNo !== null}
          onPrint={() => {
            void printRelabel(relabel.lots);
          }}
          onLater={() => {
            setRelabel(null);
          }}
        />
      ) : null}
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
                    <PuLotNo lotNo={line.lotNo} />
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
