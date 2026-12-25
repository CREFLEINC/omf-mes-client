import { useQueryClient } from '@tanstack/react-query';
import { AlertBanner, Chip, IconButton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useMemo, useRef, useState } from 'react';

import { useBackStep } from '../../patterns/back-step';
import { Button } from '../../patterns/button';
import { Card } from '../../patterns/card';
import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { playErrorTone } from '../../patterns/error-tone';
import { signal } from '../../patterns/scan-feedback';
import { useScanQueue } from '../../patterns/scan-queue';
import { ScanZone } from '../../patterns/scan-zone';
import { uomLabelOf, useCustomerNames, useItemLabels, useUomCodes } from '../../patterns/masters';
import { useOnlineStatus } from '../../patterns/online-status';
import { createIdempotencyKey } from '../../patterns/outbox';
import { toApiError } from '../../patterns/request';
import { useScanField } from '../../patterns/use-scan-field';
import { useScreenTitle } from '../../patterns/screen-title';
import { useWorkerSession } from '../../patterns/worker-session';
import { CodeSheet } from './code-sheet';
import { LineSheet } from './line-sheet';
import { LineTally } from './line-tally';
import type { CodeFieldState } from './lot-row';
import { PickResult, type PickNotice } from './pick-result';
import { UnpickDialog } from './unpick-dialog';
import {
  activeLots,
  allPicked,
  codeProblem,
  inTerminalScope,
  isNotRejected,
  terminalShareDone,
  warehouseTagOf,
  partiesText,
  pickRejectionOf,
  replaceEffect,
  unpickRefusalOf,
  type ShipmentRequest,
  type ShipmentRequestLine,
  type ShipmentRequestLot,
  type UnpickReasonCode,
} from './picking';
import {
  LocalPickRejection,
  PickLineError,
  usePickLot,
  useReplaceLot,
  useSaveManagementCode,
  useTodayRequests,
  useUnpickLot,
} from './queries';
import './screen.css';
import '../../patterns/list-box.css';

const t = messages.productPicking;

interface CodeTarget {
  lotId: number;
  draft: string;
}

const useKeyRing = () => {
  const ring = useRef(new Map<string, string>());

  return {
    take: (target: string): string => {
      const found = ring.current.get(target);

      if (found !== undefined) {
        return found;
      }

      const key = createIdempotencyKey();
      ring.current.set(target, key);

      return key;
    },
    settle: (target: string, error?: unknown) => {
      if (error === undefined || toApiError(error).kind !== 'network') {
        ring.current.delete(target);
      }
    },
  };
};

