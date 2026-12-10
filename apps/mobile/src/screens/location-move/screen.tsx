import { AlertBanner, Icon, IconButton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueries } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { useApiClient } from '../../patterns/api-context';
import { useBackStep } from '../../patterns/back-step';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { Button } from '../../patterns/button';
import { DockedNumberPad } from '../../patterns/docked-number-pad';
import { playErrorTone } from '../../patterns/error-tone';
import {
  isStockableLocation,
  locationKeys,
  useLocationByCodeAnywhere,
  type Location,
} from '../../patterns/locations';
import { useLoadFailure } from '../../patterns/load-failure';
import { lifecycleNoticeOf, useScannedLot } from '../../patterns/lots';
import { uomLabelOf, useItemLabels, useUomCodes } from '../../patterns/masters';
import { useOutbox } from '../../patterns/outbox';
import { runRequest } from '../../patterns/request';
import { signal } from '../../patterns/scan-feedback';
import { ScanZone } from '../../patterns/scan-zone';
import { useScanField } from '../../patterns/use-scan-field';
import { useScreenTitle } from '../../patterns/screen-title';
import { useUnsavedGuard } from '../../patterns/unsaved-guard';
import { useWorkerSession } from '../../patterns/worker-session';
import { useTerminalWarehouse } from '../putaway/queries';
import { useLotBalances, useWarehouses } from '../stock-transfer/queries';
import { TransferSheet } from '../stock-transfer/transfer-sheet';
import { qtyFieldId, TransferTally } from '../stock-transfer/transfer-tally';
import {
  MOVE_LABEL,
  SHIP_LABEL,
  canMove,
  heldLines,
  moveBlockOf,
  moveProblemOf,
  queuedShipsFor,
  sourcePickOf,
  toMoveDraft,
  type DraftLine,
  type MoveBlock,
} from '../stock-transfer/transfer';
import '../../patterns/scan-result.css';
import '../stock-transfer/screen.css';
import './screen.css';

const t = messages.locationMove;
/* 재고 이동과 같은 말 — 결과 · 재고 없음 · 이미 담음 · 수량 잘못 · 숫자판 이동. */
const st = messages.stockTransfer;

type Outcome = 'held' | 'sent' | 'rejected';

/** 방금 스캔한 것을 받지 못한 까닭. */
type Problem =
  /** 이 창고가 아닌 창고의 위치. */
  | { kind: 'otherWarehouse' }
  | { kind: 'notStockable' }
  /** 스캔한 위치에 이미 있는 자재가 목록에 있다 — 몇 번 자재인지. */
  | { kind: 'samePlace'; no: number }
  /** 방금 스캔한 자재가 이미 도착 위치에 있다. */
  | { kind: 'alreadyThere' }
  /** 자재가 이 PDA 의 창고가 아닌 창고에 있다. */
  | { kind: 'notMyWarehouse' };

/** 이 PDA 가 위치 이동을 하지 못하는 까닭을 알리는 말. */
const blockText = (why: MoveBlock): { title: string; body: string } => {
  switch (why) {
    case 'unassigned':
      return { title: t.problem.noWarehouse, body: t.problem.noWarehouseWhy };
    case 'unknown':
      return { title: t.problem.unknownWarehouse, body: t.problem.unknownWarehouseWhy };
    case 'other':
      return { title: t.problem.notMyWarehouse, body: t.problem.notMyWarehouseWhy };
  }
};

/** 담은 줄의 현재 위치 코드 — 잔고 줄에는 위치 번호만 있다. 위치마다 한 번 묻고 앱 안에 둔다. */
const useLocationCodes = (locationIds: readonly number[]): Map<number, string> => {
  const { client } = useApiClient();
  const unique = [...new Set(locationIds)];
  const found = useQueries({
    queries: unique.map((locationId) => ({
      queryKey: locationKeys.byId(locationId),
      queryFn: async () => {
        const data = await runRequest(() =>
          client.GET('/mdm/locations/{locationId}', { params: { path: { locationId } } }),
        );

        return data.location;
      },
    })),
  });

  return new Map(
    found.flatMap((each) =>
      each.data === undefined ? [] : [[each.data.locationId, each.data.locationCode] as const],
    ),
  );
};

