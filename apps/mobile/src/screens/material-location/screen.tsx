import { AlertBanner, EmptyState, Icon, IconButton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { Fragment, useEffect, useRef, useState } from 'react';

import { Button } from '../../patterns/button';
import { playErrorTone } from '../../patterns/error-tone';
import { FitName } from '../../patterns/fit-name';
import { lifecycleNoticeOf, useScannedLot } from '../../patterns/lots';
import { toApiError } from '../../patterns/request';
import { signal } from '../../patterns/scan-feedback';
import { ScanZone } from '../../patterns/scan-zone';
import { useScreenTitle } from '../../patterns/screen-title';
import { TaskHeader } from '../../patterns/task-header';
import { useScanField } from '../../patterns/use-scan-field';
import { placeOf, useReferenceNames, type ReferenceNames, type ReferenceState } from './lookups';
import { useLoadFailure } from '../../patterns/load-failure';
import { useLotBalances, useLotHolds, type InventoryBalance, type LotHold } from './queries';
import { byOnHandDesc } from './sort';
import './screen.css';

const t = messages.materialLocation;
const reference = messages.common.reference;

const referenceLabel = (state: ReferenceState): string => {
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

const qtyText = (value: number): string =>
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
): { main: string; sub: string | null; named: boolean } => {
  const place =
    balance.locationCode === null || balance.locationCode === undefined
      ? { main: referenceLabel(names.location(balance.locationId)), sub: null }
      : placeOf({
          locationCode: balance.locationCode,
          locationName: balance.locationName,
          aliasName: balance.locationAliasName,
        });
  const code = place.sub === null ? null : `(${place.sub})`;
  const sub =
    balance.lotId === null || balance.lotId === undefined
      ? [code, t.lot.noLot].filter((each) => each !== null).join(' ')
      : code;

  return { main: place.main, sub, named: place.sub !== null };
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
    <div className="material-location__box">
      <table className="material-location__table">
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
              <tr className="material-location__warehouse">
                <th scope="colgroup" colSpan={reserved ? 4 : 3}>
                  {referenceLabel(names.warehouse(group.warehouseId))}
                </th>
              </tr>
              {group.rows.map((balance) => {
                const depleted = balance.onHandQty === 0;
                const place = placeTextOf(balance, names);

                return (
                  <tr key={balanceKey(balance)} data-depleted={depleted ? 'true' : undefined}>
                    <td className="material-location__place">
                      <div className="material-location__place-line">
                        <FitName
                          className={
                            place.named
                              ? 'material-location__place-main material-location__place-main--name'
                              : 'material-location__place-main'
                          }
                          text={place.main}
                          min={11}
                          lines={1}
                          plain
                        />
                        {place.sub === null ? null : <small>{place.sub}</small>}
                      </div>
                    </td>
                    <td
                      className="material-location__num"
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
                    <td className="material-location__num">{qtyText(balance.availableQty)}</td>
                    {reserved ? (
                      <td className="material-location__num">{qtyText(balance.reservedQty)}</td>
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

const HoldBanner = ({ holds, names }: { holds: LotHold[]; names: ReferenceNames }) => (
  <AlertBanner variant="warning" title={t.hold.title}>
    {holds.map((hold) => (
      <p key={hold.lotHoldId}>
        {hold.holdQty === null || hold.holdQty === undefined
          ? t.hold.wholeLot
          : t.hold.quantity(`${String(hold.holdQty)} ${referenceLabel(names.uom(hold.uomId))}`)}
        {hold.releaseCondition === null || hold.releaseCondition === undefined
          ? null
          : ` · ${t.hold.releaseCondition(hold.releaseCondition)}`}
      </p>
    ))}
  </AlertBanner>
);

export const MaterialLocationScreen = () => {
  const [code, setCode] = useState<string | null>(null);
  const [scanSeq, setScanSeq] = useState(0);

  const accept = (value: string) => {
    const read = value.trim();

    if (read === '') {
      return;
    }

    setCode(read);
    setScanSeq((seq) => seq + 1);
  };

  useScreenTitle(t.title);

  const failureText = useLoadFailure();
  const scanField = useScanField({ onScan: accept });

  const lot = useScannedLot(code);
  const lotId = lot.data?.lotId ?? null;
  const lifecycleNotice = lifecycleNoticeOf(lot.data);
  const balances = useLotBalances(lotId);
  const holds = useLotHolds(lotId);
  const names = useReferenceNames(balances.data ?? [], lot.data?.itemId);
  const queryClient = useQueryClient();

  const errors = [lot.error, balances.error, holds.error].filter((error) => error !== null);
  const failed = errors.length > 0;
  const unreachable = errors.some((error) => toApiError(error).kind === 'network');
  const pending = code !== null && (lot.isPending || (lotId !== null && balances.isPending));
  const notFound = !pending && !failed && lot.data === null;

  const holdState = holds.isSuccess ? 'known' : holds.isError ? 'failed' : 'checking';

  const signaledSeq = useRef(0);
  const lotMissed = lot.isError || balances.isError || lot.data === null;
  const stocked =
    lot.data === null || lot.data === undefined || !balances.isSuccess
      ? null
      : lifecycleNotice === null && balances.data.some((each) => each.onHandQty > 0);

  useEffect(() => {
    if (code === null || signaledSeq.current === scanSeq) {
      return;
    }

    if (lotMissed) {
      signaledSeq.current = scanSeq;
      playErrorTone();
      return;
    }

    if (stocked !== null) {
      signaledSeq.current = scanSeq;
      signal(stocked ? 'confirm' : 'warn');
    }
  }, [code, lotMissed, scanSeq, stocked]);

  const retry = () => {
    void queryClient.refetchQueries({ predicate: (query) => query.state.status === 'error' });
  };

  const found = lot.data ?? null;
  const itemName = found === null ? null : names.itemName(found.itemId);
  const rows = byOnHandDesc(balances.data ?? []);

  return (
    <div className="material-location">
      <ScanZone
        field={scanField}
        label={t.scan.label}
        prompt={t.scan.placeholder}
        error={notFound ? t.notFound(code ?? '') : undefined}
        standby={code !== null}
        tools={
          <IconButton
            icon={scanField.manual ? 'keyboard_return' : 'keyboard'}
            size="lg"
            aria-label={scanField.manual ? t.scan.manualSubmit : t.scan.manualEntry}
            onClick={scanField.manual ? scanField.submitManual : scanField.openManual}
          />
        }
      />

      {unreachable ? (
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
      ) : null}

      {failed && !unreachable ? (
        <AlertBanner
          variant="error"
          title={t.loadFailed.title}
          action={
            <Button variant="text" onClick={retry}>
              {t.loadFailed.retry}
            </Button>
          }
        />
      ) : null}

      {pending ? <p role="status">{t.loading}</p> : null}

      {found === null ? null : (
        <>
          <TaskHeader
            fields={[
              {
                label: t.head.item,
                value: referenceLabel(names.item(found.itemId)),
                strong: true,
              },
              ...(itemName === null
                ? []
                : [{ label: t.head.itemName, value: itemName, caption: true }]),
            ]}
          >
            <p className="material-location__lot">
              <Icon name="qr_code_2" size={16} />
              <span className="material-location__hidden">{t.head.lotNo}</span>
              <FitName lotNo={found.lotNo} text={found.lotNo} min={9} lines={1} whole plain />
            </p>
          </TaskHeader>
          {lifecycleNotice === null ? null : (
            <AlertBanner variant="error" title={lifecycleNotice} />
          )}
          {holdState === 'checking' ? <AlertBanner variant="info" title={t.hold.checking} /> : null}
          {holdState === 'failed' ? (
            <AlertBanner variant="warning" title={t.hold.unconfirmed}>
              {failureText(holds.error, t.hold.unconfirmedDescription, {
                caution: t.hold.unconfirmedCaution,
              })}
            </AlertBanner>
          ) : null}
          {holds.data !== undefined && holds.data.length > 0 ? (
            <HoldBanner holds={holds.data} names={names} />
          ) : null}
          {lifecycleNotice === null && balances.isSuccess && rows.length === 0 ? (
            <EmptyState
              live
              title={t.location.emptyTitle}
              description={t.location.emptyDescription}
            />
          ) : null}
          {rows.length === 0 ? null : (
            <section className="material-location__places" aria-label={t.location.title}>
              <h2 className="material-location__title">
                {t.location.title}{' '}
                <span className="material-location__total">{t.location.total(rows.length)}</span>
              </h2>
              <LocationTable balances={rows} names={names} />
              {rows.some((each) => each.onHandQty < 0) ? (
                <p className="material-location__negative">{t.quantity.negativeNotice}</p>
              ) : null}
            </section>
          )}
        </>
      )}
    </div>
  );
};
