import { Chip, type Column, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { itemSpecColumn } from '../../patterns/item-spec';
import { ListEmpty } from '../../patterns/list-empty';
import { ListTable } from '../../patterns/list-table';
import { locationOptionLabel } from '../../patterns/location-label';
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

const dateTime = (value: string): string => {
  const parts = toPlantDateTimeParts(value);
  return parts === null ? value : `${parts.date.slice(5)} ${parts.time}`;
};

const workerText = (worker: { workerName: string; workerNo: string } | null): string =>
  worker === null ? t.values.empty : `${worker.workerName} ${worker.workerNo}`;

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

const showsRequested = (lines: readonly RequestLine[]): boolean =>
  lines.some((line) => line.requestedQty !== line.allocatedQty);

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

export const LinesTable = ({
  detail,
  itemLabel,
}: {
  detail: ShipmentRequestDetail;
  itemLabel: (itemId: number) => ItemCodeName | null;
}) => {
  const lines = linesOf(detail);
  const columns: Column<RequestLine>[] = [
    { key: 'lineNo', header: tc.lineNo, width: '60px', align: 'center' },
    {
      key: 'itemCode',
      header: t.detail.lineColumns.itemCode,
      width: '132px',
      render: (line) => <OneLine text={itemLabel(line.itemId)?.code ?? String(line.itemId)} />,
    },
    {
      key: 'itemName',
      header: t.detail.lineColumns.itemName,
      render: (line) => <OneLine text={itemLabel(line.itemId)?.name ?? t.values.empty} />,
    },
    itemSpecColumn((row) => ({ itemId: row.itemId })),
    ...(showsRequested(lines)
      ? [
          {
            key: 'requestedQty',
            header: t.detail.lineColumns.requested,
            width: '80px',
            align: 'center',
            render: (line: RequestLine) => formatQty(line.requestedQty),
          } satisfies Column<RequestLine>,
        ]
      : []),
    {
      key: 'allocatedQty',
      header: t.detail.lineColumns.target,
      width: '80px',
      align: 'center',
      render: (line) => formatQty(line.allocatedQty),
    },
    {
      key: 'pickedQty',
      header: t.detail.lineColumns.picked,
      width: '80px',
      align: 'center',
      render: (line) => formatQty(line.pickedQty),
    },
    ...(lines.some((line) => line.shippedQty > 0)
      ? [
          {
            key: 'shippedQty',
            header: t.detail.lineColumns.shipped,
            width: '80px',
            align: 'center',
            render: (line: RequestLine) => formatQty(line.shippedQty),
          } satisfies Column<RequestLine>,
        ]
      : []),
    { key: 'diff', header: tc.diff, width: '88px', align: 'center', render: diffCell },
    {
      key: 'salesOrderRemaining',
      header: t.detail.lineColumns.salesOrderRemaining,
      width: '96px',
      align: 'center',
      render: salesOrderCell,
    },
  ];

  return (
    <ListTable
      label={tb.tabs.lines}
      storageKey="omf-mes:shipment-schedule:columns:lines"
      scrollX={false}
      columns={columns}
      rows={lines}
      getRowId={(line) => String(line.shipmentRequestLineId)}
      empty={<ListEmpty title={t.values.empty} />}
    />
  );
};

export const LotsTable = ({ detail }: { detail: ShipmentRequestDetail }) => {
  const locked = detail.completedShipment !== null;
  const columns: Column<PickedLotRow>[] = [
    { key: 'lineNo', header: tc.lineNo, width: '60px', align: 'center' },
    {
      key: 'lotNo',
      header: tc.lot,
      align: 'center',
      render: (row) => <OneLine text={row.lot.lotNo} />,
    },
    {
      key: 'qty',
      header: tc.qty,
      width: '88px',
      align: 'center',
      render: (row) => formatQty(row.lot.pickedQty),
    },
    {
      key: 'place',
      header: tc.place,
      width: '128px',
      align: 'center',
      render: (row) => (
        <OneLine
          text={row.lot.portions
            .map((portion) => {
              const place =
                portion.locationCode === null
                  ? portion.warehouseName
                  : locationOptionLabel({
                      locationCode: portion.locationCode,
                      aliasName: portion.locationAliasName,
                    });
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
      align: 'center',
      render: (row) => (
        <span className="shipment-schedule-code">
          <OneLine text={row.lot.managementCode ?? t.values.empty} />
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
    <ListTable
      label={tb.tabs.lots}
      storageKey="omf-mes:shipment-schedule:columns:lots"
      scrollX={false}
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
      align: 'center',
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
    { key: 'lineNo', header: tc.lineNo, width: '60px', align: 'center' },
    {
      key: 'lotNo',
      header: tc.lot,
      align: 'center',
      render: (row) => <OneLine text={row.lotNo} />,
    },
    {
      key: 'qty',
      header: tc.qty,
      width: '80px',
      align: 'center',
      render: (row) => formatQty(row.qty),
    },
    {
      key: 'result',
      header: tc.result,
      width: '136px',
      align: 'center',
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
      align: 'center',
      render: (row) => <OneLine text={row.nonconformanceNo ?? t.values.empty} />,
    },
    {
      key: 'next',
      header: tc.next,
      width: '160px',
      align: 'center',
      render: (row) => <OneLine text={row.nextLotNo ?? t.values.empty} />,
    },
  ];

  return (
    <ListTable
      label={tb.tabs.replacements}
      storageKey="omf-mes:shipment-schedule:columns:replacements"
      scrollX={false}
      columns={columns}
      rows={replacementsOf(detail)}
      getRowId={(row) => `${row.lotNo}-${row.replacedAt}`}
      empty={<ListEmpty title={t.detail.noReplacements} />}
    />
  );
};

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
      align: 'center',
      render: (row) => <OneLine text={workerText(row.lot.worker)} />,
    },
    { key: 'lineNo', header: tc.lineNo, width: '60px', align: 'center' },
    {
      key: 'lotNo',
      header: tc.lot,
      align: 'center',
      render: (row) => <OneLine text={row.lot.lotNo} />,
    },
    {
      key: 'qty',
      header: tc.qty,
      width: '80px',
      align: 'center',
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
      align: 'center',
      render: (row) => <OneLine text={row.lot.managementCode ?? t.values.empty} />,
    },
  ];

  return (
    <ListTable
      label={tb.tabs.unpicks}
      storageKey="omf-mes:shipment-schedule:columns:unpicks"
      scrollX={false}
      columns={columns}
      rows={unpicksOf(detail)}
      getRowId={(row) => String(row.lot.shipmentRequestLotId)}
      empty={<ListEmpty title={t.detail.noUnpicks} />}
    />
  );
};
