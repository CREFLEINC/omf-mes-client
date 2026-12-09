import { Chip, type Column, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { BoardTable } from '../../patterns/board-table';
import { CutHint } from '../../patterns/cut-hint';
import { ListEmpty } from '../../patterns/list-empty';
import { formatQty } from '../../patterns/package-qty';
import { toPlantDateTimeParts } from '../../patterns/plant-time';
import { OneLine } from '../../patterns/po-board';
import type { ItemCodeName } from './queries';
import {
  linesOf,
  replacementsOf,
  salesOrderRemainingOf,
  STAGING_ROLE,
  unpicksOf,
  type ReplacementRow,
  type ShipmentRequestDetail,
  type UnpickRow,
} from './request-detail';

const t = messages.shipmentSchedule;
const tb = t.board;
const tc = tb.columns;

type RequestLine = ReturnType<typeof linesOf>[number];
type RequestLot = RequestLine['lots'][number];
type ChipStatus = 'success' | 'error' | 'warning' | 'idle';

const OQC_TONE: Record<string, ChipStatus> = {
  ACCEPTED: 'success',
  REJECTED: 'error',
  HELD: 'warning',
  NOT_INSPECTED: 'warning',
  NOT_REQUIRED: 'idle',
  SKIPPED: 'idle',
};

/** 표 칸의 시각 — 「12-09 15:20」(연도는 머리 출하일이 말한다). 좁은 상세에서 칸을 아낀다. */
const dateTime = (value: string): string => {
  const parts = toPlantDateTimeParts(value);
  return parts === null ? value : `${parts.date.slice(5)} ${parts.time}`;
};

const workerText = (worker: { workerName: string; workerNo: string } | null): string =>
  worker === null ? t.values.empty : `${worker.workerName} ${worker.workerNo}`;

/** 피킹 LOT 탭의 줄 — 살아 있는 LOT(교체된 LOT 은 교체 이력 탭으로). */
export interface PickedLotRow {
  lineNo: number;
  lot: RequestLot;
}

export const pickedLotsOf = (detail: ShipmentRequestDetail): PickedLotRow[] =>
  linesOf(detail).flatMap((line) =>
    line.lots
      .filter((lot) => lot.statusCode !== 'REPLACED')
      .map((lot) => ({ lineNo: line.lineNo, lot })),
  );

/**
 * 요청과 목표(배정)가 다른 라인이 있을 때만 「요청」 열을 세운다 — 같으면 같은 수가 두 번 선다. 「출하」 열도 출하한 라인이 있을
 * 때만. 출하 검사 필요 여부는 피킹 LOT 탭의 OQC 칸(「대상 아님」)이 말한다 — 좁은 상세에서 열을 줄였다.
 */
const showsRequested = (lines: readonly RequestLine[]): boolean =>
  lines.some((line) => line.requestedQty !== line.allocatedQty);

/** 차이 — 목표보다 덜 피킹했으면 「부족 n」(빨강), 더 했으면 「초과 n」(노랑), 같으면 「—」. */
const diffCell = (line: RequestLine): ReactNode => {
  if (line.overQty > 0) {
    return <span className="shipment-schedule-over">{t.values.over(line.overQty)}</span>;
  }
  if (line.pickedQty < line.allocatedQty) {
    return (
      <span className="shipment-schedule-short">
        {t.detail.short(line.allocatedQty - line.pickedQty)}
      </span>
    );
  }
  return t.values.empty;
};

/** 수주 잔량 — 한 칸에 값 하나. 수주 · 출하 수량은 커서를 두면 보인다. 넘으면 「0 + 초과 n」(D-16). */
const salesOrderCell = (line: RequestLine): ReactNode => {
  const value = salesOrderRemainingOf(line);
  switch (value.kind) {
    case 'none':
      return t.values.empty;
    case 'cancelled':
      return t.detail.salesOrderCancelled;
    case 'remaining':
      return (
        <CutHint text={t.detail.salesOrderQty(value.ordered)} always delay={0}>
          {formatQty(value.remaining)}
        </CutHint>
      );
    case 'over':
      return (
        <CutHint
          text={t.detail.salesOrderQtyShipped(value.ordered, value.shipped)}
          always
          delay={0}
        >
          {t.detail.salesOrderOver(value.over)}
        </CutHint>
      );
  }
};

/** [출하 품목] — 라인마다 한 줄. */
export const LinesTable = ({
  detail,
  itemLabel,
}: {
  detail: ShipmentRequestDetail;
  itemLabel: (itemId: number) => ItemCodeName | null;
}) => {
  const lines = linesOf(detail);
  const columns: Column<RequestLine>[] = [
    { key: 'lineNo', header: tc.lineNo, width: '60px', align: 'end' },
    {
      key: 'itemCode',
      header: t.detail.lineColumns.itemCode,
      width: '132px',
      render: (line) => itemLabel(line.itemId)?.code ?? String(line.itemId),
    },
    {
      key: 'itemName',
      header: t.detail.lineColumns.itemName,
      render: (line) => <OneLine text={itemLabel(line.itemId)?.name ?? t.values.empty} />,
    },
    ...(showsRequested(lines)
      ? [
          {
            key: 'requestedQty',
            header: t.detail.lineColumns.requested,
            width: '80px',
            align: 'end',
            render: (line: RequestLine) => formatQty(line.requestedQty),
          } satisfies Column<RequestLine>,
        ]
      : []),
    {
      key: 'allocatedQty',
      header: t.detail.lineColumns.target,
      width: '80px',
      align: 'end',
      render: (line) => formatQty(line.allocatedQty),
    },
    {
      key: 'pickedQty',
      header: t.detail.lineColumns.picked,
      width: '80px',
      align: 'end',
      render: (line) => formatQty(line.pickedQty),
    },
    ...(lines.some((line) => line.shippedQty > 0)
      ? [
          {
            key: 'shippedQty',
            header: t.detail.lineColumns.shipped,
            width: '80px',
            align: 'end',
            render: (line: RequestLine) => formatQty(line.shippedQty),
          } satisfies Column<RequestLine>,
        ]
      : []),
    { key: 'diff', header: tc.diff, width: '88px', align: 'end', render: diffCell },
    {
      key: 'salesOrderRemaining',
      header: t.detail.lineColumns.salesOrderRemaining,
      width: '96px',
      align: 'end',
      render: salesOrderCell,
    },
  ];

  return (
    <BoardTable
      label={tb.tabs.lines}
      widthKey="omf-mes:shipment-schedule:columns:lines"
      fit
      columns={columns}
      rows={lines}
      getRowId={(line) => String(line.shipmentRequestLineId)}
      empty={<ListEmpty title={t.values.empty} />}
    />
  );
};

/**
 * [피킹 LOT] — 살아 있는 LOT. 위치는 위치 코드만 한 줄로 잇고, 잘리면 커서를 두어 본다. 피킹 시각 · 작업자는 두지 않는다 — 좁은
 * 상세에서 LOT No. 에 자리를 준다(교체 · 취소는 그 탭에 시각이 있다).
 */
export const LotsTable = ({ detail }: { detail: ShipmentRequestDetail }) => {
  const locked = detail.completedShipment !== null;
  const columns: Column<PickedLotRow>[] = [
    { key: 'lineNo', header: tc.lineNo, width: '60px', align: 'end' },
    { key: 'lotNo', header: tc.lot, render: (row) => <OneLine text={row.lot.lotNo} /> },
    {
      key: 'qty',
      header: tc.qty,
      width: '88px',
      align: 'end',
      render: (row) => formatQty(row.lot.pickedQty),
    },
    {
      key: 'place',
      header: tc.place,
      width: '128px',
      /* 위치 코드만 — 창고는 머리 「출고 창고」, 수량은 옆 칸. 적치 대기 자리면 뒤에 표시. */
      render: (row) => (
        <OneLine
          text={row.lot.portions
            .map((portion) => {
              const place = portion.locationCode ?? portion.warehouseName;
              return portion.locationSystemRoleCode === STAGING_ROLE
                ? `${place} (${t.detail.staging})`
                : place;
            })
            .join(', ')}
        />
      ),
    },
    {
      key: 'oqc',
      header: tc.oqc,
      width: '88px',
      align: 'center',
      render: (row) =>
        row.lot.oqcLotStatus === null ? (
          t.values.empty
        ) : (
          <Chip variant="status" status={OQC_TONE[row.lot.oqcLotStatus]} size="sm">
            {t.detail.oqc[row.lot.oqcLotStatus]}
          </Chip>
        ),
    },
    {
      key: 'code',
      header: tc.code,
      width: '120px',
      render: (row) => (
        <span className="shipment-schedule-code">
          <OneLine text={row.lot.managementCode ?? t.values.empty} />
          {/* 완료 뒤에는 고칠 수 없다(FR-021 · 코드 옆 자물쇠). */}
          {locked && (
            <span className="ship-request-code-lock" role="img" aria-label={t.detail.codeLocked}>
              <Icon name="lock" size={14} />
            </span>
          )}
        </span>
      ),
    },
  ];

  return (
    <BoardTable
      label={tb.tabs.lots}
      widthKey="omf-mes:shipment-schedule:columns:lots"
      fit
      columns={columns}
      rows={pickedLotsOf(detail)}
      getRowId={(row) => String(row.lot.shipmentRequestLotId)}
      empty={<ListEmpty title={t.detail.noLots} description={tb.noLotsHint} />}
    />
  );
};

const judgmentText = (judgment: string | null): string =>
  judgment === null
    ? t.values.empty
    : (t.detail.oqc[judgment as keyof typeof t.detail.oqc] ?? judgment);

/** [교체 이력] — OQC 불합격 · 보류로 PDA 에서 [교체]한 LOT. 근거 결과 · 부적합 · 다음 피킹 LOT. */
export const ReplacementsTable = ({ detail }: { detail: ShipmentRequestDetail }) => {
  const columns: Column<ReplacementRow>[] = [
    {
      key: 'replacedAt',
      header: tc.replacedAt,
      width: '104px',
      align: 'center',
      render: (row) => dateTime(row.replacedAt),
    },
    {
      key: 'worker',
      header: tc.worker,
      width: '140px',
      render: (row) => (
        <OneLine
          text={
            row.workerName === null
              ? t.values.empty
              : `${row.workerName} ${row.workerNo ?? ''}`.trim()
          }
        />
      ),
    },
    { key: 'lineNo', header: tc.lineNo, width: '60px', align: 'end' },
    { key: 'lotNo', header: tc.lot, render: (row) => <OneLine text={row.lotNo} /> },
    {
      key: 'qty',
      header: tc.qty,
      width: '80px',
      align: 'end',
      render: (row) => formatQty(row.qty),
    },
    {
      key: 'result',
      header: tc.result,
      width: '136px',
      render: (row) => (
        <CutHint text={`${row.resultNo}, ${dateTime(row.resultAt)}`} always delay={0}>
          {`${t.detail.resultRound(row.resultRound)} ${judgmentText(row.judgment)}`}
        </CutHint>
      ),
    },
    {
      key: 'nonconformance',
      header: tc.nonconformance,
      width: '150px',
      render: (row) => <OneLine text={row.nonconformanceNo ?? t.values.empty} />,
    },
    {
      key: 'next',
      header: tc.next,
      render: (row) => <OneLine text={row.nextLotNo ?? t.values.empty} />,
    },
  ];

  return (
    <BoardTable
      label={tb.tabs.replacements}
      widthKey="omf-mes:shipment-schedule:columns:replacements"
      fit
      columns={columns}
      rows={replacementsOf(detail)}
      getRowId={(row) => `${row.lotNo}-${row.replacedAt}`}
      empty={<ListEmpty title={t.detail.noReplacements} />}
    />
  );
};

/** [피킹 취소] — PDA 가 피킹에서 뺀 LOT(#403). 읽기만 한다. */
export const UnpicksTable = ({ detail }: { detail: ShipmentRequestDetail }) => {
  const columns: Column<UnpickRow>[] = [
    {
      key: 'unpickedAt',
      header: tc.unpickedAt,
      width: '104px',
      align: 'center',
      render: (row) => dateTime(row.lot.unpickedAt),
    },
    {
      key: 'worker',
      header: tc.worker,
      width: '140px',
      render: (row) => <OneLine text={workerText(row.lot.worker)} />,
    },
    { key: 'lineNo', header: tc.lineNo, width: '60px', align: 'end' },
    { key: 'lotNo', header: tc.lot, render: (row) => <OneLine text={row.lot.lotNo} /> },
    {
      key: 'qty',
      header: tc.qty,
      width: '80px',
      align: 'end',
      render: (row) => formatQty(row.lot.pickedQty),
    },
    {
      key: 'reason',
      header: tc.reason,
      width: '150px',
      render: (row) => (
        <OneLine
          text={
            row.lot.reasonText === null
              ? t.detail.unpickReasons[row.lot.reasonCode]
              : `${t.detail.unpickReasons[row.lot.reasonCode]}, ${row.lot.reasonText}`
          }
        />
      ),
    },
    {
      key: 'code',
      header: tc.code,
      width: '128px',
      render: (row) => <OneLine text={row.lot.managementCode ?? t.values.empty} />,
    },
  ];

  return (
    <BoardTable
      label={tb.tabs.unpicks}
      widthKey="omf-mes:shipment-schedule:columns:unpicks"
      fit
      columns={columns}
      rows={unpicksOf(detail)}
      getRowId={(row) => String(row.lot.shipmentRequestLotId)}
      empty={<ListEmpty title={t.detail.noUnpicks} />}
    />
  );
};
