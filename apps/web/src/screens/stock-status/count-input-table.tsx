import { type Column, EmptyState, Icon, Table, TextField, Tooltip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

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

/** ③ 실사 입력 표의 묶는 축 — 위치별은 품목, 품목별 · LOT별은 위치(명세 1-2). */
export type InputGroupAxis = 'item' | 'location';

/** 표의 한 줄 — 줄은 접지 않고 모두 펴 보인다(사용자 지시 · omf-all-around#405). */
type TableRow = { groupKey: string; row: CountInputRow };

export interface CountInputTableProps {
  rows: readonly CountInputRow[];
  groupAxis: InputGroupAxis;
  /** LOT별 보기 — 줄이 LOT 하나뿐이라 묶지 않고 첫 칸에 위치를 보인다. */
  isSingleLot: boolean;
  isBlind: boolean;
  /** 마감한 실사 — 입력칸 대신 저장된 값을 글자로 보인다. */
  isReadOnly: boolean;
  isLocked: boolean;
  /**
   * 저장한 줄 — 입력칸 대신 실물 수량 · 차이 사유를 글자로만 보인다. [수정]을 누르면 비워 넘겨 다시 입력칸이 된다
   * (사용자 결정 · omf-all-around#405).
   */
  savedLineIds?: ReadonlySet<number>;
  /** 잠긴 줄 가운데 승인됐으나 반영 전인 조정이 걸린 줄 — 잠김 안내 문구만 가른다(omf-all-around#451). */
  approvedLineIds?: ReadonlySet<number>;
  /**
   * 반영된 조정이 걸린 줄의 지금 재고 — 있으면 장부 · 차이를 이 값으로 보인다(보이기만 · 서버가 저장 때 다시 읽는다 ·
   * omf-all-around#451).
   */
  currentBooks?: ReadonlyMap<number, number>;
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
  savedLineIds,
  approvedLineIds,
  currentBooks,
  itemLabelOf,
  locationLabelOf,
  lotLabelOf,
  reasonOptions,
  onChangeQty,
  onChangeReason,
}: CountInputTableProps) => {
  const isSavedRow = (row: CountInputRow): boolean =>
    savedLineIds?.has(row.line.inventoryCountLineId) === true;

  /*
   * 보이는 장부 — 고친 줄은 서버가 견줄 지금 재고(`row.book`), 반영된 조정이 걸린 줄은 지금 재고, 아니면 실사 줄의 장부.
   * 지금 재고를 아직 모르면 저장된 장부를 보인다.
   */
  const bookOf = (row: CountInputRow): number | null =>
    (row.isEdited ? row.book : null) ??
    currentBooks?.get(row.line.inventoryCountLineId) ??
    row.line.systemQty;

  /* 보이는 차이 — 보이는 장부로 뺀다(검사 · 저장은 `row.book`). */
  const varianceOf = (row: CountInputRow): number | null => {
    const book = bookOf(row);

    if (isBlind || book === null || row.qty.kind !== 'qty') return null;

    return Math.round((row.qty.value - book) * 1e6) / 1e6;
  };

  /* 결재 중 · 승인된 조정이 걸린 줄 — 저장한 줄처럼 글자로 보이고 잠긴 까닭을 안내한다(omf-all-around#451). */
  const isTextRow = (row: CountInputRow): boolean => isSavedRow(row) || row.isLocked;

  const groups = new Map<string, CountInputRow[]>();

  for (const row of rows) {
    const key = groupKeyOf(row, groupAxis);
    const list = groups.get(key) ?? [];

    list.push(row);
    groups.set(key, list);
  }

  const tableRows: TableRow[] = [];

  for (const [groupKey, list] of groups) {
    for (const row of list) tableRows.push({ groupKey, row });
  }

  /*
   * 묶음이 하나뿐이면(위치 하나 · 품목 하나) 묶음 머리 줄 없이 LOT만 펴 보인다 — 무엇의 줄인지는 위 고르기 · 안내 줄이 말한다(사용자 시안 2026-12-03).
   * 위치별 보기는 품목이 여럿이어도 품목 머리 줄 없이 LOT 번호만 보인다(사용자 지시 · omf-all-around#454).
   */
  const isFlat = !isSingleLot && (groupAxis === 'item' || groups.size <= 1);

  const targetLabelOf = (row: CountInputRow): string =>
    isSingleLot ? locationLabelOf(row.line.locationId) : lotLabelOf(row.line.lotId);

  /* 첫 칸은 LOT 번호만 — 품목(코드 · 이름)은 칸에 올리면 보이는 풀이로 둔다(남은 미실사 줄이 섞여도 · 사용자 지시 omf-all-around#405). */
  const targetTitleOf = (row: CountInputRow): string =>
    `${itemLabelOf(row.line.itemId)} · ${targetLabelOf(row)}`;

  const lineCell = (render: (row: CountInputRow) => ReactNode) => (entry: TableRow) =>
    render(entry.row);

  /* 수량 옆 단위 — 단위를 아직 모르면 수량만(omf-all-around#405). */
  const withUom = (qty: number | string, row: CountInputRow): string =>
    row.uomCode === null ? String(qty) : `${String(qty)} ${row.uomCode}`;

  /* 차이 사유가 필요한 줄이 하나라도 있으면 열 이름에 필수 표시(omf-all-around#405). */
  const isReasonColumnRequired =
    !isReadOnly && rows.some((row) => row.isReasonRequired && !isTextRow(row));

  /* 첫 열 이름 — LOT 하나면 위치, 묶음이 없으면 LOT, 아니면 묶는 축 + LOT. */
  const firstColumnHeader = (): string => {
    if (isSingleLot) return ts.columns.location;
    if (isFlat) return ts.columns.lot;

    return groupAxis === 'item' ? ts.columns.itemLot : ts.columns.locationLot;
  };

  const firstColumn: Column<TableRow> = {
    key: 'target',
    header: firstColumnHeader(),
    width: '160px',
    /* 고른 줄은 맨 앞에 둘 뿐 색으로 강조하지 않는다(사용자 지시 · omf-all-around#405). */
    render: (entry) => (
      <span title={targetTitleOf(entry.row)}>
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
    render: lineCell((row) => {
      const book = bookOf(row);

      return book === null ? t.values.empty : withUom(book, row);
    }),
  };

  const varianceColumn: Column<TableRow> = {
    key: 'variance',
    header: ts.columns.variance,
    width: '120px',
    align: 'center',
    /* 입력한 수량 − 장부를 바로 보인다 — 「저장하면 다시 계산됩니다」 안내는 두지 않는다(사용자 지시 · omf-all-around#405). */
    render: lineCell((row) => {
      const variance = varianceOf(row);

      return variance === null ? (
        t.values.empty
      ) : (
        <span
          className={
            variance < 0
              ? 'stock-status-count-variance-minus'
              : variance > 0
                ? 'stock-status-count-variance-plus'
                : undefined
          }
        >
          {withUom(variance > 0 ? `+${String(variance)}` : variance, row)}
        </span>
      );
    }),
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
        if (isReadOnly)
          return row.line.counted ? withUom(row.line.countedQty, row) : t.values.empty;
        if (isSavedRow(row)) {
          /* 저장한 값은 글자로만(「저장됨」 표시 없이 · 사용자 지시 omf-all-around#405). */
          return (
            <span className="stock-status-count-saved">{withUom(row.line.countedQty, row)}</span>
          );
        }
        if (row.isLocked) {
          /* 결재 중 · 승인된(반영 전) 조정이 걸린 줄 — 수량 글자 + 자물쇠, 까닭은 마우스를 올리면 보인다(omf-all-around#451). */
          const lockReason =
            approvedLineIds?.has(row.line.inventoryCountLineId) === true
              ? ts.lockedApprovedTip
              : ts.lockedPendingTip;

          return (
            <span className="stock-status-count-locked">
              <span className="stock-status-count-saved">
                {row.line.counted ? withUom(row.line.countedQty, row) : t.values.empty}
              </span>
              <Tooltip content={lockReason}>
                <button type="button" className="locked-field-icon" aria-label={lockReason}>
                  <Icon name="lock" size={14} aria-hidden="true" />
                </button>
              </Tooltip>
            </span>
          );
        }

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
      render: lineCell((row) => {
        if (isReadOnly || isTextRow(row)) {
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
      groupAxis === 'item'
        ? itemLabelOf(first.line.itemId)
        : locationLabelOf(first.line.locationId);

    /* 블라인드면 합계를 가린다. 장부가 하나도 오지 않은 묶음(마감한 블라인드 실사)도 「장부 0」으로 보이지 않게 이름만 둔다. */
    if (isBlind || list.every((row) => row.line.systemQty === null))
      return <strong>{label}</strong>;

    const withQty = list.flatMap((row) => {
      const book = bookOf(row);

      return row.qty.kind === 'qty' && book !== null ? [{ qty: row.qty.value, system: book }] : [];
    });
    const system = sumOf(list.map((row) => bookOf(row) ?? 0));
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
    <div
      ref={fit.ref}
      className="wide-table stock-status-count-input-table"
      style={resizable.style}
    >
      <Table
        density="compact"
        aria-label={ts.inputTitle}
        columns={fit.columns}
        rows={tableRows}
        getRowId={(entry) => String(entry.row.line.inventoryCountLineId)}
        groupBy={isSingleLot || isFlat ? undefined : (entry) => entry.groupKey}
        renderGroupHeader={isSingleLot || isFlat ? undefined : (key) => groupHeader(key)}
        empty={<EmptyState size="sm" title={t.empty.noLinesTitle} />}
      />
    </div>
  );
};
