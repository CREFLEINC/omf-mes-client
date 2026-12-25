import { messages } from '@omf-mes/i18n';
import { Fragment } from 'react';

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

const byText = (left: string | null | undefined, right: string | null | undefined): number =>
  (left ?? '').localeCompare(right ?? '', undefined, { numeric: true });

export const byPlace = (left: Balance, right: Balance): number =>
  (left.locationCode ?? '').localeCompare(right.locationCode ?? '') ||
  (left.lotNo ?? '').localeCompare(right.lotNo ?? '');

export const byItem = (left: Balance, right: Balance): number =>
  byText(left.itemCode, right.itemCode) || left.itemId - right.itemId || byPlace(left, right);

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

const ItemHead = ({
  rows,
  colSpan,
  uom,
}: {
  rows: Balance[];
  colSpan: number;
  uom: (uomId: number) => string;
}) => {
  const [first] = rows;

  if (first === undefined) return null;
  const total = Number(rows.reduce((sum, row) => sum + row.onHandQty, 0).toFixed(6));

  return (
    <tr className="stock-table__group">
      <th scope="colgroup" colSpan={colSpan}>
        <span className="stock-table__group-line">
          <span className="stock-table__group-code">{first.itemCode ?? ''}</span>
          <span className="stock-table__name">{first.itemName ?? ''}</span>
          {rows.length === 1 ? null : (
            <span className="stock-table__group-sum">
              {t.items.total(`${qtyText(total)} ${uom(first.uomId)}`.trim())}
            </span>
          )}
        </span>
      </th>
    </tr>
  );
};

const itemGroups = (rows: Balance[]): Balance[][] => {
  const groups = new Map<number, Balance[]>();

  for (const row of rows) {
    const group = groups.get(row.itemId);

    if (group === undefined) groups.set(row.itemId, [row]);
    else group.push(row);
  }

  return [...groups.values()];
};

export const LotTable = ({
  rows,
  uom,
  highlightLotId = null,
  showsPlace = true,
  groupsByItem = false,
}: {
  rows: Balance[];
  uom: (uomId: number) => string;
  highlightLotId?: number | null;
  showsPlace?: boolean;
  groupsByItem?: boolean;
}) => {
  const shorts = listLotNos(
    rows.flatMap((row) => (row.lotNo === null || row.lotNo === undefined ? [] : [row.lotNo])),
  );
  const showsStatus = rows.some((row) => stockStatusOf(row) !== null);
  const columnCount = 3 + (showsPlace ? 1 : 0) + (showsStatus ? 1 : 0);
  const groups = groupsByItem ? itemGroups(rows) : [rows];
  const numbers = new Map(groups.flat().map((row, index) => [row, index + 1]));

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
          {groups.map((group) => (
            <Fragment key={group[0] === undefined ? '' : rowKey(group[0])}>
              {groupsByItem ? <ItemHead rows={group} colSpan={columnCount} uom={uom} /> : null}
              {group.map((row) => {
                const status = stockStatusOf(row);

                return (
                  <tr
                    key={rowKey(row)}
                    data-current={row.lotId != null && row.lotId === highlightLotId}
                  >
                    <td className="stock-table__no">{numbers.get(row)}</td>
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
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
};
