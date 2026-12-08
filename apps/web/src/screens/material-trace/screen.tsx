/**
 * W-02-13 자재 기준 생산 추적(피처 015, omf-all-around#355) — 「이 자재 LOT 이 어느 제품에 들어가 어느 고객에게 나갔나」.
 * 유형: T-W-A 조회형 — 위 조건 줄, 왼쪽 LOT 목록(최근 100 · 공급사 + 입하일 조건 · 스캔 누적), 오른쪽 고른 LOT 하나의
 *       요약 · LOT 계보(반제품을 지나 출하 · 재고까지) · 영향 제품 LOT(최종 LOT 목록). 틀은 `patterns/trace-tree`.
 * 이탈: C-6 조회 조건 줄에 [초기화] 대신 [최근 목록으로](목록 상태를 지움, FR-024)를 두고 번호 칸은 Enter · 스캔으로
 *       바로 찾는다(LOT 상태 조회와 같다). 표는 한 칸에 값 하나 · 한 줄이고 긴 글은 글자를 줄인다(사용자 지시 2026-12-08 —
 *       종전 「LOT 번호 + 아래 줄」 두 줄 칸과 묶은 칸을 걷음). 계보 · 최종 LOT 표는 상세 창 안에서 가로로 구를 수 있다.
 */
import { Chip, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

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
  /* 피처 016 — 다음 공정에 아직 투입되지 않은 반제품. 소진도 재고도 아니다. */
  WIP_PENDING: 'warning',
  /* 피처 017 — 계약 값 목록에만 있고 서버 최종 줄 계산은 내지 않는다. 오면 중립으로 보인다. */
  FINAL_CLOSE_ESTIMATE: 'idle',
};

/**
 * 현황 칸 폭(px) — 지금 언어의 가장 긴 운명 이름 칩이 잘리지 않게(피처 016 실제 앱 확인 2026-11-26: 80px 에서
 * 「다음 공정 투입 전」이 「다음 공정 투」로 잘림). 칩 글(12px)의 어림 폭: 한글 11.5 · 빈칸 3.5 · 그 밖 7.5px(vi 성조 글자),
 * 칩 안쪽 여백 16 + 칸 여백 32(실측). 너무 좁게 어림하지 않게 올림한다.
 */
export const fateColumnWidth = (labels: readonly string[]): number => {
  const textWidth = (text: string): number =>
    [...text].reduce(
      (sum, char) => sum + (/[가-힣]/u.test(char) ? 11.5 : char === ' ' ? 3.5 : 7.5),
      0,
    );

  return Math.ceil(Math.max(80, ...labels.map((label) => textWidth(label) + 16 + 32)));
};

/** 첫 값 + 「외 n건」(R-3 — 출하가 둘 이상이면 화면은 줄이고 파일은 출하마다 한 줄). */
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

/**
 * 영향 제품 LOT 칸 — 한 칸에 값 하나(사용자 지시 2026-12-08): 제품 LOT · 품목코드 · 품목명 · (공정) · 현황 · 고객 · 출하번호 ·
 * 창고 위치 · (남은 수량) · 출하일 · 수량 · 상태. 출하 · 재고가 둘 이상이면 첫 값 뒤에 「외 n건」(R-3 — 파일은 출하마다 한 줄).
 * 공정 · 남은 수량은 투입 전 반제품(피처 016 `WIP_PENDING`)이 있을 때만 — 남은 수량은 서버가 센 `wipRemainingQty`, 받지
 * 못했으면 실적 전량.
 */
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
    ...(hasWip
      ? [
          {
            key: 'operation',
            header: c.operation,
            align: 'end' as const,
            width: '56px',
            render: (row: ForwardEndRow) =>
              isWip(row) && row.lot.operationSeq != null ? String(row.lot.operationSeq) : '',
          },
        ]
      : []),
    {
      key: 'fate',
      header: c.fate,
      align: 'center',
      /*
       * 지금 목록에 실제로 나온 운명들 기준 — 모든 운명의 최장(vi 「Xuất hàng, tồn kho」 등)으로 잡으면 상세 창(1440)에서
       * 뒤 칸이 밀렸다(2차 확인 2026-11-26).
       */
      width: `${String(fateColumnWidth([...new Set(rows.map((row) => t.end.fates[row.fate]))]))}px`,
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
            align: 'end' as const,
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
      align: 'end',
      render: (row) => <TraceText text={`${qtyFormat.format(row.producedQty)} ${row.uomCode}`} />,
    },
    {
      key: 'status',
      header: c.status,
      align: 'center',
      width: '80px',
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
