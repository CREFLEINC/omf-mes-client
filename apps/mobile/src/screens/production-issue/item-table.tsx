import { Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { LoadingRows } from '../../patterns/list-loading';
import { useState } from 'react';

import { Button } from '../../patterns/button';
import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { FitName } from '../../patterns/fit-name';
import type { LocationNameOf } from '../../patterns/locations';
import { lotLabelOf, shortLotNos } from '../../patterns/lot-short-no';
import { LotUnit, withLotUnit, type LotUnitOf } from '../../patterns/lot-unit';
import { qtyText, type ItemRow, type LotRow } from './model';
import '../../patterns/list-box.css';

const t = messages.productionIssue.order;

export interface ItemTableProps {
  className?: string;
  loading?: boolean;
  rows: ItemRow[];
  picked: LotRow[];
  placeNameOf: LocationNameOf;
  unitOf: LotUnitOf;
  onOpenLot: (lot: LotRow) => void;
}

export const ItemTable = ({
  className,
  loading = false,
  rows,
  picked,
  placeNameOf,
  unitOf,
  onOpenLot,
}: ItemTableProps) => {
  const short = shortLotNos(picked.map((lot) => lot.lotNo));
  const s = t.summary;

  return (
    <div className={className === undefined ? 'list-box' : `list-box ${className}`}>
      <table className="pissue-table" aria-label={s.heading}>
        <colgroup>
          <col className="pissue-table__col-mark" />
          <col />
          <col className="pissue-table__col-place" />
          <col className="pissue-table__col-picked" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">No</th>
            <th scope="col">{s.item}</th>
            <th scope="col">{t.lotSheet.location}</th>
            <th scope="col" className="pissue-table__num">
              {s.picked}
            </th>
          </tr>
        </thead>
        {loading ? <LoadingRows label={t.loading} columns={4} rows={10} /> : null}
        <tbody>
          {rows.map((row, index) => (
            <ItemRows
              key={row.itemId}
              no={index + 1}
              row={row}
              picked={picked.filter((lot) => lot.itemId === row.itemId)}
              labelOf={(lot) => withLotUnit(lotLabelOf(lot.lotNo, short), unitOf(lot))}
              placeNameOf={placeNameOf}
              onOpenLot={onOpenLot}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
};

const ItemRows = ({
  no,
  row,
  picked,
  labelOf,
  placeNameOf,
  onOpenLot,
}: {
  no: number;
  row: ItemRow;
  picked: LotRow[];
  labelOf: (lot: LotRow) => string;
  placeNameOf: LocationNameOf;
  onOpenLot: (lot: LotRow) => void;
}) => {
  const s = t.summary;
  const first = row.locations[0];
  const status = row.noLotLeft ? s.noLotLeft : row.fullyPicked ? s.fullyPicked : null;

  return (
    <>
      <tr
        className="pissue-table__item"
        aria-label={row.itemCode}
        data-state={row.noLotLeft ? 'noLot' : row.fullyPicked ? 'full' : undefined}
      >
        <td className="pissue-table__mark">
          {status === null ? (
            no
          ) : (
            <span role="img" aria-label={status} title={status}>
              <Icon name={row.noLotLeft ? 'error' : 'check_circle'} size={18} />
            </span>
          )}
        </td>
        <td className="pissue-table__name">
          <FitName className="pissue-table__code" text={row.itemCode} min={10} lines={1} plain />
          <span className="pissue-table__item-name">{row.itemName}</span>
        </td>
        <td className="pissue-table__place">
          {first === undefined ? null : placeNameOf(first)}
          {row.locations.length < 2 ? null : (
            <small className="pissue-table__more">{s.morePlaces(row.locations.length - 1)}</small>
          )}
        </td>
        <td className="pissue-table__num">
          <span className="pissue-table__done">{qtyText(row.picked)}</span>
          <span className="pissue-table__goal">
            /{qtyText(row.minimumMove)} {row.uomCode}
          </span>
        </td>
      </tr>
      {picked.map((lot) => (
        <LotLine key={lot.lotId} lot={lot} label={labelOf(lot)} picked onOpen={onOpenLot} />
      ))}
    </>
  );
};

const LotLine = ({
  lot,
  label,
  picked = false,
  onOpen,
}: {
  lot: LotRow;
  label: string;
  picked?: boolean;
  onOpen: (lot: LotRow) => void;
}) => (
  <tr
    className="pissue-table__lot"
    data-picked={picked ? 'true' : undefined}
    onClick={() => {
      onOpen(lot);
    }}
  >
    <td className="pissue-table__mark">
      {picked ? (
        <span role="img" aria-label={t.picked.mark}>
          <Icon name="check" size={18} />
        </span>
      ) : null}
    </td>
    <td className="pissue-table__name">
      <button
        type="button"
        className="pissue-table__open"
        aria-label={t.lotSheet.open(lot.lotNo)}
        onClick={(event) => {
          event.stopPropagation();
          onOpen(lot);
        }}
      >
        <span data-full-lot={lot.lotNo} className="pissue-table__lotno">
          {label}
        </span>
      </button>
    </td>
    <td className="pissue-table__place">{lot.locations}</td>
    <td className="pissue-table__num">{qtyText(lot.qty)}</td>
  </tr>
);

export const LotSheet = ({
  lot,
  unitOf,
  item,
  uomCode,
  picked,
  unpickDisabled,
  onUnpick,
  onClose,
}: {
  lot: LotRow;
  unitOf: LotUnitOf;
  item: string;
  uomCode: string;
  picked: boolean;
  unpickDisabled: boolean;
  onUnpick: () => void;
  onClose: () => void;
}) => {
  const s = t.lotSheet;
  const state = picked ? t.picked.mark : null;
  const [confirming, setConfirming] = useState(false);

  if (confirming) {
    return (
      <ConfirmDialog
        open
        title={t.picked.confirmTitle}
        cancelLabel={t.picked.confirmBack}
        proceedLabel={t.picked.unpick}
        proceedDisabled={unpickDisabled}
        onCancel={() => {
          setConfirming(false);
        }}
        onProceed={() => {
          setConfirming(false);
          onUnpick();
        }}
      >
        <p>{item}</p>
        <p data-full-lot={lot.lotNo} className="pissue-sheet__lotno">
          {lot.lotNo}
        </p>
        <p>{t.picked.confirmBody(qtyText(lot.qty, uomCode))}</p>
      </ConfirmDialog>
    );
  }

  return (
    <Dialog open onClose={onClose} title={s.title} size="sm" className="item-sheet">
      <div className="pissue-sheet__body">
        <dl className="sheet-facts">
          <dt>{s.lotNo}</dt>
          <dd data-full-lot={lot.lotNo} className="pissue-sheet__lotno">
            {lot.lotNo}
            <LotUnit after unit={unitOf(lot)} />
          </dd>
          <dt>{s.item}</dt>
          <dd>{item}</dd>
          <dt>{s.location}</dt>
          <dd>{lot.locations}</dd>
          <dt>{s.qty}</dt>
          <dd>{qtyText(lot.qty, uomCode)}</dd>
          {state === null ? null : (
            <>
              <dt>{s.state}</dt>
              <dd>{state}</dd>
            </>
          )}
        </dl>
        <div className="pissue-sheet__actions">
          <Button variant="outlined" size="xl" onClick={onClose}>
            {s.close}
          </Button>
          {picked ? (
            <Button
              variant="filled"
              size="xl"
              aria-label={t.picked.unpickLabel(lot.lotNo)}
              disabled={unpickDisabled}
              onClick={() => {
                setConfirming(true);
              }}
            >
              {t.picked.unpick}
            </Button>
          ) : null}
        </div>
      </div>
    </Dialog>
  );
};
