import { Button, type Column, EmptyState, Table, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode } from 'react';

import { useColumnOrder } from '../../patterns/column-grip-order';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnWidths } from '../../patterns/column-resize';
import { Select } from '../../patterns/select';
import { codePlaceholder } from '../stocktaking/code-options';
import { nonNegativeQtyText } from '../stocktaking/line-draft';
import type { SelectOption } from '../stocktaking/types';
import type { CountInputRow } from './count-lines';

const t = messages.stocktaking;
const ts = t.inStatus;

/** 묶음 하나에 이보다 줄이 많으면 앞 몇 줄만 펴 두고 나머지를 접는다(명세 7장 — 제품은 LOT이 많다). */
const COLLAPSE_OVER = 5;
const COLLAPSED_SHOWN = 3;

/** ③ 실사 입력 표의 묶는 축 — 위치별은 품목, 품목별 · LOT별은 위치(명세 1-2). */
export type InputGroupAxis = 'item' | 'location';

type TableRow =
  | { kind: 'line'; groupKey: string; row: CountInputRow }
  | { kind: 'more'; groupKey: string; hidden: number };

export interface CountInputTableProps {
  rows: readonly CountInputRow[];
  groupAxis: InputGroupAxis;
  /** LOT별 보기 — 줄이 LOT 하나뿐이라 묶지 않고 첫 칸에 위치를 보인다. */
  isSingleLot: boolean;
  isBlind: boolean;
  /** 마감한 실사 — 입력칸 대신 저장된 값을 글자로 보인다. */
  isReadOnly: boolean;
  isLocked: boolean;
  /** 왼쪽에서 고른 줄 — 접혀 있어도 늘 보인다. */
  focusLineIds: ReadonlySet<number>;
  itemLabelOf: (itemId: number) => string;
  locationLabelOf: (locationId: number) => string;
  lotLabelOf: (lotId: number | null) => string;
  reasonOptions: SelectOption[];
  onChangeQty: (inventoryCountLineId: number, text: string) => void;
  onChangeReason: (inventoryCountLineId: number, code: string) => void;
}

const groupKeyOf = (row: CountInputRow, axis: InputGroupAxis): string =>
  axis === 'item' ? `item:${String(row.line.itemId)}` : `loc:${String(row.line.locationId)}`;

const sumOf = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0);

/**
 * ③ 실사 입력 표(omf-all-around#393). 줄번호 칸 없이 품목 · LOT(또는 위치 · LOT) 묶음으로 보인다(명세 12장).
 * LOT마다 실물 수량 · 차이 사유를 넣는다 — 검사 규칙은 재고실사 탭과 같다.
 */
