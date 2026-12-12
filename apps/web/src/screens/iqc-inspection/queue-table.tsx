import { Chip, Table, type Column, type SortState } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useMemo, useState, type ReactNode } from 'react';

import { useColumnOrder } from '../../patterns/column-grip-order';
import { CutHint } from '../../patterns/cut-hint';
import { formatQty } from '../../patterns/package-qty';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnWidths } from '../../patterns/column-resize';
import { toStatusBadge } from '../oqc-inspection/status-badge';
import { formatPlantShortDateTime } from '../../patterns/plant-time';
import { type InspectionQueueInbound, type InspectionQueueRow } from './types';
import { useUomLookup, withUom } from './uom-lookup';
import type { ItemNameLookup, NameLookup } from './reference-lookup';

const t = messages.iqcInspection.queue;
const ti = messages.iqcInboundLot.queue;
const judgmentLabels = messages.partsIqcInspection.judgment;

/** 판정 칩 색 — 합격 성공 · 불합격 오류 · 보류 주의, 모르는 코드는 중립. */
const JUDGMENT_TONE: Record<string, 'success' | 'error' | 'warning'> = {
  ACCEPTED: 'success',
  REJECTED: 'error',
  HELD: 'warning',
};

const judgmentLabel = (code: string): string => judgmentLabels[code] ?? code;

const isConfirmed = (row: InspectionQueueRow, inbound: InspectionQueueInbound): boolean =>
  inbound.confirmedAt !== null || row.statusCode === 'COMPLETED';

type InboundStatus = 'REQUESTED' | 'IN_PROGRESS' | 'CONFIRMED';

const inboundStatusOf = (
  row: InspectionQueueRow,
  inbound: InspectionQueueInbound,
): InboundStatus | null => {
  if (isConfirmed(row, inbound)) return 'CONFIRMED';
  if (row.statusCode === 'REQUESTED' || row.statusCode === 'IN_PROGRESS') return row.statusCode;
  return null;
};

const INBOUND_STATUS_TONE: Record<InboundStatus, 'idle' | 'info' | 'success'> = {
  REQUESTED: 'idle',
  IN_PROGRESS: 'info',
  CONFIRMED: 'success',
};

const InboundLotCountCell = ({
  row,
  lotCount,
}: {
  row: InspectionQueueRow;
  lotCount: number | null;
}) => {
  const uoms = useUomLookup();
  return (
    <span className="iqc-inbound-queue-one">
      {lotCount === null ? '—' : ti.lotCount(lotCount)}
      <span className="iqc-inbound-queue-sub">
        {' · ' /* ui-check-ignore: C-13 사용자 지시 표기(LOT 수 · 수량 · #274) */}
        {withUom(formatQty(row.targetQty), uoms.codeOf(row.uomId))}
      </span>
    </span>
  );
};

const InboundJudgmentCell = ({
  row,
  inbound,
}: {
  row: InspectionQueueRow;
  inbound: InspectionQueueInbound;
}) => {
  if (isConfirmed(row, inbound) && inbound.overallJudgmentCode !== null) {
    const code = inbound.overallJudgmentCode;
    return (
      <Chip variant="status" size="sm" status={JUDGMENT_TONE[code] ?? 'idle'}>
        {judgmentLabel(code)}
      </Chip>
    );
  }
  return <span className="iqc-inbound-queue-none">—</span>;
};

export const shortDateTime = (value: string): string => formatPlantShortDateTime(value) ?? value;

const shortItemName = (name: string): string =>
  name.replace(/\s*【[^】]*】\s*/g, ' ').trim() || name;

export interface QueueTableProps {
  scrollX?: boolean;
  rows: InspectionQueueRow[];
  itemNames: ItemNameLookup;
  lotNumbers: NameLookup;
  suppliers: NameLookup;
  selectedId: number | null;
  onSelect: (inspectionRequestId: number) => void;
  empty: ReactNode;
}

