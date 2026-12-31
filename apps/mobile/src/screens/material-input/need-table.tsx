import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { LoadingRows } from '../../patterns/list-loading';
import { formatPackQty } from '../../patterns/package-qty';
import type { NeedRow } from './model';
import '../../patterns/list-box.css';

const t = messages.materialInput.table;

interface NeedTableProps {
  loading: boolean;
  rows: readonly NeedRow[];
  cancelLocked: boolean;
  onCancel: (row: NeedRow) => void;
}

export const NeedTable = ({ rows, loading, cancelLocked, onCancel }: NeedTableProps) => {
  const done = rows.filter((row) => row.state === 'done').length;

  return (
    <div className="list-box minput-table__box">
      <table className="minput-table minput-table--needs">
        <colgroup>
          <col className="minput-table__col-no" />
          <col />
          <col className="minput-table__col-short" />
          <col className="minput-table__col-cancel" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" className="minput-table__no">
              {t.no}
            </th>
            <th scope="col">
              {t.item}
              {loading ? null : (
                <span className="minput__count">{t.progress(done, rows.length)}</span>
              )}
            </th>
            <th scope="col" className="minput-table__num">
              {t.input}
            </th>
            <th scope="col" aria-label={t.cancelColumn} />
          </tr>
        </thead>
        {loading ? <LoadingRows label={messages.materialInput.order.loading} columns={4} /> : null}
        <tbody>
          {rows.map((row, index) => (
            <tr key={row.itemId} data-done={row.state === 'done'}>
              <td className="minput-table__no">
                {row.state === 'done' ? (
                  <span role="img" aria-label={t.done}>
                    <Icon name="check" size={18} />
                  </span>
                ) : (
                  index + 1
                )}
              </td>
              <td className="minput-table__item">
                <span className="minput-table__code">{row.itemCode}</span>
                <span className="minput-table__name">{row.itemName}</span>
              </td>
              <td className="minput-table__num">
                {row.state === 'waiting' ? (
                  <span>{t.waiting}</span>
                ) : (
                  <>
                    <span className="minput-table__used">{formatPackQty(row.usedQty)}</span>
                    <span className="minput-table__need">
                      {row.needQty === null ? '' : `/${formatPackQty(row.needQty)} `}
                      {row.uomCode}
                    </span>
                  </>
                )}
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