/**
 * 위치 이동 — 이 PDA 에 지정된 창고 안에서 자재 LOT 의 위치를 바꾼다(사용자 결정 2026-12-10, 개선안 A).
 *
 * 전에는 재고 이동 「보내기」 탭에서 도착 창고로 자기 창고를 골라야 나타나, 메뉴와 탭 이름만 보고는 찾을 수 없었고
 * 위치 이동 중에도 「반출 목록」이 그대로 보였다. 이 화면에는 탭 · 이동 유형 · 창고 선택이 없다. 창고는 앱바의 이 기기
 * 창고로 정해져 있고, 스캔 칸 하나가 자재 LOT 라벨과 도착 위치 라벨을 함께 받는다(어느 쪽을 먼저 스캔해도 된다).
 */
export const LocationMoveScreen = () => {
  useScreenTitle(t.title);
  const failureText = useLoadFailure();

  const { enqueue, flush, isRejected, loaded, pendingOf } = useOutbox();
  const { worker } = useWorkerSession();

  const [scanned, setScanned] = useState<string | null>(null);
  const [place, setPlace] = useState<Location | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  /** 방금 도착 위치를 정했다 — 다음 스캔까지 초록 알림. */
  const [placedNotice, setPlacedNotice] = useState(false);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [duplicateLotId, setDuplicateLotId] = useState<number | null>(null);
  const [addedLotId, setAddedLotId] = useState<number | null>(null);
  /** 결과가 바뀔 때마다 하나씩 — 표가 강조한 줄로 옮겨 간다. */
  const [scanKey, setScanKey] = useState(0);
  const [viewLotId, setViewLotId] = useState<number | null>(null);
  const [stockGap, setStockGap] = useState<false | 'noStock' | 'inTransit'>(false);
  const [unknownBusinessUnit, setUnknownBusinessUnit] = useState(false);
  const [lifecycleNotice, setLifecycleNotice] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [keypadFor, setKeypadFor] = useState<number | null>(null);
  /* 상태로 두면 같은 틱에 두 번 누른 것을 막지 못한다 — 같은 물건이 두 번 옮겨진다. */
  const inFlight = useRef(false);
  const linesRef = useRef<DraftLine[]>([]);
  linesRef.current = lines;
  const placeRef = useRef<Location | null>(null);
  placeRef.current = place;

  /*
   * 위치 이동은 이 PDA 에 지정된 창고 안에서만 한다(사용자 결정 2026-12-09). 창고가 지정되지 않은 PDA 는 홈 목록에
   * 이 화면을 걸지 않지만, 주소로 들어오면 까닭을 알리고 막는다. 서버도 같은 기준으로 거절한다.
   */
  const myWarehouse = useTerminalWarehouse();
  const myWarehouseId =
    myWarehouse === undefined || myWarehouse === null ? myWarehouse : myWarehouse.warehouseId;
  const block = moveBlockOf(myWarehouseId, null);

  const warehouses = useWarehouses();
  const foundLot = useScannedLot(scanned);
  const balances = useLotBalances(foundLot.data?.lotId ?? null);
  /* 자재 LOT 이 아닌 라벨은 위치로 찾아본다 — 도착 위치다. */
  const lotMissing = scanned !== null && foundLot.data === null;
  const scannedPlace = useLocationByCodeAnywhere(lotMissing ? scanned : null);
  const itemLabels = useItemLabels(lines.map((line) => line.itemId));
  const placeCodes = useLocationCodes(lines.map((line) => line.fromLocationId));
  const uoms = useUomCodes(true);
  const uomOf = (uomId: number | null | undefined) => uomLabelOf(uoms.data, uomId);

  const held = heldLines(lines);
  const moveProblem = place === null ? null : moveProblemOf(lines, place.locationId);
  /* 아직 가지 않은 반출 · 위치 이동이 있는 LOT 은 출발 위치가 곧 바뀐다. 읽기 전에는 담긴 것으로 세어 막는다. */
  const queued = loaded
    ? queuedShipsFor(
        [...pendingOf(SHIP_LABEL), ...pendingOf(MOVE_LABEL)],
        lines.map((line) => line.lotId),
      )
    : 1;
  const ready =
    block === null && canMove(lines, place?.locationId ?? null, worker !== null, queued);

  /*
   * 스캔한 LOT 을 목록에 얹는다. 재고가 온 뒤에 일어나야 해서 렌더 중에 하지 않는다. 같은 LOT 을 두 번 세면 같은
   * 물건을 두 번 옮기는 것이 된다.
   */
  useEffect(() => {
    const lot = foundLot.data;
    const rows = balances.data;

    if (lot === undefined || lot === null || rows === undefined) {
      return;
    }

    setScanned(null);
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

    if (myWarehouseId === undefined || myWarehouseId === null) {
      playErrorTone();
      return;
    }

    /* 이 창고에 있는 재고를 먼저 본다 — 한 LOT 이 여러 창고에 걸쳐 있어도 이 창고 몫만 옮긴다. */
    const mine = rows.filter((row) => row.warehouseId === myWarehouseId);
    const pick = sourcePickOf(mine.length > 0 ? mine : rows, warehouses.data ?? []);

    if (pick.kind !== 'row') {
      setStockGap(pick.kind === 'noStock' || pick.kind === 'inTransit' ? pick.kind : false);
      setUnknownBusinessUnit(pick.kind === 'unknownBusinessUnit');
      playErrorTone();
      return;
    }

    setStockGap(false);
    setUnknownBusinessUnit(false);

    const at = pick.row;
    const { locationId: fromLocationId, warehouseId, businessUnitId } = pick;

    if (warehouseId !== myWarehouseId) {
      setProblem({ kind: 'notMyWarehouse' });
      playErrorTone();
      return;
    }

    if (linesRef.current.some((each) => each.lotId === lot.lotId)) {
      setDuplicateLotId(lot.lotId);
      signal('warn');
      return;
    }

    /* 도착 위치를 정해 둔 뒤 — 이미 그 위치에 있는 자재는 옮길 것이 없다. */
    if (placeRef.current?.locationId === fromLocationId) {
      setProblem({ kind: 'alreadyThere' });
      playErrorTone();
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
  }, [foundLot.data, balances.data, warehouses.data, myWarehouseId]);

  /* 스캔한 라벨이 위치였다 — 이 창고의 둘 수 있는 위치면 도착 위치로 정한다. */
  useEffect(() => {
    const found = scannedPlace.data;

    if (!lotMissing || found === undefined || found === null) {
      return;
    }

    setScanned(null);
    setScanKey((key) => key + 1);

    if (myWarehouseId === undefined || myWarehouseId === null) {
      playErrorTone();
      return;
    }

    if (found.warehouseId !== myWarehouseId) {
      setProblem({ kind: 'otherWarehouse' });
      playErrorTone();
      return;
    }

    if (!found.isActive || !isStockableLocation(found)) {
      setProblem({ kind: 'notStockable' });
      playErrorTone();
      return;
    }

    /* 목록의 자재가 이미 그 위치에 있다 — 몇 번 자재인지 말한다(서버도 출발 = 도착을 받지 않는다). */
    const same = linesRef.current.findIndex((line) => line.fromLocationId === found.locationId);

    if (same !== -1) {
      setProblem({ kind: 'samePlace', no: same + 1 });
      playErrorTone();
      return;
    }

    setPlace(found);
    setPlacedNotice(true);
    signal('confirm');
  }, [scannedPlace.data, lotMissing, myWarehouseId]);

  /* 자재 LOT 도 위치도 아니다 — 담지 않음 빨강과 거부음. */
  const notFound = lotMissing && scannedPlace.data === null;

  useEffect(() => {
    if (notFound) {
      setScanKey((key) => key + 1);
      playErrorTone();
    }
  }, [notFound]);

  const field = useScanField({
    onScan: (value) => {
      setViewLotId(null);
      setAddedLotId(null);
      setDuplicateLotId(null);
      setStockGap(false);
      setUnknownBusinessUnit(false);
      setLifecycleNotice(null);
      setProblem(null);
      setPlacedNotice(false);
      setScanned(value.trim());
    },
  });

  const clear = () => {
    setLines([]);
    setScanned(null);
    setPlace(null);
    setAddedLotId(null);
    setDuplicateLotId(null);
    setViewLotId(null);
    setStockGap(false);
    setUnknownBusinessUnit(false);
    setLifecycleNotice(null);
    setProblem(null);
    setPlacedNotice(false);
  };

  const restart = () => {
    clear();
    setOutcome(null);
    setSaveFailed(false);
  };

  /* 스캔해 둔 자재가 있으면 뒤로가기 · 홈으로 나가기 전에 한 번 묻는다. */
  const holding = lines.length > 0;
  useBackStep(holding && outcome !== null, restart);
  const unsavedGuard = useUnsavedGuard(holding && outcome === null, clear);
  useBackStep(viewLotId !== null, () => {
    setViewLotId(null);
  });

  const keypadAt = lines.findIndex((line) => line.lotId === keypadFor);
  const keypad = keypadAt === -1 ? null : { at: keypadAt, line: lines[keypadAt] as DraftLine };

  const move = async () => {
    if (
      worker === null ||
      place === null ||
      myWarehouseId === undefined ||
      myWarehouseId === null ||
      inFlight.current
    ) {
      return;
    }

    inFlight.current = true;
    setSaveFailed(false);
    setPlacedNotice(false);

    try {
      const draft = toMoveDraft(myWarehouseId, place, lines, new Date(), worker.workerNo);

      /* 담기지 못하면 적은 것이 어디에도 없다. 말하지 않으면 사람은 옮긴 줄 안다. */
      try {
        await enqueue(draft);
      } catch {
        setSaveFailed(true);
        return;
      }

      const result = await flush().catch(() => null);
      const mine = (each: { idempotencyKey: string }) =>
        each.idempotencyKey === draft.idempotencyKey;

      setOutcome(
        (result !== null && result.rejected.some((each) => mine(each.entry))) ||
          isRejected(draft.idempotencyKey)
          ? 'rejected'
          : result === null || result.remaining.some(mine)
            ? 'held'
            : 'sent',
      );
    } finally {
      inFlight.current = false;
    }
  };

  if (outcome !== null) {
    return (
      <div className="stock-transfer">
        {outcome === 'sent' ? <AlertBanner variant="success" title={st.sent.title} /> : null}
        {outcome === 'held' ? (
          <AlertBanner variant="warning" title={t.held.title}>
            {t.held.description}
          </AlertBanner>
        ) : null}
        {outcome === 'rejected' ? (
          <AlertBanner variant="error" title={st.rejected.title}>
            {st.rejected.description}
            <Link to="/rejections">{st.rejected.action}</Link>
          </AlertBanner>
        ) : null}
        <Button variant="filled" size="2xl" className="stock-transfer__wide" onClick={restart}>
          {st.another}
        </Button>
      </div>
    );
  }

  const itemOf = (line: DraftLine) => ({
    itemCode: itemLabels.get(line.itemId)?.itemCode ?? '',
    itemName: itemLabels.get(line.itemId)?.itemName ?? '',
  });
  const nameOf = (line: DraftLine): string => st.from.name(itemOf(line).itemCode, line.lotNo);
  const setQty = (lotId: number, value: string) => {
    setLines((current) =>
      current.map((each) => (each.lotId === lotId ? { ...each, qty: value } : each)),
    );
  };
  const viewed = lines.find((line) => line.lotId === viewLotId) ?? null;
  const added = lines.find((line) => line.lotId === addedLotId) ?? null;
  const duplicateAt = lines.findIndex((line) => line.lotId === duplicateLotId);
  const myWarehouseName =
    (warehouses.data ?? []).find((each) => each.warehouseId === myWarehouseId)?.warehouseName ??
    null;

  /* 받지 못한 까닭 — 조회 실패 · 모르는 라벨 · 위치 문제 · 대기 · 폐기 · 재고 없음 · 사업장 모름. */
  const rejectOf = (): { title: string; body: string | null; clear: () => void } | null => {
    if (foundLot.isError) {
      return {
        title: failureText(foundLot.error, st.from.loadFailed) ?? st.from.loadFailed,
        body: null,
        clear: () => setScanned(null),
      };
    }
    if (scannedPlace.isError) {
      return {
        title: failureText(scannedPlace.error, t.place.loadFailed) ?? t.place.loadFailed,
        body: null,
        clear: () => setScanned(null),
      };
    }
    if (notFound && scanned !== null) {
      return { title: t.scan.unknown, body: scanned, clear: () => setScanned(null) };
    }
    if (problem !== null) {
      const close = () => setProblem(null);

      switch (problem.kind) {
        case 'otherWarehouse':
          return {
            title: t.problem.otherWarehouse,
            body: t.problem.otherWarehouseWhy,
            clear: close,
          };
        case 'notStockable':
          return { title: t.problem.notStockable, body: t.problem.notStockableWhy, clear: close };
        case 'samePlace':
          return { title: t.problem.samePlace(problem.no), body: null, clear: close };
        case 'alreadyThere':
          return { title: t.problem.alreadyThere, body: null, clear: close };
        case 'notMyWarehouse':
          return { ...blockText('other'), clear: close };
      }
    }
    if (lifecycleNotice !== null) {
      return { title: lifecycleNotice, body: null, clear: () => setLifecycleNotice(null) };
    }
    if (stockGap === 'inTransit') {
      return {
        title: st.from.inTransit,
        body: t.problem.inTransitWhy,
        clear: () => setStockGap(false),
      };
    }
    if (stockGap) {
      return { title: st.from.noStock, body: null, clear: () => setStockGap(false) };
    }
    if (unknownBusinessUnit) {
      return {
        title: st.from.unknownBusinessUnit,
        body: st.from.unknownBusinessUnitWhy,
        clear: () => setUnknownBusinessUnit(false),
      };
    }

    return null;
  };
  const reject = rejectOf();

  /* 스캔 칸 바로 아래 알림 한 자리 — 담음 · 이미 담음 · 받지 않음 · 도착 위치 선택 가운데 마지막 하나만. */
  const notice =
    scanned !== null && (foundLot.isPending || (lotMissing && scannedPlace.isPending)) ? (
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
        title={st.result.duplicate(duplicateAt + 1)}
        onDismiss={() => setDuplicateLotId(null)}
        dismissLabel={t.scan.close}
      />
    ) : placedNotice && place !== null && moveProblem === null ? (
      <AlertBanner
        variant="success"
        title={t.place.picked(place.locationCode)}
        onDismiss={() => setPlacedNotice(false)}
        dismissLabel={t.scan.close}
      />
    ) : added !== null ? (
      <AlertBanner
        variant="success"
        title={t.added(itemOf(added).itemCode, `${added.qty} ${uomOf(added.uomId)}`.trim())}
        onDismiss={() => setAddedLotId(null)}
        dismissLabel={t.scan.close}
      />
    ) : null;

  return (
    <div
      className={
        keypad === null
          ? 'stock-transfer location-move with-bottom-action-bar'
          : 'stock-transfer location-move with-bottom-action-bar docked-pad-open'
      }
    >
      <ScanZone
        field={field}
        label={t.scan.label}
        prompt={t.scan.prompt}
        tools={
          <IconButton
            icon={field.manual ? 'keyboard_return' : 'keyboard'}
            size="lg"
            aria-label={field.manual ? t.scan.manualSubmit : t.scan.manualLabel}
            onClick={field.manual ? field.submitManual : field.openManual}
          />
        }
        standby
      />
      <div className="stock-transfer__status">{notice}</div>
      {block === null ? null : (
        <AlertBanner variant="error" title={blockText(block).title}>
          {blockText(block).body}
        </AlertBanner>
      )}
      {saveFailed ? (
        <AlertBanner
          variant="error"
          title={st.saveFailed.title}
          onDismiss={() => setSaveFailed(false)}
          dismissLabel={t.scan.close}
        >
          {st.saveFailed.description}
        </AlertBanner>
      ) : null}

      {/* 도착 위치 칸 — 비었으면 무엇을 스캔할지, 정해지면 위치 코드를 크게. */}
      <section
        className="location-move__place"
        data-set={place !== null}
        aria-label={t.place.label}
      >
        <Icon name="location_on" size={24} />
        <span className="location-move__place-text">
          <span className="location-move__place-label">{t.place.label}</span>
          {place === null ? (
            <span className="location-move__place-empty">{t.place.empty}</span>
          ) : (
            <span className="location-move__place-code">{place.locationCode}</span>
          )}
        </span>
      </section>

      {/* 목록의 자재가 이미 도착 위치에 있다 — 스캔할 때 거르므로 보통은 여기까지 오지 않는다. 보내기 전 마지막 방어다. */}
      {moveProblem === null ? null : (
        <AlertBanner variant="error" title={t.problem.samePlace(moveProblem.at + 1)} />
      )}
      {/* 결정 14 — 보류는 막지 않고 알린다. 막으면 현장이 물건을 못 옮긴다. */}
      {held.length > 0 ? (
        <AlertBanner variant="warning" title={st.hold.title(held.length)}>
          {st.hold.description}
        </AlertBanner>
      ) : null}

      {lines.length === 0 ? (
        <p className="location-move__empty">{t.tally.empty}</p>
      ) : (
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
          title={t.tally.title}
          qtyLabel={t.tally.qtyLabel}
          place={{ label: t.tally.from, of: (line) => placeCodes.get(line.fromLocationId) ?? '' }}
        />
      )}

      <BottomActionBar
        primary={{
          label: t.submit(lines.length),
          disabled: !ready,
          onClick: () => void move(),
        }}
      />

      {viewed === null ? null : (
        <TransferSheet
          line={viewed}
          item={itemOf(viewed)}
          fromWarehouse={myWarehouseName}
          uom={uomOf(viewed.uomId)}
          labels={{ title: t.sheet.title, qty: t.sheet.qty }}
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
            previousLabel: st.from.previousLine,
            nextLabel: st.from.nextLine,
          }}
          allowDecimal
        />
      )}
      {unsavedGuard}
    </div>
  );
};
