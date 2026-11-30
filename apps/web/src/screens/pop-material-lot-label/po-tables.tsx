import type { MaterialLotPurchaseOrder, MaterialLotPurchaseOrderLine } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import type { RefObject } from 'react';

import { isLineUnitMismatch, lineUnprintedOf } from '../../patterns/material-lot-precreate';
import { formatQty } from '../../patterns/package-qty';
import { PuChip, PuIcon, puCx } from '../../patterns/pop-uniform';
import { FitItemName, shortWhen } from './supplier-list';

const t = messages.popMaterialLotLabel;
const tc = t.precreate.threeCols;
const tpo = t.precreate.po;

/** 날짜만 오는 칸(`YYYY-MM-DD`) — 표에는 「MM-DD」. */
const shortDate = (value: string | null): string =>
  value === null ? t.pairs.none : value.length >= 10 ? value.slice(5, 10) : value;

/** P/O 한 줄의 미출력 — 이미 만든 것 + 아직 만들 수 있는 몫. */
export const poUnprintedOf = (po: MaterialLotPurchaseOrder): number =>
  po.unprintedCount + po.creatableCount;

export interface PoTableProps {
  orders: readonly MaterialLotPurchaseOrder[];
  selectedId: number | null;
  isLocked: boolean;
  onSelect: (po: MaterialLotPurchaseOrder) => void;
  fitRef: RefObject<HTMLDivElement | null>;
}

/**
 * 왼쪽 표 — **공장의 남은 P/O, 공급사 칸 포함**(사용자 지시 2026-11-30 「공급사 · 발주를 한 표로」).
 * 공급사 · 발주번호 · 발주일 · 납기 · 품목 수 · 미출력. 공급사명은 칸에 맞춰 글자를 줄인다(품목명과 같다).
 * ⭐ 줄 어디를 눌러도 고른다 — 발주번호 칸의 단추가 읽어 주는 도구의 이름을 갖는다(품목 표와 같다).
 */
