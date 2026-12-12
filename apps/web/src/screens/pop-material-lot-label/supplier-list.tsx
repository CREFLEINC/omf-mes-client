import type { MaterialLotPair, MaterialLotSupplier } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useLayoutEffect, useRef, type RefObject } from 'react';

import { formatBaseQty, formatQty } from '../../patterns/package-qty';
import { toPlantDateTimeParts } from '../../patterns/plant-time';
import { PuChip, puCx } from '../../patterns/pop-uniform';
import { pairKeyOf } from './types';

const t = messages.popMaterialLotLabel;
const tp = t.precreate;
const tc = tp.threeCols;

export const pairDefaultLine = (
  pair: Pick<MaterialLotPair, 'defaultsStatus' | 'lotDefaults' | 'item'>,
  withPackageQty = false,
): { text: string; isMissing: boolean } => {
  if (pair.defaultsStatus === 'NO_DEFAULT') return { text: tp.noDefault, isMissing: true };
  if (pair.defaultsStatus === 'NO_CONVERSION') return { text: tp.noConversion, isMissing: true };

  const defaults = pair.lotDefaults;

  if (defaults === null) return { text: tp.noDefault, isMissing: true };

  const qty = formatBaseQty(defaults.lotQty, pair.item.baseUomCode);

  if (defaults.packageCount === null || defaults.packageUomCode === null) {
    return { text: tp.defaultUnpackaged(qty), isMissing: false };
  }

  const pkg = withPackageQty
    ? `${defaults.packageUomCode} ${formatQty(defaults.packageCount)} × ${formatQty(
        Math.round((defaults.lotQty / defaults.packageCount) * 1e6) / 1e6,
      )}`
    : `${defaults.packageUomCode} ${formatQty(defaults.packageCount)}`;

  return { text: tp.defaultPackaged(qty, pkg), isMissing: false };
};

export const pairUnprintedOf = (
  pair: Pick<MaterialLotPair, 'unprintedCount' | 'creatableCount'>,
): number => pair.unprintedCount + pair.creatableCount;

export const supplierUnprintedOf = (
  row: Pick<MaterialLotSupplier, 'unprintedCount' | 'creatableCount'>,
): number => row.unprintedCount + row.creatableCount;

const NAME_FONT_MAX = 15;
const NAME_FONT_MIN = 10;

const NAME_FONT_STEP = 0.5;

const pendingNames = new Set<HTMLElement>();
let nameFlushQueued = false;

const flushNames = (): void => {
  nameFlushQueued = false;
  const elements = [...pendingNames].filter((element) => element.isConnected);
  pendingNames.clear();

  for (const element of elements) element.style.fontSize = `${String(NAME_FONT_MAX)}px`;

  const states = elements.flatMap((element) => {
    const width = element.clientWidth;
    const textWidth = element.scrollWidth;
    if (width === 0 || textWidth <= width) return [];
    const ratio = (NAME_FONT_MAX * width) / textWidth;
    const steps = Math.ceil((NAME_FONT_MAX - ratio) / NAME_FONT_STEP);
    return [{ element, size: Math.max(NAME_FONT_MIN, NAME_FONT_MAX - steps * NAME_FONT_STEP) }];
  });

  for (const state of states) state.element.style.fontSize = `${String(state.size)}px`;

  for (let shrinking = states; shrinking.length > 0;) {
    shrinking = shrinking.filter(
      (state) =>
        state.element.scrollWidth > state.element.clientWidth && state.size > NAME_FONT_MIN,
    );
    for (const state of shrinking) {
      state.size -= NAME_FONT_STEP;
      state.element.style.fontSize = `${String(state.size)}px`;
    }
  }
};

const queueName = (element: HTMLElement): void => {
  pendingNames.add(element);
  if (nameFlushQueued) return;
  nameFlushQueued = true;
  queueMicrotask(flushNames);
};

const nameOfBox = new Map<Element, HTMLElement>();
const boxWidth = new WeakMap<Element, number>();
let nameObserver: ResizeObserver | null = null;

const observeName = (element: HTMLElement): (() => void) => {
  if (typeof ResizeObserver === 'undefined') return () => undefined;
  const box = element.parentElement ?? element;
  nameObserver ??= new ResizeObserver((entries) => {
    for (const entry of entries) {
      if (entry.contentRect.width === boxWidth.get(entry.target)) continue;
      boxWidth.set(entry.target, entry.contentRect.width);
      const name = nameOfBox.get(entry.target);
      if (name !== undefined) queueName(name);
    }
  });
  nameOfBox.set(box, element);
  boxWidth.set(box, box.clientWidth);
  nameObserver.observe(box);
  const observer = nameObserver;

  return () => {
    pendingNames.delete(element);
    nameOfBox.delete(box);
    observer.unobserve(box);
  };
};

