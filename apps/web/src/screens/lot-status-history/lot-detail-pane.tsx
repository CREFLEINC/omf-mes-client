import { AlertBanner, Button, Chip, Dialog, SkeletonText, Tabs } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';
import { useNavigate } from 'react-router';

import { lookupDisplayLabelWithInactive, type LookupSource } from '../../patterns/lookup-display';
import type { FilterOption } from './lot-filter-bar';
import { LotHoldDocuments } from './lot-hold-documents';
import { LotTimeline } from './lot-timeline';
import { useFourMChangeTypeLabel } from '../four-m-inputs/panel';
import { MaterialLotUsage, ProductionLotInputs } from './lot-genealogy';
import { lotStatusTone, useLotTypeOptions } from './options';
import { useLotDetail, useWorkOrderNo } from './queries';
import type { ProductLotSplitView } from './types';
import { useItemNameSources } from './reference-options';
import { useUomCodeOf, withUom } from './uoms';
import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { InfoTip } from '../../patterns/info-tip';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { splitCodeName } from '../../patterns/split-code-name';
import { useSession } from '../../patterns/session';
import { toWebAccess } from '../../patterns/web-access';
import { directionOfLotType, lotTraceHref, tracePathOf } from '../../patterns/trace-tree/href';
import { WipAdjustDialog } from './wip-adjust-dialog';
import { WipHistory } from './wip-history';
import { WipQuantityBox } from './wip-quantity-box';
import { LotStatusChangeLine } from '../lot-status-transition/status-change-line';

const t = messages.lotStatusHistory;
/** W/O 진행현황 조회(W-02-08) — 주소의 `q`·`workOrderId` 로 그 W/O 를 고른 채 연다. */
const WORK_ORDER_PROGRESS_PATH = '/production/work-order-progress';
const genealogyText = messages.lotGenealogy;
type HistoryTab = 'usage' | 'timeline' | 'holds' | 'wipQty';
/** 반제품 조정 권한(피처 018 FR-020) — 기본은 시스템 관리자만. */
export const WIP_ADJUST_PERMISSION = 'W-03-01-WIP-ADJ';
/** 상태 변경 권한을 가리는 경로 — 화면은 LOT 현황에 합쳤지만 권한 코드(W-03-02)는 이 경로에 묶여 있다. */
const LOT_STATUS_CHANGE_PATH = '/quality/lot-status-transition';
const EMPTY = '—';

const formatDateTime = (value: string | null): string => {
  if (value === null) return EMPTY;
  return formatPlantDateTime(value) ?? value;
};

const labelOf = (options: readonly FilterOption[], value: string): string =>
  options.find((option) => option.value === value)?.label ?? t.values.unlisted(value);

interface LotDetailPaneProps {
  lotId: number;
  lotTypeOptions: readonly FilterOption[];
  statusOptions: readonly FilterOption[];
  /**
   * 투입 이력에서 연 생산 LOT 상세 팝업 안 — 제목은 팝업이 달고, 그 안에서 또 팝업을 열지 않는다
   * (사용자 2026-11-02). [생산 이력 조회]는 그대로 둔다.
   */
  inDialog?: boolean;
  /** 팝업으로 연 생산 LOT 의 작업지시 — [작업지시 이력 조회]가 그 W/O 진행현황을 연다(사용자 2026-11-02). */
  workOrder?: { workOrderId: number; workOrderNo: string };
}

/**
 * LOT 상세 — 목록 옆(상하 배치면 아래) 칸에 선다(검사 조회·판정과 같은 짜임 · 사용자 2026-10-30).
 * 종전에는 창(Dialog)으로 떴다. 목록에서 다른 LOT 을 고르면 이 칸이 그 LOT 으로 바뀐다.
 */
