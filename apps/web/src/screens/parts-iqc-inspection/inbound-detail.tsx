import {
  AlertBanner,
  Button,
  Chip,
  Dialog,
  Icon,
  Table,
  Tabs,
  useToast,
  type Column,
} from '@crefle/web-ui';
import type { InspectionLotForward, InspectionResultSummaryForward } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState, type ReactNode } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { DispositionBox } from '../disposition-decision/disposition-box';
import { iqcInspectionKeys } from '../iqc-inspection/queries';
import { formatPackage, formatQty } from '../../patterns/package-qty';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { toApiError } from '../../patterns/request';
import {
  deleteInspectionResult,
  iqcInboundKeys,
  useInboundInspection,
  useInboundRefresh,
  type InboundInspection,
} from './inbound-queries';
import { InboundAttachDialog, InboundAttachmentTable } from './inbound-attachments';
import { InboundHistory } from './inbound-history';
import { LotNo } from './lot-match-field';
import { ResultDrawer, type ResultDrawerProps } from './result-drawer';
import { SupersededNotes } from './lot-judgment-list';
import { lotJudgmentsOf } from './lot-judgment';
import { ResultList, judgmentStatus, judgmentText } from './result-list';
import { SplitLotsDialog } from './split-lots-dialog';
import { ConfirmActions, ConfirmPermissionNote, useCanConfirm } from './confirm-bar';

const t = messages.iqcInboundLot.detail;
const tr = messages.iqcInboundLot.results;
const td = messages.iqcInboundLot.drawer;
const th = messages.iqcInboundLot.history;
const ts = messages.iqcInboundLot.split;
const ta = messages.iqcInboundLot.attachments;
/** 처분 저장 뒤 IQC 목록 · LOT 품질 상태 · 불합격 안내를 다시 읽는다(선별로 생긴 새 건이 목록에 바로 서게). */
const IQC_REFRESH_KEYS = [iqcInspectionKeys.all, iqcInboundKeys.all];

/** 품질 상태 칩 색. */
const lotStatusTone = (code: string): 'success' | 'error' | 'warning' | 'idle' =>
  code === 'NORMAL'
    ? 'success'
    : code === 'DEFECTIVE'
      ? 'error'
      : code === 'SUSPECT_HOLD'
        ? 'warning'
        : 'idle';

/** 판정 확정됐는가 — 새 흐름은 의뢰 단위 확정(`confirmedAt`). */
export const isConfirmed = (inspection: InboundInspection): boolean =>
  inspection.confirmedAt != null;

type InboundTab = 'detail' | 'history' | 'disposition';

export interface InboundDetailProps {
  inspectionRequestId: number;
  /** 품목 「이름 · 코드」 — 상세가 품목 풀이를 이미 읽어 두었다. */
  itemParts: { code: string; name: string } | null;
  /** 검사 기준 — 기준서 코드(「IQC-AD0303-00038」 · 사용자 결정 2026-11-30 시안 B). 기준이 없으면 「-」. */
  planText: string;
  /** 검사 기준 뒤 흐린 글 — AQL 조건(「AQL 1.0 · 육안 검사」)이 있을 때만. */
  planNote?: string | null;
  /** 요약 상자 머리 오른쪽 끝 [기준 조회] 단추(사용자 지시 2026-11-19 · omf-all-around#296 · 자리는 2026-11-30 시안 B). */
  planAction?: ReactNode;
  uomCode: string;
  /** 결과 드로어의 양식 — 지금 IQC 양식 그대로(드로어 모드). */
  renderForm: ResultDrawerProps['renderForm'];
  /** 머리 오른쪽 단추 자리 — [판정 확정] · [확정 취소](C4)와 [자재 관리 LOT 분리]. */
  headActions?: (inspection: InboundInspection) => ReactNode;
  /** 머리 아래 줄(권한 안내 등 · C4). */
  headNote?: (inspection: InboundInspection) => ReactNode;
  /**
   * LOT 스캔 칸으로 연 경우 — 결과 추가 창을 바로 연다. 자재 관리 LOT 을 스캔했으면 그 LOT 을 고른 채로(사용자 지시 2026-11-16 ·
   * omf-all-around#274), 입하 LOT 번호로 찾았으면(`lotId` 가 `null`) 자재 관리 LOT 이 하나일 때만 그 LOT 을 고른 채로 연다
   * (사용자 지시 2026-11-30). `key` 는 스캔마다 바뀐다(같은 LOT 을 다시 스캔해도 다시 연다). 판정 확정된 의뢰면 열지 않는다.
   */
  scanOpen?: { lotId: number | null; key: number } | null;
  /** 결과 추가 · 수정 창이 닫힌 뒤(저장 · 취소) — 화면이 LOT 스캔 칸으로 커서를 옮긴다(사용자 지시 2026-11-30). */
  onResultClosed?: () => void;
  /** 판정 확정이 끝난 뒤 — OA 가 결과 창에서 골라 둔 검사 수준을 이때 저장한다(확정해야 저장 · omf-all-around#290). */
  onConfirmed?: () => void;
}

