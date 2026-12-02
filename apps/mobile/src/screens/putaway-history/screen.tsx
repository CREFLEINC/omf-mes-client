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
import type { Location } from '../../patterns/locations';
import {
  putawayRecordKeys,
  useLocationMasters,
  usePutawayRecords,
  type PutawayRecord,
  type PutawayRecordScope,
} from './queries';
import '../../patterns/item-sheet.css';
import './screen.css';

const t = messages.putawayHistory;

/** 오늘에서 며칠 전까지 볼 수 있는가(FR-006 — 오늘 ~ 6일 전, 서버도 같은 범위만 받는다). */
const OLDEST_DAY = 6;

const DAY_MS = 24 * 60 * 60 * 1000;

/** 공장 영업일 `YYYY-MM-DD` 에서 며칠 앞의 날짜와 요일. 날짜 글만 다루므로 기기 시간대와 무관하다. */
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

/** 줄의 예외 — 입고 취소됨은 흐리게, 취소 요청 중 · 불량은 옅은 경고 바탕. 까닭은 시트의 칩이 말한다. */
const stateOf = (record: PutawayRecord): 'cancelled' | 'requested' | 'defective' | undefined =>
  record.receiptStatusCode === 'CANCELLED'
    ? 'cancelled'
    : record.receiptStatusCode === 'CANCEL_REQUESTED'
      ? 'requested'
      : record.qualityStatusCode === 'DEFECTIVE'
        ? 'defective'
        : undefined;

/** 수량 — 숫자와 작은 단위. 서버는 글자로 준다. */
const qtyText = (qty: string): string => {
  const value = Number(qty);

  return Number.isFinite(value) ? value.toLocaleString('en-US') : qty;
};

/**
 * 위치 칸 — 맨 아래 위치 하나만(사용자 지시 2026-12-02). 별칭이 있으면 별칭만, 없으면 코드의 마지막 마디만
 * (`K7QX-Z01-R001-L01-C01` → `C01`). 서버가 만든 자리(적치 대기 · 창고 전체)는 역할 이름. 전체 코드와 경로는 시트에 있다.
 */
const placeOf = (record: PutawayRecord, master: Location | undefined): string => {
  const alias = master?.aliasName?.trim();
  if (alias) return alias;
  if (master?.systemRoleCode) return t.systemPlace[master.systemRoleCode];

  return record.location.locationCode.split('-').at(-1) || record.location.locationCode;
};

/**
 * 적치 한 줄 — No · 시각 · 품목코드 · 위치 · 수량(시안 A · 사용자 결정 2026-12-02). 품목코드 · 위치는 줄여서라도 한 줄.
 * 줄을 누르면 시트로 나머지(품목명 · LOT · 경로 · 방식 · 전표 번호 · 작업자)를 본다 — 고치는 길은 없다(FR-016).
 */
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
  /* 줄 어디를 눌러도 시트가 열린다 — 키보드 · 낭독기는 품목 칸의 단추로. */
  <tr className="putaway-history__row" data-state={stateOf(record)} onClick={onOpen}>
    <td className="putaway-history__no">{no}</td>
    <td className="putaway-history__time">{plantClock(record.recordedAt)}</td>
    <td className="putaway-history__item">
      <button
        type="button"
        className="putaway-history__open"
        aria-label={t.open(record.item.itemCode, record.location.locationCode)}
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

/** 줄을 누르면 올라오는 시트 — 이름표 칸으로 나머지 사실을 본다. */
const RecordSheet = ({ record, onClose }: { record: PutawayRecord; onClose: () => void }) => {
  const s = t.sheet;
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
        <dd className="putaway-history__lot">{record.lot.lotNo}</dd>
        <dt>{s.location}</dt>
        <dd>
          <span className="sheet-facts__code">{record.location.locationCode}</span>
          <span className="putaway-history__path">{record.location.path}</span>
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

/**
 * M-01-14 적치 기록 — 서버에 남은 적치를 「내 기록」 또는 「이 단말」로 영업일 하루씩 본다.
 *
 * 적치 화면 아래에 쌓던 「적치됨」 목록을 옮겨 온 자리다(피처 011). 그 목록은 화면 메모리에만 있어
 * 나갔다 오면 비었다. 여기는 서버 이력이라 화면을 나갔다 오거나 앱을 다시 켜도 같은 것이 보인다.
 * 전송 대기는 서버에 아직 없으므로 줄에 섞지 않고 건수와 입구만 보인다(FR-014).
 */
export const PutawayHistoryScreen = () => {
  useScreenTitle(t.title);

  const navigate = useNavigate();
  const { worker } = useWorkerSession();
  const { countPending } = useOutbox();
  const failureText = useLoadFailure();

  const [scope, setScope] = useState<PutawayRecordScope>('WORKER');
  const [back, setBack] = useState(0);
  /* 시트로 연 줄. 기준 · 날짜를 바꾸면 닫는다. */
  const [opened, setOpened] = useState<PutawayRecord | null>(null);

  const today = plantToday();
  const day = shiftDay(today, back);
  const records = usePutawayRecords(scope, worker?.workerNo ?? null, day.date);

  /* 이 화면에서 적치로 담긴 것 — 적치 · 입고 완료와 임시 위치 적재 둘 다(FR-009 범위). */
  const queued =
    countPending(messages.putaway.record) + countPending(messages.temporaryPutaway.record);

  /*
   * 전송 대기가 줄면 그만큼 서버에 들어갔다 — 화면을 연 채로 보내져도 목록에 나타나게 다시 부른다(FR-014 · H12).
   * 안내만 사라지고 목록이 그대로면 「보내지면 여기에 나옵니다」가 거짓이 된다.
   */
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
  /* 불러온 목록이 없으면(끊김 · 실패 · 불러오는 중) 「0건」이라고 하지 않는다. */
  const count = list?.total ?? null;

  const body: ReactNode = (
    <div className="putaway-history__body">
      <div className="putaway-history__date">
        <IconButton
          icon="chevron_left"
          size="lg"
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
          size="lg"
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

      {/*
       * 연결이 끊긴 채 열면 이번 실행에서 받아 둔 목록을 그때 시각과 함께 그대로 보인다. 받은 적이 없으면
       * 「없습니다」라고 하지 않고 연결되면 불러온다고만 말한다.
       */}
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
          <div className="putaway-history__box">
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
                    place={placeOf(record, masters.get(record.location.locationId))}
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
