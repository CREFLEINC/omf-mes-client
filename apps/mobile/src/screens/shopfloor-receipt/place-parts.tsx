import { AlertBanner, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { ConfirmDialog } from '../../patterns/confirm-dialog';
import { FitName } from '../../patterns/fit-name';
import { useLoadFailure } from '../../patterns/load-failure';
import { locationNameOrCode, locationShownName } from '../../patterns/location-label';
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

export const PlaceBandView = ({
  placing,
  lines,
  itemCodeOf,
  uomOf,
}: {
  placing: Placing;
  lines: readonly DraftLine[];
  itemCodeOf: (itemId: number) => string;
  uomOf: (uomId: number) => string;
}) => {
  const failureText = useLoadFailure();
  const { band, waitingIds } = placing;
  const itemsOf = (lineIds: readonly number[]): number[] =>
    lines.filter((line) => lineIds.includes(line.goodsIssueLineId)).map((line) => line.itemId);
  const lotsText = (lineIds: readonly number[]): string => {
    const line = lines.find((each) => each.goodsIssueLineId === lineIds[0]);

    return line === undefined || lineIds.length > 1
      ? t.place.lots(lineIds.length)
      : `${itemCodeOf(line.itemId)} ${receivedQtyText(line)} ${uomOf(line.uomId)}`.trim();
  };
  const dismiss = { onDismiss: placing.closeBand, dismissLabel: t.check.close };

  switch (band?.kind) {
    case undefined:
      return waitingIds.length === 0 ? null : (
        <AlertBanner variant="info" title={t.place.waiting(waitingIds.length)} {...dismiss}>
          {t.place.scan}
        </AlertBanner>
      );
    case 'closed':
      return null;
    case 'checking':
      return <p role="status">{d.checking}</p>;
    case 'again':
      return (
        <AlertBanner
          variant="warning"
          title={<Words text={t.check.again(codesText(itemsOf(band.lineIds), itemCodeOf))} />}
          {...dismiss}
        >
          {t.place.scan}
        </AlertBanner>
      );
    case 'placed':
      return (
        <AlertBanner variant="success" title={lotsText(band.lineIds)} {...dismiss}>
          {t.place.placed(locationNameOrCode(band.location))}
        </AlertBanner>
      );
    case 'lotFirst':
      return <AlertBanner variant="error" title={t.place.lotFirst} {...dismiss} />;
    case 'blocked':
      return (
        <AlertBanner variant="error" title={problemText(band.problem)} {...dismiss}>
          {band.itemIds.length > 0
            ? codesText(band.itemIds, itemCodeOf)
            : band.problem === 'NOT_LEAF'
              ? null
              : t.place.rescan}
        </AlertBanner>
      );
    case 'refused':
      return (
        <AlertBanner
          variant="error"
          title={rejectionTextOf([band.code]) ?? band.message}
          {...dismiss}
        >
          {codesText(itemsOf(band.lineIds), itemCodeOf)}
        </AlertBanner>
      );
    case 'failed':
      return (
        <AlertBanner variant="error" title={failureText(band.error, d.checkFailed)} {...dismiss} />
      );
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