export const PoTable = ({ orders, selectedId, isLocked, onSelect, fitRef }: PoTableProps) => (
  <div ref={fitRef} className="mll-items mll-pos" role="group" aria-label={tpo.title}>
    <div className="pu-table-wrap">
      <table className="pu-table">
        <thead>
          <tr>
            <th>{tpo.columns.supplier}</th>
            <th className="fit">{tpo.columns.poNo}</th>
            <th className="fit">{tpo.columns.orderDate}</th>
            <th className="fit">{tpo.columns.dueDate}</th>
            <th className="num fit">{tpo.columns.lines}</th>
            <th className="num fit">{tpo.columns.unprinted}</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((po) => {
            const isSelected = po.purchaseOrderId === selectedId;
            const unprinted = poUnprintedOf(po);

            return (
              <tr
                key={po.purchaseOrderId}
                className={puCx(
                  'is-pick',
                  isSelected && 'is-selected',
                  unprinted === 0 && !isSelected && 'mll-idle',
                )}
                onClick={
                  isLocked
                    ? undefined
                    : () => {
                        onSelect(po);
                      }
                }
              >
                <td className="mll-item-name-cell">
                  <FitItemName name={po.supplier.name} />
                </td>
                <td className="fit">
                  <button
                    type="button"
                    className="mll-item-code"
                    aria-pressed={isSelected}
                    disabled={isLocked}
                    onClick={(event) => {
                      event.stopPropagation();
                      onSelect(po);
                    }}
                  >
                    {po.purchaseOrderNo}
                  </button>
                </td>
                <td className="fit">{shortDate(po.orderDate)}</td>
                <td className="fit">{shortDate(po.expectedReceiptDate)}</td>
                <td className="num fit">{po.lineCount}</td>
                <td className={puCx('num fit', unprinted > 0 && 'mll-unprinted-cell')}>
                  {unprinted === 0 ? t.pairs.none : unprinted}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  </div>
);

export interface PoLineTableProps {
  lines: readonly MaterialLotPurchaseOrderLine[];
  checked: ReadonlySet<number>;
  isLocked: boolean;
  onToggle: (purchaseOrderLineId: number) => void;
  /** 줄을 누르면 그 품목의 LOT 탭 넷을 연다(재인쇄 · 폐기 · 수동 생성). */
  onOpen: (line: MaterialLotPurchaseOrderLine) => void;
  /** 표의 이름 — 「PO2611005 발주 품목」. */
  label: string;
  fitRef: RefObject<HTMLDivElement | null>;
}

/** 체크할 수 있는 줄 — 찍을 미출력이 있어야 한다. */
export const isLineCheckable = (line: MaterialLotPurchaseOrderLine): boolean =>
  lineUnprintedOf(line) > 0;

/**
 * 셋째 칸 — **고른 P/O 의 발주 품목**(사용자 지시 2026-11-30). 체크한 품목의 미출력 라벨을 한꺼번에 발행한다.
 * ⭐ 체크 칸만 고르기다. 줄의 나머지를 누르면 그 품목의 LOT 탭이 열린다 — 둘을 섞지 않는다.
 * 기본값 · 환산이 없으면 미출력 칸에 빨간 칩(품목 표와 같은 말), 라인 단위가 품목 기본 단위와 달라 만들 수 없으면
 * 「단위 다름」 칩. 발주 · 남음은 라인 단위(`uomCode`)로 적는다.
 */
export const PoLineTable = ({
  lines,
  checked,
  isLocked,
  onToggle,
  onOpen,
  label,
  fitRef,
}: PoLineTableProps) => (
  <div ref={fitRef} className="mll-table mll-items mll-po-lines" role="group" aria-label={label}>
    <div className="pu-table-wrap">
      <table className="pu-table">
        <thead>
          <tr>
            <th className="fit mid">{tpo.lineColumns.check}</th>
            <th className="fit">{tpo.lineColumns.itemCode}</th>
            <th>{tpo.lineColumns.itemName}</th>
            <th className="num fit">{tpo.lineColumns.ordered}</th>
            <th className="num fit">{tpo.lineColumns.remaining}</th>
            <th className="num fit">{tpo.lineColumns.unprinted}</th>
            <th className="num fit">{tpo.lineColumns.printed}</th>
            <th className="fit mid">{tpo.lineColumns.iqc}</th>
            <th className="fit">{tc.columns.lastIssued}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => {
            const unprinted = lineUnprintedOf(line);
            const canCheck = isLineCheckable(line);
            const isChecked = canCheck && checked.has(line.purchaseOrderLineId);
            const miss =
              line.defaultsStatus !== 'OK'
                ? tc.miss[line.defaultsStatus]
                : isLineUnitMismatch(line)
                  ? tpo.unitMismatch
                  : null;
            const unit = line.uomCode;

            return (
              <tr
                key={line.purchaseOrderLineId}
                className={puCx('is-pick', isChecked && 'is-selected', !canCheck && 'mll-idle')}
                onClick={
                  isLocked
                    ? undefined
                    : () => {
                        onOpen(line);
                      }
                }
              >
                <td className="fit mid mll-check-cell">
                  {canCheck ? (
                    <button
                      type="button"
                      role="checkbox"
                      className="mll-box"
                      aria-checked={isChecked}
                      aria-label={tpo.lineName(line.item.code, unprinted)}
                      disabled={isLocked}
                      onClick={(event) => {
                        event.stopPropagation();
                        onToggle(line.purchaseOrderLineId);
                      }}
                    >
                      {isChecked ? <PuIcon name="check" /> : null}
                    </button>
                  ) : (
                    <span className="mll-box is-off" aria-hidden="true" />
                  )}
                </td>
                <td className="fit">
                  <span className="mll-item-code">{line.item.code}</span>
                </td>
                <td className="mll-item-name-cell">
                  <FitItemName name={line.item.name} />
                </td>
                <td className="num fit">
                  {formatQty(line.orderedQty)} <small>{unit}</small>
                </td>
                <td className="num fit">
                  {formatQty(line.remainingQty)} <small>{unit}</small>
                </td>
                <td className={puCx('num fit', unprinted > 0 && 'mll-unprinted-cell')}>
                  {unprinted === 0 && miss !== null
                    ? null
                    : unprinted === 0
                      ? t.pairs.none
                      : unprinted}
                  {miss === null ? null : (
                    <>
                      {unprinted === 0 ? null : ' '}
                      <PuChip tone="bad">{miss}</PuChip>
                    </>
                  )}
                </td>
                <td className="num fit">
                  {line.printedCount === 0 ? t.pairs.none : line.printedCount}
                </td>
                <td className="fit mid">
                  {line.inspectionRequired ? tc.iqcRequired : t.pairs.none}
                </td>
                <td className="fit">
                  {line.lastIssuedAt === null ? t.pairs.none : shortWhen(line.lastIssuedAt)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  </div>
);
