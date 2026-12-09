import { AlertBanner, Icon, IconButton, Select, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { useBackStep } from '../../patterns/back-step';
import { Button } from '../../patterns/button';
import { ChoiceCard } from '../../patterns/choice-card';
import { DockedNumberPad } from '../../patterns/docked-number-pad';
import { useCodeValues } from '../../patterns/code-values';
import { useLotNos } from '../../patterns/lot-nos';
import { playErrorTone } from '../../patterns/error-tone';
import { PUTAWAY_STAGING, WAREHOUSE_WHOLE, useLocation } from '../../patterns/locations';
import { uomLabelOf, useItemCodes, useItemLabels, useUomCodes } from '../../patterns/masters';
import { plantShortDateTime } from '../../patterns/plant-time';
import { referenceLabel } from '../../patterns/reference';
import { useOnlineStatus } from '../../patterns/online-status';
import { useOutbox } from '../../patterns/outbox';
import { rowNumberStyle } from '../../patterns/row-number';
import { signal } from '../../patterns/scan-feedback';
import { ScanReplaceDialog } from '../../patterns/scan-replace-dialog';
import { ScanZone } from '../../patterns/scan-zone';
import { FitName } from '../../patterns/fit-name';
import { useScanField, type ScanField } from '../../patterns/use-scan-field';
import { useScreenTitle } from '../../patterns/screen-title';
import { useUnsavedGuard } from '../../patterns/unsaved-guard';
import { useWorkerSession } from '../../patterns/worker-session';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure, useQueryErrorOf } from '../../patterns/load-failure';
import {
  useAlreadyReceived,
  useScannedGoodsIssue,
  type IssueCandidate,
  type ScannedIssue,
} from './queries';
import { parseScannedCode } from './qr-payload';
import {
  RECEIPT_LABEL,
  canConfirm,
  isShort,
  needsReason,
  qtyProblemOf,
  putawayCountOf,
  queuedReceiptsFor,
  toReceiptDraft,
  varianceOf,
  type DraftLine,
} from './receipt';
import './screen.css';

const t = messages.shopfloorReceipt;
/* 필수 표시는 화면마다 짓지 않는다. 같은 뜻이 여러 모양으로 갈린다. */
const required = messages.common.required;

type Outcome = 'held' | 'sent' | 'rejected';

/** 차이 사유의 값 목록. 식별자는 환경마다 달라 코드 그룹 이름으로 받는다. */
const VARIANCE_REASON = 'VARIANCE_REASON';

/* 숫자판이 옮겨 갈 칸을 찾는 이름. 담는 쪽과 찾는 쪽이 이 함수들을 함께 쓴다. */
const receivedFieldId = (goodsIssueLineId: number): string =>
  `shopfloor-received-${goodsIssueLineId}`;

/** 창고 보충 도착 위치 이름 — 서버가 둔 위치는 역할 이름, 사람이 만든 위치는 코드. */
const destinationName = (location: { systemRoleCode?: string | null; locationCode: string }) =>
  location.systemRoleCode === PUTAWAY_STAGING
    ? t.issue.destinationStaging
    : location.systemRoleCode === WAREHOUSE_WHOLE
      ? t.issue.destinationWhole
      : location.locationCode;

const receivable = (issue: ScannedIssue): boolean =>
  issue.kind === 'WORK_ORDER'
    ? issue.workOrderId !== null
    : issue.kind === 'REPLENISHMENT' && issue.destinationLocationId !== null;

