import { AlertBanner, Button, Chip, Icon, Table, type Column } from '@crefle/web-ui';
import { messages, named } from '@omf-mes/i18n';
import { useEffect, useId, type CSSProperties } from 'react';

import { useColumnWidths } from '../column-resize';
import { useFitFont } from '../fit-line';
import { TraceText, iqcTone, lotStatusTone, shortDateTime } from './cells';
import {
  anyExpanded,
  blockedWorkOrders,
  canToggleAll,
  closeBundle,
  collapseAll,
  expandAll,
  openBundle,
  toggleRow,
  visibleRows,
  type Lineage,
  type LineageLine,
  type LineageStage,
  type TreeView,
  type VisibleRow,
} from './graph-rows';

const t = messages.traceTree.tree;

export interface TraceNames {
  lotStatus: (code: string) => string;
  workOrderStatus: (code: string) => string;
  iqc: (code: string) => string;
}

const qtyFormat = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 3 });
const qtyText = (qty: number | null | undefined, uom: string | null | undefined): string =>
  qty === null || qty === undefined ? '' : `${qtyFormat.format(qty)} ${uom ?? ''}`.trim();

export const stockPlace = (
  warehouse: { name: string; code: string },
  location: { name: string; code: string } | undefined,
): string =>
  location === undefined
    ? named(warehouse.name, warehouse.code)
    : `${named(warehouse.name, warehouse.code)} / ${named(location.name, location.code)}`;

export const stageNameOf = (
  stage: LineageStage,
  lot: { operationSeq?: number | null } | undefined,
): string => {
  const name = t.stages[stage];
  const seq = lot?.operationSeq ?? null;

  return stage === 'SEMI_LOT' && seq !== null ? t.stageOperation(name, seq) : name;
};

export const workOrderOperationOf = (line: LineageLine): string | null => {
  const seq = line.node?.workOrder?.operationSeq ?? null;

  return seq === null ? null : t.workOrderOperation(seq);
};

const stageLabelOf = (line: LineageLine): string => {
  const name = stageNameOf(line.stage, line.node?.lot);
  const operation = workOrderOperationOf(line);

  return operation === null ? name : `${name} ${operation}`;
};

const INDENT_CAP = 5;

export const numberOf = (line: LineageLine): string => {
  const node = line.node;
  if (node === undefined) return line.nodeKey;
  return (
    node.lot?.lotNo ??
    node.workOrder?.workOrderNo ??
    node.shipment?.shipmentNo ??
    node.serialNo ??
    node.inboundLot?.inboundLotNo ??
    line.nodeKey
  );
};

export const warehouseOf = (line: LineageLine): string =>
  [
    ...new Set(
      line.stocks.flatMap((stock) => (stock.warehouse === undefined ? [] : [stock.warehouse.code])),
    ),
  ].join(', ');

const partnerOf = (line: LineageLine): string => {
  const node = line.node;
  if (node === undefined) return '';
  if (node.kind === 'SHIPMENT') return node.shipment?.customer.name ?? '';
  if (node.kind === 'INBOUND_LOT') return node.inboundLot?.supplier.name ?? '';
  return node.material?.supplier?.name ?? '';
};

export const matchedOf = (line: LineageLine): { qty: string; method: string } | null => {
  const edge = line.edge;
  if (edge === null || edge.materialQty === null || edge.materialQty === undefined) return null;
  const uom = edge.materialUomCode ?? line.node?.uomCode ?? null;
  const code = edge.allocationMethodCode ?? null;
  return {
    qty: t.matched(qtyText(edge.materialQty, uom)),
    method: t.estimated(code === null ? t.methodUnknown : t.methods[code]),
  };
};

const qtyOf = (line: LineageLine): string => {
  const matched = matchedOf(line);
  if (matched !== null) return matched.qty;
  const uom = line.node?.uomCode ?? line.parent?.node?.uomCode ?? null;
  const edge = line.edge;
  const value = qtyText(edge === null ? line.node?.qty : edge.qty, uom);
  if (value === '' || edge === null) return value;
  if (edge.kind === 'CONSUMED') return t.consumed(value);
  if (edge.kind === 'PRODUCED_BY') return t.produced(value);
  return value;
};