/**
 * W-01-01 새 흐름 상세 — **입하 LOT 하나 = 검사 의뢰 하나**(005 · screens/W-01-01.md · US3). 결과를 여러 건 기록 · 수정 ·
 * 삭제하고 결과마다 자재 관리 LOT 를 매칭한다. 결과의 저장은 확정이 아니다 — 판정 확정은 검사 단위(W-01-15, C4).
 *
 * ⭐ 이전된 옛 IQC(대상 LOT)는 이 화면을 쓰지 않는다 — `InspectionDetail` 의 지금 경로 그대로(FR-051 · R18-1).
 */
export const InboundDetail = ({
  inspectionRequestId,
  itemParts,
  planText,
  planNote = null,
  planAction,
  uomCode,
  renderForm,
  headActions,
  headNote,
  scanOpen = null,
  onResultClosed,
  onConfirmed,
}: InboundDetailProps) => {
  const { client } = useApiClient();
  const toast = useToast();
  const refresh = useInboundRefresh();
  const query = useInboundInspection(inspectionRequestId);
  const [drawer, setDrawer] = useState<{
    editing: InspectionResultSummaryForward | null;
    preselectedLotIds?: readonly number[];
  } | null>(null);
  const loaded = query.data;
  const [openedScan, setOpenedScan] = useState<number | null>(null);
  /* 스캔으로 열려는데 이미 결과가 있어 추가 검사를 물어 둔 상태 — 고르면 결과 입력 창을 열고, 아니면 스캔 칸으로 돌아간다. */
  const [scanAsk, setScanAsk] = useState<{
    preselectedLotIds: readonly number[];
    count: number;
    latest: InspectionResultSummaryForward;
  } | null>(null);
  useEffect(() => {
    if (scanOpen === null || loaded === undefined || openedScan === scanOpen.key) return;
    setOpenedScan(scanOpen.key);
    if (isConfirmed(loaded) || drawer !== null) return;
    const lotIds = (loaded.lots ?? []).map((lot) => lot.lotId);
    const { lotId } = scanOpen;
    if (lotId !== null && !lotIds.includes(lotId)) return;
    setPicked({ requestId: inspectionRequestId, tab: 'detail' });
    const preselectedLotIds = lotId !== null ? [lotId] : lotIds.length === 1 ? lotIds : [];
    /*
     * 다시 스캔한 LOT 에 이미 검사 결과가 있으면 창을 바로 열지 않고 먼저 묻는다(사용자 지시 2026-11-30). 자재 관리 LOT 을
     * 스캔했으면 그 LOT 에 매칭된 결과만, 입하 LOT 번호로 찾았으면 이 의뢰의 결과 전부를 센다.
     */
    const prior = (loaded.results ?? []).filter(
      (result) => lotId === null || result.matchedLotIds.includes(lotId),
    );
    const latest = prior.reduce<InspectionResultSummaryForward | null>(
      (last, result) => (last === null || result.seqNo > last.seqNo ? result : last),
      null,
    );
    if (latest === null) setDrawer({ editing: null, preselectedLotIds });
    else setScanAsk({ preselectedLotIds, count: prior.length, latest });
  }, [scanOpen, loaded, openedScan, drawer, inspectionRequestId]);
  const [deleting, setDeleting] = useState<InspectionResultSummaryForward | null>(null);
  const [busy, setBusy] = useState(false);
  const [writeError, setWriteError] = useState<'conflict' | 'locked' | 'failed' | null>(null);
  /*
   * 상세 정보 · 작업 이력(사용자 지시 2026-11-16 · omf-all-around#274) · 부적합 처분(#354) 탭 — 고른 탭은 의뢰마다 처음부터.
   */
  const [picked, setPicked] = useState<{ requestId: number; tab: InboundTab } | null>(null);
  const [splitOpen, setSplitOpen] = useState(false);
  /* 파일 첨부 창 — 결과 입력 창에서 열면 그 창에서 매칭해 둔 LOT 을 골라 둔다(사용자 지시 2026-11-30). */
  const [attachOpen, setAttachOpen] = useState<{ lotIds?: readonly number[] } | null>(null);
  /* 결과 입력 창의 [판정 확정] — 결과를 저장하고 새로 읽은 뒤 판정 확정 확인 창을 연다(신호를 올린다). */
  const canConfirm = useCanConfirm();
  const [confirmAsk, setConfirmAsk] = useState(0);
  const splitLockId = useId();

  if (query.isPending) return <p className="field-note">{t.loading}</p>;
  if (query.isError || query.data === undefined) {
    return (
      <AlertBanner variant="error">
        <span className="parts-iqc-no-plan">
          <span>{t.loadFailed}</span>
          <Button variant="outlined" size="sm" onClick={() => void query.refetch()}>
            {t.retry}
          </Button>
        </span>
      </AlertBanner>
    );
  }

  const inspection = query.data;
  const confirmed = isConfirmed(inspection);
  /* 불합격 확정이 세운 부적합 — 「부적합 처분」 탭으로 따로 두고, 그런 건을 열면 이 탭부터 보인다(omf-all-around#354). */
  const nonconformanceId =
    inspection.overallJudgmentCode === 'REJECTED' ? (inspection.nonconformanceId ?? null) : null;
  const pickedTab = picked?.requestId === inspectionRequestId ? picked.tab : null;
  const tab: InboundTab =
    pickedTab === 'disposition' && nonconformanceId === null
      ? 'detail'
      : (pickedTab ?? (nonconformanceId === null ? 'detail' : 'disposition'));
  const lots = inspection.lots ?? [];
  const results = inspection.results ?? [];
  const inboundLotNo = inspection.inboundLotNo ?? inspection.inspectionRequestNo;
  const qty = (value: number): string => `${formatQty(value)} ${uomCode}`;
  /* 다음 순번은 서버가 주면 그것(지운 순번은 다시 쓰지 않는다), 없으면 지금 결과의 가장 큰 순번 + 1. */
  const nextSeq =
    inspection.nextResultSeqNo ??
    results.reduce((max, result) => Math.max(max, result.seqNo), 0) + 1;
  const statusKey = confirmed
    ? 'CONFIRMED'
    : inspection.statusCode === 'IN_PROGRESS'
      ? 'IN_PROGRESS'
      : 'REQUESTED';

  const remove = async (result: InspectionResultSummaryForward): Promise<void> => {
    setBusy(true);
    setWriteError(null);
    try {
      await deleteInspectionResult(client, result.inspectionResultId, result.versionNo);
      setDeleting(null);
      toast.show({ variant: 'success', description: tr.deleted(result.seqNo) });
    } catch (cause) {
      const error = toApiError(cause);

      setDeleting(null);
      setWriteError(
        error.kind === 'conflict' ? 'conflict' : error.kind === 'stateLocked' ? 'locked' : 'failed',
      );
    } finally {
      setBusy(false);
      await refresh();
    }
  };

  const lotJudgments = lotJudgmentsOf(inspection);
  const lotJudgmentOf = (lotId: number) =>
    lotJudgments.find((each) => each.lotId === lotId && each.resultSeqNo !== null) ?? null;

  const lotColumns: Column<InspectionLotForward>[] = [
    /* 시안(사용자 지시 2026-11-16 · #274) — 품질 상태는 글자만(자물쇠 없음). 패키징은 있을 때만. */
    {
      key: 'lotNo',
      header: t.columns.lotNo,
      render: (row) => <LotNo lotNo={row.lotNo} />,
    },
    {
      key: 'qty',
      align: 'end',
      header: t.columns.qty,
      render: (row) => {
        const pack = formatPackage(row.package);
        return (
          <span>
            {qty(row.lotQty)}
            {pack === null ? null : <span className="parts-iqc-muted">{` / ${pack}`}</span>}
          </span>
        );
      },
    },
    {
      key: 'status',
      align: 'center',
      header: t.columns.status,
      render: (row) => (
        /* 품질 상태도 라벨(칩)로 — 자물쇠 아이콘은 없이(사용자 지시 2026-11-16 · #274). */
        <span className="iqc-inbound-chips">
          <Chip size="sm" status={lotStatusTone(row.statusCode)}>
            {(t.lotStatus as Record<string, string | undefined>)[row.statusCode] ?? row.statusCode}
          </Chip>
          {row.goodsReceived ? <Chip size="sm">{t.goodsReceived}</Chip> : null}
        </span>
      ),
    },
    /* 판정 · 적용 검사 — LOT 마다 적용된(최신) 검사 회차와 그 판정(사용자 시안 2026-11-16 · #274). 확정 전에도 「판정」(#296). */
    {
      key: 'judgment',
      align: 'center',
      header: t.columns.judgment,
      render: (row) => {
        const judgment = lotJudgmentOf(row.lotId);

        return judgment === null ? (
          <Chip size="sm">{t.noJudgment}</Chip>
        ) : (
          <Chip size="sm" status={judgmentStatus(judgment.judgmentCode)}>
            {judgmentText(judgment.judgmentCode)}
          </Chip>
        );
      },
    },
    {
      key: 'applied',
      align: 'center',
      header: t.columns.applied,
      render: (row) => {
        const judgment = lotJudgmentOf(row.lotId);

        return judgment?.resultSeqNo == null ? t.appliedNone : t.appliedSeq(judgment.resultSeqNo);
      },
    },
  ];

  const banner = (() => {
    /* 확정 전 예상 종합 판정 안내는 보이지 않는다(사용자 지시 2026-11-16 · #274). */
    if (!confirmed) return null;
    const code = inspection.overallJudgmentCode ?? null;

    if (code === 'REJECTED') {
      return (
        /*
         * 불합격 확정 안내(사용자 시안 2026-11-16 · #274) — 굵은 제목 · 한 문장, 부적합 처분 화면으로 가는 링크는 단추 모양으로
         * 오른쪽에(번호 글자 링크는 이동인 줄 알기 어려웠다).
         */
        <AlertBanner variant="error" className="iqc-inbound-nc-banner">
          <span className="iqc-inbound-banner-row">
            <span>
              <strong>{t.banner.rejectedTitle}</strong>
              {' · ' /* ui-check-ignore: C-13 사용자 지시 표기(굵은 제목 · 문장 · #274) */}
              {t.banner.rejected(lots.length, inspection.nonconformanceNo ?? null)}
            </span>
          </span>
        </AlertBanner>
      );
    }

    return (
      /* 합격 · 보류 확정 안내도 불합격과 같은 모양 — 굵은 제목 · 한 문장(사용자 지시 2026-11-16 · #274). */
      <AlertBanner
        variant={code === 'HELD' ? 'warning' : 'success'}
        className="iqc-inbound-nc-banner"
      >
        <span>
          <strong>{code === 'HELD' ? t.banner.heldTitle : t.banner.acceptedTitle}</strong>
          {' · ' /* ui-check-ignore: C-13 사용자 지시 표기(굵은 제목 · 문장 · #274) */}
          {code === 'HELD' ? t.banner.held : t.banner.accepted(lots.length)}
        </span>
      </AlertBanner>
    );
  })();

  const splitLock = confirmed ? ts.lockedConfirmed : lots.length < 2 ? ts.lockedSingle : null;
  const allocations = inspection.poAllocations ?? [];
  const unallocated = inspection.unallocatedQty ?? 0;

  return (
    <div className="parts-iqc-detail-body iqc-inbound-detail">
      <Tabs
        className="parts-iqc-detail-tabs"
        size="md"
        aria-label={inboundLotNo}
        value={tab}
        onChange={(next) =>
          setPicked({
            requestId: inspectionRequestId,
            tab: next === 'history' || next === 'disposition' ? next : 'detail',
          })
        }
        items={[
          {
            value: 'detail',
            label: th.detailTab,
            content:
              tab === 'detail' ? (
                <div className="parts-iqc-detail-body iqc-inbound-detail">
                  {/*
                   * 머리 — 이름표 | 값 격자 표(입고 관리 · 입하/입고 작업 기록 상세와 같은 모양, 사용자 지시 2026-12-06. 종전
                   * 2026-11-30 시안 B 의 회색 요약 상자). 세 짝 폭: 입하 LOT · 상태 · 종합 판정 / 품목코드 · 품목명 / 공급사 · 검사
                   * 수량 · 검사 의뢰 / 입하 일시 · 의뢰 일시(· 분리 원천) / 검사 기준 한 줄. 두 짝 폭에서도 빈칸 없이 채워지게 놓았다.
                   * 입하 LOT 번호는 강조하지 않는다 — 굵게는 품목코드만(사용자 지시 2026-11-30).
                   */}
                  <div className="bom-parent-box inbound-head iqc-inbound-head">
                    <dl className="bom-parent-grid" aria-label={t.summaryLabel}>
                      <div>
                        <dt>{t.facts.inboundLot}</dt>
                        <dd>{inboundLotNo}</dd>
                      </div>
                      <div>
                        <dt>{t.facts.status}</dt>
                        <dd>
                          <Chip
                            size="sm"
                            status={
                              confirmed ? 'success' : statusKey === 'IN_PROGRESS' ? 'info' : 'idle'
                            }
                          >
                            {t.status[statusKey]}
                          </Chip>
                        </dd>
                      </div>
                      <div>
                        {/* 종합 판정 — 확정된 것만 라벨, 확정 전은 「-」(사용자 지시 2026-11-16 · #274). */}
                        <dt>{t.facts.judgment}</dt>
                        <dd>
                          {confirmed ? (
                            <Chip
                              size="sm"
                              status={judgmentStatus(inspection.overallJudgmentCode ?? null)}
                            >
                              {judgmentText(inspection.overallJudgmentCode ?? null)}
                            </Chip>
                          ) : (
                            '-'
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt>{t.facts.itemCode}</dt>
                        <dd className="bom-tree-code">{itemParts?.code ?? '-'}</dd>
                      </div>
                      <div data-wide className="inbound-head-full">
                        <dt>{t.facts.itemName}</dt>
                        <dd>{itemParts?.name ?? '-'}</dd>
                      </div>
                      <div>
                        <dt>{t.facts.supplier}</dt>
                        <dd>{inspection.supplierName ?? '-'}</dd>
                      </div>
                      <div>
                        <dt>{t.facts.inspectedQty}</dt>
                        <dd>{qty(inspection.targetQty)}</dd>
                      </div>
                      <div>
                        <dt>{t.facts.request}</dt>
                        <dd>{inspection.inspectionRequestNo}</dd>
                      </div>
                      <div>
                        {/* 입하 일시만 — 입하 경로(WEB · PDA)는 보이지 않는다(사용자 지시 2026-11-19 · omf-all-around#296). */}
                        <dt>{t.facts.received}</dt>
                        <dd>{formatPlantDateTime(inspection.receivedAt ?? null) ?? '-'}</dd>
                      </div>
                      {/* 분리 원천이 없으면 의뢰 일시가 줄 끝까지 — 세 짝 · 두 짝 모두 빈칸이 남지 않는다. */}
                      {inspection.splitFromInboundLotNo == null ? (
                        <div data-wide className="inbound-head-full">
                          <dt>{t.facts.requestedAt}</dt>
                          <dd>{formatPlantDateTime(inspection.requestedAt) ?? '-'}</dd>
                        </div>
                      ) : (
                        <>
                          <div>
                            <dt>{t.facts.requestedAt}</dt>
                            <dd>{formatPlantDateTime(inspection.requestedAt) ?? '-'}</dd>
                          </div>
                          <div>
                            <dt>{t.facts.splitFrom}</dt>
                            <dd>{inspection.splitFromInboundLotNo}</dd>
                          </div>
                        </>
                      )}
                      {/* 검사 기준 — 기준서 코드 뒤 AQL 조건은 흐린 글, [기준 조회]는 같은 줄 오른쪽 끝(사용자 결정 2026-11-30 시안 B). */}
                      <div className="inbound-head-row">
                        <dt>{t.facts.plan}</dt>
                        <dd className="iqc-inbound-head-plan">
                          <span>{planText}</span>
                          {planNote == null || planNote === '' ? null : (
                            <span className="parts-iqc-muted">{planNote}</span>
                          )}
                          {planAction}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  {banner}
                  {writeError === null ? null : (
                    <AlertBanner variant="error">
                      <span className="parts-iqc-no-plan">
                        <span>
                          {writeError === 'conflict'
                            ? tr.conflict
                            : writeError === 'locked'
                              ? tr.lockedWrite
                              : tr.deleteFailed}
                        </span>
                        <Button
                          variant="outlined"
                          size="sm"
                          onClick={() => {
                            setWriteError(null);
                            void refresh();
                          }}
                        >
                          {tr.reload}
                        </Button>
                      </span>
                    </AlertBanner>
                  )}

                  {/*
                   * 구획 — 테두리 상자 없이 제목 줄(제목 · 건수 · 오른쪽 값이나 단추)과 표만(입하/입고 작업 기록 상세와 같다,
                   * 사용자 지시 2026-12-06). 종전에는 구획마다 테두리 상자(`.parts-iqc-card`)였다.
                   */}
                  <section className="iqc-inbound-section" aria-label={t.lotsHeading(lots.length)}>
                    <div className="iqc-inbound-section-head">
                      <h3>{t.lotsTitle}</h3>
                      <span className="iqc-inbound-section-count">{t.lotsCount(lots.length)}</span>
                      <span className="iqc-inbound-section-end parts-iqc-muted">
                        {t.lotsTotal(qty(inspection.targetQty))}
                      </span>
                    </div>
                    <div className="wide-table iqc-inbound-table">
                      <Table
                        density="compact"
                        columns={lotColumns}
                        rows={lots}
                        getRowId={(row) => String(row.lotId)}
                        aria-label={t.lotsHeading(lots.length)}
                      />
                    </div>
                    {/* 재검으로 판정이 바뀐 LOT 은 표 아래 한 줄씩(「LOT 0001: 1회차 불합격 → 2회차 합격(사유)」). */}
                    <SupersededNotes judgments={lotJudgments} results={results} />
                    <p className="field-note iqc-inbound-po">
                      {/* 「발주 정보」는 회색 라벨(사용자 지시 2026-11-16 · #274). */}
                      <Chip size="sm" className="iqc-inbound-po-label">
                        {t.poHeading}
                      </Chip>
                      {allocations.length === 0 && unallocated === 0
                        ? t.poEmpty
                        : t.poJoin([
                            ...allocations.map((row) =>
                              t.poLine(row.purchaseOrderNo, row.lineNo, qty(row.qty)),
                            ),
                            ...(unallocated > 0 ? [t.poNone(formatQty(unallocated))] : []),
                          ])}
                    </p>
                  </section>

                  <section className="iqc-inbound-section" aria-label={tr.heading(results.length)}>
                    <div className="iqc-inbound-section-head">
                      <h3>{tr.title}</h3>
                      <span className="iqc-inbound-section-count">{tr.count(results.length)}</span>
                      {/* 확정 뒤에는 단추만 감춘다 — 확정은 위 배너가 알린다(omf-all-around#286). */}
                      {confirmed ? null : (
                        <span className="iqc-inbound-section-end">
                          <Button
                            size="md"
                            leadingIcon={<Icon name="add" size={18} aria-hidden />}
                            onClick={() => setDrawer({ editing: null })}
                          >
                            {tr.add}
                          </Button>
                        </span>
                      )}
                    </div>
                    <ResultList
                      results={results}
                      lots={lots}
                      uomCode={uomCode}
                      locked={confirmed}
                      confirmedAt={inspection.confirmedAt ?? null}
                      busy={busy}
                      onEdit={(result) => setDrawer({ editing: result })}
                      onDelete={(result) => {
                        setWriteError(null);
                        setDeleting(result);
                      }}
                    />
                  </section>

                  {/* 첨부 파일 — 검사 결과 상자 안에 있던 것을 같은 높이의 구획으로 뗐다(사용자 지시 2026-12-06). */}
                  <section className="iqc-inbound-section">
                    <InboundAttachmentTable
                      inspectionRequestId={inspectionRequestId}
                      lots={lots}
                      uomCode={uomCode}
                      canLink={!confirmed}
                      action={
                        /* 파일 첨부 — 첨부 파일 표 위 오른쪽. 대기 · 진행 중에만, 판정 확정(완료) 뒤에는 감춘다(사용자 지시 2026-11-19 · omf-all-around#296). */
                        confirmed ? null : (
                          <Button
                            size="md"
                            disabled={
                              lots.length === 0 // ui-check-ignore: C-4 붙일 LOT 이 없으면 바로 위 「자재 관리 LOT (0건)」이 사유다
                            }
                            leadingIcon={<Icon name="attach_file" size={18} aria-hidden />}
                            onClick={() => setAttachOpen({})}
                          >
                            {ta.open}
                          </Button>
                        )
                      }
                    />
                  </section>

                  {/* 분리 · 판정 확정 단추는 상세 내용 맨 아래(사용자 지시 2026-11-16 · #274). */}
                  <div className="parts-iqc-detail-head iqc-inbound-foot">
                    {/*
                     * 단추는 한 묶음 — 좁거나 글이 길면(베트남어 · 1024) 묶음째 다음 줄로 내려간다. 단추 이름은 한 줄(L14-2).
                     * 전에는 단추마다 낱말 사이에서 세 줄로 꺾이고 머리가 칸 밖으로 밀렸다.
                     */}
                    <div className="iqc-inbound-head-actions">
                      {/* 분리는 확정 전 · 자재 관리 LOT 2개 이상(US7-1 · screens/W-01-01.md 「자재 관리 LOT 분리 창」). */}
                      {/* 잠긴 까닭은 단추에 마우스를 올리면 보인다 — 잠긴 단추는 마우스 이벤트를 받지 않아 감싼 칸에 단다(#274). */}
                      <span title={splitLock ?? undefined}>
                        <Button
                          variant="outlined"
                          size="md"
                          disabled={splitLock !== null}
                          aria-describedby={splitLock === null ? undefined : splitLockId}
                          onClick={() => setSplitOpen(true)}
                        >
                          {ts.open}
                        </Button>
                      </span>
                      {/* 판정 확정 · 확정 취소 — W-01-15 가 있을 때만(US4-7, C4). */}
                      <ConfirmActions
                        inspection={inspection}
                        confirmed={confirmed}
                        onConfirmed={onConfirmed}
                        askSignal={confirmAsk}
                        onAskSettled={() => onResultClosed?.()}
                      />
                      {headActions?.(inspection)}
                    </div>
                  </div>
                  <ConfirmPermissionNote />
                  {splitLock === null ? null : (
                    <span id={splitLockId} className="visually-hidden">
                      {splitLock}
                    </span>
                  )}
                  {headNote?.(inspection)}

                  {drawer === null ? null : (
                    <ResultDrawer
                      inspection={inspection}
                      uomCode={uomCode}
                      editing={drawer.editing}
                      seqNo={drawer.editing?.seqNo ?? nextSeq}
                      {...(drawer.preselectedLotIds === undefined
                        ? {}
                        : { preselectedLotIds: drawer.preselectedLotIds })}
                      renderForm={renderForm}
                      /* 창 안에서 파일을 붙인다 — 표와 [파일 첨부]는 상세의 것과 같은 부품이다(사용자 지시 2026-11-30). */
                      attachments={(matchedLotIds) => (
                        <InboundAttachmentTable
                          inspectionRequestId={inspectionRequestId}
                          lots={lots}
                          uomCode={uomCode}
                          canLink={!confirmed}
                          action={
                            <Button
                              variant="outlined"
                              size="sm"
                              disabled={
                                lots.length === 0 // ui-check-ignore: C-4 붙일 LOT 이 없으면 왼쪽 「자재 관리 LOT 매칭」이 비어 있어 사유가 보인다
                              }
                              leadingIcon={<Icon name="attach_file" size={16} aria-hidden />}
                              onClick={() => setAttachOpen({ lotIds: matchedLotIds })}
                            >
                              {ta.open}
                            </Button>
                          }
                        />
                      )}
                      /* [판정 확정] — 저장이 끝나면 창을 닫고, 새로 읽은 의뢰로 판정 확정 확인을 연다. 권한이 없으면 단추가 없다. */
                      {...(canConfirm
                        ? {
                            onSavedAndConfirm: () => {
                              setDrawer(null);
                              void (async () => {
                                await refresh();
                                await query.refetch();
                                setConfirmAsk((n) => n + 1);
                              })();
                            },
                          }
                        : {})}
                      onClose={() => {
                        setDrawer(null);
                        onResultClosed?.();
                      }}
                      onSaved={() => {
                        const editing = drawer.editing;

                        setDrawer(null);
                        onResultClosed?.();
                        void (async () => {
                          await refresh();
                          await query.refetch();
                          /* 추가 알림은 한 문장만 — 종합 판정 미리 보기는 싣지 않는다(omf-all-around#356). */
                          toast.show({
                            variant: 'success',
                            description: editing === null ? td.added : td.updated(editing.seqNo),
                          });
                        })();
                      }}
                    />
                  )}

                  {scanAsk === null ? null : (
                    <Dialog
                      className="dialog-icon-check"
                      open
                      size="sm"
                      showCloseButton={false}
                      closeOnBackdropClick={false}
                      title={tr.rescan.title}
                      onClose={() => {
                        setScanAsk(null);
                        onResultClosed?.();
                      }}
                      footer={
                        <>
                          <Button
                            variant="outlined"
                            onClick={() => {
                              setScanAsk(null);
                              onResultClosed?.();
                            }}
                          >
                            {tr.rescan.cancel}
                          </Button>
                          <Button
                            onClick={() => {
                              setDrawer({
                                editing: null,
                                preselectedLotIds: scanAsk.preselectedLotIds,
                              });
                              setScanAsk(null);
                            }}
                          >
                            {tr.rescan.confirm}
                          </Button>
                        </>
                      }
                    >
                      <p className="dialog-text">
                        {tr.rescan.body(
                          scanAsk.count,
                          `${tr.seq(scanAsk.latest.seqNo)} ${judgmentText(scanAsk.latest.overallJudgmentCode)}`,
                        )}
                      </p>
                      <p className="dialog-text">{tr.rescan.ask}</p>
                    </Dialog>
                  )}

                  {deleting === null ? null : (
                    <Dialog
                      className="dialog-icon-delete"
                      open
                      size="sm"
                      showCloseButton={false}
                      closeOnBackdropClick={false}
                      title={tr.deleteTitle(deleting.seqNo)}
                      onClose={() => setDeleting(null)}
                      footer={
                        <>
                          <Button
                            variant="outlined"
                            disabled={busy}
                            onClick={() => setDeleting(null)}
                          >
                            {tr.deleteCancel}
                          </Button>
                          <Button loading={busy} onClick={() => void remove(deleting)}>
                            {tr.deleteConfirm}
                          </Button>
                        </>
                      }
                    >
                      <p className="dialog-text">{tr.deleteBody}</p>
                    </Dialog>
                  )}

                  {attachOpen !== null && (
                    <InboundAttachDialog
                      inspectionRequestId={inspectionRequestId}
                      lots={lots}
                      uomCode={uomCode}
                      scannedLotId={scanOpen?.lotId ?? null}
                      {...(attachOpen.lotIds === undefined
                        ? {}
                        : { preselectedLotIds: attachOpen.lotIds })}
                      onClose={() => setAttachOpen(null)}
                    />
                  )}

                  {splitOpen && (
                    <SplitLotsDialog
                      inspection={inspection}
                      uomCode={uomCode}
                      onClose={() => setSplitOpen(false)}
                      onSplit={(result) => {
                        setSplitOpen(false);
                        toast.show({
                          variant: 'success',
                          description: ts.done(
                            result.inboundLot.inboundLotNo,
                            result.movedLotIds.length,
                          ),
                        });
                      }}
                    />
                  )}
                </div>
              ) : null,
          },
          {
            value: 'history',
            label: th.open,
            content:
              tab === 'history' ? (
                <InboundHistory
                  inspectionRequestId={inspectionRequestId}
                  inboundLotNo={inboundLotNo}
                />
              ) : null,
          },
          ...(nonconformanceId === null
            ? []
            : [
                {
                  value: 'disposition',
                  label: messages.dispositionDecision.box.title,
                  content:
                    tab === 'disposition' ? (
                      <div className="disposition-tab">
                        <DispositionBox
                          nonconformanceId={nonconformanceId}
                          refreshKeys={IQC_REFRESH_KEYS}
                        />
                      </div>
                    ) : null,
                },
              ]),
        ]}
      />
    </div>
  );
};
