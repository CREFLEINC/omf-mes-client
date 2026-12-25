import type { InboundLot } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { Button } from '../../patterns/button';
import { DateTimeLines } from '../../patterns/date-time-lines';
import { rowNumberStyle } from '../../patterns/row-number';
import { FitName } from '../../patterns/fit-name';
import { formatQty, qtyNumber } from './close';
import '../../patterns/list-box.css';

const t = messages.inboundClose;

const groupsOf = (lots: readonly InboundLot[]): { supplierName: string; lots: InboundLot[] }[] => {
  const groups = new Map<number, { supplierName: string; lots: InboundLot[] }>();

  for (const lot of lots) {
    const group = groups.get(lot.supplierId) ?? { supplierName: lot.supplierName, lots: [] };
    group.lots.push(lot);
    groups.set(lot.supplierId, group);
  }

  return [...groups.values()];
};

interface RowsProps {
  lots: readonly InboundLot[];
  cells: (lot: InboundLot) => ReactNode;
  columns: number;
  currentId?: number | null;
  alwaysGroup?: boolean;
}

const Rows = ({ lots, cells, columns, currentId = null, alwaysGroup = false }: RowsProps) => {
  const groups = groupsOf(lots);
  let no = 0;

  return (
    <>
      {groups.map((group) => (
        <tbody key={group.supplierName}>
          {alwaysGroup || groups.length > 1 ? (
            <tr className="close-table__group">
              <th scope="colgroup" colSpan={columns}>
                {group.supplierName}
              </th>
            </tr>
          ) : null}
          {group.lots.map((lot) => {
            no += 1;

            return (
              <tr key={lot.inboundLotId} data-current={lot.inboundLotId === currentId}>
                <td className="close-table__no">{no}</td>
                {cells(lot)}
              </tr>
            );
          })}
        </tbody>
      ))}
    </>
  );
};

export const OpenTable = ({
  lots,
  onOpen,
}: {
  lots: readonly InboundLot[];
  onOpen: (inboundLotId: number) => void;
}) => (
  <div className="list-box">
    <table className="close-table" style={rowNumberStyle(lots.length)}>
      <colgroup>
        <col className="close-table__col-no" />
        <col className="close-table__col-when" />
        <col />
        <col className="close-table__col-count" />
        <col className="close-table__col-qty" />
      </colgroup>
      <Rows
        lots={lots}
        columns={5}
        alwaysGroup
        cells={(lot) => (
          <>
            <td className="close-table__when">
              <DateTimeLines iso={lot.firstRegisteredAt} />
            </td>
            <td className="close-table__item">
              <button
                type="button"
                className="close-table__open"
                aria-label={t.list.open(lot.itemCode, lot.itemName)}
                onClick={() => {
                  onOpen(lot.inboundLotId);
                }}
              >
                <FitName
                  className="close-table__code close-table__code--fit"
                  text={lot.itemCode}
                  min={10}
                  lines={1}
                  whole
                  plain
                />
                <FitName
                  className="close-table__name"
                  text={lot.itemName}
                  min={7}
                  lines={1}
                  whole
                />
              </button>
            </td>
            <td className="close-table__num close-table__count">{lot.lotCount}</td>
            <td className="close-table__num">{formatQty(lot.receivedQty, lot.uomCode)}</td>
          </>
        )}
      />
    </table>
  </div>
);

export const DoneTable = ({
  lots,
  currentId,
  locked,
  onReopen,
}: {
  lots: readonly InboundLot[];
  currentId: number | null;
  locked: boolean;
  onReopen: (lot: InboundLot) => void;
}) => (
  <div className="list-box">
    <table className="close-table close-table--done" style={rowNumberStyle(lots.length)}>
      <colgroup>
        <col className="close-table__col-no" />
        <col className="close-table__col-when" />
        <col />
        <col className="close-table__col-count" />
        <col className="close-table__col-done-qty" />
        <col className="close-table__col-action" />
      </colgroup>
      <Rows
        lots={lots}
        columns={6}
        currentId={currentId}
        alwaysGroup
        cells={(lot) => (
          <>
            <td className="close-table__when">
              <DateTimeLines iso={lot.receivedClosedAt} />
            </td>
            <td className="close-table__item close-table__item--static">
              <FitName
                className="close-table__code close-table__code--fit"
                text={lot.itemCode}
                min={10}
                lines={1}
                whole
              />
              <FitName className="close-table__name" text={lot.itemName} min={7} lines={1} whole />
            </td>
            <td className="close-table__num close-table__count">{lot.lotCount}</td>
            <td className="close-table__num close-table__qty">
              {qtyNumber(lot.receivedQty)}
              <small>{lot.uomCode}</small>
            </td>
            <td className="close-table__action">
              <Button
                variant="outlined"
                size="sm"
                aria-label={t.done.reopenLabel(lot.itemCode, lot.itemName)}
                disabled={locked}
                onClick={() => {
                  onReopen(lot);
                }}
              >
                {t.done.reopen}
              </Button>
            </td>
          </>
        )}
      />
    </table>
  </div>
);
