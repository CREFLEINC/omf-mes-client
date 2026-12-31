import { AlertBanner, Tabs } from '@crefle/web-ui';
import type { InOutDirection, WarehouseInOut } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { useBackStep } from '../../patterns/back-step';
import { Button } from '../../patterns/button';
import type { DayPeriod } from '../../patterns/day-period';
import { dayBefore } from '../../patterns/day-stepper';
import { EmptyList } from '../../patterns/empty-list';
import { FailureBanner } from '../../patterns/failure-banner';
import { FitName } from '../../patterns/fit-name';
import { ItemSearch } from '../../patterns/item-filter';
import { ListLoading } from '../../patterns/list-loading';
import { useListScroll } from '../../patterns/list-scroll';
import { useLoadFailure } from '../../patterns/load-failure';
import { useLocationNameOf } from '../../patterns/locations';
import { listLotNos } from '../../patterns/lot-short-no';
import { itemCodeOf } from '../../patterns/material-lot-no';
import { formatPackQty } from '../../patterns/package-qty';
import { PeriodBar } from '../../patterns/period-bar';
import {
  plantClock,
  plantShortDateTime,
  plantToday,
  toPlantParts,
} from '../../patterns/plant-time';
import { rowNumberStyle } from '../../patterns/row-number';
import { useScreenTitle } from '../../patterns/screen-title';
import { useTerminalWarehouseScope } from '../../patterns/this-terminal';
import { useSettled } from '../../patterns/use-settled';
import { useInOutLots, useInOuts } from './queries';
import '../../patterns/item-sheet.css';
import '../../patterns/list-box.css';
import '../stock-inquiry/screen.css';
import './screen.css';

const t = messages.inoutHistory;

const counterpartOf = (row: WarehouseInOut): string =>
  row.counterpartWarehouseCode ?? t.counterpart[row.counterpartTypeCode] ?? t.counterpart.OTHER;

export const InOutHistoryScreen = () => {
  useScreenTitle(t.title);
  const scope = useTerminalWarehouseScope();

  return (
    <div className="inout-history">
      {scope === undefined ? <ListLoading label={t.loading} /> : null}
      {scope === null ? <AlertBanner variant="error" title={t.terminalFailed} /> : null}
      {scope === 'plant' ? (
        <AlertBanner variant="warning" title={t.noWarehouse}>
          {t.noWarehouseWhy}
        </AlertBanner>
      ) : null}
      {typeof scope === 'number' ? <WarehouseHistory key={scope} warehouseId={scope} /> : null}
    </div>
  );
};

const WarehouseHistory = ({ warehouseId }: { warehouseId: number }) => {
  const [direction, setDirection] = useState<InOutDirection>('IN');
  const [period, setPeriod] = useState<DayPeriod>({ from: 0, to: 0 });
  const [term, setTerm] = useState('');
  const [opened, setOpened] = useState<WarehouseInOut | null>(null);
  const { anchor, keep } = useListScroll<HTMLDivElement>(opened !== null);

  useBackStep(opened !== null, () => {
    setOpened(null);
  });

  const list = (
    <div className="inout-history__body">
      <PeriodBar today={plantToday()} period={period} onChange={setPeriod} />
      <ItemSearch
        term={term}
        onTerm={setTerm}
        onScan={(lotNo) => {
          setTerm(itemCodeOf(lotNo) ?? lotNo);
        }}
        autoFocus={false}
      />
      <HistoryList
        warehouseId={warehouseId}
        direction={direction}
        period={period}
        term={term}
        onOpen={(row) => {
          keep();
          setOpened(row);
        }}
      />
    </div>
  );

  return (
    <div ref={anchor}>
      {opened === null ? (
        <Tabs
          aria-label={t.tabsLabel}
          value={direction}
          onChange={(value) => {
            setDirection(value === 'OUT' ? 'OUT' : 'IN');
          }}
          items={(['IN', 'OUT'] as const).map((value) => ({
            value,
            label: t.tabs[value],
            content: direction === value ? list : null,
          }))}
        />
      ) : (
        <HistoryDetail row={opened} warehouseId={warehouseId} direction={direction} />
      )}
    </div>
  );
};

const HistoryList = ({
  warehouseId,
  direction,
  period,
  term,
  onOpen,
}: {
  warehouseId: number;
  direction: InOutDirection;
  period: DayPeriod;
  term: string;
  onOpen: (row: WarehouseInOut) => void;
}) => {
  const failureText = useLoadFailure();
  const today = plantToday();
  const itemQuery = useSettled(term).trim();
  const found = useInOuts({
    warehouseId,
    directionCode: direction,
    dateFrom: dayBefore(today, period.from),
    dateTo: dayBefore(today, period.to),
    ...(itemQuery === '' ? {} : { itemQuery }),
  });
  const rows = found.data?.rows ?? [];

  if (found.isPending) return <ListLoading label={t.loading} rows={8} />;
  if (found.isError) {
    return (
      <FailureBanner
        variant="error"
        title={failureText(found.error, t.loadFailed)}
        action={
          <Button
            variant="text"
            onClick={() => {
              void found.refetch();
            }}
          >
            {t.retry}
          </Button>
        }
      />
    );
  }
  if (rows.length === 0) {
    return (
      <EmptyList text={itemQuery === '' ? t.none[direction] : messages.common.itemFilter.noMatch} />
    );
  }

  return (
    <>
      <h2 className="stock-inquiry__title">{t.count[direction](found.data.total)}</h2>
      <HistoryTable
        rows={rows}
        direction={direction}
        withDates={period.from !== period.to}
        onOpen={onOpen}
      />
      {found.data.complete ? null : <p className="list-cut-off">{t.cutOff(rows.length)}</p>}
    </>
  );
};

