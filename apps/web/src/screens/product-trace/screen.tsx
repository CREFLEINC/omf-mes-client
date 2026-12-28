import { Chip, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { itemSpecCell, itemSpecColumn } from '../../patterns/item-spec';
import { TraceText, iqcTone, shortDateTime } from '../../patterns/trace-tree/cells';
import { TraceEndTable } from '../../patterns/trace-tree/end-table';
import { hasNotFinalized } from '../../patterns/trace-tree/graph-rows';
import { stageNameOf } from '../../patterns/trace-tree/tree-table';
import { TraceSummaryCard, type SummaryFact } from '../../patterns/trace-tree/summary-card';
import { TraceWorkspace, type TraceDetailContext } from '../../patterns/trace-tree/trace-workspace';
import type { BackwardEndRow, BackwardTree } from '../../patterns/trace-tree/types';

const t = messages.traceTree;

const qtyFormat = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 3 });

const rowIdOf = (row: BackwardEndRow): string =>
  `${String(row.lot.lotId)}:${row.workOrder.workOrderNo}`;

const Summary = ({ tree, names, entry, stageOf }: TraceDetailContext) => {
  const backward = tree as BackwardTree;
  const rootNode = backward.nodes.find((node) => node.nodeKey === backward.root);
  const lotNode =
    rootNode?.lot !== undefined
      ? rootNode
      : backward.nodes.find((node) => node.nodeKey === `L:${String(rootNode?.lotId ?? '')}`);
  if (lotNode?.lot === undefined) return null;
  const shipments = backward.rootShipments;
  const first = shipments[0];
  const uom = lotNode.uomCode ?? '';
  const facts: SummaryFact[] = [
    ...(lotNode.item === undefined
      ? []
      : [
          { key: 'itemCode', label: t.summary.itemCode, value: lotNode.item.code, code: true },
          {
            key: 'itemName',
            label: t.summary.itemName,
            value: lotNode.item.name,
            size: 'wide' as const,
          },
          itemSpecCell({ itemCode: lotNode.item.code }),
        ]),
    ...(lotNode.qty === undefined
      ? []
      : [
          {
            key: 'qty',
            label: t.summary.qty,
            value: `${qtyFormat.format(lotNode.qty)} ${uom}`.trim(),
          },
        ]),
    ...(first === undefined
      ? []
      : [
          {
            key: 'shipmentNo',
            label: t.summary.shipmentNo,
            value:
              shipments.length > 1
                ? `${first.shipmentNo} ${t.summary.moreShipments(shipments.length - 1)}`
                : first.shipmentNo,
          },
          { key: 'customer', label: t.summary.customer, value: first.customer.name },
          {
            key: 'shippedAt',
            label: t.summary.shippedAt,
            value: shortDateTime(first.shippedAt, true),
          },
          {
            key: 'shipmentQty',
            label: t.summary.shipmentQty,
            value: `${qtyFormat.format(first.qty)} ${uom}`.trim(),
          },
        ]),
  ];
  const summary = backward.summary;
  return (
    <TraceSummaryCard
      lot={lotNode.lot}
      kindLabel={stageNameOf(stageOf(lotNode.nodeKey) ?? lotNode.kind, lotNode.lot)}
      statusName={names.lotStatus(lotNode.lot.statusCode)}
      serialNo={rootNode?.serialNo ?? entry?.serialNo ?? null}
      facts={facts}
      counts={[
        { key: 'raw', label: t.summary.rawLots, value: t.summary.count(summary.rawLotCount) },
        {
          key: 'suppliers',
          label: t.summary.suppliers,
          value: t.summary.suppliersValue(summary.supplierCount),
        },
        { key: 'wo', label: t.summary.workOrders, value: t.summary.count(summary.workOrderCount) },
      ]}
    />
  );
};

const columns = (iqcName: (code: string) => string): Column<BackwardEndRow>[] => {
  const c = t.end.backward;
  return [
    {
      key: 'lotNo',
      header: c.lotNo,
      width: '300px',
      align: 'center',
      render: (row) => <TraceText text={row.lot.lotNo} mono />,
    },
    {
      key: 'itemCode',
      header: c.itemCode,
      width: '160px',
      render: (row) => <TraceText text={row.item.code} />,
    },
    {
      key: 'itemName',
      header: c.itemName,
      width: '260px',
      render: (row) => <TraceText text={row.item.name} />,
    },
    itemSpecColumn((row) => ({ itemCode: row.item.code })),
    {
      key: 'supplier',
      header: c.supplier,
      width: '200px',
      render: (row) => <TraceText text={row.supplier?.name ?? ''} />,
    },
    {
      key: 'supplierLot',
      header: c.supplierLot,
      width: '150px',
      align: 'center',
      render: (row) => <TraceText text={row.supplierLotNo ?? ''} mono />,
    },
    {
      key: 'receivedAt',
      header: c.receivedAt,
      align: 'center',
      width: '90px',
      render: (row) =>
        row.inboundLot === null ? '' : shortDateTime(row.inboundLot.receivedDate, true),
    },
    {
      key: 'iqc',
      header: c.iqc,
      width: '76px',
      align: 'center',
      render: (row) => {
        const code = row.inboundLot?.iqcJudgmentCode ?? null;
        return code === null ? (
          ''
        ) : (
          <Chip variant="status" size="sm" status={iqcTone(code)}>
            {iqcName(code)}
          </Chip>
        );
      },
    },
    {
      key: 'workOrder',
      header: c.workOrder,
      width: '170px',
      align: 'center',
      render: (row) => <TraceText text={row.workOrder.workOrderNo} mono />,
    },
    {
      key: 'qty',
      header: c.qty,
      width: '120px',
      align: 'center',
      render: (row) =>
        row.consumedQty === null ? (
          ''
        ) : (
          <TraceText text={`${qtyFormat.format(row.consumedQty)} ${row.uomCode}`} />
        ),
    },
  ];
};

const EndRows = ({ tree, names, activeEnd, onLocate, partial }: TraceDetailContext) => {
  const backward = tree as BackwardTree;
  return (
    <TraceEndTable
      title={t.product.endTitle}
      columns={columns(names.iqc)}
      rows={backward.endRows}
      getRowId={rowIdOf}
      lotNoOf={(row) => row.lot.lotNo}
      activeId={activeEnd}
      onLocate={(row) => onLocate(rowIdOf(row), `L:${String(row.lot.lotId)}`)}
      emptyTitle={t.product.endEmpty}
      note={t.product.endNote}
      blockedNote={hasNotFinalized(tree) ? t.end.notFinalizedBackward : null}
      partial={partial}
      widthKey="omf-mes:product-trace:end:v3"
    />
  );
};

export const ProductTraceScreen = () => (
  <TraceWorkspace
    direction="BACKWARD"
    renderSummary={(context) => <Summary {...context} />}
    renderEnd={(context) => <EndRows {...context} />}
  />
);
