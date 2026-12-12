import type { MaterialLotPurchaseOrder, MaterialLotPurchaseOrderLine } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import type { RefObject } from 'react';

import { isLineUnitMismatch, lineUnprintedOf } from '../../patterns/material-lot-precreate';
import { PuChip, PuIcon, puCx } from '../../patterns/pop-uniform';
import { FitItemName } from './supplier-list';

const t = messages.popMaterialLotLabel;
const tc = t.precreate.threeCols;
const tpo = t.precreate.po;

export const shortDate = (value: string | null): string =>
  value === null ? t.pairs.none : value.length >= 10 ? value.slice(5, 10) : value;

export const poUnprintedOf = (po: MaterialLotPurchaseOrder): number =>
  po.unprintedCount + po.creatableCount;

export interface PoTableProps {
  orders: readonly MaterialLotPurchaseOrder[];
  selectedId: number | null;
  isLocked: boolean;
  onSelect: (po: MaterialLotPurchaseOrder) => void;
  fitRef: RefObject<HTMLDivElement | null>;
}

export const PoTable = ({ orders, selectedId, isLocked, onSelect, fitRef }: PoTableProps) => (
  <div ref={fitRef} className="mll-items mll-pos" role="group" aria-label={tpo.title}>
    <div className="pu-table-wrap">
      <table className="pu-table">
        <thead>
          <tr>
            <th>{tpo.columns.supplier}</th>
            <th className="fit">{tpo.columns.poNo}</th>
            <th className="fit mll-po-ordercol">{tpo.columns.orderDate}</th>
            <th className="fit">{tpo.columns.dueDate}</th>
            <th className="num fit mll-po-linescol">{tpo.columns.lines}</th>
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
                <td className="fit mll-po-ordercol">{shortDate(po.orderDate)}</td>
                <td className="fit">{shortDate(po.expectedReceiptDate)}</td>
                <td className="num fit mll-po-linescol">{po.lineCount}</td>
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
  openedId: number | null;
  isLocked: boolean;
  onToggle: (purchaseOrderLineId: number) => void;
  onOpen: (line: MaterialLotPurchaseOrderLine) => void;
  label: string;
  fitRef: RefObject<HTMLDivElement | null>;
}

export const isLineCheckable = (line: MaterialLotPurchaseOrderLine): boolean =>
  lineUnprintedOf(line) > 0;

export const PoLineTable = ({
  lines,
  checked,
  openedId,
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
            <th className="mll-itemcol">{tpo.lineColumns.itemName}</th>
            <th className="num fit">{tpo.lineColumns.unprinted}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => {
            const unprinted = lineUnprintedOf(line);
            const canCheck = isLineCheckable(line);
            const isChecked = canCheck && checked.has(line.purchaseOrderLineId);
            const isOpen = line.purchaseOrderLineId === openedId;
            const miss =
              line.defaultsStatus !== 'OK'
                ? tc.miss[line.defaultsStatus]
                : isLineUnitMismatch(line)
                  ? tpo.unitMismatch
                  : null;

            return (
              <tr
                key={line.purchaseOrderLineId}
                aria-current={isOpen ? 'true' : undefined}
                className={puCx(
                  'is-pick',
                  isOpen && 'is-selected mll-open',
                  !canCheck && !isOpen && 'mll-idle',
                )}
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
                <td className="fit" title={line.item.name}>
                  <span className="mll-item-code">{line.item.code}</span>
                </td>
                <td className="mll-item-name-cell mll-itemcol">
                  <FitItemName name={line.item.name} />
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
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  </div>
);