const dateOf = (row: WarehouseInOut): string => toPlantParts(row.occurredAt)?.date.slice(5) ?? '';

const HistoryTable = ({
  rows,
  direction,
  withDates,
  onOpen,
}: {
  rows: readonly WarehouseInOut[];
  direction: InOutDirection;
  withDates: boolean;
  onOpen: (row: WarehouseInOut) => void;
}) => (
  <div className="list-box">
    <table className="stock-table" style={rowNumberStyle(rows.length)}>
      <colgroup>
        <col className="stock-table__col-no" />
        <col className="inout-history__col-time" />
        <col />
        <col className="inout-history__col-counterpart" />
        <col className="inout-history__col-qty" />
      </colgroup>
      <thead>
        <tr>
          <th scope="col">{t.columns.no}</th>
          <th scope="col">{t.columns.time}</th>
          <th scope="col">{t.columns.item}</th>
          <th scope="col">{t.columns.counterpart[direction]}</th>
          <th scope="col">{t.columns.qty}</th>
        </tr>
      </thead>
      <tbody>
        {rows.flatMap((row, index) => {
          const before = rows[index - 1];
          const startsDate = withDates && (before === undefined || dateOf(before) !== dateOf(row));

          return [
            startsDate ? (
              <tr key={`date-${dateOf(row)}`}>
                <th scope="rowgroup" colSpan={5} className="stock-table__group">
                  {dateOf(row)}
                </th>
              </tr>
            ) : null,
            <tr
              key={row.inventoryTransactionLineId}
              className="inout-history__row"
              data-cancelled={row.cancelled || undefined}
              onClick={() => {
                onOpen(row);
              }}
            >
              <td className="stock-table__no">{index + 1}</td>
              <td className="inout-history__time">{plantClock(row.occurredAt)}</td>
              <td className="stock-table__item">
                <button
                  type="button"
                  className="inout-history__open"
                  aria-label={t.open(row.itemCode, plantClock(row.occurredAt))}
                >
                  <FitName
                    className="stock-table__code"
                    text={row.itemCode}
                    min={10}
                    lines={1}
                    plain
                  />
                  {row.cancelled ? <small>{t.cancelled}</small> : null}
                </button>
              </td>
              <td>
                <FitName
                  className="inout-history__counterpart"
                  text={counterpartOf(row)}
                  min={10}
                  lines={1}
                  plain
                />
              </td>
              <td className="stock-table__num">
                <span>{formatPackQty(row.qty)}</span>
                <small>{row.uomCode}</small>
              </td>
            </tr>,
          ];
        })}
      </tbody>
    </table>
  </div>
);

const HistoryDetail = ({
  row,
  warehouseId,
  direction,
}: {
  row: WarehouseInOut;
  warehouseId: number;
  direction: InOutDirection;
}) => {
  const failureText = useLoadFailure();
  const found = useInOutLots(row.inventoryTransactionLineId, warehouseId, direction);
  const lots = found.data ?? [];
  const locationNameOf = useLocationNameOf(
    lots.flatMap(({ locationId }) => (locationId === null ? [] : [locationId])),
  );
  const shorts = listLotNos(lots.flatMap(({ lotNo }) => (lotNo === null ? [] : [lotNo])));
  const facts = [
    { label: t.facts.item, value: row.itemCode },
    { label: t.facts.itemName, value: row.itemName },
    { label: t.facts.occurredAt[direction], value: plantShortDateTime(row.occurredAt) },
    { label: t.columns.counterpart[direction], value: counterpartOf(row) },
    ...(row.documentNo === null
      ? []
      : [
          {
            label: t.facts.document,
            value:
              row.documentCount > 1
                ? t.documents(row.documentNo, row.documentCount - 1)
                : row.documentNo,
          },
        ]),
    { label: t.facts.qty, value: `${formatPackQty(row.qty)} ${row.uomCode}` },
    ...(row.cancelled ? [{ label: t.facts.state, value: t.cancelled }] : []),
  ];

  return (
    <div className="inout-history__body">
      <dl className="list-box sheet-facts inout-history__facts">
        {facts.map(({ label, value }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {found.isPending ? <ListLoading label={t.lotsLoading} /> : null}
      {found.isError ? (
        <FailureBanner variant="error" title={failureText(found.error, t.lotsFailed)} />
      ) : null}
      {lots.length === 0 ? null : (
        <div className="list-box">
          <table className="stock-table" style={rowNumberStyle(lots.length)}>
            <colgroup>
              <col className="stock-table__col-no" />
              <col />
              <col />
              <col className="inout-history__col-qty" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">{t.columns.no}</th>
                <th scope="col">{t.columns.lot}</th>
                <th scope="col">{t.columns.place}</th>
                <th scope="col">{t.columns.qty}</th>
              </tr>
            </thead>
            <tbody>
              {lots.map((lot, index) => (
                <tr key={`${String(lot.lotId)}/${String(lot.locationId)}`}>
                  <td className="stock-table__no">{index + 1}</td>
                  <td data-full-lot={lot.lotNo ?? undefined} className="stock-table__lot">
                    {lot.lotNo === null ? t.noLot : (shorts.get(lot.lotNo) ?? lot.lotNo)}
                  </td>
                  <td className="stock-table__place">
                    {lot.locationId === null || lot.locationCode === null
                      ? ''
                      : locationNameOf({
                          locationId: lot.locationId,
                          locationCode: lot.locationCode,
                          locationName: lot.locationName ?? '',
                        })}
                  </td>
                  <td className="stock-table__num">
                    <span>{formatPackQty(lot.qty)}</span>
                    <small>{lot.uomCode}</small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
