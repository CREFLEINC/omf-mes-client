import { AlertBanner, IconButton, Radio, Select, Tabs } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState } from 'react';
import { playErrorTone } from '../../patterns/error-tone';
import { signal } from '../../patterns/scan-feedback';
import { ScanZone } from '../../patterns/scan-zone';
import { Link } from 'react-router';

import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { Button } from '../../patterns/button';
import {
  isDividingLocation,
  useLocationByCodeAnywhere,
  useZones,
  wholeOf,
} from '../../patterns/locations';
import { lifecycleNoticeOf, useScannedLot } from '../../patterns/lots';
import { uomLabelOf, useItemLabels, useUomCodes } from '../../patterns/masters';
import { useOnlineStatus } from '../../patterns/online-status';
import { useOutbox } from '../../patterns/outbox';
import { useBackStep } from '../../patterns/back-step';
import { DockedNumberPad } from '../../patterns/docked-number-pad';
import { useScanField } from '../../patterns/use-scan-field';
import { useScreenTitle } from '../../patterns/screen-title';
import { useUnsavedGuard } from '../../patterns/unsaved-guard';
import { useWorkerSession } from '../../patterns/worker-session';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import { rowNumberStyle } from '../../patterns/row-number';
import { ArriveLots } from './arrive-lots';
import { useLotBalances, useLotsById, useUnfinishedTransfers, useWarehouses } from './queries';
import { TransferSheet } from './transfer-sheet';
import { qtyFieldId, TransferTally } from './transfer-tally';
import {
  DEFECT_RETURN,
  MOVE_LABEL,
  NORMAL,
  SHIP_LABEL,
  byDestinationOrder,
  canArrive,
  canShip,
  heldLines,
  isSameWarehouse,
  mixedSourceWarehouses,
  qtyProblemOf,
  queuedShipsFor,
  sourceEndOf,
  sourcePickOf,
  toArriveDraft,
  toShipDraft,
  type DraftLine,
  type StockTransfer,
  type StockTransferLine,
  type TransferType,
} from './transfer';
import '../../patterns/scan-result.css';
import './screen.css';

const t = messages.stockTransfer;

type Outcome = 'held' | 'sent' | 'rejected';

const TYPES: { value: TransferType; label: string }[] = [
  { value: NORMAL, label: t.type.normal },
  { value: DEFECT_RETURN, label: t.type.defect },
];

