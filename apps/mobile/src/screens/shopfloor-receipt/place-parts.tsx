import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { FitName } from '../../patterns/fit-name';
import type { useLoadFailure } from '../../patterns/load-failure';
import { locationNameOrCode, locationShownName } from '../../patterns/location-label';
import type { WorkStatus } from '../../patterns/work-card';
import { Words } from '../../patterns/words';
import { rejectionTextOf } from '../putaway/direct';
import type { LinePlace, PlaceProblem } from './placing';
import { receivedQtyText, type DraftLine } from './receipt';
import type { usePlacing } from './use-placing';

const t = messages.shopfloorReceipt;
const d = messages.putaway.direct;

type Placing = ReturnType<typeof usePlacing>;

const problemText = (problem: PlaceProblem): string =>
  problem === 'OTHER_WAREHOUSE' ? t.place.otherWarehouse : d.verdict[problem];

const codesText = (itemIds: readonly number[], itemCodeOf: (itemId: number) => string): string =>
  [...new Set(itemIds)].map(itemCodeOf).join(', ');

export const placeStatusOf = ({
  placing,
  lines,
  itemCodeOf,
  uomOf,
  failureText,
}: {
  placing: Placing;
  lines: readonly DraftLine[];
  itemCodeOf: (itemId: number) => string;
  uomOf: (uomId: number) => string;
  failureText: ReturnType<typeof useLoadFailure>;
}): WorkStatus | null => {
  const { band, waitingIds } = placing;
  const itemsOf = (lineIds: readonly number[]): number[] =>
    lines.filter((line) => lineIds.includes(line.goodsIssueLineId)).map((line) => line.itemId);
  const lotsText = (lineIds: readonly number[]): string => {
    const line = lines.find((each) => each.goodsIssueLineId === lineIds[0]);

    return line === undefined || lineIds.length > 1
      ? t.place.lots(lineIds.length)
      : `${itemCodeOf(line.itemId)} ${receivedQtyText(line)} ${uomOf(line.uomId)}`.trim();
  };

  switch (band?.kind) {
    case undefined:
      return waitingIds.length === 0
        ? null
        : { tone: 'success', title: t.place.waiting(waitingIds.length), details: [t.place.scan] };
    case 'checking':
      return { tone: 'idle', title: d.checking };
    case 'again':
      return {
        tone: 'warning',
        title: t.check.again(codesText(itemsOf(band.lineIds), itemCodeOf)),
        details: [t.place.scan],
      };
    case 'placed':
      return {
        tone: 'success',
        title: lotsText(band.lineIds),
        details: [t.place.placed(locationNameOrCode(band.location))],
      };
    case 'lotFirst':
      return { tone: 'error', title: t.place.lotFirst };
    case 'blocked':
      return {
        tone: 'error',
        title: problemText(band.problem),
        details: [
          band.itemIds.length > 0
            ? codesText(band.itemIds, itemCodeOf)
            : band.problem === 'NOT_LEAF'
              ? null
              : t.place.rescan,
        ],
      };
    case 'refused':
      return {
        tone: 'error',
        title: rejectionTextOf([band.code]) ?? band.message,
        details: [codesText(itemsOf(band.lineIds), itemCodeOf)],
      };
    case 'failed':
      return { tone: 'error', title: failureText(band.error, d.checkFailed) };
  }
};

export const PlaceMark = ({ place }: { place: LinePlace | undefined }) => {
  const name = place === undefined ? t.place.staging : locationShownName(place.location);

  return (
    <span className="shopfloor-receipt__place" data-placed={place !== undefined}>
      <Icon name="check_circle" size={22} label={t.check.done} />
      {place !== undefined && name === '' ? (
        <span className="shopfloor-receipt__place-code">{place.location.locationCode}</span>
      ) : (
        <FitName className="shopfloor-receipt__place-name" text={name} min={9} lines={2} />
      )}
    </span>
  );
};

export const UndesignatedDialog = ({
  placing: { asked, acceptAsked, declineAsked },
  itemCodeOf,
}: {
  placing: Placing;
  itemCodeOf: (itemId: number) => string;
}) => (
  <ConfirmDialog
    open={asked !== null}
    title={t.place.undesignated}
    cancelLabel={d.cancelUndesignated}
    proceedLabel={d.confirmUndesignated}
    onCancel={declineAsked}
    onProceed={acceptAsked}
  >
    {asked === null ? null : (
      <>
        <p className="shopfloor-receipt__found">{t.place.at(locationNameOrCode(asked.location))}</p>
        <p className="shopfloor-receipt__note">
          <Words
            text={
              asked.location.systemRoleCode === null
                ? d.addsDesignation(codesText(asked.itemIds, itemCodeOf))
                : codesText(asked.itemIds, itemCodeOf)
            }
          />
        </p>
      </>
    )}
  </ConfirmDialog>
);

export const UnplacedDialog = ({
  open,
  rows,
  onBack,
  onProceed,
}: {
  open: boolean;
  rows: readonly { id: number; name: string; qty: string }[];
  onBack: () => void;
  onProceed: () => void;
}) => (
  <ConfirmDialog
    open={open}
    title={t.place.partial.title(rows.length)}
    cancelLabel={t.place.partial.back}
    proceedLabel={t.submit}
    onCancel={onBack}
    onProceed={onProceed}
  >
    <table className="shopfloor-receipt__gaps">
      <thead>
        <tr>
          <th scope="col">{t.check.columns.item}</th>
          <th scope="col">{t.check.columns.received}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            <td>{row.name}</td>
            <td>{row.qty}</td>
          </tr>
        ))}
      </tbody>
    </table>
    <p className="shopfloor-receipt__note">{t.place.partial.body}</p>
  </ConfirmDialog>
);
