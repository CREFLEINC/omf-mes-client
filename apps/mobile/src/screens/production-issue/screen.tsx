import { requestNoOf } from '@omf-mes/api-client';
import { AlertBanner } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { useBackStep } from '../../patterns/back-step';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { playErrorTone } from '../../patterns/error-tone';
import { FailureBanner } from '../../patterns/failure-banner';
import { FitName } from '../../patterns/fit-name';
import { useHeldRequest } from '../../patterns/idempotency';
import { useLoadFailure } from '../../patterns/load-failure';
import { useLocationNameOf } from '../../patterns/locations';
import { readLocal, writeLocal } from '../../patterns/local-store';
import { useLotUnits } from '../../patterns/lot-unit';
import { findLot, type Lot } from '../../patterns/lots';
import { useOnlineStatus } from '../../patterns/online-status';
import { PlaceDialog } from '../../patterns/place-dialog';
import { plantToday } from '../../patterns/plant-time';
import { signal } from '../../patterns/scan-feedback';
import { useScanQueue } from '../../patterns/scan-queue';
import { Steady } from '../../patterns/steady';
import { ScanZone } from '../../patterns/scan-zone';
import { ResultHead } from '../../patterns/result-head';
import {
  FoundShortageDialog,
  RecordShortageDialog,
  ShortageControls,
  type ShortageTarget,
} from '../../patterns/stock-shortage';
import { useScreenTitle } from '../../patterns/screen-title';
import { QtyTotal, WorkCard } from '../../patterns/work-card';
import '../../patterns/place-row.css';
import '../../patterns/list-title.css';
import { useScanField } from '../../patterns/use-scan-field';
import { WorkResult, useWorkResult, workedItemsText } from '../../patterns/work-result';
import { useWorkerSession } from '../../patterns/worker-session';
import { IssueCancelPanel } from '../material-picking/issue-cancel-panel';
import {
  AlreadySheet,
  HeldSheet,
  IncompleteSheet,
  PickedSheet,
  UnpickedSheet,
} from './complete-dialogs';
import { ItemTable, LotSheet } from './item-table';
import {
  completeStateOf,
  completionFailureOf,
  droppedLotsOf,
  isBlockedOffline,
  itemRowsOf,
  listScopeOf,
  pickedItemCountOf,
  pickedLotsOf,
  pickRejectionText,
  previewGroupsOf,
  qtyText,
  nextLocationOf,
  wholeLotFailureOf,
  type Blocker,
  type ItemRow,
  type LotRow,
  type OrderDetail,
  type Preview,
  type ShortagePlace,
  type WholeLotItem,
} from './model';
import { OrderList } from './order-list';
import {
  CHOSEN_WAREHOUSE_KEY,
  productionIssueKeys,
  useCompleteOrder,
  useCompletionPreview,
  useDeviceWarehouse,
  usePickLot,
  useUnpickLot,
  useWarehouseFacts,
  useWholeLotOrder,
  useWholeLotOrders,
} from './queries';
import './screen.css';
import '../../patterns/list-box.css';

const t = messages.productionIssue;
const wr = messages.workResult;

interface Banner {
  variant: 'success' | 'warning' | 'error' | 'info';
  title: string;
  lines: string[];
  lot?: { lotNo: string; itemId: number };
}

type Sheet =
  | { kind: 'confirm'; preview: Preview; changed: boolean; dropped: string[] }
  | { kind: 'incomplete'; blockers: Blocker[] }
  | { kind: 'held'; blockers: Blocker[] }
  | { kind: 'already'; completedByName?: string; completedAt?: string };

interface FoundShortage {
  lotNo: string;
  lot: Lot | null;
  places: readonly ShortagePlace[];
  locationId: number | null;
  settle: (answer: FoundAnswer) => void;
}

type FoundAnswer = 'released' | 'closed' | 'unknownLot';

interface Done {
  preview: Preview;
  goodsIssueNo: string;
  items: readonly WholeLotItem[];
}

