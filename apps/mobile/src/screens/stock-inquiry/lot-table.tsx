import { messages } from '@omf-mes/i18n';

import { FitName } from '../../patterns/fit-name';
import { listLotNos } from '../../patterns/lot-short-no';
import { rowNumberStyle } from '../../patterns/row-number';
import { placeGroupsOf, placeNameOf } from './item-stocks';
import { bracketPartsOf } from './location-items';
import type { Balance } from './queries';
import { stockStatusOf } from './stock-status';
import '../../patterns/list-box.css';
import './screen.css';
import './stock-status.css';

const t = messages.stockInquiry;

export const qtyText = (value: number): string =>
  value.toLocaleString('en-US', { maximumFractionDigits: 6 });

export const byPlace = (left: Balance, right: Balance): number =>
  (left.locationCode ?? '').localeCompare(right.locationCode ?? '') ||
  (left.lotNo ?? '').localeCompare(right.lotNo ?? '');

export const PlaceName = ({ balance }: { balance: Balance }) => (
  <FitName
    text={placeNameOf(balance)}
    className="stock-table__place-name"
    min={11}
    lines={1}
    whole
    plain
  />
);

export const ItemName = ({ name }: { name: string }) => (
  <span className="stock-table__full-name">
    {bracketPartsOf(name).map((part) =>
      part.startsWith('【') ? (
        <span key={part} className="stock-table__bracket">
          {part}
        </span>
      ) : (
        part
      ),
    )}
  </span>
);

const rowKey = (row: Balance): string =>
  [
    row.itemId,
    row.lotId,
    row.locationId,
    row.qualityStatusCode,
    row.inventoryStatusCode,
    row.ownershipTypeCode,
    row.ownerPartnerId,
  ]
    .map(String)
    .join('/');

export const LotTable = ({
  rows,
  uom,
  highlightLotId = null,
  showsPlace = true,
}: {
  rows: Balance[];
  uom: (uomId: number) => string;
  highlightLotId?: number | null;
  showsPlace?: boolean;
}) => {
  const shorts = listLotNos(
    rows.flatMap((row) => (row.lotNo === null || row.lotNo === undefined ? [] : [row.lotNo])),
  );
  const showsStatus = rows.some((row) => stockStatusOf(row) !== null);
  const columnCount = showsStatus ? 4 : 3;
  let no = 0;

  return (
    <div className="list-box">
      <table className="stock-table stock-table--lots" style={rowNumberStyle(rows.length)}>
        <colgroup>
          <col className="stock-table__col-no" />
          <col span={columnCount - 1} />
        </colgroup>
        {showsPlace ? null : (
          <thead>
            <tr>
              <th scope="col" className="stock-table__no">
                {t.lots.columns.no}
              </th>
              <th scope="col">{t.lots.columns.lot}</th>
              {showsStatus ? <th scope="col">{t.lots.columns.status}</th> : null}
              <th scope="col" className="stock-table__num">
                {t.lots.columns.qty}
              </th>
            </tr>
          </thead>
        )}
        {placeGroupsOf(rows).map((group) => (
          <tbody key={group.key}>
            {showsPlace ? (
              <tr>
                <th scope="rowgroup" colSpan={columnCount} className="stock-table__group">
                  <div>
                    <strong>{placeNameOf(group.place)}</strong>
                    <span>{t.lots.count(group.rows.length)}</span>
                    <span className="stock-table__num">
                      <strong>{qtyText(group.onHandQty)}</strong>
                      <small>{uom(group.place.uomId)}</small>
                    </span>
                  </div>
                </th>
              </tr>
            ) : null}
            {group.rows.map((row) => {
              const status = stockStatusOf(row);
              no += 1;

              return (
                <tr
                  key={rowKey(row)}
                  data-current={row.lotId != null && row.lotId === highlightLotId}
                >
                  <td className="stock-table__no">{no}</td>
                  <td data-full-lot={row.lotNo} className="stock-table__lot">
                    <bdi dir="ltr">
                      {row.lotNo === null || row.lotNo === undefined
                        ? t.lots.noLot
                        : (shorts.get(row.lotNo) ?? row.lotNo)}
                    </bdi>
                  </td>
                  {showsStatus ? (
                    <td className="stock-table__status stock-status" data-tone={status?.tone}>
                      {status?.text}
                    </td>
                  ) : null}
                  <td className="stock-table__num">
                    <span>{qtyText(row.onHandQty)}</span>
                    <small>{uom(row.uomId)}</small>
                  </td>
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
    </div>
  );
};
