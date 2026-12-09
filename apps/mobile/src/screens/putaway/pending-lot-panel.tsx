import { AlertBanner, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import { useBackStep } from '../../patterns/back-step';
import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { playErrorTone } from '../../patterns/error-tone';
import { signal } from '../../patterns/scan-feedback';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import { useItem } from '../../patterns/masters';
import { useOutbox } from '../../patterns/outbox';
import { ApiRequestError } from '../../patterns/request';
import { ScanZone } from '../../patterns/scan-zone';
import { TaskHeader } from '../../patterns/task-header';
import { useScanField } from '../../patterns/use-scan-field';
import {
  fitsWarehouse,
  modeTextOf,
  reasonTextOf,
  toDirectDraft,
  verdictKindOf,
  verdictTextOf,
  warehouseTypeFor,
  type LocationCheck,
  type PendingLot,
  type PendingLotLookup,
  type PutawayDirectResult,
} from './direct';
import { DesignatedTree } from './designated-tree';
import { LotMenu } from './lot-menu';
import { useCheckLocation, useTerminalWarehouse, useWarehouseFacts } from './queries';

const t = messages.putaway;
const d = messages.putaway.direct;
const required = messages.common.required;

export type DirectOutcome = 'queued' | 'sent' | 'rejected';

/** 적치 한 건의 결과 — 목록 화면의 배너와 「적치됨」 줄이 받는다. */
export interface DirectRecorded {
  key: string;
  lotNo: string;
  /** 알림에 보이는 품목코드(사용자 지시 2026-12-02). */
  itemCode: string;
  locationCode: string;
  qty: string;
  outcome: DirectOutcome;
  /** 입고 번호 · 창고(보낸 뒤 응답이 있을 때). */
  note: string | null;
  /** 적치 방식(지정 위치 · 미지정 위치). */
  mode: string | null;
}

/**
 * 위치 스캔의 결과.
 * - `checking`·`failed`: 판정을 받는 중·받지 못함(연결).
 * - `verdict`: 서버 판정 — 지정이면 곧바로 기록, 미지정이면 확인, 그 밖은 막힘.
 * - `reason`: 그 사이 LOT 이 적치 대기가 아니게 됐다(409 이유 코드).
 */
type Check =
  | { code: string; kind: 'checking' }
  | { code: string; kind: 'failed'; error: unknown }
  | { code: string; kind: 'verdict'; check: LocationCheck }
  | { code: string; kind: 'reason'; reasonCode: string };

const reasonCodeOf = (error: unknown): string | null => {
  if (!(error instanceof ApiRequestError)) return null;
  const api = error.apiError;
  if (api.kind === 'network' || api.status !== 409) return null;
  const codes =
    api.kind === 'validation' || api.kind === 'stateLocked'
      ? api.errors.map((item) => item.code)
      : api.code === undefined
        ? []
        : [api.code];

  return codes.find((code) => reasonTextOf(code) !== null) ?? null;
};

/** 품목 유형에 맞지 않는 창고의 위치를 스캔했을 때 — 「자재는 자재창고에만 둘 수 있습니다」(사용자 지시 2026-11-23). */
const wrongWarehouseText = (expectedType: string | null): string =>
  expectedType === 'MATERIAL'
    ? d.wrongWarehouse.MATERIAL
    : expectedType === 'PRODUCT'
      ? d.wrongWarehouse.PRODUCT
      : d.wrongWarehouse.other;

export interface PendingLotPanelProps {
  /** `:lookup` 이 적치 대기라고 답한 결과(`lot` 이 있다). */
  found: PendingLotLookup & { lot: PendingLot };
  workerNo: string;
  onClose: () => void;
  onRecorded: (recorded: DirectRecorded) => void;
}

/**
 * M-01-05 적치 대기 LOT 하나(피처 009, 시안 M0105-After ②~⑥).
 *
 * LOT 은 이미 스캔했으니(①) 위치 스캔만 남는다. 지정 위치는 창고별로 보이고, 지정 위치를 스캔하면 단추 없이
 * 기록한다(SC-002). 미지정 위치는 확인 한 번, 그 밖은 [다시 스캔]만 — 지정 품목 목록은 어떤 메시지에도
 * 보이지 않는다(시안 결정).
 */
export const PendingLotPanel = ({ found, workerNo, onClose, onRecorded }: PendingLotPanelProps) => {
  const failureText = useLoadFailure();
  const navigate = useNavigate();
  const { enqueue, flush, isRejected } = useOutbox();
  const checkLocation = useCheckLocation();
  const warehouseOf = useWarehouseFacts();
  const terminalWarehouse = useTerminalWarehouse();
  const lot = found.lot;
  const item = useItem(lot.itemId);
  /*
   * 둘 수 있는 창고(사용자 지시 2026-11-23) — 자재는 자재창고, 완제품은 제품창고, 불량 LOT 은 불량창고. 지정 위치 표 ·
   * 이 PDA 창고 줄은 맞는 창고만 보이고, 맞지 않는 창고의 위치를 스캔하면 기록하지 않는다. 품목 · 창고 값을 아직 모르면
   * 거르지 않는다(서버 판정이 그대로).
   */
  const expectedType = warehouseTypeFor(item.data?.itemTypeCode);
  const defective = lot.lotStatusCode === 'DEFECTIVE';
  const fits = (warehouseId: number | undefined): boolean =>
    warehouseId === undefined || fitsWarehouse(expectedType, defective, warehouseOf(warehouseId));
  const designated = (found.designated ?? []).filter((group) => fits(group.warehouseId));
  /*
   * 지정 위치가 없을 때 보일 이 PDA 의 창고 — 창고 값을 읽었고 둘 수 있는 창고일 때만(제품창고 단말의 자재 · 일반창고
   * 단말의 불량 LOT 은 보이지 않는다). 모르는 창고를 안내하지 않는다.
   */
  const fallbackWarehouse =
    terminalWarehouse !== null &&
    terminalWarehouse !== undefined &&
    warehouseOf(terminalWarehouse.warehouseId) !== undefined &&
    fits(terminalWarehouse.warehouseId)
      ? terminalWarehouse
      : null;
  const [check, setCheck] = useState<Check | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  /* 작업 카드 ⋮ 메뉴 — 임시 적치 · 다른 LOT 고르기(사용자 결정 2026-12-02). */
  const [menuOpen, setMenuOpen] = useState(false);
  /* 앞선 판정이 늦게 돌아와 뒤 스캔의 결과를 덮지 않게 한다. */
  const checkSeq = useRef(0);
  /* 같은 틱에 두 번 기록하지 않는다 - 멱등키가 다른 두 건이 담기면 서버가 흡수하지 못한다. */
  const inFlight = useRef(false);
  const qty = `${String(lot.qty)} ${lot.uomCode}`;

  const verdict = check?.kind === 'verdict' ? check.check : null;
  /* 서버가 받아도 품목 유형에 맞지 않는 창고면 막는다(사용자 지시 2026-11-23). */
  const wrongWarehouse =
    verdict !== null &&
    verdictKindOf(verdict.verdictCode) !== 'blocked' &&
    !fits(verdict.warehouseId);
  const kind =
    verdict === null ? null : wrongWarehouse ? 'blocked' : verdictKindOf(verdict.verdictCode);

  const rescan = () => {
    checkSeq.current += 1;
    setCheck(null);
    setSaveFailed(false);
  };

  /* 메뉴가 떠 있으면 뒤로가기는 메뉴를 닫는다. 막힌 판정을 보고 있으면 판정을 걷는다. 아니면 LOT 을 닫는다. */
  useBackStep(menuOpen, () => {
    setMenuOpen(false);
  });
  useBackStep(!menuOpen && check !== null, rescan);
  useBackStep(!menuOpen && check === null, onClose);

  const record = async (target: LocationCheck, confirmUndesignated: boolean) => {
    if (target.locationId === undefined || inFlight.current) {
      return;
    }

    inFlight.current = true;
    setSaveFailed(false);
    const entry = toDirectDraft(
      lot,
      { locationId: target.locationId, locationCode: target.locationCode },
      confirmUndesignated,
      new Date(),
      workerNo,
    );

    try {
      try {
        await enqueue(entry);
      } catch {
        setSaveFailed(true);
        playErrorTone();
        return;
      }

      const result = await flush().catch(() => null);
      const mine = (each: { idempotencyKey: string }) =>
        each.idempotencyKey === entry.idempotencyKey;
      const outcome: DirectOutcome =
        (result !== null && result.rejected.some((each) => mine(each.entry))) ||
        isRejected(entry.idempotencyKey)
          ? 'rejected'
          : result === null || result.remaining.some(mine)
            ? 'queued'
            : 'sent';
      const response = result?.responses.get(entry.idempotencyKey) as
        PutawayDirectResult | undefined;

      /*
       * 위치를 스캔하면 단추 없이 기록된다 — 그 결과를 소리 · 진동으로 알린다. 기록됨은 높은 음, 전송 대기는 가운데 음,
       * 거절은 실패음이다. 전에는 실패음만 있어 조용하면 기록된 것인지 알 수 없었다.
       */
      if (outcome === 'rejected') {
        playErrorTone();
      } else {
        signal(outcome === 'sent' ? 'confirm' : 'warn');
      }

      onRecorded({
        key: entry.idempotencyKey,
        lotNo: lot.lotNo,
        itemCode: lot.itemCode,
        locationCode: target.locationCode,
        qty,
        outcome,
        note:
          outcome === 'sent' && response !== undefined
            ? d.receipt(response.goodsReceiptNo, response.warehouseName)
            : null,
        mode:
          outcome === 'rejected'
            ? null
            : modeTextOf(
                response?.putawayModeCode ?? (confirmUndesignated ? 'UNDESIGNATED' : 'DESIGNATED'),
              ),
      });
    } finally {
      inFlight.current = false;
    }
  };

  const judge = async (code: string) => {
    if (code === '') return;
    checkSeq.current += 1;
    const seq = checkSeq.current;
    setSaveFailed(false);
    setCheck({ code, kind: 'checking' });

    let answer: LocationCheck;
    try {
      answer = await checkLocation(lot.lotId, code);
    } catch (error) {
      if (seq !== checkSeq.current) return;
      const reasonCode = reasonCodeOf(error);
      setCheck(
        reasonCode === null
          ? { code, kind: 'failed', error }
          : { code, kind: 'reason', reasonCode },
      );
      playErrorTone();
      return;
    }

    if (seq !== checkSeq.current) return;
    setCheck({ code, kind: 'verdict', check: answer });

    /*
     * 지정 위치 — 단추 없이 곧바로 기록한다(SC-002). 그 밖은 화면에 남겨 사람이 고르게 한다. 품목 유형에 맞지 않는 창고는
     * 지정 위치여도 기록하지 않는다(사용자 지시 2026-11-23).
     */
    if (verdictKindOf(answer.verdictCode) === 'record' && fits(answer.warehouseId)) {
      await record(answer, false);
    } else {
      /* 단말을 허리에 매단 채 스캔하므로 소리로도 알린다(공유계약 D-2). */
      playErrorTone();
    }
  };

  const locationField = useScanField({
    onScan: (value) => {
      void judge(value.trim());
    },
  });

  /* 판정 알림은 오른쪽 ✕ 로 닫는다 — 닫으면 판정을 걷고 다시 스캔을 기다린다(사용자 지시 2026-12-02). */
  const dismissCheck = { onDismiss: rescan, dismissLabel: t.result.close };

  const where = (target: LocationCheck) => (
    <>
      <span className="putaway__verdict-line putaway__scanned">{target.locationCode}</span>
      {target.locationPath === undefined ? null : (
        <span className="putaway__verdict-line putaway__path">{target.locationPath}</span>
      )}
    </>
  );

  return (
    <>
      {/*
       * 스캔 칸은 목록 화면과 같은 맨 위 자리에 고정한다(사용자 지시 2026-12-02) — LOT 을 스캔해 이 화면이 열려도 칸이 아래로
       * 옮겨 가지 않고, 판정이 서 있어도 접지 않는다. 판정을 보는 중에 다른 위치를 스캔하면 그 위치로 다시 판정한다.
       */}
      <ScanZone
        field={locationField}
        label={required(t.location.scanLabel)}
        prompt={t.location.scanPlaceholder}
        standby
      />
      <div className="putaway__task-wrap">
        <TaskHeader
          fields={[
            { label: t.tasks.itemLabel, value: lot.itemCode, strong: true },
            { label: t.tasks.itemNameLabel, value: lot.itemName, caption: true },
            {
              label: d.statusLabel,
              value: lot.lotStatusCode === 'DEFECTIVE' ? d.defective : d.normal,
            },
            { label: d.qtyLabel, value: qty },
            ...(lot.inboundLotNo === undefined
              ? []
              : [{ label: d.inboundLotLabel, value: lot.inboundLotNo, code: true }]),
            { label: d.lotLabel, value: lot.lotNo, code: true },
          ]}
          step={{ index: 2, total: 2 }}
          action={{
            icon: 'more_vert',
            label: d.more,
            onClick: () => {
              setMenuOpen((open) => !open);
            },
          }}
        />
        {menuOpen ? (
          <LotMenu
            label={d.more}
            onClose={() => {
              setMenuOpen(false);
            }}
            items={[
              {
                /* 위치를 못 정하면 창고만 골라 임시 적치한다(M-01-07 LOT 모드, FR-020). */
                icon: 'move_to_inbox',
                label: messages.temporaryPutaway.lot.open,
                onSelect: () => {
                  void navigate('/temporary-putaway', { state: { pendingLot: found } });
                },
              },
              { icon: 'list', label: d.change, onSelect: onClose },
            ]}
          />
        ) : null}
      </div>

      <section className="putaway__section" aria-label={t.location.legend}>
        {check?.kind === 'checking' ? <p role="status">{d.checking}</p> : null}
        {check?.kind === 'failed' ? (
          <FailureBanner
            variant="error"
            title={failureText(check.error, d.checkFailed)}
            {...dismissCheck}
          />
        ) : null}

        {/* 그 사이 LOT 이 적치 대기가 아니게 됐다(다른 단말이 먼저 적치 등) — 목록으로 돌아가 다시 고른다. */}
        {check?.kind === 'reason' ? (
          <AlertBanner
            className="putaway__verdict"
            variant="error"
            title={reasonTextOf(check.reasonCode) ?? check.reasonCode}
            {...dismissCheck}
          >
            <span className="putaway__verdict-line">{d.notRecorded}</span>
          </AlertBanner>
        ) : null}

        {verdict !== null && kind === 'record' ? (
          <AlertBanner className="putaway__verdict" variant="success" title={verdict.locationCode}>
            <span className="putaway__verdict-line">{d.verdict.DESIGNATED}</span>
          </AlertBanner>
        ) : null}

        {/* ④ 지정되지 않은 위치 — 확인 한 번. 적치하면 그 위치의 보관 품목에 이 품목이 더해진다(FR-017a). */}
        {verdict !== null && kind === 'confirm' ? (
          <AlertBanner
            className="putaway__verdict"
            variant="warning"
            title={d.verdict.UNDESIGNATED}
            {...dismissCheck}
          >
            {where(verdict)}
            {/*
             * 기록하면 보관 품목에 더해지는가는 서버가 말한다(`designationAddable`) — 나뉜 창고의 「창고 전체」 같은 시스템
             * 자리는 미지정이어도 더하지 않는다(FR-017a · Q24, 실제 앱 확인 2026-11-18).
             */}
            {verdict.designationAddable ? (
              <span className="putaway__verdict-line">{d.addsDesignation(lot.itemCode)}</span>
            ) : null}
          </AlertBanner>
        ) : null}

        {/* ⑤⑥ 막는 판정 — [다시 스캔]만. 지정 품목 목록은 보이지 않는다. */}
        {verdict !== null && kind === 'blocked' ? (
          <AlertBanner
            className="putaway__verdict"
            variant="error"
            title={
              wrongWarehouse
                ? wrongWarehouseText(expectedType)
                : (verdictTextOf(verdict.verdictCode) ?? verdict.message)
            }
            {...dismissCheck}
          >
            {where(verdict)}
            <span className="putaway__verdict-line">{d.notRecorded}</span>
          </AlertBanner>
        ) : null}

        {saveFailed ? (
          <AlertBanner
            variant="error"
            title={t.saveFailed.title}
            onDismiss={() => {
              setSaveFailed(false);
            }}
            dismissLabel={t.result.close}
          >
            {t.saveFailed.description}
          </AlertBanner>
        ) : null}

        {/*
         * ② 지정 위치 — 공장 안 모든 창고. 위치는 창고를 고르지 않고 코드로 찾는다. 「적치 위치 후보 목록」 제목 아래
         * 창고 › 구역 › 랙 › 위치를 관리웹 BOM 처럼 들여 쓴 나무로 보인다(사용자 지시 2026-11-23). 지정 위치가 없으면 이
         * PDA 에 지정된 창고 아래 「지정 위치 없음」 — 그 창고도 없는(공장 전체) 단말이면 「지정 위치 없음」 한 줄.
         */}
        {check === null || check.kind === 'checking' || check.kind === 'failed' ? (
          <>
            <h3 className="putaway__candidates-title">{d.designatedLabel}</h3>
            {designated.length === 0 && fallbackWarehouse === null ? (
              <p className="putaway__note">{d.designatedNone}</p>
            ) : (
              <DesignatedTree
                designated={designated}
                terminalWarehouse={fallbackWarehouse}
                codeOf={(warehouseId) => warehouseOf(warehouseId)?.code}
              />
            )}
          </>
        ) : null}
      </section>

      {/*
       * 미지정 위치는 [이 위치에 적치] · [취소]. 막힌 판정은 바닥 단추 없이 ✕ 로 닫거나 다른 위치를 스캔한다 — 스캔 칸이 늘
       * 맨 위에 있어 따로 [다시 스캔]을 두지 않는다(사용자 지시 2026-12-02).
       */}
      {kind === 'confirm' && verdict !== null ? (
        <BottomActionBar
          primary={{
            label: d.confirmUndesignated,
            onClick: () => void record(verdict, true),
          }}
          secondary={{ label: d.cancelUndesignated, onClick: rescan }}
        />
      ) : (
        <BottomActionBar
          prompt={
            <p className="putaway__auto-note">
              <Icon name="barcode_scanner" size={20} />
              <span>{d.auto}</span>
            </p>
          }
        />
      )}
    </>
  );
};
