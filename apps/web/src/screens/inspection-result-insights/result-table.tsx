import { type Column, EmptyState, type SortState, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { useColumnOrder } from '../../patterns/column-grip-order';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnWidths } from '../../patterns/column-resize';
import { lookupDisplayLabelWithInactive, type LookupSource } from '../../patterns/lookup-display';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { splitCodeName } from '../../patterns/split-code-name';
import type { InspectionResultTreeRow } from './reinspection-chain';
import { useItemNames } from './item-names';
import { useUomCodeOf } from './uoms';

const t = messages.inspectionResultInsights.overview;
const EMPTY = t.unknown;

export const lotCellOf = (result: {
  lotNo?: string | null;
  inboundLotNo?: string | null;
}): string => result.lotNo ?? result.inboundLotNo ?? EMPTY;

const dateTime = (value: string): string => formatPlantDateTime(value) ?? value;
const number = (value: number): string => new Intl.NumberFormat('ko-KR').format(value);

interface ResultTableProps {
  rows: InspectionResultTreeRow[];
  labels: { item: LookupSource; judgment: LookupSource };
  sort: SortState;
  onSortChange: (sort: SortState | null) => void;
  selectedId: number | null;
  onSelect: (inspectionResultId: number) => void;
  scrollX: boolean;
  isBusy: boolean;
}

export const ResultTable = ({
  rows,
  labels,
  sort,
  onSortChange,
  selectedId,
  onSelect,
  scrollX,
  isBusy,
}: ResultTableProps) => {
  const uomCodeOf = useUomCodeOf();
  const itemNames = useItemNames(rows.map((row) => row.result.itemId));
  const itemPartsOf = (row: InspectionResultTreeRow): { code: string; name: string } => {
    const named = row.result.itemId === undefined ? undefined : itemNames.get(row.result.itemId);
    return named === undefined
      ? splitCodeName(lookupDisplayLabelWithInactive(labels.item, row.result.itemId), EMPTY)
      : { code: named.code, name: named.name };
  };
  const columns: Column<InspectionResultTreeRow>[] = [
    {
      key: 'overallJudgmentCode',
      header: t.columns.judgment,
      align: 'center',
      width: '110px',
      render: (row) =>
        lookupDisplayLabelWithInactive(labels.judgment, row.result.overallJudgmentCode),
    },
    {
      key: 'inspectionTypeCode',
      header: t.columns.inspectionType,
      align: 'center',
      width: '90px',
      render: (row) => row.result.inspectionTypeCode ?? EMPTY,
    },
    {
      key: 'inspectionRequestNo',
      header: t.columns.inspectionRequestNo,
      align: 'start',
      width: '180px',
      sortable: true,
      render: (row) => (
        <span
          className="tree-toggle inspection-results-request-no"
          data-depth={row.depth}
          style={{ paddingInlineStart: `${String(row.depth)}rem` }}
          title={row.result.inspectionRequestNo ?? EMPTY}
          data-row-pick
          aria-current={row.result.inspectionResultId === selectedId ? 'true' : undefined}
        >
          {row.result.inspectionRequestNo ?? EMPTY}
        </span>
      ),
    },
    {
      key: 'item',
      header: t.columns.itemCode,
      align: 'start',
      width: '110px',
      render: (row) => itemPartsOf(row).code,
    },
    {
      key: 'itemName',
      header: t.columns.itemName,
      align: 'start',
      width: '150px',
      render: (row) => itemPartsOf(row).name,
    },
    {
      key: 'rejectedQty',
      header: t.columns.quantities,
      align: 'end',
      width: '200px',
      sortable: true,
      render: (row) => {
        const quantities = `${number(row.result.inspectedQty)} / ${number(row.result.acceptedQty)} / ${number(row.result.rejectedQty)}`;
        const unit = uomCodeOf(row.result.uomId);
        return unit === null ? quantities : `${quantities} ${unit}`;
      },
    },
    {
      key: 'lotNo',
      header: t.columns.lotNo,
      align: 'start',
      width: '280px',
      render: (row) => lotCellOf(row.result),
    },
    {
      key: 'inspector',
      header: t.columns.inspector,

      width: '150px',
      render: (row) => row.result.inspectorName ?? EMPTY,
    },
    {
      key: 'inspectedAt',
      header: t.columns.inspectedAt,
      align: 'center',
      width: '220px',
      sortable: true,
      render: (row) =>
        row.cycleLabel === null
          ? t.inspectedAtWithRound(dateTime(row.result.inspectedAt), row.result.inspectionRound)
          : t.inspectedAtWithCycle(dateTime(row.result.inspectedAt), row.cycleLabel),
    },
  ];
  const ordered = useColumnOrder('omf-mes:inspection-results:columns:list:order:v2', columns);
  const resizable = useColumnWidths('omf-mes:inspection-results:columns:list', ordered, {
    fitContent: scrollX,
  });
  const fit = useFitColumns(resizable.columns, { scrollX });

  return (
    <div
      ref={fit.ref}
      className="wide-table inspection-results-table inspection-results-list inspection-queue-table"
      style={resizable.style}
      aria-busy={isBusy}
      onClick={(event) => {
        const target = event.target as Element;
        if (target.closest('button, a, input, select, textarea') !== null) return;
        const row = target.closest('tbody tr');
        if (row === null || row.parentElement === null) return;
        const picked = rows[Array.from(row.parentElement.children).indexOf(row)];
        if (picked !== undefined) onSelect(picked.result.inspectionResultId);
      }}
    >
      <Table
        density="compact"
        caption={t.caption}
        columns={fit.columns}
        rows={rows}
        getRowId={(row) => String(row.result.inspectionResultId)}
        sort={sort}
        onSortChange={onSortChange}
        empty={<EmptyState size="sm" title={t.empty} />}
      />
    </div>
  );
};
