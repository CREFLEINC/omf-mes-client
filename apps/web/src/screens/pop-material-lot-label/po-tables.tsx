import type { MaterialLotPurchaseOrder, MaterialLotPurchaseOrderLine } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { isLineUnitMismatch, lineUnprintedOf } from '../../patterns/material-lot-precreate';
import { PuChip, PuItemName, PuTick, puCx } from '../../patterns/pop-uniform';

const t = messages.popMaterialLotLabel;
const tp = t.precreate;
const tc = tp.threeCols;
const tpo = tp.po;

export const shortDate = (value: string | null): string =>
  value === null ? t.pairs.none : value.length >= 10 ? value.slice(5, 10) : value;

export const poUnprintedOf = (po: MaterialLotPurchaseOrder): number =>
  po.unprintedCount + po.creatableCount;

export const UnprintedText = ({ count, isDone }: { count: number; isDone: boolean }) => (
  <span className={puCx('mll-left-count', count > 0 && 'has')}>
    {count === 0 && isDone ? tp.done : tp.chipUnprinted(count)}
  </span>
);

export interface PoListProps {
  orders: readonly MaterialLotPurchaseOrder[];
  selectedId: number | null;
  isLocked: boolean;
  onSelect: (po: MaterialLotPurchaseOrder) => void;
}

export const PoList = ({ orders, selectedId, isLocked, onSelect }: PoListProps) => (
  <ul className="pu-list mll-list" aria-label={tpo.title}>
    {orders.map((po) => {
      const isSelected = po.purchaseOrderId === selectedId;
      const unprinted = poUnprintedOf(po);

      return (
        <li key={po.purchaseOrderId} data-scroll-row={po.purchaseOrderId}>
          <button
            type="button"
            className={puCx(
              'pu-item mll-entry',
              isSelected && 'is-selected',
              unprinted === 0 && 'mll-idle',
            )}
            aria-pressed={isSelected}
            disabled={isLocked}
            onClick={() => {
              onSelect(po);
            }}
          >
            <b title={po.supplier.name}>{po.supplier.name}</b>
            <UnprintedText count={unprinted} isDone={po.printedCount > 0} />
            <span className="sub">{po.purchaseOrderNo}</span>
            <span className="sub">
              {po.expectedReceiptDate === null ? null : tpo.due(shortDate(po.expectedReceiptDate))}
            </span>
          </button>
        </li>
      );
    })}
  </ul>
);

export const UnprintedCell = ({
  count,
  miss,
  isDone,
}: {
  count: number;
  miss: string | null;
  isDone: boolean;
}) => (
  <td className={puCx('num big', count > 0 ? 'mll-has' : 'mll-none')}>
    {count > 0 ? tp.sheets(count) : miss !== null ? null : isDone ? tp.done : t.pairs.none}
    {miss === null ? null : (
      <>
        {count === 0 ? null : ' '}
        <PuChip tone="bad">{miss}</PuChip>
      </>
    )}
  </td>
);

export interface PoLineTableProps {
  lines: readonly MaterialLotPurchaseOrderLine[];
  checked: ReadonlySet<number>;
  openedId: number | null;
  isLocked: boolean;
  onToggle: (purchaseOrderLineId: number) => void;
  onOpen: (line: MaterialLotPurchaseOrderLine) => void;
  label: string;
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
}: PoLineTableProps) => (
  <div role="group" aria-label={label}>
    <table className="pu-table lg pick">
      <colgroup>
        <col className="mll-col-pick" />
        <col />
        <col className="mll-col-left" />
      </colgroup>
      <thead>
        <tr>
          <th>{tpo.lineColumns.check}</th>
          <th>{tpo.lineColumns.item}</th>
          <th>{tpo.lineColumns.unprinted}</th>
        </tr>
      </thead>
      <tbody>
        {lines.map((line) => {
          const unprinted = lineUnprintedOf(line);
          const canCheck = isLineCheckable(line);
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
              data-scroll-row={line.purchaseOrderLineId}
              aria-current={isOpen ? 'true' : undefined}
              className={isOpen ? 'is-open' : undefined}
              onClick={
                isLocked
                  ? undefined
                  : () => {
                      onOpen(line);
                    }
              }
            >
              <td className="mid">
                {canCheck ? (
                  <PuTick
                    checked={checked.has(line.purchaseOrderLineId)}
                    label={tpo.lineName(line.item.code, unprinted)}
                    disabled={isLocked}
                    onToggle={() => {
                      onToggle(line.purchaseOrderLineId);
                    }}
                  />
                ) : null}
              </td>
              <td>
                <PuItemName code={line.item.code} name={line.item.name} />
              </td>
              <UnprintedCell count={unprinted} miss={miss} isDone={line.printedCount > 0} />
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);
