import { AlertBanner, EmptyState } from '@crefle/web-ui';
import type { ReactNode } from 'react';
import { messages } from '@omf-mes/i18n';

import { CrewSections } from './crew-sections';
import { servedDelay } from './delay';
import { toDetailSteps } from './detail-steps';
import type { WorkOrderCrew } from './queries';
import { DelayChip, StatusChip } from './status-chips';
import type { WorkOrder, WorkOrderProgressFact } from './types';
import { FourMInputsPanel, useFourMInputs } from '../four-m-inputs/panel';
import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { InfoEmpty } from '../../patterns/info-facts';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { splitCodeName } from '../../patterns/split-code-name';

import './detail-pane.css';

interface CrewState {
  data: WorkOrderCrew | undefined;
  isLoading: boolean;
  isError: boolean;
}

export interface DetailPaneProps {
  /** 고른 W/O 의 상세. 받는 중 · 받지 못함 · 고르지 않음이면 `null`. */
  workOrder: WorkOrder | null;
  /** 고른 것이 있는가 — 없으면 「W/O 를 고르세요」 안내가 선다. */
  isSelected: boolean;
  isLoading: boolean;
  isError: boolean;
  itemLabel: (itemIdText: string) => string;
  /** 표의 상태 열과 같은 표시명 — 상세만 코드 원문을 찍지 않는다. */
  statusLabel: (statusCode: string) => string;
  /** 표의 라인 열과 같은 이름표(「코드 · 이름」). */
  lineLabel: (lineIdText: string) => string;
  /** 표의 교대 열과 같은 이름. 주지 않으면 번호를 그대로 둔다. */
  shiftLabel?: (shiftIdText: string) => string;
  crew: CrewState;
}

const t = messages.workOrderProgress.detail;
const columns = messages.workOrderProgress.list.columns;
const blank = messages.workOrderProgress.list.blank;

const RATE_FORMAT = new Intl.NumberFormat('ko-KR', { style: 'percent', maximumFractionDigits: 1 });
const QTY_FORMAT = new Intl.NumberFormat('ko-KR');

const dateTimeText = (value: string | undefined): string => {
  if (value === undefined || value === '') return blank;

  return formatPlantDateTime(value) ?? value;
};

const textOrBlank = (value: string | null | undefined): ReactNode =>
  value === undefined || value === null || value.trim() === '' ? <InfoEmpty /> : value;

/** 라인 — 표의 라인 열과 같이 이름만 적는다. 정해지지 않은 지시는 「—」다. */
const lineText = (
  lineId: number | undefined,
  lineLabel: (lineIdText: string) => string,
): ReactNode => {
  if (lineId === undefined) return <InfoEmpty />;

  const { code, name } = splitCodeName(lineLabel(String(lineId)), '');
  return name === '' ? code : name;
};

/**
 * 계획 기간 — 「시작 ~ 종료」 한 줄. 지연이면 종료만 빨갛게 적는다(표의 계획 종료 칸과 같다 — 무엇이 지났는지가 이 값이다).
 * 둘 다 없으면 「—」 하나다.
 */
const plannedPeriod = (workOrder: WorkOrder): ReactNode => {
  if (workOrder.plannedStartAt === undefined && workOrder.plannedEndAt === undefined) {
    return <InfoEmpty />;
  }

  const endAt = dateTimeText(workOrder.plannedEndAt);
  const isLate = servedDelay(workOrder) === 'delayed' && workOrder.plannedEndAt !== undefined;

  /* 한 덩어리로 감싼다 — 값 칸이 flex 라 「~」 뒤 띄어쓰기가 따로 떨어진 글 조각에서는 사라진다. */
  return (
    <span>
      {t.period(dateTimeText(workOrder.plannedStartAt), '')}
      {isLate ? <span className="work-order-progress-late">{endAt}</span> : endAt}
    </span>
  );
};

/** 값이 있을 때만 여는 수량 칸 — 목록의 보류 · 스크랩 · 재작업 열과 같은 규칙이다. */
const extraQtyCell = (key: string, label: string, value: number | undefined): DetailHeadCell[] =>
  value === undefined || value === 0 ? [] : [{ key, label, value: QTY_FORMAT.format(value) }];

/**
 * 실적 칸 — 양품 · 불량 · 달성률(값이 있으면 보류 · 스크랩 · 재작업도). 실적 누계를 받지 못했으면 칸째 뺀다 — 못 받은 것을
 * 「0개 만듦」으로 그리지 않는다.
 *
 * ⛔ 달성률은 서버가 준 값이다 — 양품을 지시 수량으로 다시 나누지 않는다(L-2).
 */
