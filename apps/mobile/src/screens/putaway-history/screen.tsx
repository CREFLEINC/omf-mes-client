import { AlertBanner, Chip, Dialog, EmptyState, IconButton, Tabs } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';

import { BottomActionBar } from '../../patterns/bottom-action-bar';
import { Button } from '../../patterns/button';
import { FailureBanner } from '../../patterns/failure-banner';
import { FitName } from '../../patterns/fit-name';
import { useLoadFailure } from '../../patterns/load-failure';
import { useOutbox } from '../../patterns/outbox';
import { plantClock, plantToday } from '../../patterns/plant-time';
import { toApiError } from '../../patterns/request';
import { rowNumberStyle } from '../../patterns/row-number';
import { useScreenTitle } from '../../patterns/screen-title';
import { useWorkerSession } from '../../patterns/worker-session';
import { locationShownName } from '../../patterns/location-label';
import { aliasedPathOf, useLocationLineages, type Location } from '../../patterns/locations';
import {
  putawayRecordKeys,
  useLocationMasters,
  usePutawayRecords,
  type PutawayRecord,
  type PutawayRecordScope,
} from './queries';
import '../../patterns/item-sheet.css';
import './screen.css';
import '../../patterns/list-box.css';

const t = messages.putawayHistory;

const OLDEST_DAY = 6;

const DAY_MS = 24 * 60 * 60 * 1000;

const shiftDay = (today: string, back: number): { date: string; weekday: number } => {
  const at = new Date(Date.parse(`${today}T00:00:00.000Z`) - back * DAY_MS);

  return { date: at.toISOString().slice(0, 10), weekday: at.getUTCDay() };
};

const modeOf = (record: PutawayRecord): string => {
  switch (record.putawayModeCode) {
    case 'TASK':
      return t.mode.TASK(t.source[record.sourceCode]);
    case 'TASK_TEMPORARY':
      return t.mode.TASK_TEMPORARY(t.source[record.sourceCode]);
    default:
      return t.mode[record.putawayModeCode];
  }
};

const stateOf = (record: PutawayRecord): 'cancelled' | 'requested' | 'defective' | undefined =>
  record.receiptStatusCode === 'CANCELLED'
    ? 'cancelled'
    : record.receiptStatusCode === 'CANCEL_REQUESTED'
      ? 'requested'
      : record.qualityStatusCode === 'DEFECTIVE'
        ? 'defective'
        : undefined;

const qtyText = (qty: string): string => {
  const value = Number(qty);

  return Number.isFinite(value) ? value.toLocaleString('en-US') : qty;
};

const placeNameOf = (master: Location | undefined): string => {
  if (master === undefined) return '';
  if (master.systemRoleCode && !master.aliasName?.trim()) {
    return t.systemPlace[master.systemRoleCode];
  }

  return locationShownName(master);
};

const shortCodeOf = ({ location }: PutawayRecord): string =>
  location.locationCode.split('-').at(-1) || location.locationCode;

const RecordRow = ({
  no,
  record,
  place,
  onOpen,
}: {
  no: number;
  record: PutawayRecord;
  place: string;
  onOpen: () => void;
}) => (
  <tr className="putaway-history__row" data-state={stateOf(record)} onClick={onOpen}>
    <td className="putaway-history__no">{no}</td>
    <td className="putaway-history__time">{plantClock(record.recordedAt)}</td>
    <td className="putaway-history__item">
      <button
        type="button"
        className="putaway-history__open"
        aria-label={t.open(record.item.itemCode, place)}
        onClick={(event) => {
          event.stopPropagation();
          onOpen();
        }}
      >
        <FitName className="putaway-history__code" text={record.item.itemCode} min={9} lines={1} />
      </button>
    </td>
    <td className="putaway-history__place">
      <FitName className="putaway-history__code" text={place} min={9} lines={1} />
    </td>
    <td className="putaway-history__num">
      {qtyText(record.qty)}
      <small>{record.uomCode}</small>
    </td>
  </tr>
);

