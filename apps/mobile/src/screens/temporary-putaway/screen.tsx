import { AlertBanner, Icon, IconButton, Radio, RadioGroup, Select, TextArea } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';

import { useBackStep } from '../../patterns/back-step';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { useCodeValues } from '../../patterns/code-values';
import { playErrorTone } from '../../patterns/error-tone';
import { signal } from '../../patterns/scan-feedback';
import { useLocationByCode, useLocations, type Location } from '../../patterns/locations';
import { uomLabelOf, useItemCodes, useUomCodes } from '../../patterns/masters';
import { referenceLabel } from '../../patterns/reference';
import { useOutbox } from '../../patterns/outbox';
import { useScanField } from '../../patterns/use-scan-field';
import { ResultHead } from '../../patterns/result-head';
import { ScanZone } from '../../patterns/scan-zone';
import { TASK_FACTS, TaskRoute } from '../../patterns/task-facts';
import { TaskHeader } from '../../patterns/task-header';
import { useScreenTitle } from '../../patterns/screen-title';
import { useWorkerSession } from '../../patterns/worker-session';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import { allowedSummaryOf, type PutawayTask } from '../putaway/putaway';
import type { PendingLot, PendingLotLookup } from '../putaway/direct';
import { putawayKeys, usePutawayTask } from '../putaway/queries';
import { TemporaryLotMode } from './lot-mode';
import {
  PUTAWAY_TASK_TEMPORARY_REASON,
  canSubmit,
  isAlreadyPutAway,
  queuedCountOf,
  temporaryLocationsOf,
  toOutboxDraft,
  type TemporaryDraft,
} from './temporary';
import './screen.css';

const t = messages.temporaryPutaway;

type Outcome = 'queued' | 'sent' | 'rejected';

/** 앞 화면이 넘겨 준 것. 지시가 없으면 이 화면은 아무것도 하지 않는다. */
export interface TemporaryPutawayHandoff {
  task: PutawayTask;
}

/** 피처 009 — M-01-05 의 적치 대기 LOT 화면이 넘긴 LOT(LOT 모드). */
export interface TemporaryLotHandoff {
  pendingLot: PendingLotLookup & { lot: PendingLot };
}

const isLotHandoff = (value: unknown): value is TemporaryLotHandoff =>
  typeof value === 'object' &&
  value !== null &&
  'pendingLot' in value &&
  typeof (value as { pendingLot: { lot?: unknown } }).pendingLot?.lot === 'object';

/**
 * M-01-07 임시 위치 적재. 두 모드 — LOT 모드(피처 009, 적치 대기 LOT 을 창고만 골라)와 지시 모드(지금 그대로,
 * 004 보충 · 배포 전 구매 입고 지시를 위치 · 사유와 함께).
 */
export const TemporaryPutawayScreen = () => {
  useScreenTitle(t.title);
  const routed = useLocation();

  return isLotHandoff(routed.state) ? (
    <TemporaryLotMode found={routed.state.pendingLot} />
  ) : (
    <TemporaryTaskMode />
  );
};

const isHandoff = (value: unknown): value is TemporaryPutawayHandoff =>
  typeof value === 'object' &&
  value !== null &&
  'task' in value &&
  typeof (value as { task: unknown }).task === 'object';