export const LotDetailPane = ({
  lotId,
  lotTypeOptions,
  statusOptions,
  inDialog = false,
  workOrder,
}: LotDetailPaneProps) => {
  const detail = useLotDetail(lotId);
  const navigate = useNavigate();
  const { session } = useSession();
  /* [추적 보기] — 자재 LOT 은 자재 기준 생산 추적, 생산 LOT 은 제품 기준 역추적. 그 화면 권한이 없으면 숨긴다(피처 015 FR-017). */
  const traceHref =
    detail.data !== undefined &&
    toWebAccess(session?.permissions).allows(
      tracePathOf(directionOfLotType(detail.data.lotTypeCode)),
    )
      ? lotTraceHref({ lotId, lotTypeCode: detail.data.lotTypeCode })
      : null;
  const fourMTypeLabel = useFourMChangeTypeLabel();
  /* 피처 016 — 공정 반제품이면 생산 공정 줄에 그 W/O 번호를 붙인다. */
  const wip = detail.data?.wip ?? null;
  /* 018 부터 LOT 상세가 만든 W/O 번호를 싣는다 — 없을 때(옛 서버)만 W/O 를 따로 묻는다. */
  const wipOperationWorkOrderNo = wip?.operation?.workOrderNo ?? null;
  const wipWorkOrderNo = useWorkOrderNo(
    wipOperationWorkOrderNo === null ? (wip?.operation?.workOrderId ?? null) : null,
  );
  /*
   * 피처 018 FR-020 — [조정]은 `W-03-01-WIP-ADJ` 가 있을 때만. 권한 목록을 아직 모르면 세운다 — 막는 것은 서버다(403 ·
   * 최종 마감 권한과 같은 관용구). 팝업 안 상세에서는 조정 창을 겹쳐 열지 않는다.
   */
  const canAdjustWip =
    !inDialog &&
    (session?.permissions === undefined || session.permissions.includes(WIP_ADJUST_PERMISSION));
  const [adjustingWip, setAdjustingWip] = useState(false);
  /*
   * 「상태 변경」 줄 — 종전 「LOT 상태 변경」 탭의 화면 권한(W-03-02)을 그대로 본다(권한 목록을 모르면 세우고 막는 것은
   * 서버다). 다른 화면에서 띄운 창 안 상세는 읽기 전용이라 두지 않는다.
   */
  const canChangeStatus =
    !inDialog && toWebAccess(session?.permissions).allows(LOT_STATUS_CHANGE_PATH);
  const uomCodeOf = useUomCodeOf();
  /* 팝업(생산 LOT)에는 투입 이력 탭을 두지 않는다 — 생산 LOT 은 다시 투입되는 일이 드물다(사용자 2026-11-02). */
  const [chosenTab, setHistoryTab] = useState<HistoryTab>('usage');
  /* 팝업에서는 자재 LOT 만 투입 이력 탭을 둔다 — 생산 LOT 은 다시 투입되는 일이 드물다(사용자 2026-11-02). */
  const showUsage = !inDialog || detail.data?.lotTypeCode === 'MATERIAL';
  const historyTab: HistoryTab =
    !showUsage && chosenTab === 'usage'
      ? 'timeline'
      : chosenTab === 'wipQty' && wip === null
        ? showUsage
          ? 'usage'
          : 'timeline'
        : chosenTab;
  /* 투입 이력에서 고른 생산 LOT — 그 LOT 의 상세 이력을 팝업으로 연다(사용자 2026-11-02). */
  /* 008 — 분할 LOT 의 원래 LOT 을 같은 팝업으로 연다(「원래 LOT 상세 보기」). */
  const [parentOpen, setParentOpen] = useState(false);
  /* 피처 013 — 생산 LOT 분리. 자식이면 분할 칸이 출고 대신 분리 위치 · 작업자 · PDA 확인을 보인다. */
  const productSplit = detail.data?.productSplit ?? null;
  const childSplit = productSplit?.role === 'CHILD' ? productSplit : null;
  const [openedLot, setOpenedLot] = useState<{
    lotId: number;
    lotNo: string;
    workOrderId: number;
    workOrderNo: string;
  } | null>(null);
  /* 팝업의 작업지시 — 투입 이력이 넘긴 W/O, 없으면 생산 LOT 의 원천 W/O(번호는 몰라 고르기만 한다). */
  const dialogWorkOrder =
    workOrder ??
    (inDialog && detail.data?.sourceTypeCode === 'WORK_ORDER'
      ? { workOrderId: detail.data.sourceId, workOrderNo: '' }
      : undefined);
  const workOrderHref =
    dialogWorkOrder !== undefined &&
    toWebAccess(session?.permissions).allows(WORK_ORDER_PROGRESS_PATH)
      ? `${WORK_ORDER_PROGRESS_PATH}?${new URLSearchParams({
          ...(dialogWorkOrder.workOrderNo === '' ? {} : { q: dialogWorkOrder.workOrderNo }),
          workOrderId: String(dialogWorkOrder.workOrderId),
        }).toString()}`
      : null;
  const itemId = detail.data?.itemId;
  const itemNames = useItemNameSources(itemId === undefined ? [] : [itemId]);
  const itemSource: LookupSource = (itemId === undefined ? undefined : itemNames.get(itemId)) ?? {
    entries: [],
    isError: false,
    isLoading: true,
  };
  /* 품목 표시명 「코드 · 이름」을 품목코드 · 품목명 두 칸으로 나눈다(품목 표기 분리). */
  const itemParts = splitCodeName(lookupDisplayLabelWithInactive(itemSource, itemId), EMPTY);
  const retry = (
    <Button
      variant="outlined"
      size="sm"
      aria-label={t.detail.retryLabel(t.detail.title)}
      onClick={() => void detail.refetch()}
    >
      {t.detail.retry}
    </Button>
  );

  const actions = (
    <>
      {/* 추적 화면으로 간다. 자재 LOT은 자재 기준 생산 추적, 생산 LOT은 제품 기준 역추적에서 그 LOT 을 골라 연다. */}
      {traceHref !== null && (
        <Button variant="outlined" size="md" onClick={() => void navigate(traceHref)}>
          {t.detail.trace}
        </Button>
      )}
      {workOrderHref !== null && (
        <Button variant="outlined" size="md" onClick={() => void navigate(workOrderHref)}>
          {genealogyText.usage.workOrderHistory}
        </Button>
      )}
    </>
  );

  return (
    <>
      {/* 팝업에서는 제목 「LOT 상세 이력」과 이동 단추를 한 줄에 둔다(사용자 2026-11-02). */}
      <div className="lot-status-pane-head lot-status-detail-head">
        {inDialog ? (
          <h2 className="pane-title lot-dialog-title">{genealogyText.usage.dialogTitle}</h2>
        ) : (
          <h2 className="pane-title" id="lot-status-detail-title">
            {t.detail.title}
          </h2>
        )}
        {actions}
      </div>
      {detail.isPending && (
        <div role="status" aria-label={t.detail.loading}>
          <SkeletonText lines={3} />
        </div>
      )}
      {detail.isError && (
        <AlertBanner
          className="lot-detail-failure-banner"
          variant="error"
          title={t.detail.failed}
          action={retry}
        />
      )}
      {/*
       * 기본 정보 — 긴 값(LOT 번호·품목)은 첫 줄에 넓게, 짧은 값은 둘째 줄에 좁게 둔다
       * (사용자 지시 2026-09-19). 칸 배치는 app.css .lot-detail-fields.
       */}
      {/* 팝업도 상세 칸과 같은 테두리 상자 · 칸 사이 세로선(사용자 2026-11-02). */}
      {detail.data !== undefined && (
        <DetailHead
          label={t.detail.attributes}
          cells={(
            [
              /* LOT 유형은 번호 왼쪽 라벨로 보인다 — 목록의 LOT 번호 칸과 같게(사용자 2026-10-30). */
              [
                'wide',
                t.detail.fields.lotNo,
                <span className="lot-no-with-type">
                  <Chip variant="status" status="info" size="sm">
                    {labelOf(lotTypeOptions, detail.data.lotTypeCode)}
                  </Chip>
                  {detail.data.lotNo}
                  {detail.data.split !== null && (
                    <Chip variant="status" status="idle" size="sm">
                      {t.detail.split.chip}
                    </Chip>
                  )}
                  {/* 피처 013 — 분리한 뒤 PDA 에서 두 라벨을 확인하기 전이면 원래 · 새 LOT 모두 출하 피킹이 막힌다. */}
                  {productSplit != null && productSplit.confirmedAt === null && (
                    <Chip variant="status" status="warning" size="sm">
                      {t.detail.productSplit.unconfirmedChip}
                    </Chip>
                  )}
                </span>,
              ],
              /* 품목은 품목코드 · 품목명 두 칸(품목 표기 분리). 못 풀면 안내는 코드 칸에. */
              ['short', t.detail.fields.itemCode, itemParts.code],
              ['wide', t.detail.fields.itemName, itemParts.name],
              [
                'short',
                t.detail.fields.status,
                <Chip variant="status" status={lotStatusTone(detail.data.statusCode)} size="sm">
                  {labelOf(statusOptions, detail.data.statusCode)}
                </Chip>,
              ],
              [
                'short',
                t.detail.fields.initialQty,
                withUom(String(detail.data.initialQty), uomCodeOf(detail.data.uomId)),
              ],
              ['short', t.detail.fields.expiryDate, detail.data.expiryDate ?? EMPTY],
              ['short', t.detail.fields.manufacturedAt, formatDateTime(detail.data.manufacturedAt)],
              /*
               * IQC 에서 적은 4M 변경품(omf-all-around#63) — 변경 종류 · 사유만 적고, 변경품이 아니면 「—」
               * (사용자 2026-11-02).
               */
              [
                'short',
                t.detail.fields.fourMChange,
                detail.data.fourMChange === null
                  ? EMPTY
                  : [
                      fourMTypeLabel(detail.data.fourMChange.changeTypeCode ?? ''),
                      detail.data.fourMChange.remarks,
                    ]
                      .filter((part) => part !== undefined && part !== null && part !== '')
                      .join(' · ') || EMPTY,
              ],
              /* 피처 016 — 공정 반제품 상세에만: 생산 공정 · 남은 투입 가능(시안 2판 ③). */
              ...(wip === null
                ? []
                : ([
                    [
                      'wide',
                      t.detail.wip.operation,
                      wip.operation === null
                        ? EMPTY
                        : t.detail.wip.operationText(
                            wip.operation.operationSeq,
                            wip.operation.processCode,
                            wip.operation.processName,
                            wipOperationWorkOrderNo ?? wipWorkOrderNo.data ?? null,
                          ),
                    ],
                    /* 018 수량 내역이 오면 아래 상자가 남은 수량을 말한다 — 옛 응답만 016 한 줄. */
                    ...(wip.quantities !== null
                      ? []
                      : ([
                          [
                            'wide',
                            t.detail.wip.remaining,
                            wip.remainingQty === null || wip.producedQty === null
                              ? EMPTY
                              : t.detail.wip.remainingText(
                                  withUom(String(wip.remainingQty), uomCodeOf(detail.data.uomId)),
                                  String(wip.producedQty),
                                  String(Number((wip.producedQty - wip.remainingQty).toFixed(6))),
                                ),
                          ],
                        ] as const)),
                  ] as const)),
            ] as const
          ).map(([size, label, value]): DetailHeadCell => ({
            key: label,
            label,
            value,
            ...(size === 'wide' ? { size: 'wide' as const } : {}),
            ...(label === t.detail.fields.itemCode ? { code: true } : {}),
          }))}
        />
      )}

      {/*
       * 상태 변경 — 상세 표 바로 아래 한 줄(탭 통합 · 사용자 결정 2026-12-08). 종전 「LOT 상태 변경」 탭의 권한(W-03-02)이
       * 있을 때만, 그리고 다른 화면에서 띄운 창(읽기 전용)이 아닐 때만 둔다.
       */}
      {detail.data !== undefined && canChangeStatus && (
        <LotStatusChangeLine lotId={lotId} lotNo={detail.data.lotNo} />
      )}
      {/* 피처 018 FR-019 — 반제품 수량 상자(실적 · 투입 길별 · 옛 자동 연결 · 조정 · 남은)와 [조정]. */}
      {detail.data !== undefined &&
        wip !== null &&
        wip.quantities !== null &&
        wip.producedQty !== null &&
        wip.remainingQty !== null && (
          <WipQuantityBox
            quantities={wip.quantities}
            producedQty={wip.producedQty}
            remainingQty={wip.remainingQty}
            producedOn={wip.producedOn}
            uomCode={uomCodeOf(detail.data.uomId)}
            canAdjust={canAdjustWip}
            onAdjust={() => setAdjustingWip(true)}
          />
        )}
      {/* 008 — 부분 출고로 떼어 낸 분할 LOT 이면 그 원래 LOT · 분할 수량 · 시각 · 출고. */}
      {detail.data?.split != null && (
        <section className="lot-detail-split" aria-label={t.detail.split.label}>
          <DetailHead
            label={t.detail.split.label}
            cells={[
              {
                key: 'parent',
                /* 분할 LOT 이 무엇인지는 원래 LOT 칸 이름 옆 ⓘ 로 — 늘 펼쳐 둘 문장은 아니다(관리웹 정리 시안 A). */
                label: (
                  <span className="info-label">
                    {t.detail.split.parent}
                    <InfoTip
                      text={childSplit === null ? t.detail.split.note : t.detail.productSplit.note}
                    />
                  </span>
                ),
                size: 'wide',
                value: (
                  <>
                    <Button
                      variant="text"
                      size="sm"
                      title={t.detail.split.parentView}
                      onClick={() => setParentOpen(true)}
                    >
                      {detail.data.split.parentLotNo}
                    </Button>
                    {/-S\d+$/u.test(detail.data.split.parentLotNo) && (
                      <Chip variant="status" status="idle" size="sm">
                        {t.detail.split.parentAlsoSplit}
                      </Chip>
                    )}
                  </>
                ),
              },
              ...(childSplit === null
                ? [
                    {
                      key: 'qty',
                      label: t.detail.split.qty,
                      value: withUom(String(detail.data.initialQty), uomCodeOf(detail.data.uomId)),
                    },
                    {
                      key: 'at',
                      label: t.detail.split.at,
                      value: formatDateTime(detail.data.split.splitAt),
                    },
                  ]
                : productSplitCells(childSplit, uomCodeOf(detail.data.uomId), formatDateTime)),
              ...(detail.data.split.goodsIssue === null
                ? []
                : [
                    {
                      key: 'issue',
                      label: t.detail.split.issue,
                      value: t.detail.split.issueText(
                        detail.data.split.goodsIssue.goodsIssueNo,
                        detail.data.split.goodsIssue.lineNo,
                      ),
                    },
                  ]),
            ]}
          />
        </section>
      )}
      {detail.data !== undefined &&
        detail.data.splitChildCount > 0 &&
        showUsage &&
        historyTab === 'usage' && <p className="field-note">{t.detail.split.childrenUsage}</p>}
      {/* 투입 자재 계보(omf-all-around#166) — 생산 LOT 은 들어간 자재, 모든 LOT 은 그 LOT 이 들어간 제품. */}
      {detail.data?.sourceTypeCode === 'WORK_ORDER' && (
        <ProductionLotInputs lotId={lotId} compact={inDialog} />
      )}
      {/* 투입 이력 · LOT 변경 이력 · 보류 이력은 탭으로 묶는다(사용자 2026-10-30). */}
      {/* LOT 상세를 못 받아도 이력 탭은 선다 — 각 탭이 따로 부르고 따로 실패한다. */}
      <Tabs
        aria-label={t.detail.historyTabs}
        value={historyTab}
        onChange={(value) => setHistoryTab(value as HistoryTab)}
        items={[
          ...(showUsage
            ? [
                {
                  value: 'usage',
                  label: genealogyText.usage.heading,
                  content:
                    historyTab === 'usage' ? (
                      <MaterialLotUsage
                        lotId={lotId}
                        {...(inDialog ? {} : { onOpenLot: setOpenedLot })}
                      />
                    ) : null,
                },
              ]
            : []),
          {
            value: 'timeline',
            label: t.timeline.pane,
            content:
              historyTab === 'timeline' ? (
                <LotTimeline lotId={lotId} statusOptions={statusOptions} embedded />
              ) : null,
          },
          {
            value: 'holds',
            label: t.holdDocuments.pane,
            content: historyTab === 'holds' ? <LotHoldDocuments key={lotId} lotId={lotId} /> : null,
          },
          /* 피처 018 FR-019 — 반제품 LOT 에만 「수량 이력」. 다른 LOT 은 지금 탭 그대로. */
          ...(wip === null
            ? []
            : [
                {
                  value: 'wipQty',
                  label: t.detail.wipHistory.tab,
                  content:
                    historyTab === 'wipQty' ? (
                      <WipHistory
                        key={lotId}
                        lotId={lotId}
                        uomCode={uomCodeOf(detail.data?.uomId ?? null)}
                      />
                    ) : null,
                },
              ]),
        ]}
      />
      {adjustingWip &&
        detail.data !== undefined &&
        wip?.quantities != null &&
        wip.remainingQty !== null && (
          <WipAdjustDialog
            lotId={lotId}
            lotNo={detail.data.lotNo}
            remainingQty={wip.remainingQty}
            adjustedQty={wip.quantities.adjustedQty}
            uomCode={uomCodeOf(detail.data.uomId)}
            onClose={() => {
              setAdjustingWip(false);
              /* 등록 뒤에는 「수량 이력」을 열어 방금 줄을 보인다(시안 가정). */
              setHistoryTab('wipQty');
            }}
          />
        )}
      {parentOpen && detail.data?.split != null && (
        <LotHistoryDialog
          lot={{ lotId: detail.data.split.parentLotId, lotNo: detail.data.split.parentLotNo }}
          lotTypeOptions={lotTypeOptions}
          statusOptions={statusOptions}
          onClose={() => setParentOpen(false)}
        />
      )}
      {openedLot !== null && (
        <LotHistoryDialog
          lot={openedLot}
          lotTypeOptions={lotTypeOptions}
          statusOptions={statusOptions}
          onClose={() => setOpenedLot(null)}
        />
      )}
    </>
  );
};