const progressCells = (progress: WorkOrderProgressFact | undefined): DetailHeadCell[] => {
  if (progress === undefined) return [];

  return [
    { key: 'goodQty', label: t.goodQty, value: QTY_FORMAT.format(progress.goodQty) },
    ...(progress.defectQty === undefined
      ? []
      : [{ key: 'defectQty', label: t.defectQty, value: QTY_FORMAT.format(progress.defectQty) }]),
    ...extraQtyCell('holdQty', t.holdQty, progress.holdQty),
    ...extraQtyCell('scrapQty', t.scrapQty, progress.scrapQty),
    ...extraQtyCell('reworkQty', t.reworkQty, progress.reworkQty),
    {
      key: 'achievementRate',
      label: t.achievementRate,
      value: RATE_FORMAT.format(progress.achievementRate),
    },
  ];
};

/**
 * 머리 격자 표 — 이름표 | 값(입고 관리 · 검사 조회 상세와 같은 `patterns/detail-head`, 사용자 결정 2026-12-08 안 A).
 *
 * 팝업 시절의 큰 실적 줄(상태 · 지시 · 양품 · 불량 · 달성률)도 이 표의 칸으로 넣었다(사용자 결정 2026-12-08). 첫 칸이 W/O
 * 번호다 — 상세 칸에는 제목 줄이 없다. 값이 없어도 칸은 두고 「—」로 적는다. 비고는 있을 때만 줄 전체로 적는다.
 */
const DetailSpec = ({
  workOrder,
  itemLabel,
  lineLabel,
  shiftLabel,
  statusLabel,
}: {
  workOrder: WorkOrder;
  itemLabel: (itemIdText: string) => string;
  lineLabel: (lineIdText: string) => string;
  shiftLabel: (shiftIdText: string) => string;
  statusLabel: (statusCode: string) => string;
}) => {
  const item = splitCodeName(itemLabel(String(workOrder.itemId)), blank);
  const hasRemarks = workOrder.remarks !== undefined && workOrder.remarks.trim() !== '';
  const cells: DetailHeadCell[] = [
    /* 번호는 줄 하나를 다 쓴다 — 좁은 상세 칸(두 짝)에서 번호가 두 줄로 접히지 않게(한 줄 칸 규칙). */
    { key: 'workOrderNo', label: columns.workOrderNo, value: workOrder.workOrderNo, size: 'wide' },
    {
      key: 'statusCode',
      label: t.statusCode,
      /* 지연 · 판정 불가는 상태 칩 옆에 칩으로 — 표의 계획 종료 빨강과 같은 사실이다. */
      value: (
        <span className="work-order-progress-detail-chips">
          <StatusChip label={statusLabel(workOrder.statusCode)} statusCode={workOrder.statusCode} />
          <DelayChip delay={servedDelay(workOrder) ?? 'onTime'} />
        </span>
      ),
    },
    { key: 'orderQty', label: t.orderQty, value: QTY_FORMAT.format(workOrder.orderQty) },
    { key: 'itemCode', label: columns.itemCode, value: item.code, code: true },
    {
      key: 'process',
      label: t.process,
      value: textOrBlank(workOrder.processName ?? workOrder.routingOperationName),
    },
    {
      key: 'itemName',
      label: columns.itemName,
      value: item.name === '' || item.name === blank ? <InfoEmpty /> : item.name,
      size: 'wide',
    },
    {
      key: 'productionOrder',
      label: t.productionOrder,
      value: textOrBlank(workOrder.productionOrderNo),
    },
    {
      key: 'productionLine',
      label: columns.productionLine,
      value: lineText(workOrder.productionLineId, lineLabel),
    },
    {
      key: 'equipment',
      label: t.equipment,
      value: textOrBlank(workOrder.plannedEquipmentName ?? workOrder.plannedEquipmentCode),
    },
    {
      key: 'shift',
      label: columns.shift,
      value:
        workOrder.plannedShiftId == null ? (
          <InfoEmpty />
        ) : (
          shiftLabel(String(workOrder.plannedShiftId))
        ),
    },
    { key: 'plannedPeriod', label: t.plannedPeriod, value: plannedPeriod(workOrder), size: 'wide' },
    ...progressCells(workOrder.progress),
    /* 비고 — 비었거나 공백뿐이면 칸째 뺀다(#360). 있으면 줄 전체 폭으로, 입력한 줄바꿈 그대로. */
    ...(hasRemarks
      ? [
          {
            key: 'remarks',
            label: t.remarks,
            value: <span className="work-order-progress-remarks">{workOrder.remarks}</span>,
            size: 'row' as const,
          },
        ]
      : []),
  ];

  return <DetailHead label={t.title} className="work-order-progress-detail-head" cells={cells} />;
};

/**
 * 진행 단계 줄 — 편성부터 마감까지. 지난 단계는 채운 점, 지금 단계는 굵은 고리, 남은 단계는 빈 점이다. 배포 · 완료 · 마감
 * 시각은 그 단계 아래에 적는다(팝업 시안 B 의 단계 줄을 그대로 옮겼다).
 */
