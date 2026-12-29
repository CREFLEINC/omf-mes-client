import type { ManagedWarehouse } from '@omf-mes/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { AlertBanner, Icon, IconButton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import { useBackStep } from '../../patterns/back-step';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { Button } from '../../patterns/button';
import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { playErrorTone } from '../../patterns/error-tone';
import { signal } from '../../patterns/scan-feedback';
import { useScanQueue } from '../../patterns/scan-queue';
import { ScanZone } from '../../patterns/scan-zone';
import { uomLabelOf, useCustomerNames, useItemLabels, useUomCodes } from '../../patterns/masters';
import { useOnlineStatus } from '../../patterns/online-status';
import { createIdempotencyKey } from '../../patterns/outbox';
import { rowNumberStyle } from '../../patterns/row-number';
import { toApiError } from '../../patterns/request';
import { useScanField } from '../../patterns/use-scan-field';
import { useScreenTitle } from '../../patterns/screen-title';
import { SwitchWarehouseDialog, useWarehouseChoice } from '../../patterns/warehouse-choice';
import { useWorkerSession } from '../../patterns/worker-session';
import { confirmFailureOf, roleOf } from '../product-lot-split-confirm/confirm';
import { useConfirmSplit, useFindSplit } from '../product-lot-split-confirm/queries';
import { CodeSheet } from './code-sheet';
import { LineSheet } from './line-sheet';
import { LineTally } from './line-tally';
import type { CodeFieldState } from './lot-row';
import { PickCard, type PickNotice, type SplitPairNotice } from './pick-card';
import { UnpickDialog } from './unpick-dialog';
import {
  activeLots,
  allPicked,
  hasRemaining,
  codeProblem,
  inTerminalScope,
  isNotRejected,
  managedWarehouseFor,
  terminalShareDone,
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
  usePickPlaces,
  useReplaceLot,
  useSaveManagementCode,
  useCutOffReadCount,
  useTodayRequests,
  useUnpickLot,
} from './queries';
import './screen.css';
import '../../patterns/list-box.css';
import '../../patterns/list-title.css';
import '../../patterns/pda-table.css';