interface LotHistoryDialogProps {
  lot: { lotId: number; lotNo: string; workOrderId?: number; workOrderNo?: string };
  /** 주지 않으면 팝업이 LOT 유형 기준값을 직접 읽는다 — 변경 이력 탭은 팝업을 열 때만 읽게(첫 진입 요청을 늘리지 않는다). */
  lotTypeOptions?: readonly FilterOption[];
  statusOptions: readonly FilterOption[];
  onClose: () => void;
}

/**
 * LOT 상세 이력 팝업 — 투입 이력의 생산 LOT, 「LOT 변경 이력」 탭의 줄에서 연다(사용자 2026-11-02).
 * 제목은 팝업 안 첫 줄이 이동 단추와 함께 단다 — 팝업 이름은 화면 읽기용으로만. 닫기는 아래 [닫기] 하나(Esc 도 닫는다).
 */
export const LotHistoryDialog = ({
  lot,
  lotTypeOptions,
  statusOptions,
  onClose,
}: LotHistoryDialogProps) => {
  const lotTypes = useLotTypeOptions();
  const typeOptions =
    lotTypeOptions ??
    (lotTypes.data?.items ?? []).map((item) => ({ value: item.code, label: item.label }));
  return (
    <Dialog
      open
      size="lg"
      aria-label={genealogyText.usage.dialogTitle}
      onClose={onClose}
      showCloseButton={false}
      footer={
        <Button variant="outlined" onClick={onClose}>
          {messages.common.close}
        </Button>
      }
    >
      <div className="lot-status-detail-dialog lot-usage-detail-dialog">
        <LotDetailPane
          key={lot.lotId}
          lotId={lot.lotId}
          lotTypeOptions={typeOptions}
          statusOptions={statusOptions}
          inDialog
          {...(lot.workOrderId === undefined
            ? {}
            : { workOrder: { workOrderId: lot.workOrderId, workOrderNo: lot.workOrderNo ?? '' } })}
        />
      </div>
    </Dialog>
  );
};