const atOf = (line: LineageLine): string => {
  const node = line.node;
  if (line.edge?.firstAt !== undefined) return shortDateTime(line.edge.firstAt);
  if (node === undefined) return '';
  switch (node.kind) {
    case 'MATERIAL_LOT': {
      const at = node.material?.receivedAt ?? null;
      return at === null ? '' : t.received(shortDateTime(at, true));
    }
    case 'PRODUCTION_LOT':
      return shortDateTime(node.producedAt ?? null);
    case 'SPLIT_LOT':
      return shortDateTime(node.split?.splitAt ?? null);
    case 'SHIPMENT':
      return shortDateTime(node.shipment?.shippedAt ?? null);
    case 'INBOUND_LOT':
      return node.inboundLot === undefined
        ? ''
        : t.received(shortDateTime(node.inboundLot.receivedDate));
    case 'SERIAL':
    case 'COMPONENT_SERIAL':
      return node.producedAt === null || node.producedAt === undefined
        ? ''
        : shortDateTime(node.producedAt);
    default:
      return '';
  }
};

const noteOf = (line: LineageLine): string => {
  const node = line.node;
  if (node === undefined) return '';
  if (node.kind === 'SPLIT_LOT') {
    if (node.split === undefined) return '';
    return node.split.goodsIssueNo === null
      ? t.separatedNote
      : t.splitNote(node.split.goodsIssueNo, node.split.lineNo);
  }
  const material = node.material;
  if (material !== undefined) {
    return [
      material.supplier === null ? null : named(material.supplier.name, material.supplier.code),
      material.supplierLotNo === null ? null : t.supplierLotNote(material.supplierLotNo),
    ]
      .filter((part): part is string => part !== null && part !== '')
      .join(', ');
  }
  return '';
};

const StatusCell = ({ line, names }: { line: LineageLine; names: TraceNames }) => {
  const node = line.node;
  if (node === undefined) return null;
  if (node.lot !== undefined) {
    return (
      <Chip variant="status" size="sm" status={lotStatusTone(node.lot.statusCode)}>
        {names.lotStatus(node.lot.statusCode)}
      </Chip>
    );
  }
  if (node.workOrder !== undefined) {
    return (
      <Chip variant="status" size="sm" status="idle">
        {names.workOrderStatus(node.workOrder.statusCode)}
      </Chip>
    );
  }
  if (node.kind === 'SHIPMENT') {
    return (
      <Chip variant="status" size="sm" status="info">
        {t.shipped}
      </Chip>
    );
  }
  const judgment = node.inboundLot?.iqcJudgmentCode ?? null;
  if (judgment !== null) {
    return (
      <Chip variant="status" size="sm" status={iqcTone(judgment)}>
        {t.iqc(names.iqc(judgment))}
      </Chip>
    );
  }
  return null;
};

const FinalizeChip = ({ line }: { line: LineageLine }) => {
  const workOrder = line.node?.workOrder;
  if (workOrder === undefined) return null;
  const notFinalized = workOrder.traceBlockedCode === 'NOT_FINALIZED';
  if (!notFinalized && workOrder.finalized !== true) return null;
  return (
    <Chip variant="status" size="sm" status={notFinalized ? 'warning' : 'idle'}>
      {notFinalized ? t.finalizeChips.notFinalized : t.finalizeChips.finalized}
    </Chip>
  );
};

const indent = (depth: number): CSSProperties =>
  ({ '--trace-depth': Math.min(depth, INDENT_CAP) }) as CSSProperties;

const minWidthOf = (columns: readonly Column<VisibleRow>[]): number =>
  columns.reduce((sum, column) => sum + Number.parseFloat(String(column.width ?? '0')), 0);

const hasFinalizeInfo = (lineage: Lineage): boolean =>
  lineage.all.some((line) => {
    const workOrder = line.node?.workOrder;
    return (
      workOrder !== undefined &&
      (workOrder.traceBlockedCode === 'NOT_FINALIZED' || workOrder.finalized === true)
    );
  });

export interface TraceLotRef {
  lotId: number;
  lotNo: string;
  lotTypeCode: string;
}

const NumberCell = ({
  number,
  note,
  action,
}: {
  number: string;
  note: string;
  action: { label: string; open: () => void } | null;
}) => {
  const buttonRef = useFitFont<HTMLButtonElement>(number);
  if (action === null) {
    return (
      <span className="trace-tree-no" title={note === '' ? undefined : note}>
        <TraceText text={number} mono />
      </span>
    );
  }
  return (
    <button
      ref={buttonRef}
      type="button"
      className="trace-tree-no trace-tree-link mono-cell"
      title={note === '' ? action.label : `${action.label}\n${note}`}
      onClick={action.open}
    >
      {number}
    </button>
  );
};

