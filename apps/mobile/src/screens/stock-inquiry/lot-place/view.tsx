import { AlertBanner, EmptyState, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { Button } from '../../../patterns/button';
import { LOT_HOLD_REASON, useCodeValues } from '../../../patterns/code-values';
import { FitName } from '../../../patterns/fit-name';
import { ListLoading } from '../../../patterns/list-loading';
import { useLoadFailure } from '../../../patterns/load-failure';
import type { Lot } from '../../../patterns/lots';
import { plantShortDateTime } from '../../../patterns/plant-time';
import { TaskHeader, type TaskHeaderField } from '../../../patterns/task-header';
import { useWarehouses } from '../../../patterns/terminal-warehouse';
import { placeNameOf } from '../item-stocks';
import { StockCard } from '../stock-card';
import { qualityStatusOf } from '../stock-status';
import type { ReferenceNames, ReferenceState } from './lookups';
import type { InventoryBalance, LotHold } from './queries';
import type { HoldState, LotPlace } from './use-lot-place';
import './hold.css';
import './view.css';
import '../stock-status.css';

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

const placeTextOf = (balance: InventoryBalance, names: ReferenceNames): string =>
  balance.locationCode === null || balance.locationCode === undefined
    ? referenceLabel(names.location(balance.locationId))
    : placeNameOf(balance);

const PlaceLines = ({
  balances,
  names,
  ownWarehouseId,
}: {
  balances: InventoryBalance[];
  names: ReferenceNames;
  ownWarehouseId: number | null;
}) => {
  const warehouses = useWarehouses();
  const severalWarehouses = new Set(balances.map(({ warehouseId }) => warehouseId)).size > 1;

  return (
    <ul className="stock-card__lines" aria-label={t.location.title}>
      {balances.map((balance) => {
        const quality = qualityStatusOf(balance.qualityStatusCode);
        const depleted = balance.onHandQty === 0;
        const notes = [
          balance.availableQty === balance.onHandQty
            ? null
            : `${t.quantity.available} ${qtyText(balance.availableQty)}`,
          balance.reservedQty === 0
            ? null
            : `${t.quantity.reserved} ${qtyText(balance.reservedQty)}`,
        ].filter((note) => note !== null);

        return (
          <li key={balanceKey(balance)} className="stock-card__line">
            <span className="stock-card__label">{t.location.title}</span>
            <span className="stock-card__value">
              {!severalWarehouses && balance.warehouseId === ownWarehouseId ? null : (
                <span>
                  {warehouses.data?.find((each) => each.warehouseId === balance.warehouseId)
                    ?.warehouseCode ?? referenceLabel(names.warehouse(balance.warehouseId))}
                </span>
              )}
              <strong>{placeTextOf(balance, names)}</strong>
              {balance.lotId === null || balance.lotId === undefined ? (
                <small>{t.lot.noLot}</small>
              ) : null}
              {quality === null ? null : (
                <span className="stock-status" data-tone={quality.tone}>
                  {quality.text}
                </span>
              )}
              {notes.length === 0 ? null : <small>{notes.join(' · ')}</small>}
            </span>
            {depleted ? (
              <span className="stock-card__amount">{t.location.depleted}</span>
            ) : balances.length === 1 ? null : (
              <span className="stock-card__amount">
                {qtyText(balance.onHandQty)}{' '}
                <small>{referenceLabel(names.uom(balance.uomId))}</small>
              </span>
            )}
          </li>
        );
      })}
    </ul>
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

const FoundLot = ({
  place,
  found,
  ownWarehouseId,
}: {
  place: LotPlace;
  found: Lot;
  ownWarehouseId: number | null;
}) => {
  const { names, rows, lifecycleNotice } = place;
  const stocked = rows !== null && rows.length > 0;

  return (
    <>
      <StockCard
        code={referenceLabel(names.item(found.itemId))}
        name={names.itemName(found.itemId)}
        qty={stocked ? Number(rows.reduce((sum, row) => sum + row.onHandQty, 0).toFixed(6)) : null}
        uom={referenceLabel(names.uom(found.uomId))}
      >
        {stocked ? (
          <PlaceLines balances={rows} names={names} ownWarehouseId={ownWarehouseId} />
        ) : null}
        <p className="stock-card__line">
          <span className="stock-card__label">LOT</span>
          <FitName
            className="stock-card__lot"
            lotNo={found.lotNo}
            text={found.lotNo}
            min={9}
            lines={1}
            whole
            plain
          />
        </p>
      </StockCard>
      {rows?.some((each) => each.onHandQty < 0) === true ? (
        <p className="lot-place__negative">{t.quantity.negativeNotice}</p>
      ) : null}
      {lifecycleNotice === null ? null : <AlertBanner variant="error" title={lifecycleNotice} />}
      <HoldNotice hold={place.hold} names={names} />
      {lifecycleNotice === null && rows !== null && rows.length === 0 ? (
        <EmptyState live title={t.location.emptyTitle} description={t.location.emptyDescription} />
      ) : null}
    </>
  );
};

export const LotPlaceView = ({
  place,
  ownWarehouseId,
}: {
  place: LotPlace;
  ownWarehouseId: number | null;
}) => (
  <>
    <FailureNotice failure={place.failure} retry={place.retry} />
    {place.pending ? <ListLoading label={t.loading} /> : null}
    {place.found === null ? null : (
      <FoundLot place={place} found={place.found} ownWarehouseId={ownWarehouseId} />
    )}
  </>
);
