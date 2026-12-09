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

/** 창고 · 위치 — 엑셀과 같은 「창고 이름 (코드) / 위치 이름 (코드)」. */
export const stockPlace = (
  warehouse: { name: string; code: string },
  location: { name: string; code: string } | undefined,
): string =>
  location === undefined
    ? named(warehouse.name, warehouse.code)
    : `${named(warehouse.name, warehouse.code)} / ${named(location.name, location.code)}`;

/**
 * 계보 단계 이름 — 공정 반제품(피처 016)은 「반제품 LOT · 공정 10」처럼 만든 공정 순번을 붙인다. 요약 칸도 같은 이름.
 */
export const stageNameOf = (
  stage: LineageStage,
  lot: { operationSeq?: number | null } | undefined,
): string => {
  const name = t.stages[stage];
  const seq = lot?.operationSeq ?? null;

  return stage === 'SEMI_LOT' && seq !== null ? t.stageOperation(name, seq) : name;
};

/**
 * W/O 줄의 공정 「· 공정 30」(피처 016 · 시안 ④). 공정 순번이 없으면 `null`.
 * 번호 줄은 한 줄 말줄임이라 번호 뒤에 붙이면 잘리므로, 단계 이름 뒤(「W/O · 공정 30」)에 붙인다 — 반제품 단계
 * 「반제품 LOT · 공정 20」과 같은 자리.
 */
export const workOrderOperationOf = (line: LineageLine): string | null => {
  const seq = line.node?.workOrder?.operationSeq ?? null;

  return seq === null ? null : t.workOrderOperation(seq);
};

/** 계보 줄의 단계 칩 글 — 반제품 공정 · W/O 공정을 붙인다. */
const stageLabelOf = (line: LineageLine): string => {
  const name = stageNameOf(line.stage, line.node?.lot);
  const operation = workOrderOperationOf(line);

  return operation === null ? name : `${name} ${operation}`;
};

/** 들여쓰기 상한 — 이보다 깊으면 더 들이지 않고 단계 칩 앞에 깊이 수를 둔다(번호 자리를 지킨다). */
const INDENT_CAP = 5;

/** 계보 줄의 번호 — LOT·W/O·출하·시리얼·입하 LOT 번호. */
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

/** 창고 칸 — 그 LOT 이 놓인 창고 코드만(사용자 지시 2026-12-08). 여러 곳이면 쉼표로 잇는다. */
export const warehouseOf = (line: LineageLine): string =>
  [
    ...new Set(
      line.stocks.flatMap((stock) => (stock.warehouse === undefined ? [] : [stock.warehouse.code])),
    ),
  ].join(', ');

/** 거래처 칸 — 출하는 고객, 입하 LOT · 자재 LOT 은 공급사. */
const partnerOf = (line: LineageLine): string => {
  const node = line.node;
  if (node === undefined) return '';
  if (node.kind === 'SHIPMENT') return node.shipment?.customer.name ?? '';
  if (node.kind === 'INBOUND_LOT') return node.inboundLot?.supplier.name ?? '';
  return node.material?.supplier?.name ?? '';
};

/**
 * 최종 마감 매칭 간선(피처 017 FR-020) — 「매칭 n 단위」와 방식 · 정확도. 그 생산 LOT 으로 덜어 낸 자재 양
 * (`materialQty`)이 있을 때만. 배포 전 마감(LEGACY) 간선은 칸이 없어 지금 그대로다(SC-007).
 */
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

/** 수량 칸 — 부모에서 온 이음의 양(투입량·실적·배분량), 뿌리는 LOT 수량. 단위는 그 항목, 없으면 부모 것. */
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

/** 일시 칸 — 투입 줄은 첫 투입, 그 밖은 항목의 때(입하·생산·분할·출하). */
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

/**
 * 줄 설명(마우스를 올리면) — 자재는 공급사·공급사 LOT, 분할은 출고 번호, 분리는 「생산 LOT 분리」. 입하 LOT 번호는
 * 보이지 않는다(사용자 지시 2026-12-09).
 */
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

/** W/O 줄 최종 마감 칩(피처 017) — 칸이 없는 응답(옛 서버)이면 칩을 두지 않는다. */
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

