import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { formatPackQty } from '../../patterns/package-qty';
import type { NeedRow } from './model';
import '../../patterns/list-box.css';

const t = messages.materialInput.table;
const tm = messages.materialInput.mold;

export interface MoldLine {
  code: string;
  name: string;
  done: boolean;
}

interface NeedTableProps {
  rows: readonly NeedRow[];
  mold: MoldLine | null;
  cancelLocked: boolean;
  onCancel: (row: NeedRow) => void;
}

export const NeedTable = ({ rows, mold, cancelLocked, onCancel }: NeedTableProps) => {
  const done = rows.filter((row) => row.state === 'done').length;

  return (
    <div className="list-box minput-table__box">
      <table className="minput-table minput-table--needs">
        <colgroup>
          <col />
          <col className="minput-table__col-short" />
          <col className="minput-table__col-cancel" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">
              {t.item}
              <span className="minput__count">{t.progress(done, rows.length)}</span>
            </th>
            <th scope="col" className="minput-table__num">
              {t.short}
            </th>
            <th scope="col" aria-label={t.cancelColumn} />
          </tr>
        </thead>
        <tbody>
          {mold === null ? null : (
            <tr data-done={mold.done}>
              <td className="minput-table__item">
                <span className="minput-table__code">{mold.code}</span>
                <span className="minput-table__name">{tm.name(mold.name)}</span>
              </td>
              <td className="minput-table__num">
                <span className="minput-table__short">{mold.done ? tm.mounted : tm.toScan}</span>
              </td>
              <td />
            </tr>
          )}
          {rows.map((row) => (
            <tr key={row.itemId} data-done={row.state === 'done'}>
              <td className="minput-table__item">
                <span className="minput-table__code">{row.itemCode}</span>
                <span className="minput-table__name">{row.itemName}</span>
              </td>
              <td className="minput-table__num">
                <span className="minput-table__short">
                  {row.state === 'done' ? (
                    t.done
                  ) : row.shortQty === null ? null : (
                    <>
                      <strong>{formatPackQty(row.shortQty)}</strong>
                      <small>{row.uomCode}</small>
                    </>
                  )}
                </span>
                <span className="minput-table__progress">
                  {row.state === 'waiting' ? (
                    <b>{t.waiting}</b>
                  ) : row.needQty === null ? (
                    t.used(formatPackQty(row.usedQty))
                  ) : (
                    t.usedOf(formatPackQty(row.usedQty), formatPackQty(row.needQty))
                  )}
                </span>
              </td>
              <td className="minput-table__cancel">
                {row.cancellable.length === 0 ? null : (
                  <button
                    type="button"
                    aria-label={t.cancel(row.itemCode)}
                    disabled={cancelLocked}
                    onClick={() => {
                      onCancel(row);
                    }}
                  >
                    <Icon name="close" size={18} />
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