const columnsOf = (
  selectedId: number | null,
  onSelect: (inspectionRequestId: number) => void,
  itemNames: ItemNameLookup,
  lotNumbers: NameLookup,
  suppliers: NameLookup,
  hasInbound: boolean,
): Column<InspectionQueueRow>[] => [
  {
    key: 'statusCode',
    align: 'center',
    header: t.columns.statusCode,
    width: '72px',
    render: (row) => {
      const inboundStatus = row.inbound === null ? null : inboundStatusOf(row, row.inbound);
      if (inboundStatus !== null) {
        return (
          <Chip variant="status" size="sm" status={INBOUND_STATUS_TONE[inboundStatus]}>
            {ti.status[inboundStatus]}
          </Chip>
        );
      }
      const badge = toStatusBadge(row.statusCode, row.skipBasisCode);

      return (
        <Chip variant="status" size="sm" status={badge.tone}>
          {badge.label}
        </Chip>
      );
    },
  },
  {
    key: 'requestedAt',
    align: 'center',
    header: t.columns.requestedAt,
    width: '136px',
    sortable: true,
    sortAccessor: (row) => row.requestedAt,
    render: (row) => (
      <span className="iqc-inspection-requested-at">{shortDateTime(row.requestedAt)}</span>
    ),
  },
  ...(hasInbound
    ? []
    : [
        {
          key: 'lotId',
          header: t.columns.lotId,
          width: '260px',
          render: (row) => {
            const lotNo = lotNumbers.labelOf(row.lotId);
            const cut = lotNo.lastIndexOf('|') + 1;
            return (
              <span className="iqc-inspection-lot-cell">
                <span className="iqc-inspection-lot" title={lotNo}>
                  {cut > 0 && cut < lotNo.length ? (
                    <>
                      <span className="iqc-inspection-lot-head">{lotNo.slice(0, cut)}</span>
                      <span className="iqc-inspection-lot-tail">{lotNo.slice(cut)}</span>
                    </>
                  ) : (
                    lotNo
                  )}
                </span>
                {row.isFourMChange && (
                  <Chip variant="status" size="sm" status="warning" title={t.fourMBadgeTitle}>
                    {t.fourMBadge}
                  </Chip>
                )}
              </span>
            );
          },
        } satisfies Column<InspectionQueueRow>,
      ]),
  {
    key: 'itemCode',
    header: t.columns.itemCode,
    width: '140px',
    render: (row) => {
      const parts = itemNames.partsOf(row.itemId);
      const label = itemNames.labelOf(row.itemId);
      const code = parts === null ? label : parts.code;

      return (
        <CutHint className="iqc-queue-one-line" text={code}>
          <button
            type="button"
            className="link-cell iqc-inspection-queue-item"
            data-row-pick
            aria-current={row.inspectionRequestId === selectedId ? 'true' : undefined}
            aria-label={t.openRow(
              parts === null ? label : `${parts.name} ${parts.code}`,
              row.inspectionRequestNo,
            )}
            onClick={() => onSelect(row.inspectionRequestId)}
          >
            <span className="iqc-inspection-queue-item-code" data-cut-text>
              {code}
            </span>
          </button>
        </CutHint>
      );
    },
  },
  {
    key: 'itemName',
    header: t.columns.itemName,
    width: '200px',
    render: (row) => {
      const parts = itemNames.partsOf(row.itemId);
      if (parts === null) return t.emptyValue;
      return (
        <CutHint className="iqc-queue-one-line" text={parts.name}>
          <span className="iqc-inspection-queue-item-name" data-cut-text>
            {shortItemName(parts.name)}
          </span>
        </CutHint>
      );
    },
  },
  {
    key: 'supplier',
    header: t.columns.supplier,
    width: '150px',
    render: (row) => {
      const name = row.inbound?.supplierName ?? suppliers.labelOf(row.lotId);
      return (
        <CutHint className="iqc-queue-one-line" text={name}>
          <span className="iqc-inspection-queue-supplier" data-cut-text>
            {name}
          </span>
        </CutHint>
      );
    },
  },
  ...(hasInbound
    ? [
        {
          key: 'lotCount',
          align: 'end',
          header: ti.columns.lotCount,
          width: '140px',
          render: (row) =>
            row.inbound === null ? (
              <span className="iqc-inbound-queue-none">—</span>
            ) : (
              <InboundLotCountCell row={row} lotCount={row.inbound.lotCount} />
            ),
        } satisfies Column<InspectionQueueRow>,
      ]
    : []),
  ...(hasInbound
    ? [
        {
          key: 'overallJudgment',
          align: 'center',
          header: ti.columns.overallJudgment,
          width: '96px',
          render: (row) =>
            row.inbound === null ? (
              <span className="iqc-inbound-queue-none">—</span>
            ) : (
              <InboundJudgmentCell row={row} inbound={row.inbound} />
            ),
        } satisfies Column<InspectionQueueRow>,
      ]
    : []),
];

const CENTERED_KEYS = new Set(['lotId', 'statusCode', 'overallJudgment']);
const centered = (column: Column<InspectionQueueRow>): Column<InspectionQueueRow> => {
  const { render } = column;
  if (!CENTERED_KEYS.has(column.key) || render === undefined) return column;
  return {
    ...column,
    render: (row, index) => <span className="iqc-queue-center">{render(row, index)}</span>,
  };
};

export const QueueTable = ({
  rows,
  itemNames,
  lotNumbers,
  suppliers,
  selectedId,
  onSelect,
  empty,
  scrollX = false,
}: QueueTableProps) => {
  const [sort, setSort] = useState<SortState>({ key: 'requestedAt', direction: 'ascending' });
  const changeSort = (next: SortState | null) =>
    setSort(
      next ?? {
        key: sort.key,
        direction: sort.direction === 'ascending' ? 'descending' : 'ascending',
      },
    );
  const sortedRows = useMemo(() => {
    const byTime = [...rows].sort((a, b) =>
      a.requestedAt < b.requestedAt ? -1 : a.requestedAt > b.requestedAt ? 1 : 0,
    );
    return sort.direction === 'ascending' ? byTime : byTime.reverse();
  }, [rows, sort.direction]);
  const hasInbound = rows.some((row) => row.inbound !== null);
  const ordered = useColumnOrder(
    'omf-mes:iqc-inspection:columns:queue:order:v4',
    columnsOf(selectedId, onSelect, itemNames, lotNumbers, suppliers, hasInbound).map(centered),
  );
  const resizable = useColumnWidths('omf-mes:iqc-inspection:columns:queue:v3', ordered, {
    fitContent: scrollX,
  });
  const fit = useFitColumns(resizable.columns, { scrollX });

  return (
    <>
      <div
        ref={fit.ref}
        className="iqc-inspection-queue-rows inspection-queue-table cells-start"
        style={resizable.style}
        onClick={(event) => {
          const target = event.target as Element;
          if (target.closest('button, a, input, select, textarea') !== null) return;
          target
            .closest('tbody tr')
            ?.querySelector<HTMLButtonElement>('.iqc-inspection-queue-item')
            ?.click();
        }}
      >
        <Table
          caption={<span className="iqc-inspection-table-caption">{t.caption}</span>}
          density="compact"
          columns={fit.columns}
          rows={sortedRows}
          getRowId={(row) => String(row.inspectionRequestId)}
          sort={sort}
          onSortChange={changeSort}
          empty={empty}
        />
      </div>
    </>
  );
};