const TemporaryTaskMode = () => {
  const failureText = useLoadFailure();

  const { enqueue, flush, isRejected, loaded, pendingOf } = useOutbox();
  const queryClient = useQueryClient();
  const { worker } = useWorkerSession();
  const routed = useLocation();
  const handoff = isHandoff(routed.state) ? routed.state : null;
  const task = handoff?.task ?? null;

  /*
   * 자리는 이 화면에서 고른다. 앞 화면은 지시만 넘긴다 — 막혔던 자리를 넘겨받으면 그 자리에 임시 적치가
   * 기록된다.
   */
  const [draft, setDraft] = useState<TemporaryDraft>({
    location: null,
    reasonCode: '',
    remarks: '',
  });
  const [scanned, setScanned] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  /*
   * 보내는 중인가. 상태로 두면 같은 틱에 두 번 누른 것을 막지 못한다 - 다시 그리기 전에
   * 두 번째가 들어와 멱등키가 다른 두 건이 담기고, 서버가 흡수하지 못해 두 건이 기록된다.
   */
  const inFlight = useRef(false);

  const patch = (next: Partial<TemporaryDraft>) => {
    setDraft((current) => ({ ...current, ...next }));
  };

  const [scanSeq, setScanSeq] = useState(0);
  const [listOpen, setListOpen] = useState(false);

  const scanField = useScanField({
    onScan: (value) => {
      setScanned(value.trim());
      /* 같은 코드를 다시 스캔한 것도 한 회차다. 값만 보면 두 번째 스캔이 조용히 지나간다. */
      setScanSeq((seq) => seq + 1);
    },
  });

  /*
   * 앞 화면이 넘긴 지시는 굳은 스냅숏이다. 서버에서 다시 읽어, 이미 적치된 것을 또 적지 않는다.
   * 다시 읽지 못하면(끊김) 넘겨받은 것으로 버티되 큐가 남은 절반을 막는다.
   */
  const fresh = usePutawayTask(task?.putawayTaskId ?? null);
  /*
   * 둘 중 하나라도 이미 적치라고 하면 막는다. 실제 적치 위치는 완료될 때 채워지고 다시
   * 비지 않으므로, 한쪽만 그렇다면 다른 쪽이 낡은 것이다 - 되돌릴 수 없는 쓰기라 막는 쪽을 택한다.
   */
  const known = task !== null && isAlreadyPutAway(task) ? task : (fresh.data ?? task);
  const queuedCount = task === null ? 0 : queuedCountOf(pendingOf(t.record), task.putawayTaskId);

  const locations = useLocations(task?.warehouseId ?? null);
  const byCode = useLocationByCode(task?.warehouseId ?? null, scanned);
  const reasons = useCodeValues(PUTAWAY_TASK_TEMPORARY_REASON);
  const uoms = useUomCodes(true);
  const uomOf = (uomId: number | null | undefined) => uomLabelOf(uoms.data, uomId);
  const itemCode = useItemCodes(task === null ? [] : [task.itemId]);

  const stockable = temporaryLocationsOf(locations.data ?? []);

  const scannedLocation = scanned === null ? null : (byCode.data ?? null);
  /*
   * 스캔을 시작했으면 스캔이 정본이다. 찾지 못한 것을 앞 화면이 넘긴 위치로 되돌리면 작업자는
   * 자기가 비춘 자리에 넣었다고 믿는데 장부는 다른 자리를 가리킨다 - 실물을 사람이 찾아야 한다.
   */
  const location = scanned === null ? draft.location : scannedLocation;
  /*
   * 스캔은 정본이라 목록 밖 자리도 받는다. 그 자리를 선택칸이 못 담으면 확인 줄과 선택칸이 갈려
   * 화면이 두 자리를 동시에 말한다.
   */
  const pickable =
    location !== null && !stockable.some((each) => each.locationId === location.locationId)
      ? [...stockable, location]
      : stockable;
  /*
   * 큐를 읽기 전에는 막아 둔다 - 담긴 것이 없는 것과 구별되지 않아, 앞서 담은 등록이 셈에서
   * 빠진 채로 같은 지시에 한 건이 더 나간다. 서버 상세를 확인하는 동안에도 같다.
   */
  const ready =
    loaded &&
    !fresh.isPending &&
    canSubmit(known, { ...draft, location }, worker !== null, queuedCount);

  /*
   * 스캔한 코드를 찾지 못했다는 것을 소리로도 알린다(공유계약 D-2). 단말을 허리에 매단 채
   * 읽으므로 화면에만 적으면 사람은 통과한 줄 알고 다음 동작으로 넘어간다.
   */
  const scanMissed = scanned !== null && byCode.isSuccess && byCode.data === null;

  useEffect(() => {
    if (scanMissed) {
      playErrorTone();
    }
  }, [scanMissed, scanSeq]);

  /* 찾은 것도 알린다 — 못 찾았을 때만 소리가 나면 조용한 것이 통과인지 알 수 없다. */
  const scanFound = scanned !== null && scannedLocation !== null;

  useEffect(() => {
    if (scanFound) {
      signal('confirm');
    }
  }, [scanFound, scanSeq]);

  /*
   * 뒤로가기는 목록을 먼저 접는다. 두지 않으면 목록을 연 사람이 한 번에 화면 밖으로 나가
   * 고르던 지시를 다시 들고 와야 한다.
   */
  useBackStep(listOpen, () => {
    setListOpen(false);
  });

  const codeOf = (locationId: number | null | undefined): string =>
    locations.data?.find((each) => each.locationId === locationId)?.locationCode ?? '';

  const submit = async () => {
    if (task === null || location === null || worker === null || inFlight.current) {
      return;
    }

    inFlight.current = true;
    setSaveFailed(false);

    const entry = toOutboxDraft(task, draft, location, new Date(), worker.workerNo);

    try {
      /* 담기지 못하면 적은 것이 어디에도 없다. 말하지 않으면 사람은 기록된 줄 안다. */
      try {
        await enqueue(entry);
      } catch {
        setSaveFailed(true);
        return;
      }

      const result = await flush().catch(() => null);

      /*
       * 보낸 뒤에 서버가 아는 이 지시를 낡은 것으로 표시한다. 조회에 머무는 시간이 있어,
       * 표시하지 않으면 그사이 다시 들어온 화면이 등록 전 값을 보고 한 건을 더 내보낸다.
       * 보내기 앞에 표시하면 아직 안 간 값을 다시 받아 와 같은 자리로 돌아온다.
       */
      await queryClient.invalidateQueries({ queryKey: putawayKeys.task(task.putawayTaskId) });

      const mine = (each: { idempotencyKey: string }) =>
        each.idempotencyKey === entry.idempotencyKey;

      /*
       * 자기가 부른 보내기의 결과만 보면 딸려 되돌아간 건을 놓친다 - 그 판정은 셸이 도는 다른
       * 회차에서 내려질 수 있고, 화면은 빈 결과를 받아 담아 두었다고 잘못 말한다.
       */
      if (
        (result !== null && result.rejected.some((each) => mine(each.entry))) ||
        isRejected(entry.idempotencyKey)
      ) {
        setOutcome('rejected');
        return;
      }

      setOutcome(result === null || result.remaining.some(mine) ? 'queued' : 'sent');
    } finally {
      inFlight.current = false;
    }
  };

  /* 지시는 앞 화면이 들고 온다. 없으면 지어내지 않고 어디서 오는지 알린다. */
  if (task === null) {
    return (
      <div className="temporary">
        <AlertBanner variant="warning" title={t.noTask.title}>
          {t.noTask.description}
        </AlertBanner>
        <Link className="action-link" to="/putaway">
          {t.noTask.action}
        </Link>
      </div>
    );
  }

  if (outcome !== null) {
    return (
      <div className="temporary">
        {outcome === 'sent' ? (
          <ResultHead tone="success" title={t.sent.title} description={t.sent.description} />
        ) : null}
        {outcome === 'queued' ? (
          <ResultHead tone="pending" title={t.queued.title} description={t.queued.description} />
        ) : null}
        {outcome === 'rejected' ? (
          <AlertBanner variant="error" title={t.rejected.title}>
            {t.rejected.description}
            <Link to="/rejections">{t.rejected.action}</Link>
          </AlertBanner>
        ) : null}
        <Link className="action-link" to="/putaway">
          {t.done}
        </Link>
      </div>
    );
  }

  return (
    <div className="temporary with-bottom-action-bar">
      {/*
       * 무엇을 임시로 두는가. 계기판 아래 흰 작업 카드로 붙어 있어, 자리 · 사유를 적으러 내려가도
       * 지시가 화면에 남는다.
       */}
      <TaskHeader fields={[]}>
        <div className="temporary__card">
          {/*
            세 값에 이름을 붙인다. 한 줄에 늘어놓으면 어느 것이 품목이고 어느 것이 지시 번호인지
            형식을 아는 사람만 읽는다(배치 규범 9).
          */}
          <dl className={`temporary__task-fields ${TASK_FACTS}`}>
            <div>
              <dt>{t.task.itemLabel}</dt>
              <dd>
                <strong>{referenceLabel(itemCode(task.itemId))}</strong>
              </dd>
            </div>
            <div>
              <dt>{t.task.taskNoLabel}</dt>
              <dd>{task.putawayTaskNo}</dd>
            </div>
            <div>
              <dt>{t.task.qtyLabel}</dt>
              <dd>{`${String(task.taskQty)} ${uomOf(task.uomId)}`}</dd>
            </div>
          </dl>
          {/* 어디가 막혀서 여기 왔는지가 대상 정보의 일부다. */}
          <TaskRoute
            from={t.task.origin(codeOf(task.fromLocationId))}
            to={allowedSummaryOf(task) ?? undefined}
            missing={t.task.anywhere}
          />
        </div>
      </TaskHeader>

      {/*
       * 이 화면은 닫히지 않는다. 정위치로 옮기는 일이 남는다는 것을 먼저 말한다. 띠 대신 한 줄 -
       * 경고가 아니라 이 일의 성격이라, 큰 노란 띠가 화면 위 4분의 1을 차지할 까닭이 없다.
       */}
      <p className="temporary__notice">
        <Icon name="info" size={20} />
        <span>
          <b>{t.banner.title}</b> <span>{t.banner.description}</span>
        </span>
      </p>

      <section className="temporary__section">
        {/* 실제 적치 위치는 완료된 건에만 채워진다. 또 적으면 두 기록이 남는다. */}
        {known !== null && isAlreadyPutAway(known) ? (
          <AlertBanner variant="error" title={t.task.already}>
            {/* 코드를 못 풀면 말끝이 잘린다. 어디인지 모르면 그 줄을 두지 않는다. */}
            {codeOf(known.actualLocationId) === ''
              ? null
              : t.task.alreadyAt(codeOf(known.actualLocationId))}
          </AlertBanner>
        ) : null}
        {/* 서버는 아직 모르는 등록이다. 말하지 않으면 안 한 줄 알고 한 번 더 적는다. */}
        {queuedCount > 0 ? (
          <AlertBanner variant="warning" title={t.task.queued}>
            {t.task.queuedWhy}
          </AlertBanner>
        ) : null}
      </section>

      <section className="temporary__section">
        {/* 스캔 구역이 같은 말(위치 라벨을 스캔하세요)을 한다. 구획 이름은 낭독기에만 준다. */}
        <h2 className="temporary__hidden">{t.location.legend}</h2>
        <ScanZone
          field={scanField}
          label={t.location.scanLabel}
          /* 자리가 정해지면 대기 줄로 접는다. 스캔은 여전히 정본이라 다른 라벨을 읽으면 바뀐다. */
          prompt={location === null ? t.location.scanPlaceholder : t.location.standby}
          standby={location !== null}
          error={
            scanned !== null && byCode.isSuccess && byCode.data === null
              ? t.location.notFound(scanned)
              : undefined
          }
          /*
           * 스캐너가 못 읽는 라벨이 있다. 손으로 넣는 길을 늘 연다(공유계약 D-3). 스캔이 정본이고
           * 목록은 대체 경로다. 둘 다 구역 아래 따로 선 아이콘이다(사용자 지시 2026-10-21).
           */
          tools={
            <span className="temporary__zone-buttons">
              {locations.data === undefined || listOpen ? null : (
                <IconButton
                  className="temporary__zone-button"
                  icon="list"
                  size="lg"
                  aria-label={t.location.pickAction}
                  onClick={() => {
                    setListOpen(true);
                  }}
                />
              )}
              <IconButton
                className="temporary__zone-button"
                icon={scanField.manual ? 'keyboard_return' : 'keyboard'}
                size="lg"
                aria-label={scanField.manual ? t.location.manualSubmit : t.location.manual}
                onClick={scanField.manual ? scanField.submitManual : scanField.openManual}
              />
            </span>
          }
        />
        {/* 스캔한 코드를 확인하는 동안 등록이 잠긴다. 왜 잠겼는지 말하지 않으면 멈춘 것처럼 보인다. */}
        {scanned !== null && byCode.isPending ? <p role="status">{t.location.loading}</p> : null}
        {byCode.isError ? (
          <FailureBanner variant="error" title={failureText(byCode.error, t.location.loadFailed)} />
        ) : null}

        {locations.isPending ? <p role="status">{t.location.loading}</p> : null}
        {locations.isError ? (
          <FailureBanner
            variant="error"
            title={failureText(locations.error, t.location.loadFailed)}
          />
        ) : null}
        {locations.isSuccess && locations.data.length === 0 ? (
          <AlertBanner variant="warning" title={t.location.none} />
        ) : null}
        {locations.data === undefined || !listOpen ? null : (
          <div className="temporary__field">
            <label htmlFor="temporary-location">{t.location.pickLabel}</label>
            <Select
              id="temporary-location"
              placeholder={t.location.pickPlaceholder}
              size="xl"
              /*
               * 등록되는 자리를 그대로 가리킨다. 스캔을 시작하면 스캔이 정본이므로, 고른 값을
               * 계속 보이면 화면이 두 자리를 동시에 말하게 된다 - 작업자가 어느 쪽을 믿을지
               * 정할 근거가 없다.
               */
              value={location === null ? null : String(location.locationId)}
              onChange={(value) => {
                setScanned(null);
                patch({
                  location: pickable.find((each) => each.locationId === Number(value)) ?? null,
                });
              }}
              options={pickable.map((each) => ({
                value: String(each.locationId),
                label: `${each.locationCode} ${each.locationName}`,
              }))}
            />
          </div>
        )}

        {location === null ? null : (
          <>
            {/* 정해진 자리. 초록 확인 줄 - 등록되는 곳이 바로 이곳이다. */}
            <p className="temporary__chosen">
              <Icon name="check_circle" size={20} />
              <span>{t.location.chosen(location.locationCode, location.locationName)}</span>
            </p>
          </>
        )}
      </section>

      <section className="temporary__section">
        <h2>{t.reason.legend}</h2>
        {reasons.isPending ? <p role="status">{t.reason.loading}</p> : null}
        {reasons.isError ? <p className="temporary__note">{t.reason.loadFailed}</p> : null}
        {/* 값이 없으면 고를 것이 없다. 비고로 적게 두고 그 사실을 말한다. */}
        {reasons.isSuccess && reasons.data.length === 0 ? (
          <AlertBanner variant="warning" title={t.reason.empty} />
        ) : null}
        {/*
         * 네 값 안팎을 고르는 자리라 목록을 여닫으면 탭이 한 번 더 든다. 장갑 낀 손이 쓴다.
         * 비활성은 목록이 비어서 왔을 때만이다 - 불러오는 동안 잠그면 값이 있는데도 못 고른다.
         */}
        {reasons.data === undefined || reasons.data.length === 0 ? null : (
          <div className="temporary__field temporary__reasons">
            {/* 구획 제목(「적치 사유」)이 같은 말을 한다. 이름은 낭독기에만 준다. */}
            <span id="temporary-reason-label" className="temporary__hidden">
              {t.reason.label}
            </span>
            <RadioGroup
              name="temporary-reason"
              aria-labelledby="temporary-reason-label"
              value={draft.reasonCode}
              onChange={(value) => {
                patch({ reasonCode: value });
              }}
            >
              {reasons.data.map((each) => (
                <Radio key={each.code} value={each.code}>
                  {each.name}
                </Radio>
              ))}
            </RadioGroup>
          </div>
        )}

        <TextArea
          label={t.reason.remarksLabel}
          size="lg"
          fullWidth
          rows={2}
          value={draft.remarks}
          onChange={(event) => {
            patch({ remarks: event.target.value });
          }}
        />
      </section>

      {saveFailed || worker === null ? (
        <section className="temporary__section">
          {saveFailed ? (
            <AlertBanner variant="error" title={t.saveFailed.title}>
              {t.saveFailed.description}
            </AlertBanner>
          ) : null}
        </section>
      ) : null}

      {/*
       * 사유 목록이 길어지면 등록 단추가 접힌 자리로 밀린다(설계 §3 액션 72). 잠겨 있으면 위에서부터
       * 처음 비어 있는 것 하나를 말한다 - 자리, 그다음 사유 · 비고(서버가 둘 다 비면 막는다).
       */}
      <BottomActionBar
        primary={{
          label: t.submit,
          disabled: !ready,
          lockReason: ready
            ? undefined
            : location === null
              ? t.location.locked
              : draft.reasonCode === '' && draft.remarks.trim() === ''
                ? t.reason.needsOne
                : undefined,
          onClick: () => void submit(),
        }}
      />
    </div>
  );
};
