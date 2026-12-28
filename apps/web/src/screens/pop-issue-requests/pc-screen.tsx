import type { PickingOrderProgress } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { plantToday } from '../../patterns/plant-time';
import {
  PcGrid,
  PcLoadFailed,
  PcPageNav,
  PcSearchField,
  PcSearchTools,
  PcSection,
  PcSelect,
  PcSplit,
  rowsBefore,
  usePaused,
  usePcPage,
  usePcRowKeys,
  usePcShortcuts,
} from '../../patterns/pop-pc';
import { PuScreen } from '../../patterns/pop-uniform';
import { issueRequestRowOf } from '../pop-home/issue-requests';
import { useLocationNames } from '../pop-location-label/use-location-names';
import type { UnitPeriod } from '../pop-work-history/period';
import { PeriodField } from '../pop-work-history/period-field';
import { issueRequestColumns } from './columns';
import { RequestItemsPane } from './items-pane';
import { REQUEST_STATES } from './model';
import { issueRequestKeys, SEARCH_MAX_LENGTH, useRequestDetail, useRequestList } from './queries';

const t = messages.popIssueRequests;
const home = messages.popChrome.home;
const stock = messages.popStockInquiry;

const ROW_PAUSE_MS = 120;
const SEARCH_PAUSE_MS = 250;

const useSettled = (value: string): string =>
  usePaused(value.trim().slice(0, SEARCH_MAX_LENGTH), SEARCH_PAUSE_MS);

export const PcIssueRequests = ({ warehouseId }: { warehouseId: number | null }) => {
  const queryClient = useQueryClient();
  const placeNameOf = useLocationNames(warehouseId);
  const [state, setState] = useState<PickingOrderProgress>('OPEN');
  const [due, setDue] = useState<UnitPeriod | null>(null);
  const [line, setLine] = useState('');
  const [q, setQ] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const lineQ = useSettled(line);
  const settledQ = useSettled(q);
  const criteria = { progress: state, due, lineQ, q: settledQ };
  const page = usePcPage(criteria, () => {
    setSelectedId(null);
  });
  const list = useRequestList(warehouseId, criteria, page);
  const rows = useMemo(() => {
    const today = plantToday();

    return (list.data?.orders ?? []).map((order) => issueRequestRowOf(order, today));
  }, [list.data]);
  const openRow = rows.find((row) => row.pickingOrderId === selectedId);
  const openId = openRow?.pickingOrderId ?? null;
  const isSettling = usePaused(openId, ROW_PAUSE_MS) !== openId;
  const detail = useRequestDetail(isSettling ? null : openId);

  const refresh = (): void => {
    void queryClient.invalidateQueries({ queryKey: issueRequestKeys.all });
  };

  const reset = (): void => {
    setState('OPEN');
    setDue(null);
    setLine('');
    setQ('');
    page.onPage(1);
  };

  usePcShortcuts({ F8: refresh });
  usePcRowKeys({
    ids: rows.map((row) => row.pickingOrderId),
    current: openId,
    onMove: setSelectedId,
  });

  return (
    <main className="pop-ui pu-wh psi-screen" aria-label={t.title}>
      <h1 className="psi-title">{t.title}</h1>
      <PuScreen className="psi-body">
        <div className="psi-cond">
          <PcSelect
            label={t.state}
            value={state}
            options={REQUEST_STATES.map((value) => ({ value, text: t.states[value] }))}
            onChange={(next) => {
              setState(next);
              setSelectedId(null);
            }}
          />
          <PeriodField
            label={home.issueDue}
            value={due}
            onChange={setDue}
            onAll={() => {
              setDue(null);
            }}
          />
          <PcSearchField label={t.line} value={line} isSide onChange={setLine} onSubmit={refresh} />
          <PcSearchField
            label={stock.search.label}
            placeholder={t.search}
            value={q}
            onChange={setQ}
            onSubmit={refresh}
          />
          <PcSearchTools
            resetLabel={stock.search.reset}
            submitLabel={stock.search.submit}
            onReset={reset}
            onSubmit={refresh}
          />
        </div>

        <PcSplit axis="y" name="issue-requests">
          <PcSection
            title={t.list}
            head={
              list.data === undefined ? null : (
                <span className="psi-note">{home.issueCount(list.data.total)}</span>
              )
            }
            pages={<PcPageNav of={page} total={list.data?.total} />}
          >
            <PcGrid
              key={[state, due?.from, due?.to, lineQ, settledQ, page.page].join('|')}
              label={t.list}
              storageKey="omf-mes:pop-pc:columns:issue-request-list"
              columns={issueRequestColumns(rowsBefore(page))}
              rows={rows}
              rowKey={(row) => String(row.pickingOrderId)}
              isCurrent={(row) => row.pickingOrderId === openId}
              revealKey={openId}
              onRowClick={(row) => {
                setSelectedId(row.pickingOrderId);
              }}
              isLoading={warehouseId !== null && list.isPending}
              empty={
                warehouseId === null ? (
                  stock.empty.awaitingWarehouse
                ) : list.isError ? (
                  <PcLoadFailed
                    title={home.issueFailed}
                    retryLabel={stock.retry}
                    onRetry={() => void list.refetch()}
                  />
                ) : (
                  t.empty
                )
              }
            />
          </PcSection>
          <RequestItemsPane
            key={openId}
            request={openRow}
            detail={detail}
            isSettling={isSettling}
            placeNameOf={placeNameOf}
          />
        </PcSplit>
      </PuScreen>
    </main>
  );
};