export const StockTransferScreen = () => {
  useScreenTitle(t.title);
  const failureText = useLoadFailure();

  const { enqueue, flush, isRejected, loaded, pendingOf } = useOutbox();
  const { worker } = useWorkerSession();
  const online = useOnlineStatus();

  const [type, setType] = useState<TransferType>(NORMAL);
  /** 보내기 · 받기 탭(사용자 결정 2026-12-02, 시안 A). */
  const [tab, setTab] = useState<'send' | 'receive'>('send');
  /**
   * 보낼 때는 도착 창고만 고른다(QC 2026-12-09) — 자재창고와 생산창고는 부서가 달라 보내는 쪽이 받는 쪽의 위치를 모른다.
   * 위치는 받는 쪽이 도착할 때 정한다.
   */
  const [toWarehouseId, setToWarehouseId] = useState<number | null>(null);
  const [scannedLocation, setScannedLocation] = useState<string | null>(null);
  const [scannedLot, setScannedLot] = useState<string | null>(null);
  const [lines, setLines] = useState<DraftLine[]>([]);
  /** 이미 담은 LOT 을 또 찍었을 때 그 LOT — 결과 칸 회색 · 표의 그 줄 회색(사용자 지시 2026-11-20). */
  const [duplicateLotId, setDuplicateLotId] = useState<number | null>(null);
  /** 방금 담은 LOT — 결과 칸 초록 · 표의 그 줄 초록. */
  const [addedLotId, setAddedLotId] = useState<number | null>(null);
  /** 결과가 바뀔 때마다 하나씩 — 표가 강조한 줄로 옮겨 간다. */
  const [scanKey, setScanKey] = useState(0);
  /** 시트로 연 LOT. */
  const [viewLotId, setViewLotId] = useState<number | null>(null);
  /* 옮길 재고가 없는 까닭 — 아예 없음과 아직 도착하지 않음(이동 중)은 현장이 할 일이 다르다. */
  const [stockGap, setStockGap] = useState<false | 'noStock' | 'inTransit'>(false);
  const [unknownBusinessUnit, setUnknownBusinessUnit] = useState(false);
  /** 스캔한 LOT 이 대기 · 폐기면 그 안내(US1-6). 재고 없음보다 먼저 말한다 — 까닭이 다르다. */
  const [lifecycleNotice, setLifecycleNotice] = useState<string | null>(null);
  /** 반출이 선 뒤의 이동. 이것이 있으면 화면은 도착만 남았다. */
  const [shipped, setShipped] = useState<{
    transfer: StockTransfer;
    lines: StockTransferLine[];
  } | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  /** 받기 탭에서 스캔한 라벨. 그 LOT 이 든 도착 대기 이동을 연다(보내기로 넘기지 않는다). */
  const [arrivalLot, setArrivalLot] = useState<string | null>(null);
  /** 받기 탭에서 스캔한 LOT 이 도착 대기 이동 어디에도 없다. */
  const [noArrival, setNoArrival] = useState(false);
  /** 방금 반출이 서버에 닿았다 — 다음 스캔·[이어서 하기]까지 초록 띠로 알린다(omf-all-around#345). */
  const [shipNotice, setShipNotice] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  /* 단말 키보드는 키가 촘촘하고 올라오면 라인 목록과 기록 단추를 덮는다. */
  const [keypadFor, setKeypadFor] = useState<number | null>(null);
  /*
   * 보내는 중인가. 상태로 두면 같은 틱에 두 번 누른 것을 막지 못한다 - 다시 그리기 전에
   * 두 번째가 들어와 같은 물건이 두 번 반출된다.
   */
  const inFlight = useRef(false);
  /* 효과 안에서 지금 담긴 줄을 본다 — 상태 갱신 함수 안에서 소리를 내면 두 번 울릴 수 있다. */
  const linesRef = useRef<DraftLine[]>([]);
  linesRef.current = lines;

  const warehouses = useWarehouses();
  const unfinished = useUnfinishedTransfers();
  /*
   * 도착할 때 스캔한 위치는 창고를 가리지 않고 코드로 찾는다(사용자 지적 2026-12-02 「분명 location 이 존재하는데 위치를
   * 찾지 못했습니다」) — 그런 뒤 이동의 도착 창고 위치인지 본다.
   */
  const destination = useLocationByCodeAnywhere(scannedLocation);
  /* 도착 창고의 구역 — 「창고 전체」 자리와 위치를 나눈 창고인지가 여기서 나온다. */
  const toZones = useZones(shipped?.transfer.toWarehouseId ?? toWarehouseId);
  const foundLot = useScannedLot(scannedLot);
  const arrivalFound = useScannedLot(arrivalLot);
  const balances = useLotBalances(foundLot.data?.lotId ?? null);
  const source = sourceEndOf(lines);
  const lotMissing = scannedLot !== null && foundLot.data === null;
  const itemLabels = useItemLabels(lines.map((line) => line.itemId));
  /* 도착(이어서 하기) — 옮기는 줄의 품목 · LOT 번호. 줄에는 대리키만 있다. */
  const arriveItems = useItemLabels(shipped?.lines.map((line) => line.itemId) ?? []);
  const arriveLots = useLotsById(shipped?.lines.map((line) => line.lotId) ?? []);

  const toWarehouse = (warehouses.data ?? []).find((each) => each.warehouseId === toWarehouseId);
  const whole = wholeOf(toZones.data ?? []);
  /* 사람이 만든 구역이 있으면 위치를 나눈 창고 — 받는 쪽이 놓은 자리를 스캔한다. 없으면 「창고 전체」 하나뿐이다. */
  const divided = (toZones.data ?? []).some(isDividingLocation);
  const scannedPlace = destination.data ?? null;
  /* 이어서 하기 — 이동의 도착 창고가 아닌 위치는 받지 않는다. */
  const wrongArrival =
    shipped !== null &&
    scannedPlace !== null &&
    scannedPlace.warehouseId !== shipped.transfer.toWarehouseId;
  /*
   * 반출 계약은 라인마다 도착 위치를 요구한다. 보내는 쪽은 위치를 모르므로 도착 창고의 「창고 전체」를 싣고, 받는 쪽이
   * 도착에서 놓은 자리로 고쳐 적는다.
   */
  const shipLocation = whole;
  /* 도착 — 위치를 나눈 창고는 스캔한 자리, 나누지 않은 창고는 「창고 전체」(붙일 라벨이 없다). */
  const arriveLocation = divided ? (wrongArrival ? null : scannedPlace) : whole;
  const held = heldLines(lines);

  /*
   * 큐에 담긴 것은 서버 응답에 없다. 읽기 전에는 담긴 것이 없는 것과 구별되지 않아 그 사이에
   * 다시 반출하게 되므로, 읽기 전에는 담긴 것으로 세어 막아 둔다.
   */
  const queued = loaded
    ? queuedShipsFor(
        /* 위치 이동(위치 이동 화면)도 함께 센다 — 아직 가지 않은 이동이 있는 LOT 은 출발 위치가 곧 바뀐다. */
        [...pendingOf(SHIP_LABEL), ...pendingOf(MOVE_LABEL)],
        lines.map((line) => line.lotId),
      )
    : 1;

  const sameWarehouse =
    source !== null && toWarehouseId !== null && isSameWarehouse(source.warehouseId, toWarehouseId);
  const mixed = mixedSourceWarehouses(lines);

  const shipReady =
    canShip(lines, worker !== null, queued) &&
    toWarehouse !== undefined &&
    shipLocation !== null &&
    !sameWarehouse;
  const arriveReady = canArrive(
    shipped?.transfer ?? null,
    arriveLocation?.locationId ?? null,
    worker !== null,
  );

  /*
   * 스캔한 LOT 을 목록에 얹는다. 재고가 온 뒤에 일어나야 해서 렌더 중에 하지 않는다.
   *
   * 같은 LOT 을 두 번 세면 같은 물건을 두 번 옮기는 것이 된다.
   */
  useEffect(() => {
    const lot = foundLot.data;
    const rows = balances.data;

    if (lot === undefined || lot === null || rows === undefined) {
      return;
    }

    setScannedLot(null);
    setScanKey((key) => key + 1);
    setAddedLotId(null);
    setDuplicateLotId(null);

    const notice = lifecycleNoticeOf(lot);

    setLifecycleNotice(notice);

    if (notice !== null) {
      setStockGap(false);
      setUnknownBusinessUnit(false);
      playErrorTone();
      return;
    }

    const pick = sourcePickOf(rows, warehouses.data ?? []);

    if (pick.kind !== 'row') {
      setStockGap(pick.kind === 'noStock' || pick.kind === 'inTransit' ? pick.kind : false);
      setUnknownBusinessUnit(pick.kind === 'unknownBusinessUnit');
      playErrorTone();
      return;
    }

    const at = pick.row;
    const { locationId: fromLocationId, warehouseId, businessUnitId } = pick;

    setStockGap(false);
    setUnknownBusinessUnit(false);

    /* 같은 LOT 을 두 번 세면 같은 물건을 두 번 옮기는 것이 된다 — 담지 않고 몇 번 줄인지 회색으로. */
    if (linesRef.current.some((each) => each.lotId === lot.lotId)) {
      setDuplicateLotId(lot.lotId);
      signal('warn');
      return;
    }

    setAddedLotId(lot.lotId);
    signal('confirm');
    setLines((current) =>
      current.some((each) => each.lotId === lot.lotId)
        ? current
        : [
            ...current,
            {
              lotId: lot.lotId,
              lotNo: lot.lotNo,
              itemId: lot.itemId,
              uomId: at.uomId,
              fromLocationId,
              warehouseId,
              businessUnitId,
              onHandQty: at.onHandQty,
              held: lot.held === true,
              /* 재고 전량으로 채워 둔다 — 덜 옮길 때만 고친다(사용자 결정 2026-11-20). */
              qty: String(at.onHandQty),
            },
          ],
    );
  }, [foundLot.data, balances.data, warehouses.data]);

  /* 찾지 못한 번호 — 담지 않음 빨강과 거부음. 위치 라벨도 여기 든다 — 같은 창고 안 이동은 위치 이동 화면이 맡는다. */
  const notFound = lotMissing;

  useEffect(() => {
    if (notFound) {
      setScanKey((key) => key + 1);
      playErrorTone();
    }
  }, [notFound]);

  /*
   * 받기 탭에서 찍은 LOT — 그 LOT 이 든 도착 대기 이동을 바로 연다. 전에는 스캔하면 보내기 탭으로 넘어가 반출 목록에
   * 담았다(사용자 지적 2026-12-10).
   */
  useEffect(() => {
    const lot = arrivalFound.data;

    if (arrivalLot === null || lot === undefined || !unfinished.isSuccess) {
      return;
    }
    if (lot === null) {
      playErrorTone();
      return;
    }

    const match = unfinished.data.find((each) =>
      each.lines.some((line) => line.lotId === lot.lotId),
    );

    setArrivalLot(null);
    if (match === undefined) {
      setNoArrival(true);
      playErrorTone();
      return;
    }

    signal('confirm');
    setShipNotice(false);
    setShipped(match);
    setScannedLocation(null);
  }, [arrivalLot, arrivalFound.data, unfinished.isSuccess, unfinished.data]);

  const sendField = useScanField({
    onScan: (value) => {
      if (tab === 'receive') {
        setShipNotice(false);
        setNoArrival(false);
        setArrivalLot(value.trim());
        return;
      }
      setViewLotId(null);
      setAddedLotId(null);
      setDuplicateLotId(null);
      setStockGap(false);
      setUnknownBusinessUnit(false);
      setLifecycleNotice(null);
      setShipNotice(false);
      setScannedLot(value.trim());
    },
  });

  const locationField = useScanField({
    onScan: (value) => {
      setScannedLocation(value.trim());
    },
  });

  const nameOf = (line: DraftLine): string =>
    t.from.name(itemLabels.get(line.itemId)?.itemCode ?? '', line.lotNo);

  /*
   * 뒤로가기는 화면 안 단계를 먼저 되돌린다. 라우터 이력에는 이 화면 하나뿐이라, 두지 않으면
   * 이어서 하던 이동을 놓치고 작업 목록까지 나간다.
   *
   * 안쪽부터 되돌리도록 조건을 서로 배타로 둔다.
   */
  useBackStep(shipped !== null, () => {
    restart();
  });
  const clearLines = () => {
    setLines([]);
    setScannedLot(null);
    setAddedLotId(null);
    setDuplicateLotId(null);
    setStockGap(false);
  };
  /*
   * 반출 전에 스캔해 둔 자재가 있으면 뒤로가기 · 홈으로 나가기 전에 한 번 묻는다. 전에는 묻지 않고 비워,
   * 뒤로가기 한 번에 처음부터 다시 스캔했다.
   */
  const holding = shipped === null && lines.length > 0;
  useBackStep(holding && outcome !== null, clearLines);
  const unsavedGuard = useUnsavedGuard(holding && outcome === null, clearLines);
  useBackStep(viewLotId !== null, () => {
    setViewLotId(null);
  });

  /*
   * 한 창고에 개수로 세는 품목과 무게로 세는 품목이 섞여 있다. 단위가 빠지면 370 이 삼백일흔
   * 개인지 삼백일흔 킬로그램인지 가릴 수 없고, 그 판단이 그대로 재고 이동으로 나간다.
   */
  const uoms = useUomCodes(true);
  const uomOf = (uomId: number | null | undefined) => uomLabelOf(uoms.data, uomId);

  /*
   * 숫자판이 지금 적고 있는 줄. 목록 밖에 서므로 자리를 번호가 아니라 줄 자체로 든다 - 줄을
   * 빼면 숫자판도 함께 닫힌다.
   */
  const keypadAt = lines.findIndex((line) => line.lotId === keypadFor);
  const keypad = keypadAt === -1 ? null : { at: keypadAt, line: lines[keypadAt] as DraftLine };

  const restart = () => {
    setLines([]);
    setScannedLot(null);
    setScannedLocation(null);
    setShipped(null);
    setOutcome(null);
    setSaveFailed(false);
    setAddedLotId(null);
    setDuplicateLotId(null);
    setViewLotId(null);
    setStockGap(false);
    setUnknownBusinessUnit(false);
    setLifecycleNotice(null);
    void unfinished.refetch();
  };

  const send = async (draft: ReturnType<typeof toShipDraft>): Promise<Outcome | null> => {
    /* 담기지 못하면 적은 것이 어디에도 없다. 말하지 않으면 사람은 옮긴 줄 안다. */
    try {
      await enqueue(draft);
    } catch {
      setSaveFailed(true);
      return null;
    }

    const result = await flush().catch(() => null);
    const mine = (each: { idempotencyKey: string }) => each.idempotencyKey === draft.idempotencyKey;

    /*
     * 자기가 부른 보내기의 결과만 보면 셸이 도는 다른 회차에서 되돌려진 건을 놓친다 - 화면은
     * 빈 결과를 받아 담아 두었다고 잘못 말한다.
     */
    if (
      (result !== null && result.rejected.some((each) => mine(each.entry))) ||
      isRejected(draft.idempotencyKey)
    ) {
      return 'rejected';
    }

    return result === null || result.remaining.some(mine) ? 'held' : 'sent';
  };

  const ship = async () => {
    if (worker === null || toWarehouse === undefined || shipLocation === null || inFlight.current) {
      return;
    }

    inFlight.current = true;
    setSaveFailed(false);
    setShipNotice(false);

    try {
      if (source === null) {
        return;
      }

      const draft = toShipDraft(
        type,
        source,
        { warehouseId: toWarehouse.warehouseId, businessUnitId: toWarehouse.businessUnitId },
        shipLocation.locationId,
        lines,
        new Date(),
        worker.workerNo,
        toWarehouse.warehouseName,
      );

      const result = await send(draft);

      if (result === null) {
        return;
      }

      if (result !== 'sent') {
        setOutcome(result);
        return;
      }

      /*
       * 반출이 서버에 닿아야 도착이 그 이동을 가리킬 수 있다. 닿지 않은 채로 도착을 담으면
       * 없는 이동을 가리켜 되돌아온다.
       */
      void unfinished.refetch();
      setOutcome(null);
      setLines([]);
      setAddedLotId(null);
      setDuplicateLotId(null);
      setShipNotice(true);
    } finally {
      inFlight.current = false;
    }
  };

  const arrive = async () => {
    if (worker === null || shipped === null || arriveLocation === null || inFlight.current) {
      return;
    }

    inFlight.current = true;
    setSaveFailed(false);

    try {
      const draft = toArriveDraft(
        shipped.transfer,
        shipped.lines,
        arriveLocation.locationId,
        new Date(),
        worker.workerNo,
      );

      const result = await send(draft);

      if (result !== null) {
        setOutcome(result);
      }
    } finally {
      inFlight.current = false;
    }
  };

  if (outcome !== null) {
    return (
      <div className="stock-transfer">
        {outcome === 'sent' ? <AlertBanner variant="success" title={t.sent.title} /> : null}
        {outcome === 'held' ? (
          <AlertBanner variant="warning" title={t.held.title}>
            {t.held.description}
          </AlertBanner>
        ) : null}
        {outcome === 'rejected' ? (
          <AlertBanner variant="error" title={t.rejected.title}>
            {t.rejected.description}
            <Link to="/rejections">{t.rejected.action}</Link>
          </AlertBanner>
        ) : null}
        <Button variant="filled" size="2xl" className="stock-transfer__wide" onClick={restart}>
          {t.another}
        </Button>
      </div>
    );
  }

  const itemOf = (line: DraftLine) => ({
    itemCode: itemLabels.get(line.itemId)?.itemCode ?? '',
    itemName: itemLabels.get(line.itemId)?.itemName ?? '',
  });
  const setQty = (lotId: number, value: string) => {
    setLines((current) =>
      current.map((each) => (each.lotId === lotId ? { ...each, qty: value } : each)),
    );
  };
  const warehouseNameOf = (warehouseId: number) =>
    (warehouses.data ?? []).find((each) => each.warehouseId === warehouseId)?.warehouseName ?? null;
  const viewed = lines.find((line) => line.lotId === viewLotId) ?? null;
  const added = lines.find((line) => line.lotId === addedLotId) ?? null;
  const duplicateAt = lines.findIndex((line) => line.lotId === duplicateLotId);

  /* 담지 못한 까닭 — 자재 LOT 이 아닌 값 · 대기 · 폐기 · 재고 없음 · 사업장 모름. */
  const rejectOf = (): { title: string; body: string | null; clear: () => void } | null => {
    if (foundLot.isError) {
      return {
        title: failureText(foundLot.error, t.from.loadFailed) ?? t.from.loadFailed,
        body: null,
        clear: () => setScannedLot(null),
      };
    }
    if (notFound && scannedLot !== null) {
      return { title: t.scan.unknown, body: scannedLot, clear: () => setScannedLot(null) };
    }
    if (lifecycleNotice !== null) {
      return { title: lifecycleNotice, body: null, clear: () => setLifecycleNotice(null) };
    }
    if (stockGap === 'inTransit') {
      return {
        title: t.from.inTransit,
        body: t.from.inTransitWhy,
        clear: () => setStockGap(false),
      };
    }
    if (stockGap) {
      return { title: t.from.noStock, body: null, clear: () => setStockGap(false) };
    }
    if (unknownBusinessUnit) {
      return {
        title: t.from.unknownBusinessUnit,
        body: t.from.unknownBusinessUnitWhy,
        clear: () => setUnknownBusinessUnit(false),
      };
    }

    return null;
  };
  const reject = rejectOf();

  /*
   * 스캔 칸 바로 아래 알림 한 자리(사용자 지시 2026-12-02) — 문장으로, 오른쪽 ✕ 로 닫는다. 담음 · 이미 담음 · 담지 않음 ·
   * 반출 결과 가운데 마지막 하나만. 자재 LOT 번호는 적지 않는다.
   */
  const notice =
    scannedLot !== null && foundLot.isPending ? (
      <p role="status">{t.scan.checking}</p>
    ) : reject !== null ? (
      <AlertBanner
        variant="error"
        title={reject.title}
        onDismiss={reject.clear}
        dismissLabel={t.scan.close}
      >
        {reject.body}
      </AlertBanner>
    ) : duplicateAt >= 0 ? (
      <AlertBanner
        variant="info"
        title={t.result.duplicate(duplicateAt + 1)}
        onDismiss={() => setDuplicateLotId(null)}
        dismissLabel={t.scan.close}
      />
    ) : added !== null ? (
      <AlertBanner
        variant="success"
        title={t.result.added(itemOf(added).itemCode, `${added.qty} ${uomOf(added.uomId)}`.trim())}
        onDismiss={() => setAddedLotId(null)}
        dismissLabel={t.scan.close}
      />
    ) : shipNotice ? (
      <AlertBanner
        variant="success"
        title={t.shipped.title}
        onDismiss={() => setShipNotice(false)}
        dismissLabel={t.scan.close}
      />
    ) : null;

  /* 받기 탭 알림 — 확인 중 · 등록되지 않은 라벨 · 도착 대기 이동에 없음. */
  const receiveNotice =
    arrivalLot !== null && (arrivalFound.isPending || unfinished.isPending) ? (
      <p role="status">{t.scan.checking}</p>
    ) : arrivalLot !== null && arrivalFound.isError ? (
      <AlertBanner
        variant="error"
        title={failureText(arrivalFound.error, t.from.loadFailed) ?? t.from.loadFailed}
        onDismiss={() => setArrivalLot(null)}
        dismissLabel={t.scan.close}
      />
    ) : arrivalLot !== null && arrivalFound.data === null ? (
      <AlertBanner
        variant="error"
        title={t.scan.unknown}
        onDismiss={() => setArrivalLot(null)}
        dismissLabel={t.scan.close}
      >
        {arrivalLot}
      </AlertBanner>
    ) : noArrival ? (
      <AlertBanner
        variant="error"
        title={t.unfinished.noMatch}
        onDismiss={() => setNoArrival(false)}
        dismissLabel={t.scan.close}
      />
    ) : shipNotice ? (
      <AlertBanner
        variant="success"
        title={t.shipped.title}
        onDismiss={() => setShipNotice(false)}
        dismissLabel={t.scan.close}
      />
    ) : null;

  /* 손으로 넣는 길 — 스캔 칸 하나에 하나(공유계약 D-3). */
  const manualTool = (field: typeof sendField, label: string, submit: string) => (
    <IconButton
      icon={field.manual ? 'keyboard_return' : 'keyboard'}
      size="lg"
      aria-label={field.manual ? submit : label}
      onClick={field.manual ? field.submitManual : field.openManual}
    />
  );

  /*
   * 도착(이어서 하기) — 무엇을 옮기는 중인지(도착할 LOT 표)를 보이고 놓은 자리만 찍는다(사용자 지시 2026-11-20).
   * LOT 을 하나씩 다시 찍지는 않는다 — 계약상 도착은 위치 하나와 반출한 라인 전체다. 스캔 칸은 보내기와 같은 맨 위 자리.
   * 위치를 나누지 않은 창고는 찍을 라벨이 없어 스캔 칸 없이 「창고 전체」로 받는다.
   */
  if (shipped !== null) {
    return (
      <div className="stock-transfer with-bottom-action-bar">
        {toZones.isPending ? <p role="status">{t.to.loading}</p> : null}
        {toZones.isError ? (
          <FailureBanner variant="error" title={failureText(toZones.error, t.to.loadFailed)} />
        ) : null}
        {divided ? (
          <ScanZone
            field={locationField}
            label={t.to.arrivedScanLabel}
            prompt={t.to.scanPlaceholder}
            error={
              scannedLocation !== null && destination.data === null
                ? t.to.notFound(scannedLocation)
                : wrongArrival
                  ? t.to.otherWarehouse(warehouseNameOf(shipped.transfer.toWarehouseId) ?? '')
                  : undefined
            }
            tools={manualTool(locationField, t.to.manualLabel, t.to.manualSubmit)}
            standby
          />
        ) : null}
        {scannedLocation !== null && destination.isPending ? (
          <p role="status">{t.to.loading}</p>
        ) : null}
        {saveFailed ? (
          <AlertBanner
            variant="error"
            title={t.saveFailed.title}
            onDismiss={() => setSaveFailed(false)}
            dismissLabel={t.scan.close}
          >
            {t.saveFailed.description}
          </AlertBanner>
        ) : null}

        <section
          className="stock-transfer__dest-card"
          aria-label={shipped.transfer.stockTransferNo}
        >
          <span className="stock-transfer__dest-label">{shipped.transfer.stockTransferNo}</span>
          <span className="stock-transfer__dest-warehouse">
            {t.arrive.route(
              warehouseNameOf(shipped.transfer.fromWarehouseId) ?? '',
              warehouseNameOf(shipped.transfer.toWarehouseId) ?? '',
            )}
          </span>
          {arriveLocation === null ? null : (
            <span className="stock-transfer__dest-location">
              {t.to.picked(divided ? arriveLocation.locationCode : arriveLocation.locationName)}
            </span>
          )}
        </section>

        <ArriveLots
          lines={shipped.lines}
          itemOf={(line) => ({
            itemCode: arriveItems.get(line.itemId)?.itemCode ?? '',
            itemName: arriveItems.get(line.itemId)?.itemName ?? '',
          })}
          lotNoOf={(line) => arriveLots.data?.get(line.lotId)?.lotNo ?? null}
          uomOf={uomOf}
        />

        <BottomActionBar
          primary={{
            label: t.submitArrive,
            disabled: !arriveReady,
            onClick: () => void arrive(),
          }}
        />
      </div>
    );
  }

  /*
   * 자재가 있는 창고는 선택지에서 뺀다 — 같은 창고 안 위치 이동은 홈의 「위치 이동」이 맡는다(사용자 결정 2026-12-10).
   * 전에는 여기서 자기 창고를 고르면 위치 이동으로 바뀌어, 메뉴와 탭 이름만 보고는 찾을 수 없었다.
   */
  const toWarehouseOptions = (warehouses.data ?? [])
    .filter((each) => !each.isExternal)
    .filter((each) => source === null || each.warehouseId !== source.warehouseId)
    .sort(byDestinationOrder)
    .map((each) => ({
      value: String(each.warehouseId),
      label: `${each.warehouseCode} ${each.warehouseName}`,
    }));

  const sendPanel = (
    <div className="stock-transfer__tab">
      <fieldset className="stock-transfer__types" aria-label={t.type.legend}>
        {TYPES.map((each) => (
          <Radio
            key={each.value}
            name="transfer-type"
            value={each.value}
            checked={type === each.value}
            onChange={() => {
              setType(each.value);
            }}
          >
            {each.label}
          </Radio>
        ))}
      </fieldset>

      {/*
       * 도착 창고만 고른다(QC 2026-12-09) — 위치는 받는 쪽이 정한다. 이름이 같은 창고가 있어(제품 창고 (영업) 둘) 코드를
       * 앞에 둔다.
       */}
      <div className="stock-transfer__dest-field">
        <label htmlFor="stock-transfer-to-warehouse">{t.to.warehouseLabel}</label>
        <Select
          id="stock-transfer-to-warehouse"
          size="xl"
          placeholder={t.to.warehousePlaceholder}
          value={toWarehouseId === null ? null : String(toWarehouseId)}
          onChange={(value) => {
            setToWarehouseId(Number(value));
          }}
          options={toWarehouseOptions}
        />
      </div>
      {warehouses.isError ? (
        <FailureBanner
          variant="error"
          title={failureText(warehouses.error, t.to.warehouseLoadFailed)}
        />
      ) : null}
      {toZones.isError ? (
        <FailureBanner variant="error" title={failureText(toZones.error, t.to.loadFailed)} />
      ) : null}

      {/* 도착 창고를 먼저 고른 뒤 그 창고의 자재를 스캔했다 — 선택지로는 막지 못한 경우다. 같은 창고 안은 위치 이동이 맡는다. */}
      {sameWarehouse ? (
        <AlertBanner variant="error" title={t.to.sameWarehouse}>
          {t.to.sameWarehouseWhy}
        </AlertBanner>
      ) : null}
      {/* 헤더는 출발 창고를 하나만 받는다. 섞으면 없는 자리에서 빼는 것이 된다. */}
      {mixed ? <AlertBanner variant="error" title={t.from.mixedWarehouse} /> : null}
      {/* 결정 14 — 보류는 막지 않고 알린다. 막으면 현장이 물건을 못 옮긴다. */}
      {held.length > 0 ? (
        <AlertBanner variant="warning" title={t.hold.title(held.length)}>
          {t.hold.description}
        </AlertBanner>
      ) : null}

      {lines.length === 0 ? null : (
        <TransferTally
          lines={lines}
          itemOf={itemOf}
          uomOf={uomOf}
          nameOf={nameOf}
          currentLotId={addedLotId}
          duplicateLotId={duplicateLotId}
          focusKey={scanKey}
          onQty={setQty}
          onKeypad={setKeypadFor}
          onOpen={setViewLotId}
        />
      )}
    </div>
  );

  const receivePanel = (
    <section className="stock-transfer__tab" aria-label={t.unfinished.legend}>
      {unfinished.isPending ? <p role="status">{t.unfinished.loading}</p> : null}
      {unfinished.isError ? (
        <FailureBanner
          variant="warning"
          title={failureText(unfinished.error, t.unfinished.loadFailed)}
        />
      ) : null}
      {/* 다른 단말이 반출한 것은 오프라인에서 오지 않는다. 없다고 단정하면 안 된다. */}
      {!online ? <p className="stock-transfer__note">{t.unfinished.offline}</p> : null}
      {unfinished.isSuccess && unfinished.data.length === 0 ? (
        <p className="stock-transfer__note">{t.unfinished.none}</p>
      ) : null}
      {/* 한 줄씩 — 이동 번호 · 라인 수 · 출발 → 도착, 오른쪽 [이어서 하기](사용자 지시 2026-11-20). */}
      {(unfinished.data ?? []).length === 0 ? null : (
        <div className="transfer-tally__box">
          <table
            className="transfer-tally__table"
            style={rowNumberStyle((unfinished.data ?? []).length)}
          >
            <colgroup>
              <col className="transfer-tally__col-no" />
              <col />
              <col className="stock-transfer__col-resume" />
            </colgroup>
            <tbody>
              {(unfinished.data ?? []).map((each, index) => (
                <tr key={each.transfer.stockTransferId}>
                  <td className="transfer-tally__no">{index + 1}</td>
                  <td className="transfer-tally__item transfer-tally__item--static">
                    <span className="transfer-tally__code">
                      {t.unfinished.item(each.transfer.stockTransferNo, each.lines.length)}
                    </span>
                    <span className="transfer-tally__name">
                      {t.arrive.route(
                        warehouseNameOf(each.transfer.fromWarehouseId) ?? '',
                        warehouseNameOf(each.transfer.toWarehouseId) ?? '',
                      )}
                    </span>
                  </td>
                  <td className="stock-transfer__resume">
                    <Button
                      variant="outlined"
                      size="sm"
                      onClick={() => {
                        setShipNotice(false);
                        setShipped(each);
                        setScannedLocation(null);
                      }}
                    >
                      {t.unfinished.resume}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );

  return (
    <div
      className={
        keypad === null
          ? 'stock-transfer with-bottom-action-bar'
          : 'stock-transfer with-bottom-action-bar docked-pad-open'
      }
    >
      {/* 스캔 칸은 맨 위 하나 — 자재 LOT 라벨을 반출 목록에 담는다(시안 A). */}
      <ScanZone
        field={sendField}
        label={t.scan.label}
        prompt={tab === 'receive' ? t.scan.receivePrompt : t.scan.prompt}
        tools={manualTool(sendField, t.scan.manualLabel, t.scan.manualSubmit)}
        standby
      />
      <div className="stock-transfer__status">{tab === 'receive' ? receiveNotice : notice}</div>
      {saveFailed ? (
        <AlertBanner
          variant="error"
          title={t.saveFailed.title}
          onDismiss={() => setSaveFailed(false)}
          dismissLabel={t.scan.close}
        >
          {t.saveFailed.description}
        </AlertBanner>
      ) : null}

      {/* 받기 탭 이름표에 남은 건수는 적지 않는다(탭 이름표 건수 금지, 사용자 지시 2026-11-23). */}
      <Tabs
        aria-label={t.tabs.label}
        value={tab}
        onChange={(value) => {
          setTab(value === 'receive' ? 'receive' : 'send');
          setArrivalLot(null);
          setNoArrival(false);
        }}
        items={[
          { value: 'send', label: t.tabs.send, content: tab === 'send' ? sendPanel : null },
          {
            value: 'receive',
            label: t.tabs.receive,
            content: tab === 'receive' ? receivePanel : null,
          },
        ]}
      />

      {tab === 'send' ? (
        <BottomActionBar
          primary={{
            label: t.submitShip(lines.length),
            disabled: !shipReady,
            onClick: () => void ship(),
          }}
        />
      ) : null}

      {viewed === null ? null : (
        <TransferSheet
          line={viewed}
          item={itemOf(viewed)}
          fromWarehouse={warehouseNameOf(viewed.warehouseId)}
          uom={uomOf(viewed.uomId)}
          onRemove={() => {
            setLines((current) => current.filter((each) => each.lotId !== viewed.lotId));
            setViewLotId(null);
            setAddedLotId(null);
            setDuplicateLotId(null);
          }}
          onDismiss={() => {
            setViewLotId(null);
          }}
        />
      )}

      {keypad === null ? null : (
        <DockedNumberPad
          head={nameOf(keypad.line)}
          fieldId={qtyFieldId(keypad.line.lotId)}
          value={keypad.line.qty}
          onChange={(value) => {
            setQty(keypad.line.lotId, value);
          }}
          onClose={() => {
            setKeypadFor(null);
          }}
          move={{
            canPrevious: keypad.at > 0,
            canNext: keypad.at < lines.length - 1,
            onPrevious: () => {
              setKeypadFor(lines[keypad.at - 1]?.lotId ?? null);
            },
            onNext: () => {
              setKeypadFor(lines[keypad.at + 1]?.lotId ?? null);
            },
            previousLabel: t.from.previousLine,
            nextLabel: t.from.nextLine,
          }}
          allowDecimal
        />
      )}
      {unsavedGuard}
    </div>
  );
};