export const ProductPickingScreen = () => {
  useScreenTitle(t.title);

  const online = useOnlineStatus();
  const { worker } = useWorkerSession();
  const today = useMemo(() => new Date(), []);
  const queries = useQueryClient();

  const [chosenId, setChosenId] = useState<number | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [notice, setNotice] = useState<PickNotice | null>(null);
  const [viewLineId, setViewLineId] = useState<number | null>(null);
  const [noticeKey, setNoticeKey] = useState(0);
  const [replaceTarget, setReplaceTarget] = useState<{
    lot: ShipmentRequestLot;
    line: ShipmentRequestLine;
  } | null>(null);
  const [unpickTarget, setUnpickTarget] = useState<{
    lot: ShipmentRequestLot;
    line: ShipmentRequestLine;
  } | null>(null);
  const [codeTarget, setCodeTarget] = useState<CodeTarget | null>(null);
  const [codeFailedLotId, setCodeFailedLotId] = useState<number | null>(null);
  const [otherQtyByLot, setOtherQtyByLot] = useState<ReadonlyMap<number, number>>(new Map());
  const [, setRetried] = useState(0);
  const keys = useKeyRing();

  const requests = useTodayRequests(today);
  const pick = usePickLot();
  const replace = useReplaceLot();
  const unpick = useUnpickLot();
  const saveCode = useSaveManagementCode();

  const target: ShipmentRequest | null =
    chosenId === null
      ? null
      : (requests.data?.find((each) => each.shipmentRequestId === chosenId) ?? null);
  const lines = target?.lines ?? [];
  const itemIds = (chosenId === null ? (requests.data ?? []) : target === null ? [] : [target])
    .flatMap((request) => request.lines ?? [])
    .map((line) => line.itemId);
  const items = useItemLabels(itemIds);
  const uoms = useUomCodes(true);
  const uomOf = (uomId: number) => uomLabelOf(uoms.data, uomId);
  const customers = useCustomerNames(true);
  const itemCodeOf = (itemId: number) => items.get(itemId)?.itemCode ?? `#${String(itemId)}`;

  const itemOf = (line: ShipmentRequestLine) => {
    const found = items.get(line.itemId);

    return {
      itemCode: found?.itemCode ?? line.itemCode,
      itemName: found?.itemName ?? line.itemName,
    };
  };

  const lineOfLot = (lotNo: string): ShipmentRequestLine | undefined =>
    lines.find((each) => activeLots(each).some((lot) => lot.lotNo === lotNo));

  const announce = (next: PickNotice) => {
    setNotice(next);
    setNoticeKey((key) => key + 1);
  };

  const duplicate = (lotNo: string, found: ShipmentRequestLine) => {
    signal('warn');
    announce({ kind: 'duplicate', lotNo, lineNo: found.lineNo });
  };

  const submitCode = async (lot: ShipmentRequestLot, value: string) => {
    if (worker === null || codeProblem(value) !== null) {
      return;
    }

    const ring = `code:${String(lot.shipmentRequestLotId)}:${value.trim()}`;
    setCodeFailedLotId(null);

    await saveCode
      .mutateAsync({
        lot,
        managementCode: value,
        workerNo: worker.workerNo,
        idempotencyKey: keys.take(ring),
      })
      .then(() => {
        keys.settle(ring);
        setCodeTarget(null);
      })
      .catch((error: unknown) => {
        keys.settle(ring, error);
        setCodeFailedLotId(lot.shipmentRequestLotId);
      });
  };

  const pickScanned = async (lotNo: string) => {
    if (target === null || worker === null) {
      return;
    }

    const already = lineOfLot(lotNo);

    if (already !== undefined) {
      duplicate(lotNo, already);
      return;
    }

    const ring = `pick:${String(target.shipmentRequestId)}:${lotNo}`;

    try {
      const result = await pick.mutateAsync({
        request: target,
        lotNo,
        workerNo: worker.workerNo,
        idempotencyKey: keys.take(ring),
      });

      keys.settle(ring);
      signal('confirm');
      announce({ kind: 'picked', result });

      const other = result.otherWarehouseQty;

      if (other !== undefined && other > 0) {
        setOtherQtyByLot((current) =>
          new Map(current).set(result.pickedLot.shipmentRequestLotId, other),
        );
      }
    } catch (error: unknown) {
      const cause = error instanceof PickLineError ? error.cause : error;
      keys.settle(ring, cause);
      const rejection =
        error instanceof LocalPickRejection ? null : pickRejectionOf(toApiError(cause));
      const known =
        rejection?.kind === 'code' && rejection.code === 'LOT_ALREADY_PICKED'
          ? lineOfLot(lotNo)
          : undefined;

      if (known !== undefined) {
        duplicate(lotNo, known);
        return;
      }

      playErrorTone();
      announce({
        kind: 'rejected',
        lotNo,
        line: error instanceof PickLineError ? error.line : null,
        rejection:
          error instanceof LocalPickRejection
            ? { kind: error.reason }
            : pickRejectionOf(toApiError(cause)),
      });
    }
  };

  const queuePick = useScanQueue(pickScanned);

  const takeScan = (value: string) => {
    setViewLineId(null);
    setCodeTarget(null);
    queuePick(value);
  };

  const scanField = useScanField({ onScan: takeScan });

  const confirmReplace = async () => {
    if (replaceTarget === null || target === null || worker === null) {
      return;
    }

    const { lot } = replaceTarget;
    const ring = `replace:${String(lot.shipmentRequestLotId)}`;
    setReplaceTarget(null);

    await replace
      .mutateAsync({
        shipmentRequestId: target.shipmentRequestId,
        lot,
        workerNo: worker.workerNo,
        idempotencyKey: keys.take(ring),
      })
      .then((result) => {
        keys.settle(ring);
        announce({ kind: 'replaced', lotNo: lot.lotNo, result });
      })
      .catch((error: unknown) => {
        keys.settle(ring, error);
        playErrorTone();
        announce({
          kind: 'replaceRefused',
          lotNo: lot.lotNo,
          notRejected: isNotRejected(toApiError(error)),
        });
      });
  };

  const confirmUnpick = async (reasonCode: UnpickReasonCode, reasonText: string) => {
    if (unpickTarget === null || target === null || worker === null) {
      return;
    }

    const { lot } = unpickTarget;
    const ring = `unpick:${String(lot.shipmentRequestLotId)}`;
    setUnpickTarget(null);

    await unpick
      .mutateAsync({
        shipmentRequestId: target.shipmentRequestId,
        lot,
        reasonCode,
        reasonText,
        workerNo: worker.workerNo,
        idempotencyKey: keys.take(ring),
      })
      .then((result) => {
        keys.settle(ring);
        announce({ kind: 'unpicked', lotNo: lot.lotNo, result });
      })
      .catch((error: unknown) => {
        keys.settle(ring, error);
        playErrorTone();
        announce({
          kind: 'unpickRefused',
          lotNo: lot.lotNo,
          ...unpickRefusalOf(toApiError(error)),
        });
      });
  };

  const leave = () => {
    setChosenId(null);
    setNotice(null);
    setCodeTarget(null);
    setViewLineId(null);
  };

  useBackStep(qrOpen, () => {
    setQrOpen(false);
  });
  useBackStep(!qrOpen && chosenId !== null, leave);
  useBackStep(!qrOpen && viewLineId !== null, () => {
    setViewLineId(null);
    setCodeTarget(null);
  });

  const retry = () => {
    setRetried((count) => count + 1);
    void queries.refetchQueries({ predicate: (query) => query.state.status === 'error' });
  };

  if (!online) {
    return (
      <div className="picking">
        <AlertBanner variant="warning" title={t.offline.title}>
          {t.offline.description}
        </AlertBanner>
        <Button className="picking__pick" variant="outlined" size="xl" onClick={retry}>
          {t.offline.retry}
        </Button>
      </div>
    );
  }

  const customerOf = (partnerId: number) => customers.data?.get(partnerId) ?? null;
  const namesOf = (request: ShipmentRequest) => ({
    customer: request.customer?.partnerName ?? customerOf(request.customerId),
    shipTo: request.shipTo?.partnerName ?? customerOf(request.shipToPartnerId),
  });

  if (target === null) {
    return (
      <div className="picking">
        <section className="picking__section">
          <h2>{t.requests.legend}</h2>
          {chosenId !== null && requests.isSuccess ? (
            <AlertBanner variant="warning" title={t.requests.dropped} />
          ) : null}
          {requests.isPending || (requests.isFetching && requests.data?.length === 0) ? (
            <p role="status">{t.requests.loading}</p>
          ) : null}
          {requests.isError ? <AlertBanner variant="error" title={t.requests.loadFailed} /> : null}
          {requests.isSuccess && !requests.isFetching && requests.data.length === 0 ? (
            <AlertBanner variant="info" title={t.requests.none}>
              {t.requests.scopeHidden}
            </AlertBanner>
          ) : null}
          <ul className="list-box list-box--rows">
            {(requests.data ?? []).map((request) => {
              const lotCount = (request.lines ?? []).reduce(
                (sum, line) => sum + activeLots(line).length,
                0,
              );
              const { customer, shipTo } = namesOf(request);
              const allLines = request.lines ?? [];
              const mine = allLines.filter(inTerminalScope);
              const otherPlant = allLines.filter(
                (line) => !inTerminalScope(line) && line.outOfScopeReason !== 'OTHER_WAREHOUSE',
              ).length;
              const otherWarehouse = allLines.filter(
                (line) => !inTerminalScope(line) && line.outOfScopeReason === 'OTHER_WAREHOUSE',
              ).length;

              return (
                <li key={request.shipmentRequestId}>
                  <Card
                    bordered
                    interactive
                    onClick={() => {
                      setChosenId(request.shipmentRequestId);
                      setNotice(null);
                      setCodeTarget(null);
                    }}
                  >
                    <Card.Body className="card-body picking__target">
                      <strong>{request.shipmentRequestNo}</strong>
                      {customer === null ? null : <p>{partiesText(customer, shipTo)}</p>}
                      <p className="picking__note">
                        {`${
                          request.salesOrderNo === null
                            ? t.requests.noSalesOrder
                            : t.requests.salesOrder(request.salesOrderNo)
                        }, ${t.requests.shipDate(request.requestedShipDate)}`}
                      </p>
                      {mine.map((line) => (
                        <p key={line.shipmentRequestLineId}>
                          {t.requests.lineSummaryAt(
                            line.lineNo,
                            itemCodeOf(line.itemId),
                            warehouseTagOf(line, t.warehouse),
                            String(line.pickedQty),
                            String(line.allocatedQty),
                          )}
                        </p>
                      ))}
                      {otherPlant === 0 ? null : (
                        <p className="picking__note">{t.requests.otherPlantLines(otherPlant)}</p>
                      )}
                      {otherWarehouse === 0 ? null : (
                        <p className="picking__note">
                          {t.requests.otherWarehouseLines(otherWarehouse)}
                        </p>
                      )}
                      <Chip status={lotCount === 0 ? 'idle' : 'info'}>
                        {lotCount === 0 ? t.requests.notStarted : t.requests.pickingLots(lotCount)}
                      </Chip>
                    </Card.Body>
                  </Card>
                </li>
              );
            })}
          </ul>
          {requests.isSuccess && requests.data.length > 0 ? (
            <p className="picking__note">{t.requests.completedHidden}</p>
          ) : null}
        </section>
      </div>
    );
  }

  const { customer: customerName, shipTo: shipToName } = namesOf(target);

  if (qrOpen) {
    return (
      <CodeSheet
        request={target}
        customerName={customerName === null ? null : partiesText(customerName, shipToName)}
        onClose={() => {
          setQrOpen(false);
        }}
      />
    );
  }

  const codeStateOf = (lot: ShipmentRequestLot): CodeFieldState => ({
    editing: codeTarget?.lotId === lot.shipmentRequestLotId,
    draft: codeTarget?.lotId === lot.shipmentRequestLotId ? codeTarget.draft : '',
    saving:
      saveCode.isPending &&
      saveCode.variables.lot.shipmentRequestLotId === lot.shipmentRequestLotId,
    failed: codeFailedLotId === lot.shipmentRequestLotId,
  });

  const viewedLine = lines.find((each) => each.shipmentRequestLineId === viewLineId) ?? null;
  const currentLineId = notice?.kind === 'picked' ? notice.result.line.shipmentRequestLineId : null;
  const duplicateLineId =
    notice?.kind === 'duplicate'
      ? (lines.find((each) => each.lineNo === notice.lineNo)?.shipmentRequestLineId ?? null)
      : null;
  const parties = customerName === null ? null : partiesText(customerName, shipToName);

  return (
    <div className="picking">
      <section className="picking__head" aria-label={target.shipmentRequestNo}>
        <div className="picking__head-text">
          <strong className="picking__head-no">{target.shipmentRequestNo}</strong>
          <Chip status={target.businessUnit === null ? 'warning' : 'idle'}>
            {target.businessUnit?.businessUnitName ?? t.request.noBusinessUnit}
          </Chip>
          <span className="picking__note">
            {[
              parties,
              target.salesOrderNo === null
                ? t.requests.noSalesOrder
                : t.requests.salesOrder(target.salesOrderNo),
              t.requests.shipDate(target.requestedShipDate),
            ]
              .filter((part): part is string => part !== null)
              .join(', ')}
          </span>
        </div>
        <Button
          variant="outlined"
          size="sm"
          onClick={() => {
            setQrOpen(true);
          }}
        >
          {t.request.showCode}
        </Button>
      </section>
      {requests.isError ? <AlertBanner variant="error" title={t.requests.loadFailed} /> : null}

      <ScanZone
        field={scanField}
        label={t.scan.label}
        prompt={t.scan.hint}
        tools={
          <IconButton
            icon={scanField.manual ? 'keyboard_return' : 'keyboard'}
            size="lg"
            aria-label={scanField.manual ? t.scan.manualSubmit : t.scan.manualLabel}
            onClick={scanField.manual ? scanField.submitManual : scanField.openManual}
          />
        }
      />

      <div role="status" className="picking__status">
        {pick.isPending ? <p data-full-lot={pick.variables.lotNo}>{t.scan.pending(pick.variables.lotNo)}</p> : null}
        {notice === null ? null : (
          <PickResult
            notice={notice}
            itemOf={(itemId) => items.get(itemId)}
            uomOf={uomOf}
            onRetry={queuePick}
          />
        )}
      </div>

      {allPicked(lines) ? (
        <AlertBanner variant="success" title={t.done.title}>
          {lines.some((line) =>
            activeLots(line).some((lot) => lot.oqcLotStatus === 'NOT_INSPECTED'),
          )
            ? t.done.nextWithOqc
            : t.done.nextShip}
        </AlertBanner>
      ) : terminalShareDone(lines) ? (
        <AlertBanner variant="info" title={t.warehouse.terminalDone}>
          {target.businessUnit === null || target.businessUnit === undefined
            ? t.warehouse.terminalDoneDetailNoUnit
            : t.warehouse.terminalDoneDetail(target.businessUnit.businessUnitName)}
        </AlertBanner>
      ) : null}

      <LineTally
        lines={lines}
        itemOf={itemOf}
        uomOf={uomOf}
        currentLineId={currentLineId}
        duplicateLineId={duplicateLineId}
        focusKey={notice === null ? null : noticeKey}
        onOpen={(lineId) => {
          setCodeTarget(null);
          setViewLineId(lineId);
        }}
      />

      {allPicked(lines) ? (
        <Button className="picking__pick" variant="filled" size="2xl" onClick={leave}>
          {t.done.finish}
        </Button>
      ) : (
        <Button className="picking__pick" variant="text" size="lg" onClick={leave}>
          {t.request.change}
        </Button>
      )}

      {viewedLine === null || replaceTarget !== null || unpickTarget !== null ? null : (
        <LineSheet
          line={viewedLine}
          item={itemOf(viewedLine)}
          uomOf={uomOf}
          codeStateOf={codeStateOf}
          otherQtyOf={(lot) => otherQtyByLot.get(lot.shipmentRequestLotId)}
          onReplace={(lot) => {
            setReplaceTarget({ lot, line: viewedLine });
          }}
          onUnpick={(lot) => {
            setUnpickTarget({ lot, line: viewedLine });
          }}
          onCodeEdit={(lot) => {
            setCodeFailedLotId(null);
            setCodeTarget({ lotId: lot.shipmentRequestLotId, draft: lot.managementCode ?? '' });
          }}
          onCodeDraft={(lot, value) => {
            setCodeTarget({ lotId: lot.shipmentRequestLotId, draft: value });
          }}
          onCodeCancel={() => {
            setCodeTarget(null);
          }}
          onCodeSave={(lot) => {
            void submitCode(lot, codeTarget?.draft ?? '');
          }}
          onDismiss={() => {
            setViewLineId(null);
            setCodeTarget(null);
          }}
        />
      )}

      {replaceTarget === null ? null : (
        <ConfirmDialog
          open
          title={<span data-full-lot={replaceTarget.lot.lotNo}>{t.replace.confirmTitle(replaceTarget.lot.lotNo)}</span>}
          cancelLabel={t.replace.cancel}
          proceedLabel={t.replace.proceed}
          onCancel={() => {
            setReplaceTarget(null);
          }}
          onProceed={() => void confirmReplace()}
        >
          {(() => {
            const effect = replaceEffect(replaceTarget.line, replaceTarget.lot);
            const uom = uomOf(replaceTarget.lot.uomId);

            return (
              <ul className="picking__effects">
                <li>
                  {t.replace.effectPicked(
                    String(replaceTarget.lot.pickedQty),
                    uom,
                    replaceTarget.line.lineNo,
                    String(effect.before),
                    String(effect.after),
                  )}
                </li>
                <li>{t.replace.effectDefect}</li>
                {effect.receive > 0 ? (
                  <li>
                    {t.replace.effectReceive(
                      replaceTarget.line.lineNo,
                      String(effect.receive),
                      uom,
                    )}
                  </li>
                ) : null}
                <li>{t.replace.irreversible}</li>
              </ul>
            );
          })()}
        </ConfirmDialog>
      )}
      {unpickTarget === null ? null : (
        <UnpickDialog
          lot={unpickTarget.lot}
          line={unpickTarget.line}
          uom={uomOf(unpickTarget.lot.uomId)}
          onCancel={() => {
            setUnpickTarget(null);
          }}
          onProceed={(reasonCode, reasonText) => void confirmUnpick(reasonCode, reasonText)}
        />
      )}
    </div>
  );
};