export interface TraceTreeTableProps {
  lineage: Lineage;
  view: TreeView;
  onViewChange: (view: TreeView) => void;
  lotAction: (lot: TraceLotRef) => { label: string; open: () => void } | null;
  names: TraceNames;
  widthKey: string;
}

export const TraceTreeTable = ({
  lineage,
  view,
  onViewChange,
  lotAction,
  names,
  widthKey,
}: TraceTreeTableProps) => {
  const rows = visibleRows(lineage, view);
  const blockedId = useId();
  const tableId = useId();
  const hasMatched = lineage.all.some((line) => matchedOf(line) !== null);
  const hasFinalize = hasFinalizeInfo(lineage);
  const hasStock = lineage.all.some((line) => line.stocks.length > 0);
  const expanded = anyExpanded(lineage, view);
  const blocked = blockedWorkOrders(lineage);

  useEffect(() => {
    if (view.located === null) return;
    const target = document.getElementById(`${tableId}-${view.located}`);
    target?.scrollIntoView?.({ block: 'center' });
  }, [view.located, tableId]);

  const stageCell = (row: VisibleRow) => {
    if (row.type === 'more') {
      return (
        <span className="trace-tree-cell" style={indent(row.depth)}>
          <span className="trace-tree-spacer" aria-hidden="true" />
          <Button
            variant="text"
            size="sm"
            leadingIcon={<Icon name="expand_more" size={18} />}
            onClick={() => onViewChange(openBundle(view, row.bundleKey))}
          >
            {t.more(row.next, row.remaining)}
          </Button>
        </span>
      );
    }
    if (row.type === 'bundle') {
      const label = t.bundle(t.stages[row.kind], row.count);
      return (
        <span className="trace-tree-cell trace-tree-bundle" style={indent(row.depth)}>
          <button
            type="button"
            className="trace-tree-toggle"
            aria-expanded={row.open}
            aria-label={row.open ? t.collapse(label) : t.expand(label)}
            onClick={() =>
              onViewChange(row.open ? closeBundle(view, row.key) : openBundle(view, row.key))
            }
          >
            <Icon name={row.open ? 'expand_more' : 'chevron_right'} size={18} />
          </button>
          <span className="trace-tree-stage" data-stage="BUNDLE" title={label}>
            {label}
          </span>
        </span>
      );
    }
    const line = row.line;
    const number = numberOf(line);
    return (
      <span
        id={`${tableId}-${row.key}`}
        className={`trace-tree-cell${row.located ? ' is-located' : ''}`}
        style={indent(row.depth)}
      >
        {row.expandable ? (
          <button
            type="button"
            className="trace-tree-toggle"
            aria-expanded={row.expanded}
            aria-label={row.expanded ? t.collapse(number) : t.expand(number)}
            onClick={() => onViewChange(toggleRow(view, row.key))}
          >
            <Icon name={row.expanded ? 'expand_more' : 'chevron_right'} size={18} />
          </button>
        ) : (
          <span className="trace-tree-spacer" aria-hidden="true" />
        )}
        {row.depth > INDENT_CAP && (
          <span className="trace-tree-depth" title={t.depth(row.depth)}>
            {row.depth}
          </span>
        )}
        <span className="trace-tree-stage" data-stage={line.stage} title={stageLabelOf(line)}>
          {stageLabelOf(line)}
        </span>
        {line.mark === 'duplicate' && (
          <span className="trace-tree-flag" title={t.duplicate}>
            <Icon name="content_copy" size={14} />
            <span className="visually-hidden">{t.duplicate}</span>
          </span>
        )}
        {line.mark === 'cycle' && (
          <span className="trace-tree-flag is-cycle" title={t.cycle}>
            <Icon name="sync_problem" size={16} />
            <span className="visually-hidden">{t.cycle}</span>
          </span>
        )}
        {row.located && (
          <span className="trace-tree-located" title={t.located}>
            <Icon name="my_location" size={16} />
            <span className="visually-hidden">{t.located}</span>
          </span>
        )}
      </span>
    );
  };

  const nodeText = (row: VisibleRow, pick: (line: LineageLine) => string, mono = false) =>
    row.type === 'node' ? <TraceText text={pick(row.line)} mono={mono} /> : '';

  const columns: Column<VisibleRow>[] = [
    { key: 'stage', header: t.columns.stage, width: '190px', render: stageCell },
    {
      key: 'number',
      header: t.columns.number,
      width: '300px',
      render: (row) =>
        row.type === 'node' ? (
          <NumberCell
            number={numberOf(row.line)}
            note={noteOf(row.line)}
            action={
              row.line.node?.lot !== undefined && row.line.depth > 0
                ? lotAction(row.line.node.lot)
                : null
            }
          />
        ) : (
          ''
        ),
    },
    {
      key: 'itemCode',
      header: t.columns.itemCode,
      width: '160px',
      render: (row) => nodeText(row, (line) => line.node?.item?.code ?? ''),
    },
    {
      key: 'itemName',
      header: t.columns.itemName,
      width: '260px',
      render: (row) => nodeText(row, (line) => line.node?.item?.name ?? ''),
    },
    {
      key: 'partner',
      header: t.columns.partner,
      width: '200px',
      render: (row) => nodeText(row, partnerOf),
    },
    {
      key: 'qty',
      header: t.columns.qty,
      width: '120px',
      align: 'end',
      render: (row) => {
        const text =
          row.type === 'node'
            ? qtyOf(row.line)
            : row.type === 'bundle'
              ? qtyText(row.qty, row.uomCode)
              : '';
        return <TraceText text={text} />;
      },
    },
    ...(hasStock
      ? [
          {
            key: 'warehouse',
            header: t.columns.warehouse,
            width: '96px',
            render: (row: VisibleRow) => nodeText(row, warehouseOf),
          },
        ]
      : []),
    ...(hasMatched
      ? [
          {
            key: 'method',
            header: t.columns.method,
            width: '136px',
            render: (row: VisibleRow) => nodeText(row, (line) => matchedOf(line)?.method ?? ''),
          },
        ]
      : []),
    {
      key: 'at',
      align: 'center',
      header: t.columns.at,
      width: '110px',
      render: (row) => nodeText(row, atOf),
    },
    {
      key: 'status',
      align: 'center',
      header: t.columns.status,
      width: '96px',
      render: (row) => (row.type === 'node' ? <StatusCell line={row.line} names={names} /> : ''),
    },
    ...(hasFinalize
      ? [
          {
            key: 'finalize',
            align: 'center' as const,
            header: t.columns.finalize,
            width: '104px',
            render: (row: VisibleRow) =>
              row.type === 'node' ? <FinalizeChip line={row.line} /> : '',
          },
        ]
      : []),
  ];

  const resizable = useColumnWidths(widthKey, columns, { fitContent: true });

  return (
    <section className="trace-tree-panel" aria-labelledby={`${tableId}-title`}>
      <div className="trace-tree-panel-head">
        <h3 className="subsection-title" id={`${tableId}-title`}>
          {t.title}
        </h3>
        <span className="trace-tree-panel-actions">
          {expanded ? (
            <Button
              variant="outlined"
              size="sm"
              leadingIcon={<Icon name="unfold_less" size={18} />}
              onClick={() => onViewChange(collapseAll(lineage))}
            >
              {t.collapseAll}
            </Button>
          ) : (
            <Button
              variant="outlined"
              size="sm"
              leadingIcon={<Icon name="unfold_more" size={18} />}
              disabled={!lineage.canExpandAll || !canToggleAll(lineage)}
              aria-describedby={lineage.canExpandAll ? undefined : blockedId}
              onClick={() => onViewChange(expandAll(lineage))}
            >
              {t.expandAll}
            </Button>
          )}
        </span>
      </div>
      {blocked !== null && (
        <AlertBanner variant="warning" title={t.blockedTitle}>
          {t.blockedBody(t.workOrderList(blocked.workOrderNos), blocked.forward)}
        </AlertBanner>
      )}
      <div
        className="trace-tree-table"
        style={
          {
            ...resizable.style,
            '--trace-table-min': `${String(minWidthOf(resizable.columns))}px`,
          } as CSSProperties
        }
      >
        <Table
          density="compact"
          zebra={false}
          caption={<span className="visually-hidden">{t.caption}</span>}
          columns={resizable.columns}
          rows={rows}
          getRowId={(row) => row.key}
        />
      </div>
      {!lineage.canExpandAll && (
        <p id={blockedId} className="field-note">
          {t.bigNote} {t.expandAllBlocked}
        </p>
      )}
    </section>
  );
};
