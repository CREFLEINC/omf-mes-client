import { AlertBanner, Icon, IconButton, Progress, Select, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { useBackStep } from '../../patterns/back-step';
import { Button } from '../../patterns/button';
import { Card } from '../../patterns/card';
import { DockedNumberPad } from '../../patterns/docked-number-pad';
import { playErrorTone } from '../../patterns/error-tone';
import { ItemPicker } from '../../patterns/item-picker';
import { useOnlineStatus } from '../../patterns/online-status';
import { signal } from '../../patterns/scan-feedback';
import { ScanZone } from '../../patterns/scan-zone';
import { useCodeValues } from '../../patterns/code-values';
import { useLocationByCode } from '../../patterns/locations';
import { uomLabelOf, useUomCodes } from '../../patterns/masters';
import { referenceFromQuery, referenceLabel, type ReferenceState } from '../../patterns/reference';
import { useOutbox } from '../../patterns/outbox';
import { useScanField } from '../../patterns/use-scan-field';
import { useScreenTitle } from '../../patterns/screen-title';
import { useUnsavedGuard } from '../../patterns/unsaved-guard';
import { useWorkerSession } from '../../patterns/worker-session';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import {
  useCountLines,
  useCountSummary,
  useOpenCounts,
  useUncountedLocations,
  useWarehouseNames,
} from './queries';
import {
  COUNT_LABEL,
  canSubmit,
  countedLines,
  diffOf,
  needsReason,
  qtyProblemOf,
  queuedForLocationOf,
  hasUnsentEntry,
  toCountDraft,
  type DraftLine,
  type InventoryCount,
} from './count';
import './screen.css';

const t = messages.physicalCount;
const VARIANCE_REASON = 'VARIANCE_REASON';
const INVENTORY_COUNT_TYPE = 'INVENTORY_COUNT_TYPE';
/*
 * 한 줄에 세우는 위치 수. 창고 하나의 실사는 위치가 수십 곳이라 다 늘어놓으면 화면을 넘겨
 * 위치 스캔 칸이 아래로 밀린다. 순회는 앞에서부터 하므로 뒤쪽 코드는 지금 쓸모가 없다.
 */
const SHOWN_LOCATIONS = 4;

type Outcome = 'held' | 'sent' | 'rejected';

/* 숫자판이 옮겨 갈 칸을 찾는 이름. 담는 쪽과 찾는 쪽이 이 함수 하나를 함께 쓴다. */
const qtyFieldId = (key: string): string => `physical-count-qty-${key}`;

export const PhysicalCountScreen = () => {
  useScreenTitle(t.title);
  const failureText = useLoadFailure();

  const { enqueue, flush, isRejected, loaded, pendingOf } = useOutbox();
  const { worker } = useWorkerSession();

  const [countId, setCountId] = useState<number | null>(null);
  const [scanned, setScanned] = useState<string | null>(null);
  const [lines, setLines] = useState<DraftLine[]>([]);
  /* 단말 키보드는 키가 촘촘하고 올라오면 줄 목록과 완료 단추를 덮는다. */
  const [keypadFor, setKeypadFor] = useState<string | null>(null);
  /*
   * 순회하다 보면 장부에 없는 물건이 나온다. 새 라인의 번호는 서버가 채번하므로 오프라인에서는
   * 만들 수 없다 - 온라인일 때만 연다.
   */
  const [addingItem, setAddingItem] = useState(false);
  const added = useRef(0);
  const online = useOnlineStatus();
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  /*
   * 보내는 중인가. 상태로 두면 같은 틱에 두 번 누른 것을 막지 못한다 - 다시 그리기 전에
   * 두 번째가 들어와 같은 위치를 두 번 치환한다.
   */
  const inFlight = useRef(false);

  const counts = useOpenCounts();
  const count = (counts.data ?? []).find((each) => each.inventoryCountId === countId) ?? null;
  const location = useLocationByCode(count?.warehouseId ?? null, scanned);
  const at = location.data ?? null;
  const planned = useCountLines(countId, at?.locationId ?? null);

  /*
   * 위치 라벨을 스캔한 결과를 소리 · 진동으로도 알린다. 선반을 보며 스캔하는 사람은 화면을 보고 있지 않다 -
   * 신호가 없으면 스캔할 때마다 화면을 봐야 한다. 스캔한 값마다 한 번만 낸다(재조회가 돌 때 다시 울리지 않게).
   */
  const [scanSeq, setScanSeq] = useState(0);
  const signaledSeq = useRef(0);
  const plannedCount = planned.isSuccess ? planned.data.length : null;

  useEffect(() => {
    if (scanned === null || signaledSeq.current === scanSeq) {
      return;
    }

    /* 그 창고에 없는 위치이거나 위치 · 줄을 읽지 못했다. */
    if (location.data === null || location.isError || planned.isError) {
      signaledSeq.current = scanSeq;
      playErrorTone();
      return;
    }

    if (plannedCount !== null) {
      signaledSeq.current = scanSeq;
      /* 셀 것이 없는 위치는 받았지만 확인할 것이 있다는 뜻으로 알린다. */
      signal(plannedCount === 0 ? 'warn' : 'confirm');
    }
  }, [scanSeq, scanned, location.data, location.isError, planned.isError, plannedCount]);
  const reasons = useCodeValues(VARIANCE_REASON);
  const summary = useCountSummary(countId);
  const remaining = useUncountedLocations(countId);

  /*
   * 실사를 고를 때 보는 값들. 못 받은 것과 없는 것을 가른다 - 창고 이름을 못 받았는데 비워
   * 두면 창고가 없는 실사로 읽힌다.
   */
  const warehouses = useWarehouseNames();
  const warehouseOf = referenceFromQuery(warehouses, (name: string) => name);
  const countTypes = useCodeValues(INVENTORY_COUNT_TYPE);
  const typeOf = (code: string): ReferenceState => {
    if (countTypes.isError) return { kind: 'failed' };
    if (countTypes.isPending) return { kind: 'loading' };
    const found = (countTypes.data ?? []).find((value) => value.code === code);

    return found === undefined ? { kind: 'unknown' } : { kind: 'named', label: found.name };
  };

  /*
   * 한 위치에 개수로 세는 품목과 무게로 세는 품목이 섞여 선다. 단위가 빠지면 40 이 마흔 개인지
   * 마흔 킬로그램인지 가릴 수 없고, 그 판단이 그대로 재고 조정으로 나간다.
   */
  const uoms = useUomCodes(countId !== null);
  const uomOf = (uomId: number | null | undefined) => uomLabelOf(uoms.data, uomId);

  /*
   * 큐에 담긴 것은 서버 응답에 없다. 읽기 전에는 담긴 것이 없는 것과 구별되지 않아 그 사이에
   * 다시 보내게 되므로, 읽기 전에는 담긴 것으로 세어 막아 둔다.
   */
  const queuedForLocation =
    countId === null || at === null
      ? 0
      : loaded
        ? queuedForLocationOf(pendingOf(COUNT_LABEL), countId, at.locationId)
        : 1;

  const ready =
    count !== null &&
    canSubmit(
      at,
      lines,
      worker !== null,
      queuedForLocation,
      count,
      (reasons.data ?? []).map((reason) => reason.code),
    );

  /*
   * 위치의 라인을 화면이 적을 자리로 옮긴다. 아직 안 센 줄만 비워 둔다 - 비어 있는 것이
   * 아직 세지 않았다는 뜻이다.
   *
   * 앞서 센 줄은 그 값을 그대로 담아 둔다. 이 경로는 위치 전체를 치환하므로 본문에 없는
   * 기존 라인이 미실사로 되돌아간다 - 한 위치를 나눠 세면 앞 회차가 지워지고 다시 세러
   * 가야 한다. 담아 두면 손대지 않아도 함께 나가고, 고치면 고친 값이 나간다.
   */
  useEffect(() => {
    const rows = planned.data;

    if (rows === undefined) {
      return;
    }

    /*
     * 적어 둔 것은 다시 읽어와도 남긴다 - 재접속이나 재조회가 돌 때 덮어쓰면 한 선반을 다
     * 센 사람이 아무 말 없이 처음부터 다시 세게 된다.
     */
    setLines((current) => {
      const typed = new Map(current.map((line) => [line.key, line]));

      const next = rows.map((row) => ({
        key: `line-${String(row.inventoryCountLineId)}`,
        inventoryCountLineId: row.inventoryCountLineId,
        locationId: row.locationId,
        itemId: row.itemId,
        lotId: row.lotId ?? null,
        uomId: row.uomId,
        itemCode: row.itemCode ?? '',
        lotNo: row.lotNo ?? null,
        /* 블라인드 실사에서는 서버가 장부를 내려보내지 않는다. */
        systemQty: row.systemQty ?? null,
        counted: row.counted,
        previousQty: row.counted ? row.countedQty : null,
        previousCountedAt: row.counted ? row.countedAt : null,
        previousReasonCode: row.varianceReasonCode ?? null,
        qty:
          typed.get(`line-${String(row.inventoryCountLineId)}`)?.qty ??
          (row.counted ? String(row.countedQty) : ''),
        reasonCode:
          typed.get(`line-${String(row.inventoryCountLineId)}`)?.reasonCode ??
          row.varianceReasonCode ??
          '',
      }));

      /*
       * 화면에서 더한 줄은 아직 서버에 없어 다시 읽어와도 안 온다. 붙여 두지 않으면 적어 둔
       * 것이 재조회 한 번에 사라진다.
       */
      return [...next, ...current.filter((line) => line.inventoryCountLineId === null)];
    });
  }, [planned.data]);

  const scanField = useScanField({
    onScan: (value) => {
      const code = value.trim();

      /* 같은 라벨을 다시 스캔한 것도 한 회차다 — 신호는 스캔마다 낸다. */
      setScanSeq((seq) => seq + 1);

      /*
       * 지금 세는 위치를 다시 스캔했다 — 적어 둔 것을 그대로 둔다. 비우면 같은 위치라 줄을 다시 받아 오지 않아,
       * 세어 적던 것이 화면에서 사라진다.
       */
      if (code === scanned && at !== null) {
        return;
      }

      /*
       * 더한 줄은 그 위치의 것이다. 두고 옮기면 앞 위치의 번호를 든 채 새 위치 전송에 실려,
       * 엉뚱한 선반에 없는 재고가 생긴다.
       */
      setLines([]);
      setKeypadFor(null);
      setScanned(code);
    },
  });

  /*
   * 뒤로가기는 화면 안 단계를 먼저 되돌린다. 라우터 이력에는 이 화면 하나뿐이라, 두지 않으면
   * 실사를 고르고 위치까지 스캔한 사람이 한 번에 작업 목록까지 나간다.
   *
   * 안쪽부터 되돌리도록 조건을 서로 배타로 둔다.
   */
  useBackStep(addingItem, () => {
    setAddingItem(false);
  });
  /* 숫자판이 화면 아래를 덮고 있으면 그것이 가장 안쪽이다. 그대로 두고 위치를 되돌리면 적던 자리를 잃는다. */
  useBackStep(!addingItem && keypadFor !== null, () => {
    setKeypadFor(null);
  });
  const leaveLocation = () => {
    setScanned(null);
    setLines([]);
    setKeypadFor(null);
  };
  /*
   * 세어 적은 것이 있으면 위치를 놓기 전에 한 번 묻는다. 전에는 묻지 않고 비워, 한 위치를 다 센 사람이
   * 뒤로가기 한 번에 처음부터 다시 셌다. 아직 적은 것이 없으면 묻지 않고 놓는다.
   */
  const atLocation = countId !== null && scanned !== null;
  const innermost = !addingItem && keypadFor === null;
  /* 결과 화면에는 이 창이 그려지지 않는다 - 저장이 끝난 뒤에는 묻지 않는다. */
  const unsaved = outcome === null && atLocation && lines.some(hasUnsentEntry);
  useBackStep(innermost && atLocation && !unsaved, leaveLocation);
  const unsavedGuard = useUnsavedGuard(unsaved, leaveLocation, { back: innermost });
  useBackStep(!addingItem && keypadFor === null && countId !== null && scanned === null, () => {
    setCountId(null);
  });

  /*
   * 번호는 읽은 그대로 보인다. 저장값 자체가 구분자로 나뉘어 있어 화면이 다시 끊으면 실물
   * 라벨과 글자가 달라진다 - 한 위치에 같은 품목이 아홉 줄까지 서므로, 눈으로 줄을 찾는 그
   * 대조가 실사 일의 전부다.
   */
  const nameOf = (line: DraftLine): string => t.lines.name(line.itemCode, line.lotNo ?? '');

  /*
   * 고를 때 보는 값들. 번호와 날짜만으로는 갈리지 않아 창고와 유형을 함께 세운다.
   *
   * 아직 못 받은 이름 자리에는 지어내지 않는다 - 창고를 못 받았는데 비워 두면 창고가 없는
   * 실사로 읽힌다.
   */
  const planFields = (each: InventoryCount) => (
    <dl className="physical-count__plan-fields">
      <dt>{t.plan.noLabel}</dt>
      <dd>
        <strong>{each.inventoryCountNo}</strong>
      </dd>
      <dt>{t.plan.warehouseLabel}</dt>
      <dd>{referenceLabel(warehouseOf(each.warehouseId))}</dd>
      <dt>{t.plan.typeLabel}</dt>
      <dd>{referenceLabel(typeOf(each.countTypeCode))}</dd>
      <dt>{t.plan.plannedLabel}</dt>
      <dd>{each.plannedDate}</dd>
    </dl>
  );

  /*
   * 숫자판이 지금 적고 있는 줄. 목록 밖에 서므로 자리를 번호가 아니라 줄 자체로 든다 - 다른
   * 위치로 옮겨 그 번호가 사라지면 숫자판도 함께 닫힌다.
   */
  const keypadAt = lines.findIndex((line) => line.key === keypadFor);
  const keypad = keypadAt === -1 ? null : { at: keypadAt, line: lines[keypadAt] as DraftLine };

  /*
   * 입력칸 위에 함께 서는 값들. 서로를 밀어내지 않는다.
   *
   * 앞서 센 값은 칸에 담겨 있어도 따로 세운다 - 칸의 값을 고치고 나면 무엇을 덮어쓰는
   * 중인지 알 길이 없어진다. 차이는 그 옆에 붙어 되돌릴 수 없는 조정이 얼마인지 말한다.
   */
  const statusOf = (line: DraftLine) => {
    const diff = diffOf(line);
    const unit = uomOf(line.uomId);

    return (
      <>
        {!line.counted ? null : (
          <span className="physical-count__previous">
            {t.lines.already(String(line.previousQty ?? 0), unit)}
          </span>
        )}
        {diff === null ? null : (
          <strong className="physical-count__diff">
            {diff > 0
              ? t.lines.diffOver(String(diff), unit)
              : t.lines.diffShort(String(-diff), unit)}
          </strong>
        )}
        {line.counted || line.qty.trim() !== '' ? null : (
          <span className="physical-count__previous">{t.lines.uncounted}</span>
        )}
      </>
    );
  };

  const restart = () => {
    setScanned(null);
    setLines([]);
    setOutcome(null);
    setSaveFailed(false);
    /*
     * 방금 끝낸 위치는 남은 목록에서 빠지고 진행도 늘어난다. 화면이 서 있는 동안에는 조회가
     * 저절로 다시 돌지 않아, 낡은 목록이 이미 다 센 선반으로 사람을 다시 보낸다.
     */
    void remaining.refetch();
    void summary.refetch();
    scanField.focus();
  };

  const submit = async () => {
    if (count === null || at === null || worker === null || inFlight.current) {
      return;
    }

    inFlight.current = true;
    setSaveFailed(false);

    try {
      const draft = toCountDraft(
        count,
        at.locationId,
        lines,
        new Date(),
        worker.workerNo,
        at.locationCode,
      );

      /* 담기지 못하면 적은 것이 어디에도 없다. 말하지 않으면 사람은 센 줄 안다. */
      try {
        await enqueue(draft);
      } catch {
        setSaveFailed(true);
        playErrorTone();
        return;
      }

      const result = await flush().catch(() => null);
      const mine = (each: { idempotencyKey: string }) =>
        each.idempotencyKey === draft.idempotencyKey;

      /*
       * 자기가 부른 보내기의 결과만 보면 셸이 도는 다른 회차에서 되돌려진 건을 놓친다 - 화면은
       * 빈 결과를 받아 담아 두었다고 잘못 말한다.
       */
      if (
        (result !== null && result.rejected.some((each) => mine(each.entry))) ||
        isRejected(draft.idempotencyKey)
      ) {
        setOutcome('rejected');
        playErrorTone();
        return;
      }

      const held = result === null || result.remaining.some(mine);

      setOutcome(held ? 'held' : 'sent');
      signal(held ? 'warn' : 'confirm');
    } finally {
      inFlight.current = false;
    }
  };

  /*
   * 마스터가 커서 찾는 일에 화면을 통째로 내준다 - 입하에서 무발주 품목을 고르는 자리와
   * 같은 부품이다.
   */
  if (addingItem) {
    return (
      <>
        {/* 품목을 찾는 동안 홈으로 나가도 세어 적은 것을 묻고 나간다. */}
        {unsavedGuard}
        <ItemPicker
          onPick={(picked) => {
            /* 위치가 없으면 어느 선반의 재고인지 정할 수 없다 - 0 으로 두면 엉뚱한 곳에 생긴다. */
            if (at === null) {
              setAddingItem(false);
              return;
            }

            added.current += 1;
            setLines((current) => [
              ...current,
              {
                key: `added-${String(added.current)}`,
                /* 서버가 채번한다. 화면이 지어내면 다른 줄을 덮어쓴다. */
                inventoryCountLineId: null,
                locationId: at.locationId,
                itemId: picked.itemId,
                /* LOT 은 계획에 없던 재고라 아직 모른다. 계약이 빈 값을 받는다. */
                lotId: null,
                uomId: picked.baseUomId,
                itemCode: picked.itemCode,
                lotNo: null,
                /* 장부에 없어 견줄 것이 없다. 차이는 센 값 그대로다. */
                systemQty: 0,
                counted: false,
                previousQty: null,
                previousCountedAt: null,
                previousReasonCode: null,
                qty: '',
                reasonCode: '',
              },
            ]);
            setAddingItem(false);
          }}
          onCancel={() => {
            setAddingItem(false);
          }}
        />
      </>
    );
  }

  if (outcome !== null) {
    return (
      <div className="physical-count">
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
        <Button variant="filled" size="2xl" className="physical-count__wide" onClick={restart}>
          {t.another}
        </Button>
      </div>
    );
  }

  return (
    <div className={keypad === null ? 'physical-count' : 'physical-count docked-pad-open'}>
      {unsavedGuard}
      <section className="physical-count__section">
        <h2>{t.plan.legend}</h2>
        {counts.isPending ? <p role="status">{t.plan.loading}</p> : null}
        {counts.isError ? (
          <FailureBanner variant="error" title={failureText(counts.error, t.plan.loadFailed)} />
        ) : null}
        {counts.isSuccess && counts.data.length === 0 ? <p>{t.plan.none}</p> : null}

        {/*
          번호와 날짜만으로는 어느 실사인지 갈리지 않는다 - 같은 날 여러 창고의 실사가 함께
          선다. 무엇을 고르는지 보고 고르게 한다.
        */}
        {count !== null ? (
          <Card bordered>
            <Card.Body className="card-body">{planFields(count)}</Card.Body>
          </Card>
        ) : (
          <ul className="physical-count__plans">
            {(counts.data ?? []).map((each) => (
              <li key={each.inventoryCountId}>
                <Card
                  bordered
                  interactive
                  onClick={() => {
                    setCountId(each.inventoryCountId);
                    setScanned(null);
                    setLines([]);
                  }}
                >
                  <Card.Body className="card-body">{planFields(each)}</Card.Body>
                </Card>
              </li>
            ))}
          </ul>
        )}
        {/* 장부를 감춘 실사다. 작업자가 장부 수를 보고 그대로 적는 것을 막는다. */}
        {count?.blindCount === true ? <AlertBanner variant="info" title={t.plan.blind} /> : null}
        {/*
          대상 위치는 실사 헤더에 없고 라인에 붙어 있다. 말해 주지 않으면 위치 코드를 외우고
          있는 사람만 이 화면을 쓸 수 있다.
        */}
        {remaining.data === undefined || remaining.data.length === 0 ? null : (
          <p className="physical-count__remaining">
            {remaining.data.length <= SHOWN_LOCATIONS
              ? t.plan.remaining(remaining.data.join(' · '))
              : t.plan.remainingMore(
                  remaining.data.slice(0, SHOWN_LOCATIONS).join(' · '),
                  String(remaining.data.length - SHOWN_LOCATIONS),
                )}
          </p>
        )}
        {/*
          창고를 순회하는 일이라 한 번에 끝나지 않는다. 얼마나 남았는지를 말하지 않으면 언제
          끝나는지 모른 채 돌게 되고, 다 돌았는지도 스스로 셈해야 한다.
        */}
        {summary.data === undefined || summary.data.plannedCount === 0 ? null : (
          <div className="physical-count__progress">
            <span>
              {t.plan.progress(
                String(summary.data.countedCount),
                String(summary.data.plannedCount),
              )}
            </span>
            <Progress
              value={summary.data.countedCount}
              max={summary.data.plannedCount}
              label={t.plan.progressLabel}
              valueText={t.plan.progress(
                String(summary.data.countedCount),
                String(summary.data.plannedCount),
              )}
            />
          </div>
        )}
      </section>

      {count === null ? null : (
        <section className="physical-count__section">
          <h2>{t.location.legend}</h2>
          {/*
           * 다른 화면과 같은 스캔 구역(PDA 사용성 점검 3-4) - 전에는 이 화면만 글자 칸 모양에 「직접 입력」이 글자
           * 단추였다. 스캐너를 기다리는 동안에는 키보드를 열지 않고, 구역 아래 자판 아이콘을 누르면 칸이 열린다.
           * 치는 도중 스캔이 오면 스캔값이 이긴다. 못 찾은 위치는 구역 아래 한 줄로 알린다.
           */}
          <ScanZone
            field={scanField}
            label={t.location.scanLabel}
            prompt={t.location.scanPlaceholder}
            error={
              scanned !== null && location.data === null ? t.location.notFound(scanned) : undefined
            }
            standby={at !== null}
            tools={
              <IconButton
                icon={scanField.manual ? 'keyboard_return' : 'keyboard'}
                size="lg"
                aria-label={scanField.manual ? t.location.manualSubmit : t.location.manualLabel}
                onClick={scanField.manual ? scanField.submitManual : scanField.openManual}
              />
            }
          />

          {scanned !== null && location.isPending ? (
            <p role="status">{t.location.loading}</p>
          ) : null}
          {at !== null ? <p>{t.location.picked(at.locationCode)}</p> : null}
          {planned.isError ? (
            <FailureBanner
              variant="error"
              title={failureText(planned.error, t.location.loadFailed)}
            />
          ) : null}
          {at !== null && planned.isSuccess && planned.data.length === 0 ? (
            <AlertBanner variant="warning" title={t.location.empty} />
          ) : null}
        </section>
      )}

      {lines.length === 0 ? null : (
        <>
          <section className="physical-count__section">
            <h2>{t.lines.legend}</h2>
            {/*
              이 선반을 다 셌는지는 실사 전체 진행과 다른 물음이다. 화면이 든 줄로 바로 세고,
              한 위치를 끝낼 때마다 확인하는 것이 이 값이다.
            */}
            <div className="physical-count__here">
              <span>
                {t.lines.atHere(String(countedLines(lines).length), String(lines.length))}
              </span>
              {/* 숫자만 있으면 읽고 나눠야 한다. 남은 양은 길이로 먼저 들어온다. */}
              <Progress
                value={countedLines(lines).length}
                max={lines.length}
                label={t.lines.atHereLabel}
                valueText={t.lines.atHere(String(countedLines(lines).length), String(lines.length))}
              />
            </div>
            {/* 0 과 빈 칸이 다르다는 것을 말한다. 안 밝히면 안 센 것을 0 으로 적는다. */}
            <p className="physical-count__note">{t.lines.zeroHint}</p>

            {lines.map((line, index) => {
              const problem = qtyProblemOf(line);

              return (
                <div key={line.key} className="physical-count__line">
                  {/*
                    적어야 할 값을 입력칸 위에 둔다. 아래에 두면 칸을 지나쳐 내려다봐야 하고,
                    숫자판이 올라오면 그 자리가 덮여 전산 잔량을 못 본 채 적게 된다.
                  */}
                  <p className="physical-count__head">{nameOf(line)}</p>
                  <div className="physical-count__figures">
                    <span className="physical-count__system">
                      {line.systemQty === null
                        ? t.lines.systemQty(t.lines.masked, '')
                        : t.lines.systemQty(String(line.systemQty), uomOf(line.uomId))}
                    </span>
                    {statusOf(line)}
                  </div>
                  <TextField
                    id={qtyFieldId(line.key)}
                    label={t.lines.qty}
                    aria-label={t.lines.qtyLabel(nameOf(line))}
                    size="xl"
                    fullWidth
                    /*
                     * 장갑을 끼고 한 손으로 조작한다. 단말 키보드는 키가 촘촘하고, 올라오면
                     * 줄 목록과 완료 단추를 덮는다.
                     */
                    inputMode="none"
                    onFocus={() => {
                      setKeypadFor(line.key);
                    }}
                    /*
                     * 닫은 뒤에도 커서는 그 칸에 남는다. 여는 자리를 포커스에만 걸어 두면 같은
                     * 칸을 다시 눌러도 아무 일이 없어, 사람은 숫자판이 고장 난 줄 안다.
                     */
                    onClick={() => {
                      setKeypadFor(line.key);
                    }}
                    value={line.qty}
                    onChange={(event) => {
                      const next = event.target.value;
                      setLines((current) =>
                        current.map((each, at2) => {
                          if (at2 !== index) return each;
                          const changed = { ...each, qty: next };
                          return count !== null && !needsReason(count, changed)
                            ? { ...changed, reasonCode: '' }
                            : changed;
                        }),
                      );
                    }}
                    error={problem === null ? undefined : t.lines.problem[problem]}
                  />
                  {/*
                   * 안 센 것과 0 으로 센 것을 화면이 갈라 말한다.
                   *
                   * 이 줄은 서버에 저장된 상태다. 지금 적고 있는 값 옆에 그대로 두면 적은 것이
                   * 안 먹은 것처럼 읽히므로, 칸이 빈 동안에만 말한다.
                   */}

                  {/*
                    앞서 센 값은 칸에 담겨 보이는데 사유만 감추면 반쪽이다 - 어떤 사유로
                    저장됐는지 모른 채 그 줄을 다시 보내게 된다.
                  */}
                  {count !== null && (needsReason(count, line) || line.reasonCode !== '') ? (
                    <>
                      <label htmlFor={`physical-count-reason-${line.key}`}>{t.lines.reason}</label>
                      <Select
                        id={`physical-count-reason-${line.key}`}
                        aria-label={t.lines.reasonLabel(nameOf(line))}
                        placeholder={t.lines.reasonPlaceholder}
                        size="xl"
                        value={line.reasonCode === '' ? null : line.reasonCode}
                        onChange={(value) => {
                          const next = String(value);
                          setLines((current) =>
                            current.map((each, at2) =>
                              at2 === index ? { ...each, reasonCode: next } : each,
                            ),
                          );
                        }}
                        options={(reasons.data ?? []).map((reason) => ({
                          value: reason.code,
                          label: reason.name,
                        }))}
                      />
                    </>
                  ) : null}
                </div>
              );
            })}
          </section>

          <section className="physical-count__section">
            {/*
              장부에 없는 물건을 찾았을 때 적을 자리다. 새 라인의 번호는 서버가 채번하므로
              오프라인에서는 만들 수 없다.
            */}
            <Button
              className="physical-count__wide"
              variant="outlined"
              size="xl"
              leadingIcon={<Icon name="add" size={20} />}
              disabled={!online}
              aria-describedby={online ? undefined : 'physical-count-add-reason'}
              onClick={() => {
                setAddingItem(true);
              }}
            >
              {t.lines.add}
            </Button>
            {/* 규범 4 - 사유는 감추지 않고 그 컨트롤 바로 아래에 붙여 잇는다. */}
            {online ? null : (
              <p className="physical-count__reason" id="physical-count-add-reason">
                {t.lines.addOffline}
              </p>
            )}
            {saveFailed ? (
              <AlertBanner variant="error" title={t.saveFailed.title}>
                {t.saveFailed.description}
              </AlertBanner>
            ) : null}
            <Button
              className="physical-count__wide"
              variant="filled"
              size="2xl"
              disabled={!ready}
              onClick={() => void submit()}
            >
              {t.submit}
            </Button>
          </section>

          {keypad === null ? null : (
            <DockedNumberPad
              head={nameOf(keypad.line)}
              fieldId={qtyFieldId(keypad.line.key)}
              value={keypad.line.qty}
              onChange={(value) => {
                setLines((current) =>
                  current.map((each, at2) => {
                    if (at2 !== keypad.at) return each;
                    const changed = { ...each, qty: value };

                    return count !== null && !needsReason(count, changed)
                      ? { ...changed, reasonCode: '' }
                      : changed;
                  }),
                );
              }}
              onClose={() => {
                setKeypadFor(null);
              }}
              move={{
                canPrevious: keypad.at > 0,
                canNext: keypad.at < lines.length - 1,
                onPrevious: () => {
                  setKeypadFor(lines[keypad.at - 1]?.key ?? null);
                },
                onNext: () => {
                  setKeypadFor(lines[keypad.at + 1]?.key ?? null);
                },
                previousLabel: t.lines.previousLine,
                nextLabel: t.lines.nextLine,
              }}
              allowDecimal
            />
          )}
        </>
      )}
    </div>
  );
};