export const FitItemName = ({ name }: { name: string }) => {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null) return undefined;
    queueName(element);

    return observeName(element);
  }, [name]);

  return (
    <span ref={ref} className="mll-pair-name mll-pair-item-name" title={name}>
      {name}
    </span>
  );
};

export const shortWhen = (value: string): string =>
  toPlantDateTimeParts(value)?.date.slice(5) ?? t.pairs.none;

export interface SupplierListProps {
  suppliers: readonly MaterialLotSupplier[];
  selectedId: number | null;
  isLocked: boolean;
  onSelect: (row: MaterialLotSupplier) => void;
  fitRef: RefObject<HTMLUListElement | null>;
}

export const SupplierList = ({
  suppliers,
  selectedId,
  isLocked,
  onSelect,
  fitRef,
}: SupplierListProps) => (
  <ul ref={fitRef} className="pu-list pu-fit mll-pairs" aria-label={tc.suppliers}>
    {suppliers.map((row) => {
      const isSelected = row.supplier.supplierId === selectedId;
      const unprinted = supplierUnprintedOf(row);

      return (
        <li key={row.supplier.supplierId}>
          <button
            type="button"
            className={puCx('pu-item', isSelected && 'is-selected')}
            aria-pressed={isSelected}
            disabled={isLocked}
            onClick={() => {
              onSelect(row);
            }}
          >
            <span className="pu-item-top mll-pair-item">
              <span className="mll-pair-name">{row.supplier.name}</span>
              <span className={puCx('mll-pair-unprinted', unprinted > 0 ? 'has' : 'is-zero')}>
                {tp.chipUnprinted(unprinted)}
              </span>
            </span>
          </button>
        </li>
      );
    })}
  </ul>
);

export interface ItemTableProps {
  pairs: readonly MaterialLotPair[];
  selectedKey: string | null;
  isLocked: boolean;
  onSelect: (pair: MaterialLotPair) => void;
  fitRef: RefObject<HTMLDivElement | null>;
}

export const ItemTable = ({ pairs, selectedKey, isLocked, onSelect, fitRef }: ItemTableProps) => (
  <div ref={fitRef} className="mll-items mll-sup-items" role="group" aria-label={tc.items}>
    <div className="pu-table-wrap">
      <table className="pu-table">
        <thead>
          <tr>
            <th className="fit">{tc.columns.itemCode}</th>
            <th className="mll-itemcol">{tc.columns.itemName}</th>
            <th className="num fit">{tc.columns.unprinted}</th>
            <th className="num fit mll-printedcol">{tc.columns.printed}</th>
            <th className="fit mid">{tc.columns.iqc}</th>
            <th className="fit mll-lastcol">{tc.columns.lastIssued}</th>
          </tr>
        </thead>
        <tbody>
          {pairs.map((pair) => {
            const key = pairKeyOf(pair.supplier.supplierId, pair.item.itemId);
            const isSelected = key === selectedKey;
            const unprinted = pairUnprintedOf(pair);
            const miss = pair.defaultsStatus === 'OK' ? null : tc.miss[pair.defaultsStatus];
            const isIdle = unprinted === 0 && pair.printedCount === 0;

            return (
              <tr
                key={key}
                className={puCx(
                  'is-pick',
                  isSelected && 'is-selected',
                  isIdle && !isSelected && 'mll-idle',
                )}
                onClick={
                  isLocked
                    ? undefined
                    : () => {
                        onSelect(pair);
                      }
                }
              >
                <td className="fit" title={pair.item.name}>
                  <button
                    type="button"
                    className="mll-item-code"
                    aria-pressed={isSelected}
                    disabled={isLocked}
                    onClick={(event) => {
                      event.stopPropagation();
                      onSelect(pair);
                    }}
                  >
                    {pair.item.code}
                  </button>
                </td>
                <td className="mll-item-name-cell mll-itemcol">
                  <FitItemName name={pair.item.name} />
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
                <td className="num fit mll-printedcol">
                  {pair.printedCount === 0 ? t.pairs.none : pair.printedCount}
                </td>
                <td className="fit mid">
                  {pair.inspectionRequired ? tc.iqcRequired : t.pairs.none}
                </td>
                <td className="fit mll-lastcol">
                  {pair.lastIssuedAt === null ? t.pairs.none : shortWhen(pair.lastIssuedAt)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  </div>
);
