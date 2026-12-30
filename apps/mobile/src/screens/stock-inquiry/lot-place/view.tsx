import { AlertBanner, EmptyState, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { Fragment } from 'react';

import { Button } from '../../../patterns/button';
import { LOT_HOLD_REASON, useCodeValues } from '../../../patterns/code-values';
import { FitName } from '../../../patterns/fit-name';
import { ListLoading } from '../../../patterns/list-loading';
import { useLoadFailure } from '../../../patterns/load-failure';
import { locationNameOrCode } from '../../../patterns/location-label';
import type { Lot } from '../../../patterns/lots';
import { plantShortDateTime } from '../../../patterns/plant-time';
import { TaskHeader, type TaskHeaderField } from '../../../patterns/task-header';
import { qualityStatusOf } from '../stock-status';
import type { ReferenceNames, ReferenceState } from './lookups';
import type { InventoryBalance, LotHold } from './queries';
import type { HoldState, LotPlace } from './use-lot-place';
import './hold.css';
import './view.css';
import '../stock-status.css';
import '../../../patterns/list-box.css';

const t = messages.stockInquiry.place;
const reference = messages.common.reference;

export const referenceLabel = (state: ReferenceState): string => {
  switch (state.kind) {
    case 'named':
      return state.label;
    case 'empty':
      return reference.empty;
    case 'unknown':
      return reference.unknown;
    case 'loading':
      return reference.loading;
    case 'failed':
      return reference.failed;
  }
};

export const qtyText = (value: number): string =>
  value.toLocaleString('en-US', { maximumFractionDigits: 6 });

const balanceKey = (balance: InventoryBalance): string =>
  [
    balance.warehouseId,
    balance.locationId,
    balance.lotId,
    balance.itemId,
    balance.qualityStatusCode,
    balance.inventoryStatusCode,
    balance.ownershipTypeCode,
    balance.ownerPartnerId,
  ]
    .map((axis) => String(axis))
    .join('/');

const byWarehouse = (
  balances: InventoryBalance[],
): { warehouseId: number | null; rows: InventoryBalance[] }[] => {
  const groups: { warehouseId: number | null; rows: InventoryBalance[] }[] = [];

  for (const balance of balances) {
    const warehouseId = balance.warehouseId ?? null;
    const group = groups.find((each) => each.warehouseId === warehouseId);

    if (group === undefined) {
      groups.push({ warehouseId, rows: [balance] });
    } else {
      group.rows.push(balance);
    }
  }

  return groups;
};

const placeTextOf = (
  balance: InventoryBalance,
  names: ReferenceNames,
): { main: string; named: boolean } => {
  if (balance.locationCode === null || balance.locationCode === undefined) {
    return { main: referenceLabel(names.location(balance.locationId)), named: false };
  }

  const main = locationNameOrCode({
    locationCode: balance.locationCode,
    locationName: balance.locationName,
    aliasName: balance.locationAliasName,
  });

  return { main, named: main !== balance.locationCode };
};

const LocationTable = ({
  balances,
  names,
}: {
  balances: InventoryBalance[];
  names: ReferenceNames;
}) => {
  const reserved = balances.some((each) => each.reservedQty !== 0);

  return (
    <div className="list-box">
      <table className="lot-place__table">
        <thead>
          <tr>
            <th scope="col">{t.location.title}</th>
            <th scope="col" data-align="end">
              {t.quantity.onHand}
            </th>
            <th scope="col" data-align="end">
              {t.quantity.available}
            </th>
            {reserved ? (
              <th scope="col" data-align="end">
                {t.quantity.reserved}
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {byWarehouse(balances).map((group) => (
            <Fragment key={String(group.warehouseId)}>
              <tr className="lot-place__warehouse">
                <th scope="colgroup" colSpan={reserved ? 4 : 3}>
                  {referenceLabel(names.warehouse(group.warehouseId))}
                </th>
              </tr>
              {group.rows.map((balance) => {
                const depleted = balance.onHandQty === 0;
                const place = placeTextOf(balance, names);
                const quality = qualityStatusOf(balance.qualityStatusCode);

                return (
                  <tr key={balanceKey(balance)} data-depleted={depleted ? 'true' : undefined}>
                    <td className="lot-place__place">
                      <div className="lot-place__place-line">
                        <FitName
                          className={
                            place.named
                              ? 'lot-place__place-main lot-place__place-main--name'
                              : 'lot-place__place-main'
                          }
                          text={place.main}
                          min={11}
                          lines={1}
                          plain
                        />
                        {balance.lotId === null || balance.lotId === undefined ? (
                          <small>{t.lot.noLot}</small>
                        ) : null}
                        {quality === null ? null : (
                          <span className="stock-status" data-tone={quality.tone}>
                            {quality.text}
                          </span>
                        )}
                      </div>
                    </td>
                    <td
                      className="lot-place__num"
                      data-negative={balance.onHandQty < 0 ? 'true' : undefined}
                    >
                      {depleted ? (
                        t.location.depleted
                      ) : (
                        <>
                          {qtyText(balance.onHandQty)}
                          <small>{referenceLabel(names.uom(balance.uomId))}</small>
                        </>
                      )}
                    </td>
                    <td className="lot-place__num">{qtyText(balance.availableQty)}</td>
                    {reserved ? (
                      <td className="lot-place__num">{qtyText(balance.reservedQty)}</td>
                    ) : null}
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

const HoldBanner = ({ holds, names }: { holds: LotHold[]; names: ReferenceNames }) => {
  const reasons = useCodeValues(LOT_HOLD_REASON);
  const reasonNameOf = (code: string) => reasons.data?.find((each) => each.code === code)?.name;

  return (
    <AlertBanner variant="warning" title={t.hold.title}>
      {holds.map((hold) => {
        const reasonName = reasonNameOf(hold.reasonCode);

        return (
          <div key={hold.lotHoldId} className="lot-hold__detail">
            {reasonName === undefined ? null : <p>{t.hold.reason(reasonName)}</p>}
            {hold.remarks ? <p>{t.hold.remarks(hold.remarks)}</p> : null}
            <p>
              {hold.holdQty === null || hold.holdQty === undefined
                ? t.hold.wholeLot
                : t.hold.quantity(
                    `${String(hold.holdQty)} ${referenceLabel(names.uom(hold.uomId))}`,
                  )}
              {hold.releaseCondition === null || hold.releaseCondition === undefined
                ? null
                : ` · ${t.hold.releaseCondition(hold.releaseCondition)}`}
            </p>
            {hold.heldWorkerName ? (
              <p>{t.hold.heldBy(hold.heldWorkerName, plantShortDateTime(hold.heldAt))}</p>
            ) : null}
          </div>
        );
      })}
    </AlertBanner>
  );
};

const HoldNotice = ({ hold, names }: { hold: HoldState; names: ReferenceNames }) => {
  const failureText = useLoadFailure();

  if (hold.kind === 'checking') {
    return <AlertBanner variant="info" title={t.hold.checking} />;
  }

  if (hold.kind === 'failed') {
    return (
      <AlertBanner variant="warning" title={t.hold.unconfirmed}>
        {failureText(hold.error, t.hold.unconfirmedDescription, {
          caution: t.hold.unconfirmedCaution,
        })}
      </AlertBanner>
    );
  }

  return hold.holds.length === 0 ? null : <HoldBanner holds={hold.holds} names={names} />;
};

export const FailureNotice = ({ failure, retry }: Pick<LotPlace, 'failure' | 'retry'>) => {
  if (failure === null) return null;

  return failure === 'offline' ? (
    <EmptyState
      live
      title={t.offline.title}
      description={t.offline.description}
      action={
        <Button variant="outlined" onClick={retry}>
          {t.offline.retry}
        </Button>
      }
    />
  ) : (
    <AlertBanner
      variant="error"
      title={t.loadFailed.title}
      action={
        <Button variant="text" onClick={retry}>
          {t.loadFailed.retry}
        </Button>
      }
    />
  );
};

export const LotHead = ({
  lot,
  names,
  extra = [],
}: {
  lot: Lot;
  names: ReferenceNames;
  extra?: TaskHeaderField[];
}) => {
  const itemName = names.itemName(lot.itemId);

  return (
    <TaskHeader
      fields={[
        { label: t.head.item, value: referenceLabel(names.item(lot.itemId)), strong: true },
        ...(itemName === null ? [] : [{ label: t.head.itemName, value: itemName, caption: true }]),
        ...extra,
      ]}
    >
      <p className="lot-place__lot">
        <Icon name="qr_code_2" size={16} />
        <span className="lot-place__hidden">{t.head.lotNo}</span>
        <FitName lotNo={lot.lotNo} text={lot.lotNo} min={9} lines={1} whole plain />
      </p>
    </TaskHeader>
  );
};

const FoundLot = ({ place, found }: { place: LotPlace; found: Lot }) => {
  const { names, rows, lifecycleNotice } = place;

  return (
    <>
      <LotHead lot={found} names={names} />
      {lifecycleNotice === null ? null : <AlertBanner variant="error" title={lifecycleNotice} />}
      <HoldNotice hold={place.hold} names={names} />
      {lifecycleNotice === null && rows !== null && rows.length === 0 ? (
        <EmptyState live title={t.location.emptyTitle} description={t.location.emptyDescription} />
      ) : null}
      {rows === null || rows.length === 0 ? null : (
        <section className="lot-place__places" aria-label={t.location.title}>
          <h2 className="lot-place__title">
            {t.location.title}{' '}
            <span className="lot-place__total">{t.location.total(rows.length)}</span>
          </h2>
          <LocationTable balances={rows} names={names} />
          {rows.some((each) => each.onHandQty < 0) ? (
            <p className="lot-place__negative">{t.quantity.negativeNotice}</p>
          ) : null}
        </section>
      )}
    </>
  );
};

export const LotPlaceView = ({ place }: { place: LotPlace }) => (
  <>
    <FailureNotice failure={place.failure} retry={place.retry} />
    {place.pending ? <ListLoading label={t.loading} /> : null}
    {place.found === null ? null : <FoundLot place={place} found={place.found} />}
  </>
);