/** 표 최소 폭 — 칸 폭(px) 합. */
const minWidthOf = (columns: readonly Column<VisibleRow>[]): number =>
  columns.reduce((sum, column) => sum + Number.parseFloat(String(column.width ?? '0')), 0);

/** 최종 마감 칸을 둘지 — 계보에 최종 마감 여부를 실은 W/O 가 하나라도 있으면. */
const hasFinalizeInfo = (lineage: Lineage): boolean =>
  lineage.all.some((line) => {
    const workOrder = line.node?.workOrder;
    return (
      workOrder !== undefined &&
      (workOrder.traceBlockedCode === 'NOT_FINALIZED' || workOrder.finalized === true)
    );
  });

/** 계보에서 누른 LOT. */
export interface TraceLotRef {
  lotId: number;
  lotNo: string;
  lotTypeCode: string;
}

/** 계보 번호 칸 — 한 줄, 길면 글자를 줄인다. LOT 은 누르면 연다(FR-011 · `TraceTreeTableProps.lotAction`). */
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
  /**
   * 계보의 LOT 번호를 누를 때 할 일 — 이 화면 목록에 더해 열거나(FR-011), 반대쪽 화면으로 넘어간다(제품 기준의 자재 LOT ·
   * 사용자 지시 2026-12-09). `null` 이면 번호를 누를 수 없다.
   */
  lotAction: (lot: TraceLotRef) => { label: string; open: () => void } | null;
  names: TraceNames;
  /** 열 폭을 남기는 열쇠(화면마다). */
  widthKey: string;
}

/**
 * LOT 계보 표(R-13) — 들여쓰기·펼침 단추(BOM 하이라키 칸을 본뜸). 칸은 한 칸에 값 하나 · 한 줄(사용자 지시 2026-12-08):
 * 단계 · 번호 · 품목코드 · 품목명 · 거래처 · 수량 · (매칭 방식) · 일시 · 상태 · (최종 마감). 긴 글은 글자를 줄인다.
 * 매칭 방식 · 최종 마감 칸은 계보에 그 값이 있을 때만 둔다(피처 017).
 * 접기·펴기·묶음·[더 보기]는 받은 그래프를 다시 나눠 그릴 뿐 다시 부르지 않는다.
 * 추정 이음은 표시하지 않는다(10-28 결정 — 내려받은 파일의 근거 열에만).
 */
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

  /* 경로 펼치기로 찾아간 줄로 스크롤한다. */
  useEffect(() => {
    if (view.located === null) return;
    const target = document.getElementById(`${tableId}-${view.located}`);
    target?.scrollIntoView?.({ block: 'center' });
  }, [view.located, tableId]);

  /** 단계 칸 — 들여쓰기 · 펼침 단추 · 단계 이름(+ 깊이 수 · 중복 · 순환 표시). 묶음 · [더 보기] 줄도 여기. */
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

  /* 머리칸 끝을 끌어 열 폭을 바꾼다(사용자 지시 2026-12-09) — 다른 두 표와 같다. 폭은 화면마다 남긴다. */
  const resizable = useColumnWidths(widthKey, columns, { fitContent: true });

  return (
    <section className="trace-tree-panel" aria-labelledby={`${tableId}-title`}>
      <div className="trace-tree-panel-head">
        <h3 className="subsection-title" id={`${tableId}-title`}>
          {t.title}
        </h3>
        <span className="trace-tree-panel-actions">
          {/* 한 단추로 펼치기 · 접기(사용자 지시 2026-12-08) — 하나라도 펴져 있으면 접기, 다 접혀 있으면 펼치기. */}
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
      {/*
       * 최종 마감 전 W/O 에서 멈춘 계보 — 표 안 회색 줄 대신 경고 하나(사용자 결정 2026-12-08). 마감 전까지 늘 맞는
       * 경고라 닫지 않는다. 어느 줄인지는 W/O 줄 「최종 마감」 칸의 「최종 마감 전」 칩이 보인다.
       */}
      {blocked !== null && (
        <AlertBanner variant="warning" title={t.blockedTitle}>
          {t.blockedBody(t.workOrderList(blocked.workOrderNos), blocked.forward)}
        </AlertBanner>
      )}
      <div
        className="trace-tree-table"
        /* 칸 폭 합 — 창이 이보다 좁으면 표가 가로로 구르고, 넓으면 칸이 고르게 늘어난다. */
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
