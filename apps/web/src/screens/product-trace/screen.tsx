/**
 * W-02-14 제품 기준 역추적(피처 015, omf-all-around#355) — 「이 제품(LOT·출하·시리얼)에 어떤 자재가 어느 공급사에서
 * 들어왔나」.
 * 유형: T-W-A 조회형 — 위 조건 줄, 왼쪽 LOT 목록(최근 100 — LOT 마다 출하일, 없으면 제품 창고 입고일 · 고객 + 출하일 조건 ·
 *       스캔 누적), 오른쪽 고른 LOT 하나의 요약(그 LOT 의 출하) · LOT 계보(W/O → 투입 자재 → 반제품이면 그 자재까지 →
 *       입하 LOT · 공급사) · 투입 원자재 LOT(최종 LOT 목록). 틀은 `patterns/trace-tree`.
 * 이탈: W-02-13 과 같다(C-6 [최근 목록으로] · 스캔 Enter, 한 칸에 값 하나 · 한 줄 · 긴 글은 글자 줄임, 계보 ·
 *       최종 LOT 표 가로 구름).
 */
import { Chip, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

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
  /* 시리얼로 들어오면 뿌리가 시리얼이다 — 요약은 그 아래 LOT 이다. */
  const rootNode = backward.nodes.find((node) => node.nodeKey === backward.root);
  const lotNode =
    rootNode?.lot !== undefined
      ? rootNode
      : backward.nodes.find((node) => node.nodeKey === `L:${String(rootNode?.lotId ?? '')}`);
  if (lotNode?.lot === undefined) return null;
  const shipments = backward.rootShipments;
  const first = shipments[0];
  const uom = lotNode.uomCode ?? '';
  /* 한 칸에 값 하나(사용자 지시 2026-12-08) — 출하가 둘 이상이면 출하번호 뒤에 「외 n건」, 나머지 칸은 첫 출하. */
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

/**
 * 투입 원자재 LOT 칸 — 한 칸에 값 하나(사용자 지시 2026-12-08): 자재 LOT · 품목코드 · 품목명 · 공급사 · 공급사 LOT · 입하 LOT ·
 * 입하일 · IQC · 투입 W/O · 투입량.
 */
const columns = (iqcName: (code: string) => string): Column<BackwardEndRow>[] => {
  const c = t.end.backward;
  return [
    {
      key: 'lotNo',
      header: c.lotNo,
      width: '230px',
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
    {
      key: 'supplier',
      header: c.supplier,
      width: '120px',
      render: (row) => <TraceText text={row.supplier?.name ?? ''} />,
    },
    {
      key: 'supplierLot',
      header: c.supplierLot,
      width: '120px',
      render: (row) => <TraceText text={row.supplierLotNo ?? ''} mono />,
    },
    {
      key: 'inboundLot',
      header: c.inboundLot,
      width: '130px',
      render: (row) => <TraceText text={row.inboundLot?.inboundLotNo ?? ''} mono />,
    },
    {
      key: 'receivedAt',
      header: c.receivedAt,
      align: 'center',
      width: '80px',
      render: (row) =>
        row.inboundLot === null ? '' : shortDateTime(row.inboundLot.receivedDate, true),
    },
    {
      key: 'iqc',
      header: c.iqc,
      align: 'center',
      width: '76px',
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
      width: '130px',
      render: (row) => <TraceText text={row.workOrder.workOrderNo} mono />,
    },
    {
      key: 'qty',
      header: c.qty,
      width: '96px',
      align: 'end',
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
      widthKey="omf-mes:product-trace:end:v2"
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