const RecordSheet = ({
  record,
  place,
  onClose,
}: {
  record: PutawayRecord;
  place: string;
  onClose: () => void;
}) => {
  const s = t.sheet;
  const { locationId, path } = record.location;
  const lineageOf = useLocationLineages([locationId]);
  const cancelled = record.receiptStatusCode === 'CANCELLED';
  const requested = record.receiptStatusCode === 'CANCEL_REQUESTED';
  const defective = record.qualityStatusCode === 'DEFECTIVE';

  return (
    <Dialog open onClose={onClose} title={s.title} size="sm" className="item-sheet">
      <dl className="sheet-facts putaway-history__facts">
        <dt>{s.itemCode}</dt>
        <dd className="sheet-facts__code">{record.item.itemCode}</dd>
        <dt>{s.itemName}</dt>
        <dd>{record.item.itemName}</dd>
        <dt>{s.lot}</dt>
        <dd data-full-lot={record.lot.lotNo} className="putaway-history__lot">
          {record.lot.lotNo}
        </dd>
        <dt>{s.location}</dt>
        <dd>
          <span className="sheet-facts__code">{place}</span>
          <span className="putaway-history__path">
            {aliasedPathOf(path, lineageOf(locationId))}
          </span>
        </dd>
        <dt>{s.qty}</dt>
        <dd>{`${qtyText(record.qty)} ${record.uomCode}`}</dd>
        <dt>{s.mode}</dt>
        <dd>{modeOf(record)}</dd>
        {cancelled || requested || defective ? (
          <>
            <dt>{s.status}</dt>
            <dd className="putaway-history__chips">
              {defective ? <Chip status="warning">{t.defective}</Chip> : null}
              {cancelled ? <Chip status="warning">{t.cancelled}</Chip> : null}
              {requested ? <Chip status="warning">{t.cancelRequested}</Chip> : null}
            </dd>
          </>
        ) : null}
        <dt>{s.documentNo}</dt>
        <dd>{record.documentNo}</dd>
        <dt>{s.time}</dt>
        <dd>{plantClock(record.recordedAt)}</dd>
        <dt>{s.worker}</dt>
        <dd>{`${record.worker.workerNo} ${record.worker.workerName}`}</dd>
      </dl>
    </Dialog>
  );
};

