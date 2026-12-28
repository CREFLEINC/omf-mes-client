import { Chip, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { itemSpecCell, itemSpecColumn } from '../../patterns/item-spec';
import { TraceEndTable } from '../../patterns/trace-tree/end-table';
import { stageNameOf, stockPlace } from '../../patterns/trace-tree/tree-table';
import { TraceText, iqcTone, lotStatusTone, shortDateTime } from '../../patterns/trace-tree/cells';
import { TraceSummaryCard, type SummaryFact } from '../../patterns/trace-tree/summary-card';
import { TraceWorkspace, type TraceDetailContext } from '../../patterns/trace-tree/trace-workspace';
import type { ForwardEndRow, ForwardTree } from '../../patterns/trace-tree/types';
import { hasNotFinalized, WIP_LOT_TYPE } from '../../patterns/trace-tree/graph-rows';

const t = messages.traceTree;

const qtyFormat = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 3 });

const FATE_TONE: Record<ForwardEndRow['fate'], 'error' | 'idle' | 'warning' | 'success'> = {
  SHIPPED: 'error',
  IN_STOCK: 'idle',
  PARTIAL: 'warning',
  CONSUMED_OUT: 'success',
  VOIDED: 'idle',
  WIP_PENDING: 'warning',
  FINAL_CLOSE_ESTIMATE: 'idle',
};

export const fateColumnWidth = (labels: readonly string[]): number => {
  const textWidth = (text: string): number =>
    [...text].reduce(
      (sum, char) => sum + (/[가-힣]/u.test(char) ? 11.5 : char === ' ' ? 3.5 : 7.5),
      0,
    );

  return Math.ceil(Math.max(80, ...labels.map((label) => textWidth(label) + 16 + 32)));
};

const firstWithMore = (values: readonly string[]): string =>
  values.length <= 1
    ? (values[0] ?? '')
    : `${values[0] ?? ''} ${t.summary.moreShipments(values.length - 1)}`;

const Summary = ({ tree, names, entry, stageOf }: TraceDetailContext) => {
  const forward = tree as ForwardTree;
  const root = forward.nodes.find((node) => node.nodeKey === forward.root);
  if (root?.lot === undefined) return null;
  const material = root.material;
  const item = root.item ?? entry?.row.item;
  const facts: SummaryFact[] = [
    ...(item === undefined
      ? []
      : [
          { key: 'itemCode', label: t.summary.itemCode, value: item.code, code: true },
          { key: 'itemName', label: t.summary.itemName, value: item.name, size: 'wide' as const },
          itemSpecCell({ itemCode: item.code }),
        ]),
    ...(root.qty === undefined
      ? []
      : [
          {
            key: 'qty',
            label: t.summary.qty,
            value: `${qtyFormat.format(root.qty)} ${root.uomCode ?? ''}`.trim(),
          },
        ]),
    ...(material?.inboundLotNo
      ? [{ key: 'inbound', label: t.summary.inboundLot, value: material.inboundLotNo }]
      : []),
    ...(material?.supplier
      ? [{ key: 'supplier', label: t.summary.supplier, value: material.supplier.name }]
      : []),
    ...(material?.supplierLotNo
      ? [{ key: 'supplierLot', label: t.summary.supplierLot, value: material.supplierLotNo }]
      : []),
    ...(material?.iqcJudgmentCode
      ? [
          {
            key: 'iqc',
            label: t.summary.iqc,
            value: (
              <Chip variant="status" size="sm" status={iqcTone(material.iqcJudgmentCode)}>
                {names.iqc(material.iqcJudgmentCode)}
              </Chip>
            ),
          },
        ]
      : []),
  ];
  const summary = forward.summary;
  return (
    <TraceSummaryCard
      lot={root.lot}
      kindLabel={stageNameOf(stageOf(root.nodeKey) ?? root.kind, root.lot)}
      statusName={names.lotStatus(root.lot.statusCode)}
      serialNo={entry?.serialNo ?? null}
      facts={facts}
      counts={[
        { key: 'wo', label: t.summary.workOrders, value: t.summary.count(summary.workOrderCount) },
        { key: 'end', label: t.summary.endLots, value: t.summary.count(summary.endLotCount) },
        {
          key: 'ship',
          label: t.summary.shipments,
          value: t.summary.count(summary.shippedLotCount),
        },
        {
          key: 'customers',
          label: t.summary.customers,
          value: t.summary.customersValue(summary.customerCount),
        },
        { key: 'stock', label: t.summary.stockLots, value: t.summary.count(summary.stockLotCount) },
      ]}
    />
  );
};

