import { messages } from '@omf-mes/i18n';

import { FitName } from '../../patterns/fit-name';
import { locationNameOrCode } from '../../patterns/location-label';
import { listLotNos } from '../../patterns/lot-short-no';
import { rowNumberStyle } from '../../patterns/row-number';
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
    text={locationNameOrCode({
      locationCode: balance.locationCode ?? '',
      locationName: balance.locationName,
      aliasName: balance.locationAliasName,
    })}
    className="stock-table__place-name"
    min={11}
    lines={1}
    whole
    plain
  />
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
  const columnCount = 3 + (showsPlace ? 1 : 0) + (showsStatus ? 1 : 0);

  return (
    <div className="list-box">
      <table
        className="stock-table stock-table--lots"
        data-place={showsPlace}
        style={rowNumberStyle(rows.length)}
      >
        <colgroup>
          <col className="stock-table__col-no" />
          <col span={columnCount - 1} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" className="stock-table__no">
              {t.lots.columns.no}
            </th>
            <th scope="col">{t.lots.columns.lot}</th>
            {showsPlace ? <th scope="col">{t.lots.columns.location}</th> : null}
            {showsStatus ? <th scope="col">{t.lots.columns.status}</th> : null}
            <th scope="col" className="stock-table__num">
              {t.lots.columns.qty}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const status = stockStatusOf(row);

            return (
              <tr
                key={rowKey(row)}
                data-current={row.lotId != null && row.lotId === highlightLotId}
              >
                <td className="stock-table__no">{index + 1}</td>
                <td data-full-lot={row.lotNo} className="stock-table__lot">
                  {row.lotNo === null || row.lotNo === undefined
                    ? t.lots.noLot
                    : (shorts.get(row.lotNo) ?? row.lotNo)}
                </td>
                {showsPlace ? (
                  <td className="stock-table__place">
                    <PlaceName balance={row} />
                  </td>
                ) : null}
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
      </table>
    </div>
  );
};
