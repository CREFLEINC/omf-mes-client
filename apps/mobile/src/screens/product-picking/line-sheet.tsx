import { Dialog } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { formatPackQty } from '../../patterns/package-qty';
import { Words } from '../../patterns/words';
import { LotRow, ReplacedRow, UnpickedRow, type CodeFieldState } from './lot-row';
import type { PickPlaces } from './places';
import {
  activeLots,
  lineTiles,
  replacedLots,
  unpickedLotsOf,
  warehouseTagOf,
  type ShipmentRequestLine,
  type ShipmentRequestLot,
} from './picking';
import '../../patterns/item-sheet.css';
import '../../patterns/list-box.css';

const t = messages.productPicking;

interface LineSheetProps {
  line: ShipmentRequestLine;
  item: { itemCode: string; itemName: string };
  places: PickPlaces;
  uomOf: (uomId: number) => string;
  codeStateOf: (lot: ShipmentRequestLot) => CodeFieldState;
  onReplace: (lot: ShipmentRequestLot) => void;
  onUnpick: (lot: ShipmentRequestLot) => void;
  onCodeEdit: (lot: ShipmentRequestLot) => void;
  onCodeDraft: (lot: ShipmentRequestLot, value: string) => void;
  onCodeCancel: () => void;
  onCodeSave: (lot: ShipmentRequestLot) => void;
  onDismiss: () => void;
  otherQtyOf?: (lot: ShipmentRequestLot) => number | undefined;
}

export const LineSheet = ({
  line,
  item,
  places,
  uomOf,
  codeStateOf,
  onReplace,
  onUnpick,
  onCodeEdit,
  onCodeDraft,
  onCodeCancel,
  onCodeSave,
  onDismiss,
  otherQtyOf,
}: LineSheetProps) => {
  const tiles = lineTiles(line);
  const uom = uomOf(line.uomId);
  const live = activeLots(line);
  const gone = replacedLots(line);
  const unpicked = unpickedLotsOf(line);
  const requirement = line.customerLotRequirement?.trim() ?? '';

  return (
    <Dialog open onClose={onDismiss} title={t.sheet.title} size="sm" className="item-sheet">
      <section className="picking-sheet" aria-label={t.sheet.lots}>
        <dl className="sheet-facts">
          <dt>{t.sheet.fields.itemCode}</dt>
          <dd className="sheet-facts__code">{item.itemCode}</dd>
          <dt>{t.sheet.fields.itemName}</dt>
          <dd>
            <Words text={item.itemName} />
          </dd>
          <dt>{t.sheet.fields.warehouse}</dt>
          <dd>{warehouseTagOf(line, t.warehouse)}</dd>
          <dt>{t.sheet.fields.picked}</dt>
          <dd>
            {t.sheet.pickedOfTarget(formatPackQty(tiles.picked), formatPackQty(tiles.target), uom)}
            {tiles.kind === 'over' && tiles.value > 0
              ? `, ${t.sheet.over(formatPackQty(tiles.value))}`
              : ''}
          </dd>
          <dt>{t.sheet.fields.inspection}</dt>
          <dd>{line.shippingInspectionRequired ? t.sheet.inspection : t.sheet.noInspection}</dd>
          {requirement === '' ? null : (
            <>
              <dt>{t.sheet.fields.requirement}</dt>
              <dd>{requirement}</dd>
            </>
          )}
          {line.minimumRemainingShelfLifeDays === null ||
          line.minimumRemainingShelfLifeDays === undefined ? null : (
            <>
              <dt>{t.sheet.fields.shelfLife}</dt>
              <dd>{t.sheet.shelfLife(line.minimumRemainingShelfLifeDays)}</dd>
            </>
          )}
        </dl>

        {places.kind !== 'ready' || places.stocks.length === 0 ? null : (
          <>
            <h3 className="picking-sheet__title">{t.sheet.stocks}</h3>
            <ul className="list-box list-box--rows" aria-label={t.sheet.stocks}>
              {places.stocks.map((stock, index) => (
                <li key={stock.key} className="picking-stock">
                  <span className="picking-stock__at">
                    <strong>{stock.place === '' ? t.place.unknown : stock.place}</strong>
                    <span data-full-lot={stock.lotNo}>
                      {index === 0 && places.stocks.length > 1
                        ? t.sheet.oldest(stock.lotNo)
                        : stock.lotNo}
                    </span>
                  </span>
                  <span className="picking-stock__qty">
                    {formatPackQty(stock.qty)} <small>{uom}</small>
                  </span>
                </li>
              ))}
            </ul>
            <h3 className="picking-sheet__title">{t.sheet.lots}</h3>
          </>
        )}

        {live.length === 0 && gone.length === 0 && unpicked.length === 0 ? (
          <p className="picking__note">{t.line.noLots}</p>
        ) : (
          <ul className="list-box list-box--rows">
            {live.map((lot) => (
              <LotRow
                key={lot.shipmentRequestLotId}
                lot={lot}
                uom={uomOf(lot.uomId)}
                otherWarehouseQty={otherQtyOf?.(lot)}
                code={codeStateOf(lot)}
                onReplace={() => {
                  onReplace(lot);
                }}
                onUnpick={() => {
                  onUnpick(lot);
                }}
                onCodeEdit={() => {
                  onCodeEdit(lot);
                }}
                onCodeDraft={(value) => {
                  onCodeDraft(lot, value);
                }}
                onCodeCancel={onCodeCancel}
                onCodeSave={() => {
                  onCodeSave(lot);
                }}
              />
            ))}
            {gone.map((lot) => (
              <ReplacedRow key={lot.shipmentRequestLotId} lot={lot} uom={uomOf(lot.uomId)} />
            ))}
            {unpicked.map((lot) => (
              <UnpickedRow key={lot.shipmentRequestLotId} lot={lot} uom={uomOf(lot.uomId)} />
            ))}
          </ul>
        )}
      </section>
    </Dialog>
  );
};