const isWip = (row: ForwardEndRow): boolean => row.lot.lotTypeCode === WIP_LOT_TYPE;

const columns = (
  statusName: (code: string) => string,
  rows: readonly ForwardEndRow[],
): Column<ForwardEndRow>[] => {
  const c = t.end.forward;
  const hasWip = rows.some((row) => isWip(row) || row.fate === 'WIP_PENDING');
  return [
    {
      key: 'lotNo',
      header: c.lotNo,
      width: '230px',
      align: 'center',
      render: (row) => <TraceText text={row.lot.lotNo} mono />,
    },
    {
      key: 'itemCode',
      header: c.itemCode,
      width: '120px',
      render: (row) => <TraceText text={row.item.code} />,
    },
    {
      key: 'itemName',
      header: c.itemName,
      width: '160px',
      render: (row) => <TraceText text={row.item.name} />,
    },
    itemSpecColumn((row) => ({ itemCode: row.item.code })),
    ...(hasWip
      ? [
          {
            key: 'operation',
            header: c.operation,
            align: 'center' as const,
            width: '56px',
            render: (row: ForwardEndRow) =>
              isWip(row) && row.lot.operationSeq != null ? String(row.lot.operationSeq) : '',
          },
        ]
      : []),
    {
      key: 'fate',
      header: c.fate,
      width: `${String(fateColumnWidth([...new Set(rows.map((row) => t.end.fates[row.fate]))]))}px`,
      align: 'center',
      render: (row) => (
        <span title={t.end.fates[row.fate]}>
          <Chip variant="status" size="sm" status={FATE_TONE[row.fate]}>
            {t.end.fates[row.fate]}
          </Chip>
        </span>
      ),
    },
    {
      key: 'customer',
      header: c.customer,
      width: '120px',
      render: (row) => (
        <TraceText text={firstWithMore(row.shipments.map((shipment) => shipment.customer.name))} />
      ),
    },
    {
      key: 'shipmentNo',
      header: c.shipmentNo,
      width: '130px',
      align: 'center',
      render: (row) => (
        <TraceText
          text={firstWithMore(row.shipments.map((shipment) => shipment.shipmentNo))}
          mono
        />
      ),
    },
    {
      key: 'place',
      header: c.place,
      width: '160px',
      render: (row) => (
        <TraceText
          text={firstWithMore(
            row.stock.map((stock) => stockPlace(stock.warehouse, stock.location)),
          )}
        />
      ),
    },
    ...(hasWip
      ? [
          {
            key: 'wipRemaining',
            header: c.wipRemaining,
            align: 'center' as const,
            width: '96px',
            render: (row: ForwardEndRow) =>
              row.fate === 'WIP_PENDING'
                ? `${qtyFormat.format(row.wipRemainingQty ?? row.producedQty)} ${row.uomCode}`.trim()
                : '',
          },
        ]
      : []),
    {
      key: 'shippedAt',
      header: c.shippedAt,
      align: 'center',
      width: '80px',
      render: (row) => shortDateTime(row.shipments[0]?.shippedAt ?? null, true),
    },
    {
      key: 'qty',
      header: c.qty,
      width: '96px',
      align: 'center',
      render: (row) => <TraceText text={`${qtyFormat.format(row.producedQty)} ${row.uomCode}`} />,
    },
    {
      key: 'status',
      header: c.status,
      width: '80px',
      align: 'center',
      render: (row) => (
        <Chip variant="status" size="sm" status={lotStatusTone(row.lot.statusCode)}>
          {statusName(row.lot.statusCode)}
        </Chip>
      ),
    },
  ];
};

const EndRows = ({ tree, names, activeEnd, onLocate, partial }: TraceDetailContext) => {
  const forward = tree as ForwardTree;
  return (
    <TraceEndTable
      title={t.material.endTitle}
      columns={columns(names.lotStatus, forward.endRows)}
      rows={forward.endRows}
      getRowId={(row) => String(row.lot.lotId)}
      lotNoOf={(row) => row.lot.lotNo}
      activeId={activeEnd}
      onLocate={(row) => onLocate(String(row.lot.lotId), `L:${String(row.lot.lotId)}`)}
      emptyTitle={t.material.endEmpty}
      note={t.material.endNote}
      blockedNote={hasNotFinalized(tree) ? t.end.notFinalizedForward : null}
      partial={partial}
      widthKey="omf-mes:material-trace:end:v2"
    />
  );
};

export const MaterialTraceScreen = () => (
  <TraceWorkspace
    direction="FORWARD"
    renderSummary={(context) => <Summary {...context} />}
    renderEnd={(context) => <EndRows {...context} />}
  />
);