const t = messages.productPicking;
const splitText = messages.productLotSplitConfirm;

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
  const navigate = useNavigate();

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
  const { managed, change: changeWarehouse } = useWarehouseChoice();
  const [elsewhere, setElsewhere] = useState<{
    to: ManagedWarehouse;
    lotNo: string;
    itemId: number;
  } | null>(null);
  const [resuming, setResuming] = useState<{
    lotNo: string;
    itemId: number;
    warehouseId: number;
  } | null>(null);
  const keys = useKeyRing();

  const requests = useTodayRequests(today);
  const cutOffReadCount = useCutOffReadCount(today);
  const pick = usePickLot();
  const replace = useReplaceLot();
  const unpick = useUnpickLot();
  const saveCode = useSaveManagementCode();
  const findSplit = useFindSplit();
  const confirmSplit = useConfirmSplit();

  const target: ShipmentRequest | null =
    chosenId === null
      ? null
      : (requests.data?.find((each) => each.shipmentRequestId === chosenId) ?? null);
  const lines = target?.lines ?? [];
  const itemIds = (chosenId === null ? (requests.data ?? []) : target === null ? [] : [target])
    .flatMap((request) => request.lines ?? [])
    .map((line) => line.itemId);
  const items = useItemLabels(itemIds);
  const placesOf = usePickPlaces(lines);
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
    announce({ kind: 'duplicate', lotNo, line: found });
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

  const splitPairOf = async (lotNo: string): Promise<SplitPairNotice | null> => {
    const split = await findSplit.mutateAsync(lotNo).catch(() => null);
    const scanned = split === null ? null : roleOf(split, lotNo);

    return split === null || scanned === null || split.status === 'CONFIRMED'
      ? null
      : { kind: 'splitPair', lotNo, split, scanned, trouble: null };
  };

  const pickLot = async (lotNo: string) => {
    if (target === null || worker === null) {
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

      const refusedItemId =
        error instanceof LocalPickRejection && error.reason === 'outOfScope'
          ? error.itemId
          : error instanceof PickLineError &&
              rejection?.kind === 'code' &&
              rejection.code === 'LOT_NOT_IN_LINE_WAREHOUSE'
            ? error.line.itemId
            : null;
      const lotWarehouses = rejection?.kind === 'code' ? rejection.warehouses : undefined;
      const to =
        refusedItemId === null
          ? null
          : managedWarehouseFor(
              lines,
              refusedItemId,
              lotWarehouses === undefined
                ? managed
                : managed.filter((each) =>
                    lotWarehouses.some((at) => at.warehouseId === each.warehouseId),
                  ),
            );

      if (refusedItemId !== null && to !== null) {
        setNotice(null);
        setElsewhere({ to, lotNo, itemId: refusedItemId });
        return;
      }

      const pair =
        rejection?.kind === 'code' && rejection.code === 'LOT_SPLIT_UNCONFIRMED'
          ? await splitPairOf(lotNo)
          : null;

      if (pair !== null) {
        announce(pair);
        return;
      }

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

  const confirmPair = async (pair: SplitPairNotice) => {
    if (worker === null) {
      return;
    }

    const { split } = pair;
    const ring = `split:${String(split.productLotSplitId)}`;

    try {
      await confirmSplit.mutateAsync({
        split,
        lotIds: [split.parentLot.lotId, split.childLot.lotId],
        workerNo: worker.workerNo,
        idempotencyKey: keys.take(ring),
      });
      keys.settle(ring);
    } catch (error: unknown) {
      keys.settle(ring, error);
      const failure = confirmFailureOf(toApiError(error));

      if (failure !== 'already') {
        playErrorTone();
        announce({ ...pair, trouble: failure });
        return;
      }
    }

    await pickLot(pair.lotNo);
  };

  const takeLot = async (lotNo: string) => {
    if (notice?.kind === 'splitPair') {
      const role = roleOf(notice.split, lotNo);

      if (role === notice.scanned) {
        signal('warn');
        return;
      }
      if (role !== null) {
        await confirmPair(notice);
        return;
      }
    }

    const already = lineOfLot(lotNo);

    if (already !== undefined) {
      duplicate(lotNo, already);
      return;
    }

    await pickLot(lotNo);
  };

  const queuePick = useScanQueue(takeLot);

  const takeScan = (value: string) => {
    setViewLineId(null);
    setCodeTarget(null);
    setResuming(null);
    queuePick(value);
  };

  const isResumable =
    resuming !== null &&
    (target?.lines ?? []).some(
      (line) =>
        inTerminalScope(line) &&
        line.itemId === resuming.itemId &&
        line.warehouse?.warehouseId === resuming.warehouseId,
    );

  useEffect(() => {
    if (!isResumable || resuming === null) return;
    setResuming(null);
    queuePick(resuming.lotNo);
  }, [isResumable, queuePick, resuming]);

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
    setResuming(null);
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
          <h2 className="list-title">
            {t.requests.legend}
            {requests.data === undefined ? null : (
              <span className="list-title__count">{requests.data.length}</span>
            )}
            <Button
              className="list-title__side"
              variant="outlined"
              size="sm"
              onClick={() => void navigate('/product-lot-split-confirm')}
            >
              {splitText.title}
            </Button>
          </h2>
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
          {(requests.data ?? []).length === 0 ? null : (
            <div className="list-box">
              <table className="pda-table" style={rowNumberStyle((requests.data ?? []).length)}>
                <colgroup>
                  <col className="pda-table__col-no" />
                  <col />
                  <col className="picking__col-state" />
                  <col className="picking__col-sum" />
                  <col className="pda-table__col-go" />
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col" className="pda-table__no">
                      {t.requests.columns.no}
                    </th>
                    <th scope="col">{t.requests.columns.request}</th>
                    <th scope="col">{t.requests.columns.state}</th>
                    <th scope="col" className="pda-table__num">
                      {t.requests.columns.sum}
                    </th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {(requests.data ?? []).map((request, index) => {
                    const { customer, shipTo } = namesOf(request);
                    const allLines = request.lines ?? [];
                    const mine = allLines.filter(inTerminalScope);
                    const started = allLines.some((line) => activeLots(line).length > 0);
                    const otherPlant = allLines.filter(
                      (line) =>
                        !inTerminalScope(line) && line.outOfScopeReason !== 'OTHER_WAREHOUSE',
                    ).length;
                    const otherWarehouse = allLines.filter(
                      (line) =>
                        !inTerminalScope(line) && line.outOfScopeReason === 'OTHER_WAREHOUSE',
                    ).length;
                    const outside = [
                      otherPlant === 0 ? null : t.requests.otherPlantLines(otherPlant),
                      otherWarehouse === 0 ? null : t.requests.otherWarehouseLines(otherWarehouse),
                    ].filter((part): part is string => part !== null);
                    const open = () => {
                      setChosenId(request.shipmentRequestId);
                      setNotice(null);
                      setCodeTarget(null);
                    };

                    return (
                      <Fragment key={request.shipmentRequestId}>
                        <tr
                          data-open="true"
                          data-has-note={outside.length === 0 ? undefined : 'true'}
                          onClick={open}
                        >
                          <td className="pda-table__no">{index + 1}</td>
                          <td>
                            <button
                              type="button"
                              className="pda-table__open"
                              onClick={(event) => {
                                event.stopPropagation();
                                open();
                              }}
                            >
                              <span className="pda-table__code">{request.shipmentRequestNo}</span>
                              <span className="pda-table__sub">
                                {[
                                  customer === null ? null : partiesText(customer, shipTo),
                                  request.requestedShipDate.slice(5),
                                ]
                                  .filter((part): part is string => part !== null)
                                  .join(' ')}
                              </span>
                            </button>
                          </td>
                          <td className={started ? 'pda-table__strong' : 'pda-table__muted'}>
                            {started ? t.requests.picking : t.requests.notStarted}
                          </td>
                          <td className="pda-table__num">
                            {mine
                              .reduce((sum, line) => sum + line.pickedQty, 0)
                              .toLocaleString('ko-KR')}
                            <small>
                              /
                              {mine
                                .reduce((sum, line) => sum + line.allocatedQty, 0)
                                .toLocaleString('ko-KR')}
                            </small>
                          </td>
                          <td className="pda-table__go">
                            <Icon name="chevron_right" size={20} />
                          </td>
                        </tr>
                        {outside.length === 0 ? null : (
                          <tr className="pda-table__note" data-open="true" onClick={open}>
                            <td />
                            <td colSpan={4}>{outside.join(', ')}</td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {cutOffReadCount === null ? null : (
            <p className="list-cut-off">{t.requests.cutOff(cutOffReadCount)}</p>
          )}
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
  const parties = customerName === null ? null : partiesText(customerName, shipToName);
  const finished = allPicked(lines);
  const nextLine = lines.find((line) => inTerminalScope(line) && hasRemaining(line)) ?? null;
  const closing = finished
    ? {
        title: t.done.title,
        detail: lines.some((line) =>
          activeLots(line).some((lot) => lot.oqcLotStatus === 'NOT_INSPECTED'),
        )
          ? t.done.nextWithOqc
          : t.done.nextShip,
      }
    : terminalShareDone(lines, managed)
      ? {
          title: t.warehouse.terminalDone,
          detail:
            target.businessUnit === null || target.businessUnit === undefined
              ? t.warehouse.terminalDoneDetailNoUnit
              : t.warehouse.terminalDoneDetail(target.businessUnit.businessUnitName),
        }
      : null;
  const pickedLine = notice?.kind === 'picked' ? notice.result.line : null;
  const isOver = pickedLine !== null && closing === null && pickedLine.overQty > 0;
  const warnedLine = notice?.kind === 'duplicate' ? notice.line : isOver ? pickedLine : null;
  const currentLine = notice === null ? nextLine : isOver ? null : pickedLine;
  const pendingText = pick.isPending
    ? { title: t.scan.sending, lotNo: pick.variables.lotNo }
    : confirmSplit.isPending
      ? { title: splitText.scan.confirming, lotNo: null }
      : null;

  return (
    <div className={finished ? 'picking with-bottom-action-bar' : 'picking'}>
      <ScanZone field={scanField} label={t.scan.label} prompt={t.scan.prompt} />

      {requests.isError ? <AlertBanner variant="error" title={t.requests.loadFailed} /> : null}

      <PickCard
        pending={pendingText}
        notice={notice}
        nextLine={nextLine}
        closing={closing}
        itemOf={itemOf}
        placesOf={placesOf}
        uomOf={uomOf}
        onRetry={queuePick}
      />

      <LineTally
        lines={lines}
        managed={managed}
        placesOf={placesOf}
        fillAboveBar={finished}
        itemOf={itemOf}
        uomOf={uomOf}
        currentLineId={currentLine?.shipmentRequestLineId ?? null}
        warnedLineId={warnedLine?.shipmentRequestLineId ?? null}
        focusKey={notice === null ? null : noticeKey}
        onOpen={(lineId) => {
          setCodeTarget(null);
          setViewLineId(lineId);
        }}
      />

      <section className="picking-request" aria-label={target.shipmentRequestNo}>
        <div className="picking-request__facts">
          <p>{[target.shipmentRequestNo, parties].filter((part) => part !== null).join(' ')}</p>
          <p>
            {[
              `${t.request.shipDate} ${target.requestedShipDate.slice(5)}`,
              `${t.request.salesOrder} ${target.salesOrderNo ?? t.request.none}`,
              target.businessUnit?.businessUnitName ?? t.request.noBusinessUnit,
            ].map((fact) => (
              <span key={fact}>{fact}</span>
            ))}
          </p>
        </div>
        <IconButton
          icon="qr_code_2"
          size="lg"
          className="picking-request__code"
          aria-label={t.request.showCode}
          onClick={() => {
            setQrOpen(true);
          }}
        />
      </section>

      {finished ? <BottomActionBar primary={{ label: t.done.finish, onClick: leave }} /> : null}

      {viewedLine === null || replaceTarget !== null || unpickTarget !== null ? null : (
        <LineSheet
          line={viewedLine}
          item={itemOf(viewedLine)}
          places={placesOf(viewedLine)}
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
          title={
            <span data-full-lot={replaceTarget.lot.lotNo}>
              {t.replace.confirmTitle(replaceTarget.lot.lotNo)}
            </span>
          }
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
      {elsewhere === null ? null : (
        <SwitchWarehouseDialog
          to={elsewhere.to}
          scanned="line"
          losesWork={false}
          onCancel={() => {
            setElsewhere(null);
          }}
          onProceed={() => {
            setElsewhere(null);
            setResuming({
              lotNo: elsewhere.lotNo,
              itemId: elsewhere.itemId,
              warehouseId: elsewhere.to.warehouseId,
            });
            changeWarehouse(elsewhere.to.warehouseId);
          }}
        />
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
