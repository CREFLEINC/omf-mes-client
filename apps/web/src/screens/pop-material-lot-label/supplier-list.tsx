import type { MaterialLotPair, MaterialLotSupplier } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { formatBaseQty, formatQty } from '../../patterns/package-qty';
import { toPlantDateTimeParts } from '../../patterns/plant-time';
import { PuItemName, puCx } from '../../patterns/pop-uniform';
import { UnprintedCell, UnprintedText } from './po-tables';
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

export const shortWhen = (value: string): string =>
  toPlantDateTimeParts(value)?.date.slice(5) ?? t.pairs.none;

export interface SupplierListProps {
  suppliers: readonly MaterialLotSupplier[];
  selectedId: number | null;
  isLocked: boolean;
  onSelect: (row: MaterialLotSupplier) => void;
}

export const SupplierList = ({ suppliers, selectedId, isLocked, onSelect }: SupplierListProps) => (
  <ul className="pu-list mll-list" aria-label={tc.suppliers}>
    {suppliers.map((row) => {
      const isSelected = row.supplier.supplierId === selectedId;
      const unprinted = supplierUnprintedOf(row);

      return (
        <li key={row.supplier.supplierId} data-scroll-row={row.supplier.supplierId}>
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
              onSelect(row);
            }}
          >
            <b title={row.supplier.name}>{row.supplier.name}</b>
            <UnprintedText count={unprinted} isDone={false} />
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
}

export const ItemTable = ({ pairs, selectedKey, isLocked, onSelect }: ItemTableProps) => (
  <div role="group" aria-label={tc.items}>
    <table className="pu-table lg pick">
      <colgroup>
        <col />
        <col className="mll-col-left" />
        <col className="mll-col-done" />
      </colgroup>
      <thead>
        <tr>
          <th>{tc.columns.item}</th>
          <th>{tc.columns.unprinted}</th>
          <th>{tc.columns.printed}</th>
        </tr>
      </thead>
      <tbody>
        {pairs.map((pair) => {
          const key = pairKeyOf(pair.supplier.supplierId, pair.item.itemId);
          const isSelected = key === selectedKey;
          const miss = pair.defaultsStatus === 'OK' ? null : tc.miss[pair.defaultsStatus];

          return (
            <tr
              key={key}
              data-scroll-row={pair.item.itemId}
              aria-current={isSelected ? 'true' : undefined}
              className={isSelected ? 'is-open' : undefined}
              onClick={
                isLocked
                  ? undefined
                  : () => {
                      onSelect(pair);
                    }
              }
            >
              <td>
                <PuItemName
                  code={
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
                  }
                  name={pair.item.name}
                />
              </td>
              <UnprintedCell count={pairUnprintedOf(pair)} miss={miss} isDone={false} />
              <td className="mid">
                {pair.printedCount === 0 ? t.pairs.none : tp.sheets(pair.printedCount)}
                {pair.lastIssuedAt === null ? null : (
                  <div className="mll-sub">{shortWhen(pair.lastIssuedAt)}</div>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);