export const ProductionIssueScreen = () => {
  useScreenTitle(t.title);

  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const { worker } = useWorkerSession();
  const online = useOnlineStatus();
  const failureText = useLoadFailure();

  const device = useDeviceWarehouse();
  const factsOf = useWarehouseFacts();
  const scope = listScopeOf(device, factsOf);
  const [chosen, setChosen] = useState<number | null>(null);
  const orders = useWholeLotOrders(
    scope.kind === 'device' ? scope.warehouseId : null,
    scope.kind === 'device' || scope.kind === 'all',
  );

  const [cancellingIssue, setCancellingIssue] = useState(false);
  const [orderId, setOrderId] = useState<number | null>(null);
  const detail = useWholeLotOrder(orderId);
  const pickLot = usePickLot();
  const unpickLot = useUnpickLot();
  const preview = useCompletionPreview();
  const complete = useCompleteOrder();

  const [banner, setBanner] = useState<Banner | null>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const placeNameOf = useLocationNameOf([
    ...(detail.data?.lines ?? []).map((each) => each.locationId),
    ...(detail.data?.items ?? []).flatMap((each) => each.locations.map((one) => one.locationId)),
    ...(sheet?.kind === 'confirm' ? sheet.preview.lots.map((each) => each.locationId) : []),
  ]);
  const [openedLot, setOpenedLot] = useState<{ lot: LotRow; picked: boolean } | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const workResult = useWorkResult();
  const [lost, setLost] = useState(false);
  const offline = isBlockedOffline(online, lost);
  const attempt = useHeldRequest();
  const [guidedItemId, setGuidedItemId] = useState<number | null>(null);
  const [shortageKey, setShortageKey] = useState<string | null>(null);
  const [shortage, setShortage] = useState<{ target: ShortageTarget; uomCode: string } | null>(
    null,
  );
  const [found, setFound] = useState<FoundShortage | null>(null);

  useEffect(() => {
    let alive = true;
    void readLocal(CHOSEN_WAREHOUSE_KEY)
      .then((value) => {
        const id = value === null ? Number.NaN : Number(value);
        if (alive && Number.isSafeInteger(id) && id > 0) setChosen(id);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (online && lost) setLost(false);
  }, [online, lost]);

  const chooseWarehouse = (warehouseId: number | null): void => {
    setChosen(warehouseId);
    void writeLocal(CHOSEN_WAREHOUSE_KEY, warehouseId === null ? '' : String(warehouseId)).catch(
      () => undefined,
    );
  };

  const leave = (): void => {
    setOrderId(null);
    setBanner(null);
    setSheet(null);
    setOpenedLot(null);
    setDone(null);
    setGuidedItemId(null);
    setShortageKey(null);
    setShortage(null);
    found?.settle('closed');
    workResult.clear();
    attempt.drop();
    void queryClient.invalidateQueries({ queryKey: ['production-issue', 'orders'] });
  };

  useBackStep(orderId !== null && done === null, leave);
  useBackStep(cancellingIssue, () => {
    setCancellingIssue(false);
  });

  const applyDetail = (next: OrderDetail, resent: boolean): void => {
    if (resent) {
      void queryClient.invalidateQueries({ queryKey: productionIssueKeys.order(orderId) });
    } else {
      queryClient.setQueryData(productionIssueKeys.order(orderId), next);
    }
    void queryClient.invalidateQueries({ queryKey: ['production-issue', 'orders'] });
  };

  const noteFailure = (cause: unknown): boolean => {
    const failure = wholeLotFailureOf(cause);
    if (failure.kind === 'network') {
      setLost(true);
      return true;
    }
    return false;
  };

  const askFoundShortage = (lotNo: string, places: readonly ShortagePlace[]) =>
    new Promise<FoundAnswer>((resolve) => {
      const settle = (answer: FoundAnswer) => {
        setFound((prev) => (prev?.settle === settle ? null : prev));
        resolve(answer);
      };
      setFound({
        lotNo,
        lot: null,
        places,
        locationId: places.length === 1 ? (places[0]?.locationId ?? null) : null,
        settle,
      });
      findLot(client, lotNo).then(
        (lot) => {
          if (lot === null) settle('unknownLot');
          else setFound((prev) => (prev?.settle === settle ? { ...prev, lot } : prev));
        },
        () => {
          settle('unknownLot');
        },
      );
    });

  const scanLot = async (value: string): Promise<void> => {
    const lotNo = value.trim();
    if (lotNo === '' || orderId === null || worker === null) return;
    if (offline) {
      playErrorTone();
      return;
    }
    const pickingOrderId = orderId;
    const { resent, ...request } = attempt.take(`pick:${String(pickingOrderId)}:${lotNo}`, () => ({
      lotNo,
      businessDate: plantToday(),
      occurredAt: new Date().toISOString(),
    }));
    let response: Awaited<ReturnType<typeof pickLot.mutateAsync>>;
    try {
      response = await pickLot.mutateAsync({
        pickingOrderId,
        workerNo: worker.workerNo,
        ...request,
      });
    } catch (cause) {
      if (noteFailure(cause)) {
        playErrorTone();
        return;
      }
      attempt.dropIfRefused(cause);
      const failure = wholeLotFailureOf(cause);
      const places = failure.kind === 'rejected' ? (failure.meta.shortagePlaces ?? []) : [];
      if (places.length > 0) {
        const answer = await askFoundShortage(lotNo, places);
        if (answer === 'released') return scanLot(value);
        if (answer === 'closed') return;
      }
      playErrorTone();
      setBanner({
        variant: 'error',
        title: pickRejectionText(failure),
        lines: [t.order.notPicked(lotNo)],
      });
      return;
    }
    attempt.drop();
    const { alreadyPicked, ...next } = response;
    applyDetail(next, resent);
    if (alreadyPicked) {
      signal('warn');
      const known = pickedLotsOf(next.lines).find((each) => each.lotNo === lotNo);
      setBanner({
        variant: 'warning',
        title: t.order.alreadyPicked,
        lines: known === undefined ? [lotNo] : [],
        ...(known === undefined ? {} : { lot: known }),
      });
      return;
    }
    const lot = pickedLotsOf(next.lines).find((each) => each.lotNo === lotNo);
    const item = (next.items ?? []).find((each) => each.itemId === lot?.itemId);
    signal('confirm');
    const notes = [
      item?.noLotLeft === true
        ? t.order.pickedNoLot
        : item?.fullyPicked === true
          ? t.order.pickedFull(qtyText(Math.max(0, item.excessQty), item.uomCode))
          : null,
    ].filter((each): each is string => each !== null);
    setBanner({
      variant: 'success',
      title: t.order.picked.mark,
      lines: notes,
      ...(lot === undefined ? {} : { lot }),
    });
  };

  const unpick = (lotId: number, lotNo: string): void => {
    if (orderId === null || worker === null || offline) return;
    const pickingOrderId = orderId;
    const { idempotencyKey, resent } = attempt.take(
      `unpick:${String(pickingOrderId)}:${String(lotId)}`,
      () => ({ lotId }),
    );
    unpickLot.mutate(
      {
        pickingOrderId,
        lotId,
        workerNo: worker.workerNo,
        idempotencyKey,
      },
      {
        onSuccess: (next) => {
          attempt.drop();
          applyDetail(next, resent);
          setOpenedLot(null);
          setBanner({ variant: 'info', title: t.order.unpickedTitle(lotNo), lines: [] });
        },
        onError: (cause) => {
          if (noteFailure(cause)) return;
          attempt.dropIfRefused(cause);
          const failure = wholeLotFailureOf(cause);
          setBanner({
            variant: 'error',
            title:
              failure.kind === 'rejected' && failure.code === 'STATE_LOCKED'
                ? t.reject.stateLocked
                : t.order.unpickFailed,
            lines: [],
          });
        },
      },
    );
  };

  const showPreview = (next: Preview, before: Preview | null): void => {
    const held = next.blockers.filter((each) => each.code === 'LOT_HELD');
    if (held.length > 0) {
      setSheet({ kind: 'held', blockers: held });
      return;
    }
    if (next.blockers.length > 0) {
      setSheet({ kind: 'incomplete', blockers: next.blockers });
      return;
    }
    if (next.lots.length === 0) {
      setSheet(null);
      playErrorTone();
      setBanner({ variant: 'error', title: t.complete.noLots, lines: [] });
      return;
    }
    setSheet({
      kind: 'confirm',
      preview: next,
      changed: before !== null,
      dropped: before === null ? [] : droppedLotsOf(before, next),
    });
  };

  const openComplete = (): void => {
    if (orderId === null || offline || preview.isPending || found !== null) return;
    workResult.clear();
    setShortageKey(null);
    setBanner(null);
    preview.mutate(orderId, {
      onSuccess: (next) => {
        showPreview(next, null);
      },
      onError: (cause) => {
        if (noteFailure(cause)) return;
        const failure = completionFailureOf(wholeLotFailureOf(cause));
        if (failure.kind === 'already') {
          setSheet(failure);
          return;
        }
        setBanner({
          variant: 'error',
          title:
            failure.kind === 'locked'
              ? (failure.message ?? t.reject.stateLocked)
              : t.complete.previewFailed,
          lines: [],
        });
      },
    });
  };

  const confirmComplete = (shown: Preview): void => {
    if (orderId === null || worker === null || complete.isPending) return;
    if (offline) {
      setSheet(null);
      return;
    }
    const pickingOrderId = orderId;
    complete.mutate(
      {
        pickingOrderId,
        workerNo: worker.workerNo,
        ...attempt.take(`complete:${String(pickingOrderId)}:${shown.token}:${shown.mode}`, () => ({
          token: shown.token,
          ...(shown.mode === 'UNPICKED' ? { confirmUnpicked: true } : {}),
          businessDate: plantToday(),
          occurredAt: new Date().toISOString(),
        })),
      },
      {
        onSuccess: (result) => {
          attempt.drop();
          setSheet(null);
          setBanner(null);
          const groups = previewGroupsOf(shown, detail.data?.items ?? []);

          if (groups.some((group) => group.excess > 0)) {
            signal('confirm');
            setDone({
              preview: shown,
              goodsIssueNo: result.goodsIssueNo,
              items: detail.data?.items ?? [],
            });
          } else {
            leave();
            workResult.show({
              tone: 'done',
              title: wr.issued(
                workedItemsText(
                  groups
                    .filter((group) => group.issued > 0)
                    .map((group) => ({
                      itemId: group.itemId,
                      itemCode: group.itemCode,
                      qty: group.issued,
                      uom: group.uomCode,
                    })),
                ),
              ),
              body: t.result.brief(result.goodsIssueNo, shown.lots.length),
            });
          }
          queryClient.setQueryData(productionIssueKeys.order(pickingOrderId), result.pickingOrder);
          void queryClient.invalidateQueries({ queryKey: ['production-issue', 'orders'] });
        },
        onError: (cause) => {
          if (noteFailure(cause)) {
            setSheet(null);
            return;
          }
          attempt.dropIfRefused(cause);
          playErrorTone();
          const failure = completionFailureOf(wholeLotFailureOf(cause));
          switch (failure.kind) {
            case 'changed':
              showPreview(failure.preview, shown);
              return;
            case 'incomplete':
            case 'held':
            case 'already':
              setSheet(failure);
              return;
            case 'confirmRequired':
              setSheet(null);
              setBanner({ variant: 'error', title: t.complete.confirmRequired, lines: [] });
              return;
            default:
              setSheet(null);
              setBanner({
                variant: 'error',
                title:
                  failure.kind === 'locked'
                    ? (failure.message ?? t.reject.stateLocked)
                    : failure.kind === 'other' && failure.message !== undefined
                      ? failure.message
                      : t.complete.failed,
                lines: [],
              });
          }
        },
      },
    );
  };

  const queueScan = useScanQueue(scanLot);
  const lotField = useScanField({
    onScan: (value) => {
      workResult.clear();
      if (shortage !== null || (found !== null && found.lot !== null)) {
        playErrorTone();
        return;
      }
      setGuidedItemId(null);
      setShortageKey(null);
      queueScan(value);
    },
  });

  const unitOf = useLotUnits(pickedLotsOf(detail.data?.lines ?? [], placeNameOf));

  if (cancellingIssue) {
    return (
      <div className="picking-out with-bottom-action-bar">
        <IssueCancelPanel
          wholeLot
          onRepick={(pickingOrderId) => {
            setCancellingIssue(false);
            setBanner(null);
            setOrderId(pickingOrderId);
          }}
        />
      </div>
    );
  }

  if (orderId === null) {
    return (
      <div className="pissue">
        <WorkResult result={workResult} />
        <OrderList
          scope={scope}
          orders={orders}
          nameOf={(id) => factsOf(id)?.name}
          chosenWarehouseId={chosen}
          onChooseWarehouse={chooseWarehouse}
          onOpen={(id) => {
            workResult.clear();
            setBanner(null);
            setOrderId(id);
          }}
          onCancelIssue={() => {
            workResult.clear();
            setCancellingIssue(true);
          }}
        />
      </div>
    );
  }

  if (done !== null) {
    return <DoneView done={done} onNext={leave} />;
  }

  const data = detail.data;
  const heading =
    data?.pickingOrder ?? orders.data?.find((each) => each.pickingOrderId === orderId) ?? null;
  const items = data?.items ?? [];
  const lines = data?.lines ?? [];
  const uomOf = (itemId: number) => items.find((each) => each.itemId === itemId)?.uomCode ?? '';
  const state = completeStateOf(lines, items);
  const picked = pickedLotsOf(lines, placeNameOf);
  const rows = itemRowsOf(items);
  const openRows = rows.filter((row) => !row.fullyPicked && !row.noLotLeft);
  const guideTo = (itemId: number | undefined) =>
    openRows.find((row) => row.itemId === itemId && row.locations.length > 0) ?? openRows[0];
  const cardItem =
    banner?.lot !== undefined
      ? rows.find((row) => row.itemId === banner.lot?.itemId)
      : banner !== null
        ? undefined
        : guideTo(guidedItemId ?? undefined);
  const cardPlace =
    banner?.lot !== undefined
      ? (picked.find((lot) => lot.lotNo === banner.lot?.lotNo)?.locations ?? null)
      : cardItem?.locations[0] === undefined
        ? null
        : placeNameOf(cardItem.locations[0]);
  const keyOf = (row: ItemRow | undefined) =>
    row?.locations[0] === undefined
      ? null
      : `${String(row.itemId)}@${String(row.locations[0].locationId)}`;
  const nextItem = banner === null ? cardItem : guideTo(banner.lot?.itemId);
  const nextKey = worker === null ? null : keyOf(nextItem);
  const shortageShown = banner === null && nextKey !== null && shortageKey === nextKey;
  const toggleShortage = () => {
    if (nextItem === undefined || found !== null) return;
    workResult.clear();
    setBanner(null);
    setGuidedItemId(nextItem.itemId);
    setShortageKey(shortageShown ? null : nextKey);
    lotField.focus({ preventScroll: true });
  };
  const openShortage = () => {
    const location = cardItem?.locations[0];
    if (data === undefined || cardItem === undefined || location === undefined || found !== null)
      return;
    workResult.clear();
    setShortage({
      target: {
        warehouseId: data.pickingOrder.warehouseId,
        locationId: location.locationId,
        place: placeNameOf(location),
        itemId: cardItem.itemId,
        itemCode: cardItem.itemCode,
        itemName: cardItem.itemName,
      },
      uomCode: cardItem.uomCode,
    });
  };
  const closeShortage = () => {
    setShortage(null);
    lotField.focus({ preventScroll: true });
  };
  const answerFound = (answer: FoundAnswer) => {
    found?.settle(answer);
    lotField.focus({ preventScroll: true });
  };
  const foundItem = items.find((each) => each.itemId === found?.lot?.itemId);
  const foundPlace = found?.places.find((place) => place.locationId === found.locationId);
  const foundPlaceNameOf = (place: { locationId: number; locationCode: string }) =>
    found?.places.find((each) => each.locationId === place.locationId)?.locationAlias ??
    placeNameOf(place);

  return (
    <div className="pissue" data-checking={pickLot.isPending}>
      <WorkResult result={workResult} brief />
      {detail.isError ? (
        <FailureBanner variant="error" title={failureText(detail.error, t.order.loadFailed)} />
      ) : null}
      {data === undefined && detail.isError ? null : (
        <>
          <div className="list-box">
            <p className="place-row">
              <span className="place-row__label">
                {heading !== null && heading.workOrderNo == null
                  ? t.list.heading
                  : t.list.columns.workOrder}
              </span>
              <FitName
                className="place-row__value"
                text={heading === null ? '' : (heading.workOrderNo ?? requestNoOf(heading))}
                min={12}
                lines={1}
                whole
                plain
              />
            </p>
          </div>

          {offline ? (
            <AlertBanner variant="error" title={t.order.offlineTitle}>
              {t.order.offlineBody}
            </AlertBanner>
          ) : null}

          <ScanZone
            field={lotField}
            label={t.order.scan}
            prompt={t.order.scanSub}
            checking={
              pickLot.isPending
                ? t.order.picking
                : preview.isPending
                  ? t.complete.previewLoading
                  : null
            }
          />
          <Steady holds={pickLot.isPending}>
            {banner === null && cardItem === undefined ? null : (
              <WorkCard
                label={cardItem?.itemCode ?? banner?.title ?? ''}
                status={
                  banner === null
                    ? null
                    : {
                        tone: banner.variant === 'info' ? 'idle' : banner.variant,
                        title: banner.title,
                        details: banner.lines,
                      }
                }
                item={
                  cardItem === undefined
                    ? null
                    : {
                        code: cardItem.itemCode,
                        name: cardItem.itemName,
                        place: cardPlace,
                        lot:
                          banner?.lot === undefined ? null : (
                            <span data-full-lot={banner.lot.lotNo}>LOT {banner.lot.lotNo}</span>
                          ),
                      }
                }
              >
                <div className="pissue__qty">
                  {cardItem === undefined ? null : (
                    <QtyTotal
                      progress={{
                        done: qtyText(cardItem.picked),
                        total: qtyText(cardItem.minimumMove),
                        unitName: cardItem.uomCode,
                      }}
                      idle={banner?.lot === undefined}
                    />
                  )}
                  {nextItem === undefined || nextKey === null ? null : (
                    <ShortageControls
                      item={nextItem.itemCode}
                      shown={shortageShown}
                      disabled={offline || pickLot.isPending}
                      onToggle={toggleShortage}
                      onOpen={openShortage}
                    />
                  )}
                </div>
              </WorkCard>
            )}
          </Steady>
          {data !== undefined && state === 'allPicked' ? (
            items.some((each) => each.noLotLeft) ? (
              <AlertBanner variant="warning" title={t.order.allPickedNoLot}>
                {t.order.allPickedBody}
              </AlertBanner>
            ) : (
              <AlertBanner variant="success" title={t.order.allPicked}>
                {t.order.allPickedBody}
              </AlertBanner>
            )
          ) : null}
          <h2 className="list-title">
            {t.order.summary.heading}
            {data === undefined ? null : (
              <span className="list-title__count">
                {pickedItemCountOf(items)}/{items.length}
              </span>
            )}
          </h2>
          <ItemTable
            className="pissue__table-end"
            loading={data === undefined}
            rows={rows}
            picked={picked}
            placeNameOf={placeNameOf}
            unitOf={unitOf}
            onOpenLot={(lot) => {
              workResult.clear();
              setOpenedLot({ lot, picked: picked.some((each) => each.lotId === lot.lotId) });
            }}
          />
        </>
      )}

      <BottomActionBar
        primary={{
          label: t.order.complete,
          disabled: data === undefined || offline,
          busy: preview.isPending,
          onClick: openComplete,
        }}
      />

      {shortage === null || worker === null ? null : (
        <RecordShortageDialog
          target={shortage.target}
          pickingOrderId={orderId}
          workerNo={worker.workerNo}
          qtyTextOf={(qty) => qtyText(qty, shortage.uomCode)}
          onCancel={closeShortage}
          onRefresh={() => {
            void queryClient.invalidateQueries({ queryKey: productionIssueKeys.allOrders });
            return detail.refetch();
          }}
          onRecorded={(qty) => {
            closeShortage();
            setShortageKey(null);
            workResult.show({
              tone: 'done',
              title: messages.stockShortage.recorded(qtyText(qty, shortage.uomCode)),
            });
          }}
        />
      )}
      {found === null || found.lot === null ? null : foundPlace === undefined ? (
        <PlaceDialog
          open
          itemCode={foundItem?.itemCode ?? ''}
          lotNo={found.lotNo}
          uom={foundItem?.uomCode ?? ''}
          places={found.places.map((place) => ({ ...place, qty: 0 }))}
          nameOf={foundPlaceNameOf}
          onChoose={(locationId) => {
            setFound({ ...found, locationId });
          }}
          onCancel={() => {
            answerFound('closed');
          }}
        />
      ) : (
        <FoundShortageDialog
          lotId={found.lot.lotId}
          locationId={foundPlace.locationId}
          itemCode={foundItem?.itemCode ?? ''}
          itemName={foundItem?.itemName ?? ''}
          place={foundPlaceNameOf(foundPlace)}
          qtyText={qtyText(foundPlace.shortageQty, foundItem?.uomCode)}
          workerNo={worker?.workerNo ?? null}
          onClose={() => {
            answerFound('closed');
          }}
          onReleased={() => {
            answerFound('released');
          }}
        />
      )}
      {openedLot === null ? null : (
        <LotSheet
          lot={openedLot.lot}
          unitOf={unitOf}
          item={(() => {
            const item = items.find((each) => each.itemId === openedLot.lot.itemId);
            return item === undefined ? '' : `${item.itemCode} ${item.itemName}`;
          })()}
          uomCode={uomOf(openedLot.lot.itemId)}
          picked={openedLot.picked}
          unpickDisabled={offline || unpickLot.isPending}
          onUnpick={() => {
            unpick(openedLot.lot.lotId, openedLot.lot.lotNo);
          }}
          onClose={() => {
            setOpenedLot(null);
          }}
        />
      )}
      {sheet?.kind === 'confirm' && sheet.preview.mode === 'UNPICKED' ? (
        <UnpickedSheet
          preview={sheet.preview}
          items={items}
          placeNameOf={placeNameOf}
          changed={sheet.changed}
          dropped={sheet.dropped}
          busy={complete.isPending}
          onCancel={() => {
            setSheet(null);
          }}
          onConfirm={() => {
            confirmComplete(sheet.preview);
          }}
        />
      ) : null}
      {sheet?.kind === 'confirm' && sheet.preview.mode === 'PICKED' ? (
        <PickedSheet
          preview={sheet.preview}
          items={items}
          changed={sheet.changed}
          dropped={sheet.dropped}
          busy={complete.isPending}
          onCancel={() => {
            setSheet(null);
          }}
          onConfirm={() => {
            confirmComplete(sheet.preview);
          }}
        />
      ) : null}
      {sheet?.kind === 'incomplete' ? (
        <IncompleteSheet
          blockers={sheet.blockers}
          itemOf={(itemId) => {
            const item = items.find((each) => each.itemId === itemId);
            return item === undefined
              ? undefined
              : { label: `${item.itemCode} ${item.itemName}`, uomCode: item.uomCode };
          }}
          nextLocationOf={(itemId) => nextLocationOf(items, itemId)}
          placeNameOf={placeNameOf}
          onClose={() => {
            setSheet(null);
          }}
        />
      ) : null}
      {sheet?.kind === 'held' ? (
        <HeldSheet
          blockers={sheet.blockers}
          onClose={() => {
            setSheet(null);
          }}
        />
      ) : null}
      {sheet?.kind === 'already' ? (
        <AlreadySheet
          {...(sheet.completedByName === undefined
            ? {}
            : { completedByName: sheet.completedByName })}
          {...(sheet.completedAt === undefined ? {} : { completedAt: sheet.completedAt })}
          onToList={leave}
        />
      ) : null}
    </div>
  );
};

const DoneView = ({ done, onNext }: { done: Done; onNext: () => void }) => {
  const groups = previewGroupsOf(done.preview, done.items);
  const mode = done.preview.mode === 'UNPICKED' ? t.result.modeUnpicked : t.result.modePicked;

  return (
    <div className="pissue">
      <ResultHead
        tone="success"
        title={t.result.title}
        description={t.result.summary(done.goodsIssueNo, done.preview.lots.length, mode)}
      />
      <section className="list-box" aria-label={t.result.title}>
        <table className="pissue-table pissue-table--result">
          <colgroup>
            <col />
            <col className="pissue-table__col-qty" />
            <col className="pissue-table__col-qty" />
            <col className="pissue-table__col-qty" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">{t.result.item}</th>
              <th scope="col" className="pissue-table__num">
                {t.result.requested}
              </th>
              <th scope="col" className="pissue-table__num">
                {t.result.issued}
              </th>
              <th scope="col" className="pissue-table__num">
                {t.result.excess}
              </th>
            </tr>
          </thead>
          <tbody>
            {groups.map((group) => (
              <tr key={group.itemId}>
                <td className="pissue-table__name">
                  <span className="pissue-table__code">{group.itemCode}</span>
                </td>
                <td className="pissue-table__num">{qtyText(group.requested)}</td>
                <td className="pissue-table__num">{qtyText(group.issued)}</td>
                <td className="pissue-table__num">{qtyText(group.excess)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <BottomActionBar primary={{ label: t.result.next, onClick: onNext }} />
    </div>
  );
};