const DetailSteps = ({
  workOrder,
  statusLabel,
}: {
  workOrder: WorkOrder;
  statusLabel: (statusCode: string) => string;
}) => (
  <ol aria-label={t.steps} className="work-order-progress-steps">
    {toDetailSteps(workOrder).map((step) => (
      <li
        aria-current={step.state === 'current' ? 'step' : undefined}
        className={`work-order-progress-step is-${step.state}`}
        key={step.code}
      >
        <span aria-hidden="true" className="work-order-progress-step-dot" />
        <span className="work-order-progress-step-name">{statusLabel(step.code)}</span>
        <span className="work-order-progress-step-at">
          {step.at === undefined ? '' : (formatPlantDateTime(step.at) ?? step.at)}
        </span>
      </li>
    ))}
  </ol>
);

/**
 * 기록 구역 — 작업 세션 · 작업자별 실적 · 불량 유형별 · 4M 변경 자재 투입.
 *
 * 두 조회(작업 세션 · 실적, 4M 변경 자재 투입) 가운데 하나라도 받는 중이면 받는 중 **한 줄**만 둔다 — 구역을 먼저 그리면
 * 4M 구역 제목 · 받는 중 안내가 잠깐 나타났다가 「없습니다」 한 줄로 바뀌며 사라진다(사용자 보고 2026-12-08). 다 받은 뒤에
 * 한 줄로 갈지 구역을 펼칠지 정한다.
 *
 * 넷 다 비었으면 **한 줄**로 적는다. 구역마다 제목과 「없습니다」를 되풀이하면 아무 기록도 없는 W/O 가 상세 절반을
 * 안내문으로 채운다(사용자 선택 2026-11-28). 하나라도 있거나, 아직 받는 중이거나, 받지 못했으면 구역을 그대로 둔다 —
 * 「모른다」를 「없다」로 적지 않는다.
 */
const DetailRecords = ({ workOrderId, crew }: { workOrderId: number; crew: CrewState }) => {
  const fourMInputs = useFourMInputs(workOrderId);
  const loaded = crew.isLoading || crew.isError ? undefined : crew.data;
  const isCrewEmpty =
    loaded !== undefined &&
    loaded.sessions.length === 0 &&
    loaded.workerResults.length === 0 &&
    loaded.defectTypes.length === 0 &&
    !loaded.sessionsTruncated &&
    !loaded.resultsTruncated;

  if (crew.isLoading || fourMInputs.isPending) {
    return (
      <p role="status" className="field-note work-order-progress-no-records">
        {t.recordsLoading}
      </p>
    );
  }

  if (isCrewEmpty && fourMInputs.isSuccess && fourMInputs.data.length === 0) {
    return <p className="field-note work-order-progress-no-records">{t.noRecords}</p>;
  }

  return (
    <>
      <CrewSections crew={crew.data} isLoading={crew.isLoading} isError={crew.isError} />

      {/* 4M 변경 자재가 이 W/O 에 투입됐는지(omf-all-around#63 2단계) — 없으면 「내역 없음」 한 줄. */}
      <FourMInputsPanel workOrderId={workOrderId} />
    </>
  );
};

/**
 * 고른 W/O 의 상세 — 목록 | 상세 분할의 상세 칸(사용자 결정 2026-12-08 안 A · 입고 관리와 같은 짜임). 팝업이던 것을 옮겼다.
 *
 * 짜임 — 머리 격자 표(W/O 번호 · 상태 · 품목 · 수량 · 실적 · 공정 · 라인 · 설비 · 교대 · 계획 기간), 진행 단계 줄, 기록 구역.
 * 칸에는 제목 줄 · [닫기] · [이전/다음 W/O] 가 없다 — 옆 목록에서 바로 고르고, 같은 줄을 다시 누르면 고르기를 푼다(사용자
 * 결정 2026-12-08 「없애」).
 *
 * ⛔ 고르기 전에도 칸은 비워 두지 않는다 — 「W/O 를 고르세요」 안내가 선다(상세 자리 유지).
 * ⛔ 받는 중 · 받지 못함을 빈칸으로 두지 않는다.
 */
export const DetailPane = ({
  workOrder,
  isSelected,
  isLoading,
  isError,
  itemLabel,
  statusLabel,
  lineLabel,
  shiftLabel = (shiftIdText) => shiftIdText,
  crew,
}: DetailPaneProps) => {
  if (!isSelected) {
    return <EmptyState size="sm" title={t.pickTitle} description={t.pickDescription} />;
  }

  return (
    <>
      {isLoading && <p role="status">{t.loading}</p>}

      {isError && (
        <div className="banner-slot">
          <AlertBanner variant="error">{t.loadError}</AlertBanner>
        </div>
      )}

      {workOrder !== null && (
        <>
          <DetailSpec
            itemLabel={itemLabel}
            lineLabel={lineLabel}
            shiftLabel={shiftLabel}
            statusLabel={statusLabel}
            workOrder={workOrder}
          />

          <DetailSteps statusLabel={statusLabel} workOrder={workOrder} />

          <DetailRecords crew={crew} workOrderId={workOrder.workOrderId} />
        </>
      )}
    </>
  );
};