export const ShopfloorReceiptScreen = () => {
  useScreenTitle(t.title);
  const failureText = useLoadFailure();
  /* 확인하지 못한 까닭. 판정 훅은 까닭을 싣지 않아 캐시에서 읽는다. */
  const receivedError = useQueryErrorOf('shopfloor-receipt-existing');

  const { enqueue, flush, isRejected, loaded, pendingOf } = useOutbox();
  const { worker } = useWorkerSession();
  const queryClient = useQueryClient();

  const [scanned, setScanned] = useState<string | null>(null);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  /** 창고 보충을 구역 나눈 창고로 받아 생긴 적치 지시 수(확정 응답). */
  const [putawayCount, setPutawayCount] = useState(0);
  const [saveFailed, setSaveFailed] = useState(false);
  /*
   * 보내는 중인가. 상태로 두면 같은 틱에 두 번 누른 것을 막지 못한다 - 다시 그리기 전에
   * 두 번째가 들어와 같은 출고 전표의 수령이 두 건 담긴다.
   */
  const inFlight = useRef(false);
  /*
   * B안(사용자 결정 2026-12-02) — 전표를 연 뒤 라벨을 하나씩 스캔해 줄마다 확인한다. 확인한 줄(라벨을 스캔) · 손으로 고친 줄
   * (못 찍은 것을 0 등으로 적음)이 모두 차야 [입고 확정]이 열린다.
   */
  const [confirmedIds, setConfirmedIds] = useState<ReadonlySet<number>>(new Set());
  const [editedIds, setEditedIds] = useState<ReadonlySet<number>>(new Set());
  /** 방금 확인한 줄 — 표의 초록 줄. */
  const [currentId, setCurrentId] = useState<number | null>(null);
  /** 고치려고 누른 줄 — 표 아래 수량 칸이 그 줄 것이다. */
  const [selectedId, setSelectedId] = useState<number | null>(null);
  /** 결과 알림 — 확인함 · 이미 확인함. ✕ 로 닫는다. */
  const [notice, setNotice] = useState<{ kind: 'ok' | 'again'; lineId: number } | null>(null);
  /** 열린 전표에 없는 라벨을 읽었다 — 전표를 바꿀지 되묻는다. */
  const [replaceWith, setReplaceWith] = useState<string | null>(null);
  const resolved = (line: { goodsIssueLineId: number }): boolean =>
    confirmedIds.has(line.goodsIssueLineId) || editedIds.has(line.goodsIssueLineId);

  /* 같은 LOT 의 입고 안 된 출고가 여럿일 때 사람이 고른 전표(008). 새로 스캔하면 비운다. */
  const [chosenIssueId, setChosenIssueId] = useState<number | null>(null);
  const found = useScannedGoodsIssue(scanned, chosenIssueId);
  const lookup = found.data ?? null;
  const issue = lookup?.kind === 'issue' ? lookup.found : null;
  /* 자재 LOT 라벨로 연 전표면 그 LOT — 그 줄을 표시한다. 출고 QR · 출고번호로 열었으면 null. */
  const scannedLotId = lookup?.kind === 'issue' ? lookup.scannedLotId : null;
  const uoms = useUomCodes(found.data !== undefined);
  const received = useAlreadyReceived(issue?.issue.goodsIssueId ?? null);

  const lotNo = useLotNos((issue?.lines ?? []).map((line) => line.lotId));
  const reasons = useCodeValues(VARIANCE_REASON);
  /*
   * 사유는 고객이 늘리는 값이라 현장에서 비어 올 수 있다. 고를 것이 없는데 사유를 요구하면
   * 부족 수령을 영영 확정하지 못한다 - 물건은 이미 와 있다.
   *
   * 다만 아직 묻는 중인 것을 없는 것으로 세지 않는다. 목록이 오기 전에 요구를 걷으면 그 짧은
   * 창에 사유 없이 확정되고, 왜 모자랐는지가 그대로 사라진다.
   */
  const hasReasonOptions = reasons.isPending || (reasons.data ?? []).length > 0;

  /*
   * 큐에 담긴 것은 서버 응답에 없다. 읽기 전에는 담긴 것이 없는 것과 구별되지 않아 그 사이에
   * 다시 받게 되므로, 읽기 전에는 받은 것으로 세어 막아 둔다.
   */
  const queuedReceipts =
    issue === null
      ? 0
      : loaded
        ? queuedReceiptsFor(pendingOf(RECEIPT_LABEL), issue.issue.goodsIssueId)
        : 1;

  const ready =
    canConfirm(
      issue?.issue ?? null,
      lines,
      worker !== null,
      received === 'received' || received === 'checking',
      queuedReceipts,
      hasReasonOptions,
    ) &&
    issue !== null &&
    /*
     * 받을 출고가 아니거나 도착 위치를 못 찾은 전표는 수령 전표를 만들 수 없다. 단추를 열지 않는다. W/O 출고는 W/O 도
     * 있어야 하고, 창고 보충 출고(004)는 도착 위치만 있으면 된다.
     */
    receivable(issue) &&
    /* 줄마다 확인(라벨 스캔)했거나 손으로 고쳤어야 한다(B안 · 사용자 결정 2026-12-02). */
    lines.every((line) => resolved(line));

  /* 전표를 열면 그 라인으로 적을 자리를 만든다. 조회가 끝난 뒤라 렌더 중에 하지 않는다. */
  useEffect(() => {
    if (issue === null) {
      return;
    }

    setLines(
      issue.lines.map((line) => ({
        goodsIssueLineId: line.goodsIssueLineId,
        itemId: line.itemId,
        lotId: line.lotId,
        issuedQty: line.issueQty,
        uomId: line.uomId,
        /* 받은 수량은 출고 수량으로 채워 둔다 — 문제가 있을 때만 고친다(사용자 지시 2026-12-02). */
        receivedQty: String(line.issueQty),
        reasonCode: '',
      })),
    );

    /* 전표를 연 라벨이 가리키는 줄은 곧바로 확인이다 — 자재 LOT 라벨이면 그 LOT, 출고 QR 이면 그 라인. */
    const code = scanned === null ? null : parseScannedCode(scanned);
    const opener = issue.lines.find((line) =>
      scannedLotId !== null
        ? line.lotId === scannedLotId
        : code?.kind === 'issueLine' && line.goodsIssueLineId === code.goodsIssueLineId,
    );
    setConfirmedIds(new Set(opener === undefined ? [] : [opener.goodsIssueLineId]));
    setEditedIds(new Set());
    setCurrentId(opener?.goodsIssueLineId ?? null);
    setSelectedId(null);
    setNotice(opener === undefined ? null : { kind: 'ok', lineId: opener.goodsIssueLineId });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 전표가 바뀔 때만 다시 만든다
  }, [issue]);

  const itemCode = useItemCodes((issue?.lines ?? []).map((line) => line.itemId));
  const itemLabels = useItemLabels((issue?.lines ?? []).map((line) => line.itemId));

  const online = useOnlineStatus();
  const destination = useLocation(issue?.destinationLocationId ?? null);

  const [scanSeq, setScanSeq] = useState(0);
  /* 라인이 여럿이라 어느 칸에 들어가는지 보이지 않으면 엉뚱한 줄에 수량이 적힌다(공유계약 D-4). */
  const [keypadFor, setKeypadFor] = useState<number | null>(null);

  /* 스캔으로 전표를 연다. */
  const open = (value: string) => {
    setScanned(value);
    setChosenIssueId(null);
    /* 같은 라벨을 다시 스캔한 것도 한 회차다. 값만 보면 두 번째 스캔이 조용히 지나간다. */
    setScanSeq((seq) => seq + 1);
    setSaveFailed(false);
    setNotice(null);
    setKeypadFor(null);
  };

  /* 열린 전표의 어느 줄 라벨인가 — 자재 LOT 번호 또는 출고 QR 의 라인. */
  const lineOfCode = (value: string): DraftLine | undefined => {
    const code = parseScannedCode(value);

    if (code.kind === 'issueLine') {
      return lines.find((line) => line.goodsIssueLineId === code.goodsIssueLineId);
    }

    return lines.find((line) => {
      const no = lotNo(line.lotId);
      return no.kind === 'named' && no.label === value;
    });
  };

  const confirmLine = (line: DraftLine) => {
    const again = confirmedIds.has(line.goodsIssueLineId);

    setConfirmedIds((current) => new Set([...current, line.goodsIssueLineId]));
    setCurrentId(line.goodsIssueLineId);
    setNotice({ kind: again ? 'again' : 'ok', lineId: line.goodsIssueLineId });
    signal(again ? 'warn' : 'confirm');
  };

  const scanField = useScanField({
    onScan: (raw) => {
      const value = raw.trim();

      /* 전표가 열려 있으면 그 전표의 라벨은 줄 확인이다. 다른 라벨이면 전표를 바꿀지 묻는다. */
      if (issue !== null && received !== 'received') {
        const line = lineOfCode(value);

        if (line !== undefined) {
          confirmLine(line);
          return;
        }

        if (value !== issue.issue.goodsIssueNo) {
          setReplaceWith(value);
          /* 이 전표의 라벨이 아니다 — 바꿀지 묻는 창이 떴다는 것을 소리로도 알린다. */
          signal('warn');
        }
        return;
      }

      open(value);
    },
  });

  /* 되묻는 창 — 공용 창이 스캔 칸의 「되물을 값」을 읽으므로 이 화면의 값으로 바꿔 넘긴다. */
  const replaceField: ScanField = {
    ...scanField,
    pending: replaceWith,
    applied: scanned,
    acceptPending: () => {
      const next = replaceWith;
      setReplaceWith(null);
      if (next !== null) open(next);
    },
    dismissPending: () => {
      setReplaceWith(null);
    },
  };

  /*
   * 스캔한 전표를 찾지 못했다는 것을 소리로도 알린다(공유계약 D-2). 기기를 허리에 매단 채
   * 읽으므로 화면에만 적으면 사람은 통과한 줄 알고 다음 동작으로 넘어간다.
   */
  const scanMissed =
    scanned !== null &&
    found.isSuccess &&
    (found.data.kind === 'notFound' || found.data.kind === 'noneForLot');

  useEffect(() => {
    if (scanMissed) {
      playErrorTone();
    }
  }, [scanMissed, scanSeq]);

  /*
   * 전표를 찾았다는 것도 알린다 — 못 찾았을 때만 소리가 나면 조용한 것이 통과인지 알 수 없다. 받을 출고가 여럿이라
   * 골라야 하면 확인할 것이 있다는 소리로 가른다.
   */
  const scanFoundKind =
    scanned !== null &&
    found.isSuccess &&
    (found.data.kind === 'issue' || found.data.kind === 'pick')
      ? found.data.kind
      : null;

  useEffect(() => {
    if (scanFoundKind !== null) {
      signal(scanFoundKind === 'issue' ? 'confirm' : 'warn');
    }
  }, [scanFoundKind, scanSeq]);

  /*
   * 뒤로가기는 고른 전표를 먼저 놓는다. 두지 않으면 수량을 적던 사람이 한 번에 작업 목록까지
   * 나가 전표를 다시 스캔해야 한다.
   */
  const dropIssue = () => {
    setScanned(null);
    setChosenIssueId(null);
    setLines([]);
    setKeypadFor(null);
    setNotice(null);
  };
  /*
   * 확인하거나 수량을 수정한 것이 있으면 전표를 놓기 전에 한 번 묻는다. 전에는 묻지 않고 비워, 뒤로가기 한 번에
   * 확인한 것을 처음부터 다시 스캔했다. 아직 손대지 않았으면 묻지 않고 놓는다.
   */
  const unsaved = outcome === null && lines.some(resolved);
  useBackStep((issue !== null || lookup?.kind === 'pick') && !unsaved, dropIssue);
  const unsavedGuard = useUnsavedGuard(unsaved, dropIssue);

  /* 손으로 고친 수량 — 고친 줄은 확인한 것으로 센다(못 찍은 것을 0 으로 적는 길). */
  const setReceived = (goodsIssueLineId: number, value: string) => {
    setLines((current) =>
      current.map((each) =>
        each.goodsIssueLineId === goodsIssueLineId ? { ...each, receivedQty: value } : each,
      ),
    );
    setEditedIds((current) => new Set([...current, goodsIssueLineId]));
  };

  /* 라벨에는 품목 코드와 LOT 번호가 찍혀 있다. 대리키를 보이면 실물과 대조할 수 없다. */
  const itemCodeOf = (line: DraftLine): string => referenceLabel(itemCode(line.itemId));
  const lotNoOf = (line: DraftLine): string => referenceLabel(lotNo(line.lotId));

  /** 읽어 주는 이름. 줄이 여럿이라 이름만으로 어느 줄인지 갈려야 한다. */
  const nameOf = (line: DraftLine): string => t.lines.name(itemCodeOf(line), lotNoOf(line));

  /*
   * 숫자판이 지금 적는 자리. 투입 라인과 호퍼는 다른 일이라 서로 넘어가지 않는다 - 한쪽을
   * 열면 다른 쪽은 닫힌다.
   */
  const lineAt = lines.findIndex((line) => line.goodsIssueLineId === keypadFor);
  const linePad = lineAt === -1 ? null : { at: lineAt, line: lines[lineAt] as DraftLine };

  const restart = () => {
    setScanned(null);
    setChosenIssueId(null);
    setLines([]);
    setNotice(null);
    /* 라인 번호로 기억하므로, 두고 가면 다른 전표의 같은 번호 줄에 붙은 채로 열린다. */
    setKeypadFor(null);
    setOutcome(null);
    setPutawayCount(0);
    setSaveFailed(false);
    scanField.focus();
  };

  const submit = async () => {
    if (issue === null || worker === null || inFlight.current) {
      return;
    }

    /* 받을 출고가 아니면 수령 전표를 만들 수 없다. 지어내면 다른 작업지시에 재고가 붙는다. */
    if (!receivable(issue)) {
      return;
    }

    inFlight.current = true;
    setSaveFailed(false);

    try {
      const draft = toReceiptDraft(
        issue.issue,
        issue.workOrderId,
        issue.destinationLocationId,
        lines,
        new Date(),
        worker.workerNo,
      );

      /* 담기지 못하면 적은 것이 어디에도 없다. 말하지 않으면 사람은 입고된 줄 안다. */
      try {
        await enqueue(draft);
      } catch {
        setSaveFailed(true);
        playErrorTone();
        return;
      }

      const result = await flush().catch(() => null);

      /*
       * 자기가 부른 보내기의 결과만 보면 셸이 도는 다른 회차에서 되돌려진 건을 놓친다 - 화면은
       * 빈 결과를 받아 담아 두었다고 잘못 말한다.
       */
      const mine = (each: { idempotencyKey: string }) =>
        each.idempotencyKey === draft.idempotencyKey;

      if (
        (result !== null && result.rejected.some((each) => mine(each.entry))) ||
        isRejected(draft.idempotencyKey)
      ) {
        setOutcome('rejected');
        playErrorTone();
        return;
      }

      const waiting = result === null || result.remaining.some(mine);

      setPutawayCount(putawayCountOf(result?.responses.get(draft.idempotencyKey)));
      setOutcome(waiting ? 'held' : 'sent');
      /* 입고가 기록됐는지 전송 대기에 들어갔는지 소리로도 가른다. */
      signal(waiting ? 'warn' : 'confirm');
    } finally {
      inFlight.current = false;
    }
  };

  if (outcome !== null) {
    return (
      <div className="shopfloor-receipt">
        {outcome === 'sent' ? (
          <AlertBanner variant="success" title={t.sent.title}>
            {putawayCount > 0 ? t.sent.putaway(putawayCount) : null}
          </AlertBanner>
        ) : null}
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
        <Button variant="filled" size="2xl" className="shopfloor-receipt__wide" onClick={restart}>
          {t.another}
        </Button>
      </div>
    );
  }

  const uomOf = (uomId: number): string => uomLabelOf(uoms.data, uomId);
  const doneCount = lines.filter((line) => resolved(line)).length;
  const noticeLine =
    notice === null ? undefined : lines.find((line) => line.goodsIssueLineId === notice.lineId);
  const selected = lines.find((line) => line.goodsIssueLineId === selectedId);

  return (
    <div className={linePad === null ? 'shopfloor-receipt' : 'shopfloor-receipt docked-pad-open'}>
      {/* 통신이 끊기면 출고분도 이 기기에서 처리한다. 말하지 않으면 다른 기기를 기다린다. */}
      {online ? null : (
        <AlertBanner variant="warning" title={t.degraded.title}>
          {t.degraded.description}
        </AlertBanner>
      )}

      {/*
       * 스캔 칸은 맨 위 고정(사용자 지시 2026-12-02). 첫 라벨(또는 출고번호)이 전표를 열고, 이어서 읽는 같은 전표의 라벨은 그
       * 줄을 확인한다. 스캐너가 못 읽는 라벨은 칸 아래 키보드 아이콘으로 손 입력(공유계약 D-3).
       */}
      <ScanZone
        field={scanField}
        label={required(t.issue.scanLabel)}
        prompt={t.issue.scanPlaceholder}
        tools={
          <IconButton
            icon={scanField.manual ? 'keyboard_return' : 'keyboard'}
            size="lg"
            aria-label={scanField.manual ? t.issue.manualSubmit : t.issue.manualLabel}
            onClick={scanField.manual ? scanField.submitManual : scanField.openManual}
          />
        }
        standby
      />

      {notice === null || noticeLine === undefined ? null : (
        <AlertBanner
          variant={notice.kind === 'ok' ? 'success' : 'info'}
          title={
            notice.kind === 'ok'
              ? t.check.confirmed(
                  itemCodeOf(noticeLine),
                  `${noticeLine.receivedQty} ${uomOf(noticeLine.uomId)}`.trim(),
                )
              : t.check.again(itemCodeOf(noticeLine))
          }
          onDismiss={() => {
            setNotice(null);
          }}
          dismissLabel={t.check.close}
        />
      )}

      {scanned !== null && found.isPending ? <p role="status">{t.issue.loading}</p> : null}
      {found.isError ? (
        <FailureBanner variant="error" title={failureText(found.error, t.issue.loadFailed)} />
      ) : null}
      {scanned !== null && lookup?.kind === 'notFound' ? (
        <AlertBanner variant="error" title={t.issue.notFound(scanned)} />
      ) : null}
      {lookup?.kind === 'noneForLot' ? (
        <AlertBanner variant="error" title={t.issue.noneTitle}>
          {t.issue.noneDescription}
        </AlertBanner>
      ) : null}
      {lookup?.kind === 'pick' ? (
        <IssuePicker
          lotNo={lookup.lotNo}
          candidates={lookup.candidates}
          uomOf={(uomId) => uomLabelOf(uoms.data, uomId)}
          onChoose={setChosenIssueId}
          onCancel={() => {
            setScanned(null);
            scanField.focus();
          }}
        />
      ) : null}
      {/* 무엇이 없어서 받을 수 없는지 그 자리에서 말한다. 단말 설정과는 무관한 일이다. */}
      {issue !== null && issue.kind === null ? (
        <AlertBanner variant="error" title={t.issue.notForShopfloor}>
          {t.issue.notForShopfloorWhy}
        </AlertBanner>
      ) : null}

      {/* 출고 전표 — 위 줄 출고번호와 종류, 가운데 작업지시(창고 보충은 요청번호), 아래 도착 위치. */}
      {issue === null ? null : (
        <section className="shopfloor-receipt__issue" aria-label={issue.issue.goodsIssueNo}>
          <p className="shopfloor-receipt__issue-no">
            {issue.issue.goodsIssueNo}
            {issue.kind === null ? null : (
              <span>
                {issue.kind === 'REPLENISHMENT' ? t.issue.kindReplenishment : t.issue.kindWorkOrder}
              </span>
            )}
          </p>
          {issue.workOrderNo !== undefined && issue.kind === 'WORK_ORDER' ? (
            <p className="shopfloor-receipt__issue-main">{t.issue.workOrder(issue.workOrderNo)}</p>
          ) : null}
          {issue.kind === 'WORK_ORDER' && issue.destinationLocationId === null ? (
            <p>{t.issue.workOrderReceipt}</p>
          ) : null}
          {issue.issueRequestNo === null ? null : (
            <p className="shopfloor-receipt__issue-main">
              {t.issue.requestNo(issue.issueRequestNo)}
            </p>
          )}
          {destination.data === undefined ? null : (
            <p>
              {t.issue.destination(
                /*
                 * 창고 보충(004)은 서버가 둔 위치(적치 대기 · 창고 전체)로 들어온다 — 코드(`SYS-…`) 대신 역할 이름.
                 * W/O 출고 표시는 지금 그대로 코드다.
                 */
                issue.kind === 'REPLENISHMENT'
                  ? destinationName(destination.data)
                  : destination.data.locationCode,
              )}
            </p>
          )}
          {destination.isError ? (
            <p className="shopfloor-receipt__note">
              {failureText(destination.error, t.issue.destinationOffline, {
                other: t.issue.destinationUnknown,
              })}
            </p>
          ) : null}
          {issue.lines.length === 0 ? <p>{t.issue.empty}</p> : null}
        </section>
      )}

      {/* 진입 자리에서 말한다. 아래에서만 말하면 수량을 다 적고 마지막에 막힌 것을 안다. */}
      {received === 'received' ? (
        <AlertBanner variant="error" title={t.already.title}>
          {t.already.description}
        </AlertBanner>
      ) : null}
      {received !== 'received' && issue !== null && queuedReceipts > 0 && loaded ? (
        <AlertBanner variant="warning" title={t.queued.title}>
          {t.queued.description}
        </AlertBanner>
      ) : null}
      {/*
        막지 않는다 - 오프라인 입고 자체가 이 화면이 하는 일이다. 다만 확인하지 못했다는 것을
        말하지 않으면 작업자는 확인된 줄 알고 이미 받은 전표를 또 받는다.
      */}
      {received === 'unknown' && issue !== null ? (
        <AlertBanner variant="warning" title={t.unverified.title}>
          {failureText(receivedError, t.unverified.description, {
            caution: t.unverified.caution,
          })}
        </AlertBanner>
      ) : null}

      {issue === null || received === 'received' || lines.length === 0 ? null : (
        <>
          <section className="shopfloor-receipt__check" aria-label={t.check.legend}>
            <h2 className="shopfloor-receipt__check-title">
              {t.check.progress(doneCount, lines.length)}
            </h2>
            {/* 한 줄 표 — No · 품목(코드 + 이름) · 수량 · 확인. 줄을 누르면 아래에서 수량을 고친다. */}
            <div className="shopfloor-receipt__box">
              <table className="shopfloor-receipt__table" style={rowNumberStyle(lines.length)}>
                <colgroup>
                  <col className="shopfloor-receipt__col-no" />
                  <col />
                  <col className="shopfloor-receipt__col-qty" />
                  <col className="shopfloor-receipt__col-check" />
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col" className="shopfloor-receipt__no">
                      {t.check.columns.no}
                    </th>
                    <th scope="col">{t.check.columns.item}</th>
                    <th scope="col" className="shopfloor-receipt__num">
                      {t.check.columns.qty}
                    </th>
                    <th scope="col" className="shopfloor-receipt__mark">
                      {t.check.columns.check}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((line, index) => {
                    const done = resolved(line);
                    const label = itemLabels.get(line.itemId);
                    const short = isShort(line) || qtyProblemOf(line) !== null;

                    return (
                      <tr
                        key={line.goodsIssueLineId}
                        data-current={line.goodsIssueLineId === currentId}
                        data-selected={line.goodsIssueLineId === selectedId}
                        data-done={done}
                      >
                        <td className="shopfloor-receipt__no">{index + 1}</td>
                        <td className="shopfloor-receipt__item">
                          <button
                            type="button"
                            className="shopfloor-receipt__open"
                            aria-label={t.check.open(nameOf(line))}
                            onClick={() => {
                              setSelectedId(line.goodsIssueLineId);
                              setKeypadFor(line.goodsIssueLineId);
                            }}
                          >
                            <span className="shopfloor-receipt__code">{itemCodeOf(line)}</span>
                            {label === undefined ? null : (
                              <FitName
                                className="shopfloor-receipt__name"
                                text={label.itemName}
                                min={9}
                                lines={1}
                              />
                            )}
                          </button>
                        </td>
                        <td
                          className={
                            short
                              ? 'shopfloor-receipt__num shopfloor-receipt__num--short'
                              : 'shopfloor-receipt__num'
                          }
                        >
                          {line.receivedQty}
                          <small>{uomOf(line.uomId)}</small>
                        </td>
                        <td className="shopfloor-receipt__mark">
                          {done ? (
                            <Icon name="check_circle" size={22} label={t.check.done} />
                          ) : (
                            <span aria-label={t.check.pending}>-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* 누른 줄의 수량 — 문제가 있을 때만 고친다. 모자라면 사유를 고른다(기존 규칙). */}
          {selected === undefined ? null : (
            <SelectedLine
              line={selected}
              name={nameOf(selected)}
              itemCode={itemCodeOf(selected)}
              lotNo={lotNoOf(selected)}
              uom={uomOf(selected.uomId)}
              splitFrom={
                issue.lines.find((each) => each.goodsIssueLineId === selected.goodsIssueLineId)
                  ?.splitFromLotNo ?? null
              }
              hasReasonOptions={hasReasonOptions}
              reasons={reasons.data ?? []}
              onFocus={() => {
                setKeypadFor(selected.goodsIssueLineId);
              }}
              onChange={(value) => {
                setReceived(selected.goodsIssueLineId, value);
              }}
              onReason={(value) => {
                setLines((current) =>
                  current.map((each) =>
                    each.goodsIssueLineId === selected.goodsIssueLineId
                      ? { ...each, reasonCode: value }
                      : each,
                  ),
                );
              }}
            />
          )}

          {saveFailed ? (
            <AlertBanner variant="error" title={t.saveFailed.title}>
              {t.saveFailed.description}
            </AlertBanner>
          ) : null}
          {lines.some((line) => needsReason(line, hasReasonOptions)) ? (
            <p className="shopfloor-receipt__note">{t.lines.reasonRequired}</p>
          ) : null}
          {/*
            막힌 사실만 말하면 물건을 손에 든 사람이 어디로 가야 하는지 모른 채 선다. 이
            화면에는 초과분을 담을 자리가 없어 출고 쪽을 고쳐야 풀린다(설계 §8 미결 1).
          */}
          {lines.some((line) => qtyProblemOf(line) === 'overIssued') ? (
            <AlertBanner variant="warning" title={t.lines.overIssuedTitle}>
              {t.lines.overIssuedGuide}
            </AlertBanner>
          ) : null}

          {/* 라인이 쌓이면 확정 단추가 접힌 자리로 밀린다(설계 §3 액션 72). */}
          <div className="action-bar">
            <Button
              className="shopfloor-receipt__wide"
              variant="filled"
              size="2xl"
              disabled={!ready}
              onClick={() => void submit()}
            >
              {t.submit}
            </Button>
          </div>
        </>
      )}

      <ScanReplaceDialog field={replaceField} />
      {unsavedGuard}

      {linePad === null ? null : (
        <DockedNumberPad
          head={t.lines.receivedLabel(nameOf(linePad.line))}
          fieldId={receivedFieldId(linePad.line.goodsIssueLineId)}
          value={linePad.line.receivedQty}
          onChange={(value) => {
            setReceived(linePad.line.goodsIssueLineId, value);
          }}
          onClose={() => {
            setKeypadFor(null);
          }}
          move={{
            canPrevious: linePad.at > 0,
            canNext: linePad.at < lines.length - 1,
            onPrevious: () => {
              const previous = lines[linePad.at - 1]?.goodsIssueLineId ?? null;
              setSelectedId(previous);
              setKeypadFor(previous);
            },
            onNext: () => {
              const next = lines[linePad.at + 1]?.goodsIssueLineId ?? null;
              setSelectedId(next);
              setKeypadFor(next);
            },
            previousLabel: t.lines.previousLine,
            nextLabel: t.lines.nextLine,
          }}
          allowDecimal
          replaceOnFirstKey
        />
      )}
    </div>
  );
};

/**
 * 표에서 누른 줄의 수량 칸 — 품목코드와 LOT, 출고 수량, 받은 수량(숫자판), 모자라면 차이와 사유.
 */
const SelectedLine = ({
  line,
  name,
  itemCode,
  lotNo,
  uom,
  splitFrom,
  hasReasonOptions,
  reasons,
  onFocus,
  onChange,
  onReason,
}: {
  line: DraftLine;
  name: string;
  itemCode: string;
  lotNo: string;
  uom: string;
  splitFrom: string | null;
  hasReasonOptions: boolean;
  reasons: { code: string; name: string }[];
  onFocus: () => void;
  onChange: (value: string) => void;
  onReason: (value: string) => void;
}) => {
  const problem = qtyProblemOf(line);
  const unit = String(line.issuedQty);

  return (
    <section className="shopfloor-receipt__edit" aria-label={name}>
      <p className="shopfloor-receipt__edit-head">
        <strong>{itemCode}</strong>
        <span>{lotNo}</span>
      </p>
      {splitFrom === null ? null : (
        <p className="shopfloor-receipt__split-from">{t.issue.splitFrom(splitFrom)}</p>
      )}
      <div className="shopfloor-receipt__stock-figures">
        <span className="shopfloor-receipt__issued">{t.lines.issued(`${unit} ${uom}`.trim())}</span>
        {/* 모자란 사실은 고를 사유가 있든 없든 보인다. 숨기면 그냥 덜 받은 것이 된다. */}
        {isShort(line) ? (
          <span className="shopfloor-receipt__short">
            {t.lines.short(String(varianceOf(line)))}
          </span>
        ) : null}
      </div>
      <TextField
        id={receivedFieldId(line.goodsIssueLineId)}
        label={t.lines.received}
        aria-label={t.lines.receivedLabel(name)}
        size="xl"
        fullWidth
        /*
         * 장갑을 끼고 한 손으로 조작한다. 단말 키보드는 키가 촘촘하고, 올라오면
         * 라인 목록과 확정 단추를 덮는다(설계 §7 · 공유계약 G-6).
         */
        inputMode="none"
        value={line.receivedQty}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        onFocus={onFocus}
        /* 판 밖을 눌러 닫은 뒤 같은 칸을 다시 누르면 포커스가 그대로라 onFocus 가 서지 않는다. */
        onClick={onFocus}
        error={
          problem === null
            ? undefined
            : problem === 'overIssued'
              ? t.lines.problem.overIssued(unit)
              : t.lines.problem[problem]
        }
      />
      {isShort(line) && hasReasonOptions ? (
        <>
          <label htmlFor={`reason-${String(line.goodsIssueLineId)}`}>{t.lines.reason}</label>
          <Select
            id={`reason-${String(line.goodsIssueLineId)}`}
            aria-label={t.lines.reasonLabel(name)}
            placeholder={t.lines.reasonPlaceholder}
            size="xl"
            value={line.reasonCode === '' ? null : line.reasonCode}
            onChange={(value) => {
              onReason(String(value));
            }}
            options={reasons.map((each) => ({ value: each.code, label: each.name }))}
          />
        </>
      ) : null}
    </section>
  );
};

/**
 * 같은 LOT 의 입고 안 된 출고가 여럿 — **화면이 고르지 않는다**(008 · research R-7). 오래된 순으로 세우고, 출고번호 ·
 * 출고 시각 · 그 LOT 수량 · 도착을 보여 사람이 고른다. 옛 부분 출고나 돌아온 분할 LOT 을 다시 전량 출고한 경우다.
 */
const IssuePicker = ({
  lotNo,
  candidates,
  uomOf,
  onChoose,
  onCancel,
}: {
  lotNo: string;
  candidates: IssueCandidate[];
  uomOf: (uomId: number | null) => string;
  onChoose: (goodsIssueId: number) => void;
  onCancel: () => void;
}) => (
  <section className="shopfloor-receipt__pick" aria-label={t.issue.pick.title(candidates.length)}>
    <strong className="shopfloor-receipt__pick-title">
      {t.issue.pick.title(candidates.length)}
    </strong>
    <p className="shopfloor-receipt__pick-lot">{lotNo}</p>
    <p className="shopfloor-receipt__note">{t.issue.pick.description}</p>
    {candidates.map((each, index) => (
      <CandidateCard
        key={each.issue.goodsIssueId}
        candidate={each}
        oldest={index === 0}
        uom={uomOf(each.uomId)}
        onChoose={onChoose}
      />
    ))}
    <Button variant="text" size="xl" onClick={onCancel}>
      {t.issue.pick.cancel}
    </Button>
  </section>
);

const CandidateCard = ({
  candidate,
  oldest,
  uom,
  onChoose,
}: {
  candidate: IssueCandidate;
  oldest: boolean;
  uom: string;
  onChoose: (goodsIssueId: number) => void;
}) => {
  const { issue } = candidate;
  const destination = useLocation(
    issue.destinationTypeCode === 'LOCATION' ? (issue.destinationId ?? null) : null,
  );

  return (
    <ChoiceCard
      icon="local_shipping"
      title={issue.goodsIssueNo}
      onClick={() => {
        onChoose(issue.goodsIssueId);
      }}
    >
      {oldest ? <span className="shopfloor-receipt__oldest">{t.issue.pick.oldest}</span> : null}
      <span>{t.issue.pick.issuedAt(plantShortDateTime(issue.issuedAt))}</span>
      <strong>{t.issue.pick.lotQty(`${String(candidate.lotQty)} ${uom}`.trim())}</strong>
      <span>
        {destination.data === undefined
          ? t.issue.pick.lines(candidate.lineCount)
          : `${t.issue.destination(destination.data.locationCode)} · ${t.issue.pick.lines(candidate.lineCount)}`}
      </span>
    </ChoiceCard>
  );
};
