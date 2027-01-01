import { Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { Button } from './button';
import { formatPackQty } from './package-qty';
import { ignoreScannerEnter } from './scanner-enter';
import './confirm-dialog.css';
import './list-box.css';
import './place-dialog.css';

const t = messages.materialPicking;

export interface LotPlace {
  locationId: number;
  locationCode: string;
  qty: number;
  shortageQty: number;
}

export const isShortagePlace = (place: LotPlace): boolean =>
  place.qty <= 0 && place.shortageQty > 0;

interface PlaceDialogProps {
  open: boolean;
  itemCode: string;
  lotNo: string;
  uom: string;
  places: readonly LotPlace[];
  nameOf: (place: LotPlace) => string;
  onChoose: (locationId: number) => void;
  onCancel: () => void;
}

export const PlaceDialog = ({
  open,
  itemCode,
  lotNo,
  uom,
  places,
  nameOf,
  onChoose,
  onCancel,
}: PlaceDialogProps) => (
  <Dialog
    open={open}
    onClose={onCancel}
    onKeyDown={ignoreScannerEnter}
    title={t.place.title}
    size="sm"
    className="confirm-dialog"
    showCloseButton={false}
    footer={
      <Button variant="outlined" size="lg" className="confirm-dialog__action" onClick={onCancel}>
        {t.place.cancel}
      </Button>
    }
  >
    <p className="pick-place__lot">
      <strong>{itemCode}</strong>
      <span data-full-lot={lotNo}>{lotNo}</span>
    </p>
    <ul className="list-box list-box--rows">
      {places.map((place) => (
        <li key={place.locationId}>
          <button
            type="button"
            className="pick-place__open"
            onClick={() => {
              onChoose(place.locationId);
            }}
          >
            <strong>{nameOf(place)}</strong>
            <span>
              {isShortagePlace(place)
                ? messages.stockShortage.atPlace(t.pack.qty(formatPackQty(place.shortageQty), uom))
                : t.place.stock(t.pack.qty(formatPackQty(place.qty), uom))}
            </span>
            <Icon name="chevron_right" size={20} />
          </button>
        </li>
      ))}
    </ul>
  </Dialog>
);