/**
 * 생산 LOT 분리로 생긴 LOT 의 분할 칸(피처 013 · 시안 W0301) — 분리 수량 · 시각(단말 · 작업자) · 위치 · PDA 확인 · W/O.
 * W/O 는 원래 LOT 의 것이다(서버가 분할 뿌리로 채운다).
 */
const productSplitCells = (
  split: ProductLotSplitView,
  uomCode: string | null,
  formatDateTime: (value: string | null) => string,
): DetailHeadCell[] => {
  const ps = t.detail.productSplit;
  return [
    { key: 'qty', label: ps.qty, value: withUom(String(split.splitQty), uomCode) },
    {
      key: 'at',
      label: ps.at,
      size: 'wide',
      value: ps.atText(formatDateTime(split.splitAt), split.splitTerminalCode, split.splitWorkerNo),
    },
    {
      key: 'location',
      label: ps.location,
      value: ps.locationText(split.location.warehouseCode, split.location.locationCode),
    },
    {
      key: 'confirmed',
      label: ps.confirmed,
      size: 'wide',
      value:
        split.confirmedAt === null
          ? ps.notConfirmed
          : ps.confirmedText(formatDateTime(split.confirmedAt), split.confirmedWorkerNo),
    },
    {
      key: 'workOrder',
      label: ps.workOrder,
      value: split.workOrderNo === null ? EMPTY : ps.workOrderText(split.workOrderNo),
    },
  ];
};
