import { AlertBanner, Icon, IconButton, Radio, Tabs } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState } from 'react';
import { playErrorTone } from '../../patterns/error-tone';
import { signal } from '../../patterns/scan-feedback';
import { ScanZone } from '../../patterns/scan-zone';
import { Link } from 'react-router';

import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { Button } from '../../patterns/button';
import { useLocationByCodeAnywhere } from '../../patterns/locations';
import { lifecycleNoticeOf, useScannedLot } from '../../patterns/lots';
import { uomLabelOf, useItemLabels, useUomCodes } from '../../patterns/masters';
import { useOnlineStatus } from '../../patterns/online-status';
import { useOutbox } from '../../patterns/outbox';
import { useBackStep } from '../../patterns/back-step';
import { DockedNumberPad } from '../../patterns/docked-number-pad';
import { useScanField } from '../../patterns/use-scan-field';
import { useScreenTitle } from '../../patterns/screen-title';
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
  NORMAL,
  SHIP_LABEL,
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
   * 스캔 칸 하나가 두 라벨을 받는다 — 방금 읽은 값을 먼저 위치 코드로 묻고, 위치가 아니면 자재 LOT 으로 묻는다. 위치 코드는
   * 창고 위치 코드로 시작하고 모든 창고를 통틀어 유일하다(서버 #292).
   */
  const [probeCode, setProbeCode] = useState<string | null>(null);
  /** 방금 도착 위치가 정해졌다 — 알림 한 줄(✕ 로 닫는다). */
  const [destNotice, setDestNotice] = useState(false);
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
   * 위치는 창고를 가리지 않고 코드로 찾는다(사용자 지적 2026-12-02 「분명 location 이 존재하는데 위치를 찾지 못했습니다」) —
   * 고른 창고 안에서만 찾으면 이름이 같은 창고를 잘못 고른 것만으로 있는 위치가 없다고 나왔다. 보낼 때는 찾은 위치가 도착
   * 창고를 정하고, 이어서 하기(도착)는 이동의 도착 창고 위치인지 본다.
   */
  const destination = useLocationByCodeAnywhere(scannedLocation);
  const probe = useLocationByCodeAnywhere(probeCode);
  const foundLot = useScannedLot(scannedLot);
  const balances = useLotBalances(foundLot.data?.lotId ?? null);
  const itemLabels = useItemLabels(lines.map((line) => line.itemId));
  /* 도착(이어서 하기) — 옮기는 줄의 품목 · LOT 번호. 줄에는 대리키만 있다. */
  const arriveItems = useItemLabels(shipped?.lines.map((line) => line.itemId) ?? []);
  const arriveLots = useLotsById(shipped?.lines.map((line) => line.lotId) ?? []);

  const toWarehouse = (warehouses.data ?? []).find((each) => each.warehouseId === toWarehouseId);
  const scannedPlace = destination.data ?? null;
  /* 이어서 하기 — 이동의 도착 창고가 아닌 위치는 받지 않는다. */
  const wrongArrival =
    shipped !== null &&
    scannedPlace !== null &&
    scannedPlace.warehouseId !== shipped.transfer.toWarehouseId;
  const toLocation = wrongArrival ? null : scannedPlace;

  /* 보낼 때 — 스캔한 위치의 창고가 도착 창고다. 고른 창고와 다르면 라벨이 이긴다. */
  useEffect(() => {
    if (shipped === null && scannedPlace !== null && scannedPlace.warehouseId !== toWarehouseId) {
      setToWarehouseId(scannedPlace.warehouseId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 새 위치를 찾았을 때만 돈다
  }, [scannedPlace?.locationId]);
  const held = heldLines(lines);

  /*
   * 큐에 담긴 것은 서버 응답에 없다. 읽기 전에는 담긴 것이 없는 것과 구별되지 않아 그 사이에
   * 다시 반출하게 되므로, 읽기 전에는 담긴 것으로 세어 막아 둔다.
   */
  const queuedShips = loaded
    ? queuedShipsFor(
        pendingOf(SHIP_LABEL),
        lines.map((line) => line.lotId),
      )
    : 1;

  const source = sourceEndOf(lines);
  const sameWarehouse =
    source !== null && toWarehouseId !== null && isSameWarehouse(source.warehouseId, toWarehouseId);
  const mixed = mixedSourceWarehouses(lines);

  const shipReady =
    canShip(lines, worker !== null, queuedShips) && toLocation !== null && !sameWarehouse;
  const arriveReady = canArrive(
    shipped?.transfer ?? null,
    toLocation?.locationId ?? null,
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

  /* 찾지 못한 번호 — 담지 않음 빨강과 거부음. */
  const notFound = scannedLot !== null && foundLot.data === null;

  useEffect(() => {
    if (notFound) {
      setScanKey((key) => key + 1);
      playErrorTone();
    }
  }, [notFound]);

  /* 읽은 값이 위치면 도착 위치로, 아니면(또는 위치를 묻지 못했으면) 자재 LOT 으로 묻는다. */
  useEffect(() => {
    if (probeCode === null || (!probe.isSuccess && !probe.isError)) {
      return;
    }

    if (probe.isSuccess && probe.data !== null) {
      setScannedLocation(probeCode);
      setDestNotice(true);
      signal('confirm');
    } else {
      setScannedLot(probeCode);
    }
    setProbeCode(null);
  }, [probeCode, probe.isSuccess, probe.isError, probe.data]);

  const sendField = useScanField({
    onScan: (value) => {
      setTab('send');
      setViewLotId(null);
      setAddedLotId(null);
      setDuplicateLotId(null);
      setStockGap(false);
      setUnknownBusinessUnit(false);
      setLifecycleNotice(null);
      setShipNotice(false);
      setDestNotice(false);
      setScannedLot(null);
      setProbeCode(value.trim());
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
  useBackStep(shipped === null && lines.length > 0, () => {
    setLines([]);
    setScannedLot(null);
    setAddedLotId(null);
    setDuplicateLotId(null);
    setStockGap(false);
  });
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
    setProbeCode(null);
    setDestNotice(false);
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
    if (worker === null || toWarehouse === undefined || toLocation === null || inFlight.current) {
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
        toLocation.locationId,
        lines,
        new Date(),
        worker.workerNo,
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
      setDestNotice(false);
      setShipNotice(true);
    } finally {
      inFlight.current = false;
    }
  };

  const arrive = async () => {
    if (worker === null || shipped === null || toLocation === null || inFlight.current) {
      return;
    }

    inFlight.current = true;
    setSaveFailed(false);

    try {
      const draft = toArriveDraft(
        shipped.transfer,
        shipped.lines,
        toLocation.locationId,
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

  /* 담지 못한 까닭 — 위치도 자재 LOT 도 아닌 값 · 대기 · 폐기 · 재고 없음 · 사업장 모름. */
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
   * 도착 위치 · 반출 결과 가운데 마지막 하나만. 자재 LOT 번호는 적지 않는다.
   */
  const notice =
    probeCode !== null || (scannedLot !== null && foundLot.isPending) ? (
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
    ) : destNotice && toLocation !== null ? (
      <AlertBanner
        variant="success"
        title={t.to.set}
        onDismiss={() => setDestNotice(false)}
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
   */
  if (shipped !== null) {
    return (
      <div className="stock-transfer with-bottom-action-bar">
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
          {toLocation === null ? null : (
            <span className="stock-transfer__dest-location">
              {t.to.picked(toLocation.locationCode)}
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

      {/* 도착 칸 — 위치 라벨을 스캔하면 창고 · 위치가 선다. 다른 위치를 스캔하면 바뀐다. */}
      <section className="stock-transfer__dest-card" aria-label={t.to.legend}>
        <span className="stock-transfer__dest-label">{t.to.cardLabel}</span>
        {toLocation !== null && toWarehouse !== undefined ? (
          <>
            <span className="stock-transfer__dest-warehouse">
              {`${toWarehouse.warehouseCode} ${toWarehouse.warehouseName}`}
            </span>
            <span className="stock-transfer__dest-location">{toLocation.locationCode}</span>
          </>
        ) : (
          <span className="stock-transfer__dest-unset">{t.to.unset}</span>
        )}
      </section>

      {/* 이동 헤더가 창고 간만 받는다. 같은 창고 안은 적을 자리가 없다. */}
      {sameWarehouse ? <AlertBanner variant="error" title={t.to.sameWarehouse} /> : null}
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
                        setToWarehouseId(each.transfer.toWarehouseId);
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
      {/* 스캔 칸은 맨 위 하나 — 위치 라벨이면 도착 위치, 자재 LOT 라벨이면 반출 목록에 담는다(시안 A). */}
      <ScanZone
        field={sendField}
        label={t.scan.label}
        prompt={t.scan.prompt}
        tools={manualTool(sendField, t.scan.manualLabel, t.scan.manualSubmit)}
        standby
      />
      <div className="stock-transfer__status">{notice}</div>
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
    </div>
  );
};