export const PutawayHistoryScreen = () => {
  useScreenTitle(t.title);

  const navigate = useNavigate();
  const { worker } = useWorkerSession();
  const { countPending } = useOutbox();
  const failureText = useLoadFailure();

  const [scope, setScope] = useState<PutawayRecordScope>('WORKER');
  const [back, setBack] = useState(0);
  const [opened, setOpened] = useState<PutawayRecord | null>(null);

  const today = plantToday();
  const day = shiftDay(today, back);
  const records = usePutawayRecords(scope, worker?.workerNo ?? null, day.date);

  const queued =
    countPending(messages.putaway.record) + countPending(messages.temporaryPutaway.record);

  const queryClient = useQueryClient();
  const queuedBefore = useRef(queued);
  useEffect(() => {
    if (queued < queuedBefore.current) {
      void queryClient.invalidateQueries({ queryKey: putawayRecordKeys.all });
    }
    queuedBefore.current = queued;
  }, [queryClient, queued]);

  const unreachable = records.isError && toApiError(records.error).kind === 'network';
  const list = records.data;
  const masters = useLocationMasters(list?.items.map((each) => each.location.locationId) ?? []);
  const count = list?.total ?? null;

  const body: ReactNode = (
    <div className="putaway-history__body">
      <div className="putaway-history__date">
        <IconButton
          icon="chevron_left"
          size="md"
          aria-label={t.prevDay}
          disabled={back >= OLDEST_DAY}
          onClick={() => {
            setOpened(null);
            setBack((value) => Math.min(OLDEST_DAY, value + 1));
          }}
        />
        <strong className="putaway-history__day">
          {t.dateLabel(day.date, t.weekdays[day.weekday] ?? '', back === 0)}
        </strong>
        <IconButton
          icon="chevron_right"
          size="md"
          aria-label={t.nextDay}
          disabled={back === 0}
          onClick={() => {
            setOpened(null);
            setBack((value) => Math.max(0, value - 1));
          }}
        />
      </div>

      {queued === 0 ? null : (
        <AlertBanner variant="info" title={t.queued.title(queued)}>
          <Link to="/outbox">{t.queued.action}</Link>
        </AlertBanner>
      )}

      {unreachable ? (
        <AlertBanner variant="error" title={t.offline.title}>
          {list === undefined
            ? t.offline.none
            : t.offline.loadedAt(plantClock(new Date(records.dataUpdatedAt).toISOString()))}
        </AlertBanner>
      ) : null}
      {records.isError && !unreachable ? (
        <FailureBanner variant="error" title={failureText(records.error, t.loadFailed)} />
      ) : null}

      {records.isPending && records.fetchStatus === 'fetching' ? (
        <p role="status" className="putaway-history__sub">
          {t.loading}
        </p>
      ) : null}

      {list === undefined ? null : list.items.length === 0 ? (
        records.isSuccess ? (
          <EmptyState size="sm" title={t.empty.title} />
        ) : null
      ) : (
        <>
          {count === null ? null : <h2 className="putaway-history__count">{t.count(count)}</h2>}
          <div className="list-box">
            <table
              className="putaway-history__table"
              aria-label={t.listLabel}
              style={rowNumberStyle(list.items.length)}
            >
              <colgroup>
                <col className="putaway-history__col-no" />
                <col className="putaway-history__col-time" />
                <col />
                <col className="putaway-history__col-place" />
                <col className="putaway-history__col-qty" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col" className="putaway-history__no">
                    {t.columns.no}
                  </th>
                  <th scope="col">{t.columns.time}</th>
                  <th scope="col">{t.columns.item}</th>
                  <th scope="col">{t.columns.location}</th>
                  <th scope="col" className="putaway-history__num">
                    {t.columns.qty}
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.items.map((record, index) => (
                  <RecordRow
                    key={`${record.recordType}-${String(record.recordId)}`}
                    no={index + 1}
                    record={record}
                    place={
                      placeNameOf(masters.get(record.location.locationId)) || shortCodeOf(record)
                    }
                    onOpen={() => {
                      setOpened(record);
                    }}
                  />
                ))}
              </tbody>
            </table>
          </div>
          {records.hasNextPage ? (
            <Button
              variant="outlined"
              size="lg"
              className="putaway-history__more"
              loading={records.isFetchingNextPage}
              onClick={() => void records.fetchNextPage()}
            >
              {t.more(list.items.length, list.total)}
            </Button>
          ) : null}
        </>
      )}
    </div>
  );

  return (
    <div className="putaway-history with-bottom-action-bar">
      <Tabs
        aria-label={t.tabsLabel}
        value={scope}
        onChange={(value) => {
          setOpened(null);
          setScope(value === 'TERMINAL' ? 'TERMINAL' : 'WORKER');
        }}
        items={[
          { value: 'WORKER', label: t.tabs.mine, content: scope === 'WORKER' ? body : null },
          {
            value: 'TERMINAL',
            label: t.tabs.terminal,
            content: scope === 'TERMINAL' ? body : null,
          },
        ]}
      />

      {opened === null ? null : (
        <RecordSheet
          record={opened}
          place={
            placeNameOf(masters.get(opened.location.locationId)) || opened.location.locationCode
          }
          onClose={() => {
            setOpened(null);
          }}
        />
      )}

      <BottomActionBar
        secondary={{
          label: t.back(messages.putaway.title),
          onClick: () => void navigate('/putaway'),
        }}
      />
    </div>
  );
};
