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
  PuButton,
  PuChip,
  PuCols,
  PuEmpty,
  PuField,
  PuInput,
  PuKeypad,
  PuNote,
  PuRemoveButton,
  PuScanField,
  PuScreen,
  PuSection,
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
import {
  addLine,
  canSubmit,
  destinationOf,
  lineIndexOfField,
  lineOf,
  qtyHintOf,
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
        <PuButton icon="reset" disabled={lines.length === 0 || isBusy} onClick={clearAll}>
          {t.clear}
        </PuButton>
      }
    >
      <PuButton variant="primary" icon="check" disabled={!isSubmittable} onClick={submit}>
        {receive.isPending ? t.submitting : t.submit(lines.length)}
      </PuButton>
    </PuActionBar>
  );

  return (
    <main className="pop-ui pmr-screen" aria-label={words().title}>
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
                <p className="pmr-sum">{t.sum(lines.length, totalsOf(lines))}</p>
              </>
            )}
          </PuSection>

          <PuSection title={t.qtyLabel} className="pmr-qty" bodyClassName="pmr-qty-body" split>
            {current === null ? (
              <PuNote>{t.noLine}</PuNote>
            ) : (
              <div className="pmr-qty-main">
                <PuField label={t.qtyLabel} required>
                  <div className="pu-row">
                    <PuInput
                      value={current.qtyText}
                      aria-label={t.qtyLabel}
                      numeric
                      target
                      need={current.qtyText === ''}
                      {...puPadInputProps({
                        onKey: pressQtyKey,
                        onClearAll: clearQty,
                        disabled: isBusy,
                      })}
                    />
                    <span className="pu-unit">{current.uomCode}</span>
                  </div>
                </PuField>
                <span className="pmr-hint">
                  {qtyHintOf(current.suggestedQty, current.returnableQty, current.uomCode)}
                </span>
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
    <div className="pu-table-wrap pmr-table" role="group" aria-label={t.table.label}>
      <table className="pu-table">
        <thead>
          <tr>
            <th className="fit num">{t.table.no}</th>
            <th>{t.table.item}</th>
            <th>{t.table.lotNo}</th>
            <th className="fit num">{t.table.returnable}</th>
            <th className="fit num">{t.table.qty}</th>
            <th className="fit">{t.table.destination}</th>
            <th className="fit mid" />
          </tr>
        </thead>
        <tbody>
          {lines.map((line, index) => {
            const destination = destinationOf(line, terminalWarehouseId);

            return (
              <tr
                key={line.lotId}
                className={index === selected ? 'is-pick is-selected' : 'is-pick'}
                aria-selected={index === selected}
                onClick={
                  isLocked
                    ? undefined
                    : () => {
                        onSelect(index);
                      }
                }
              >
                <td className="fit num">{index + 1}</td>
                <td className="pmr-two" title={`${line.itemCode} ${line.itemName}`}>
                  <b className="pu-mono">{line.itemCode}</b>
                  <span className="pmr-sub">{line.itemName}</span>
                </td>
                <td className="pmr-lotcol">
                  <span className="pu-mono pmr-lotno">{line.lotNo}</span>
                  {line.pickedWorkOrderId === null ? null : (
                    <PuChip tone="info">{t.byWorkOrderChip}</PuChip>
                  )}
                </td>
                <td className="fit num">{formatBaseQty(line.returnableQty, line.uomCode)}</td>
                <td className="fit num pmr-qtycell">
                  <b>{line.qtyText === '' ? '' : line.qtyText}</b>
                </td>
                <td className="fit">
                  {destination.kind === 'staging' ? (
                    <PuChip>{t.staging}</PuChip>
                  ) : destination.kind === 'other' ? (
                    <PuChip tone="warn">{t.otherWarehouse(destination.warehouseName)}</PuChip>
                  ) : (
                    <PuChip>{t.stagingOf(destination.warehouseName)}</PuChip>
                  )}
                </td>
                <td className="fit mid">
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
  );
};