export const CountInputTable = ({
  rows,
  groupAxis,
  isSingleLot,
  isBlind,
  isReadOnly,
  isLocked,
  focusLineIds,
  itemLabelOf,
  locationLabelOf,
  lotLabelOf,
  reasonOptions,
  onChangeQty,
  onChangeReason,
}: CountInputTableProps) => {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());

  const groups = new Map<string, CountInputRow[]>();

  for (const row of rows) {
    const key = groupKeyOf(row, groupAxis);
    const list = groups.get(key) ?? [];

    list.push(row);
    groups.set(key, list);
  }

  const tableRows: TableRow[] = [];

  for (const [groupKey, list] of groups) {
    const isCollapsed = list.length > COLLAPSE_OVER && !expanded.has(groupKey);
    const shown = isCollapsed
      ? list.filter(
          (row, index) =>
            index < COLLAPSED_SHOWN || row.isEdited || focusLineIds.has(row.line.inventoryCountLineId),
        )
      : list;

    for (const row of shown) tableRows.push({ kind: 'line', groupKey, row });

    if (isCollapsed && shown.length < list.length) {
      tableRows.push({ kind: 'more', groupKey, hidden: list.length - shown.length });
    }
  }

  /* 묶음이 하나뿐이면(위치 하나 · 품목 하나) 묶음 머리 줄 없이 LOT만 펴 보인다 — 무엇의 줄인지는 위 고르기 · 안내 줄이 말한다(사용자 시안 2026-12-03). */
  const isFlat = !isSingleLot && groups.size <= 1;

  const targetLabelOf = (row: CountInputRow): string =>
    isSingleLot
      ? locationLabelOf(row.line.locationId)
      : lotLabelOf(row.line.lotId);

  const lineCell = (render: (row: CountInputRow) => ReactNode) => (entry: TableRow) =>
    entry.kind === 'line' ? render(entry.row) : null;

  /* 수량 옆 단위 — 단위를 아직 모르면 수량만(omf-all-around#405). */
  const withUom = (qty: number | string, row: CountInputRow): string =>
    row.uomCode === null ? String(qty) : `${String(qty)} ${row.uomCode}`;

  /* 차이 사유가 필요한 줄이 하나라도 있으면 열 이름에 필수 표시(omf-all-around#405). */
  const isReasonColumnRequired = !isReadOnly && rows.some((row) => row.isReasonRequired);

  const firstColumn: Column<TableRow> = {
    key: 'target',
    header: isSingleLot
      ? ts.columns.location
      : isFlat
        ? ts.columns.lot
        : groupAxis === 'item'
        ? ts.columns.itemLot
        : ts.columns.locationLot,
    width: '160px',
    align: 'center',
    render: (entry) =>
      entry.kind === 'more' ? (
        <Button
          variant="text"
          size="sm"
          onClick={() => {
            setExpanded((prev) => new Set([...prev, entry.groupKey]));
          }}
        >
          {ts.moreLots(entry.hidden)}
        </Button>
      ) : (
        <span
          title={targetLabelOf(entry.row)}
          className={
            focusLineIds.has(entry.row.line.inventoryCountLineId)
              ? 'stock-status-count-focus'
              : undefined
          }
        >
          {isSingleLot || isFlat ? '' : '└ '}
          {targetLabelOf(entry.row)}
        </span>
      ),
  };

  const systemColumn: Column<TableRow> = {
    key: 'systemQty',
    header: ts.columns.systemQty,
    width: '96px',
    align: 'center',
    render: lineCell((row) =>
      row.line.systemQty === null ? t.values.empty : withUom(row.line.systemQty, row),
    ),
  };

  const varianceColumn: Column<TableRow> = {
    key: 'variance',
    header: ts.columns.variance,
    width: '120px',
    align: 'center',
    render: lineCell((row) => (
      <>
        {row.line.varianceQty === null ? (
          t.values.empty
        ) : (
          <span
            className={row.line.varianceQty < 0 ? 'stock-status-count-variance-minus' : undefined}
          >
            {withUom(row.line.varianceQty, row)}
          </span>
        )}
        {row.isVarianceStale && <span className="field-note">{t.lineTable.varianceStale}</span>}
      </>
    )),
  };

  const columns: Column<TableRow>[] = [
    firstColumn,
    ...(isBlind ? [] : [systemColumn]),
    {
      key: 'countedQty',
      header: (
        <>
          {ts.columns.countedQty}
          {!isReadOnly && (
            <span className="required-mark" aria-hidden="true">
              {' *'}
            </span>
          )}
        </>
      ),
      /* 흐린 문구(「수량을 입력하세요」)와 칸 안 단위가 함께 잘리지 않는 폭(사용자 지시 2026-12-03 · omf-all-around#405). */
      width: '224px',
      align: 'center',
      render: lineCell((row) => {
        if (isReadOnly) return row.line.counted ? withUom(row.line.countedQty, row) : t.values.empty;

        return (
          <div
            className="field-cell stock-status-count-qty-cell"
            /* 필수 칸이 비었으면 붉은 바탕(앱 공통 빈 필수 칸 규칙 · omf-all-around#405). */
            data-required-empty={row.qtyText.trim() === '' ? 'true' : undefined}
          >
            <TextField
              size="sm"
              fullWidth
              inputMode="decimal"
              aria-label={ts.countedQtyLabel(targetLabelOf(row))}
              aria-required="true"
              placeholder={ts.qtyPlaceholder}
              value={row.qtyText}
              trailingIcon={
                row.uomCode === null ? undefined : (
                  <span className="stock-status-count-uom">{row.uomCode}</span>
                )
              }
              disabled={isLocked || row.isLocked}
              error={row.qty.kind === 'invalid' ? row.qty.message : undefined}
              onChange={(event) => {
                /* 음수를 칠 수 없게 — 숫자 · 소수점 밖의 글자(`-` 포함)는 떼어 낸다(사용자 지시 2026-12-03). */
                onChangeQty(row.line.inventoryCountLineId, nonNegativeQtyText(event.target.value));
              }}
            />
            {row.isLocked && <span className="field-note">{ts.lockedNote}</span>}
          </div>
        );
      }),
    },
    ...(isBlind ? [] : [varianceColumn]),
    {
      key: 'reason',
      header: (
        <>
          {ts.columns.reason}
          {isReasonColumnRequired && (
            <span className="required-mark" aria-hidden="true">
              {' *'}
            </span>
          )}
        </>
      ),
      /* 흐린 문구(「차이 사유를 선택하세요」)가 잘리지 않는 폭. */
      width: '224px',
      align: 'center',
      render: lineCell((row) => {
        if (isReadOnly) {
          return row.line.varianceReasonCode === null
            ? t.values.empty
            : (reasonOptions.find((option) => option.value === row.line.varianceReasonCode)
                ?.label ?? row.line.varianceReasonCode);
        }

        const isRequiredEmpty = row.isReasonRequired && row.reason.kind === 'none';

        return (
          <div
            className="field-cell stock-status-count-reason-cell"
            data-required-empty={isRequiredEmpty ? 'true' : undefined}
          >
            <Select
              size="sm"
              aria-label={ts.reasonLabel(targetLabelOf(row))}
              aria-required={row.isReasonRequired ? true : undefined}
              options={reasonOptions}
              value={row.reasonCode === '' ? null : row.reasonCode}
              placeholder={
                row.isReasonNotNeeded
                  ? ts.reasonNotNeeded
                  : codePlaceholder(t.lineTable.reason, reasonOptions)
              }
              /* 차이가 없으면 사유를 받지 않는다 — 고를 수 없게 잠근다(omf-all-around#405). */
              disabled={isLocked || row.isLocked || row.isReasonNotNeeded}
              invalid={
                row.reason.kind === 'invalid' ||
                (row.isEdited && row.isReasonRequired && row.reason.kind === 'none')
              }
              onChange={(value) => {
                onChangeReason(row.line.inventoryCountLineId, value);
              }}
            />
            {row.reason.kind === 'invalid' && (
              <span className="field-error">{row.reason.message}</span>
            )}
          </div>
        );
      }),
    },
  ];

  const ordered = useColumnOrder('omf-mes:stock-status:columns:count-lines:order', columns);
  const resizable = useColumnWidths('omf-mes:stock-status:columns:count-lines', ordered, {
    freeGrow: true,
  });
  const fit = useFitColumns(resizable.columns, { scrollX: true });

  /* 묶음 머리 — 품목(또는 위치) 이름과 장부 · 실물 · 차이 합계. 블라인드면 합계를 가린다(명세 2장). */
  const groupHeader = (groupKey: string): ReactNode => {
    const list = groups.get(groupKey) ?? [];
    const first = list[0];

    if (first === undefined) return null;

    const label =
      groupAxis === 'item' ? itemLabelOf(first.line.itemId) : locationLabelOf(first.line.locationId);

    /* 블라인드면 합계를 가린다. 장부가 하나도 오지 않은 묶음(마감한 블라인드 실사)도 「장부 0」으로 보이지 않게 이름만 둔다. */
    if (isBlind || list.every((row) => row.line.systemQty === null)) return <strong>{label}</strong>;

    const withQty = list.flatMap((row) =>
      row.qty.kind === 'qty' && row.line.systemQty !== null
        ? [{ qty: row.qty.value, system: row.line.systemQty }]
        : [],
    );
    const system = sumOf(list.map((row) => row.line.systemQty ?? 0));
    /* 묶음은 품목 하나라 단위도 하나다 — 줄마다 다르면(혹시라도) 단위를 붙이지 않는다(omf-all-around#405). */
    const uomCodes = new Set(list.map((row) => row.uomCode));
    const unit = uomCodes.size === 1 && first.uomCode !== null ? ` ${first.uomCode}` : '';

    return (
      <span className="stock-status-cell-inline">
        <strong>{label}</strong>
        <span>
          {ts.groupSystem(system)}
          {unit}
        </span>
        {withQty.length > 0 && (
          <>
            <span>
              {ts.groupCounted(sumOf(withQty.map((entry) => entry.qty)))}
              {unit}
            </span>
            <span>
              {ts.groupVariance} {sumOf(withQty.map((entry) => entry.qty - entry.system))}
              {unit}
            </span>
          </>
        )}
      </span>
    );
  };

  return (
    <div ref={fit.ref} className="wide-table stock-status-count-input-table" style={resizable.style}>
      <Table
        density="compact"
        aria-label={ts.inputTitle}
        columns={fit.columns}
        rows={tableRows}
        getRowId={(entry) =>
          entry.kind === 'line'
            ? String(entry.row.line.inventoryCountLineId)
            : `more:${entry.groupKey}`
        }
        groupBy={isSingleLot || isFlat ? undefined : (entry) => entry.groupKey}
        renderGroupHeader={isSingleLot || isFlat ? undefined : (key) => groupHeader(key)}
        empty={<EmptyState size="sm" title={t.empty.noLinesTitle} />}
      />
    </div>
  );
};
