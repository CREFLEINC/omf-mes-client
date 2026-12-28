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
  usePaused,
  usePcPage,
  usePcShortcuts,
} from '../../patterns/pop-pc';
import { PuScreen } from '../../patterns/pop-uniform';
import { useLocationNames } from '../pop-location-label/use-location-names';
import type { UnitPeriod } from '../pop-work-history/period';
import { PeriodField } from '../pop-work-history/period-field';
import { requestItemColumns } from './columns';
import { REQUEST_STATES, requestItemRowsOf } from './model';
import { issueRequestKeys, SEARCH_MAX_LENGTH, useRequestList } from './queries';

const t = messages.popIssueRequests;
const home = messages.popChrome.home;
const stock = messages.popStockInquiry;

const SEARCH_PAUSE_MS = 250;

const useSettled = (value: string): string =>
  usePaused(value.trim().slice(0, SEARCH_MAX_LENGTH), SEARCH_PAUSE_MS);

export const PcIssueRequests = ({ warehouseId }: { warehouseId: number | null }) => {
  const queryClient = useQueryClient();
  const placeNameOf = useLocationNames(warehouseId);
  const [state, setState] = useState<PickingOrderProgress>('OPEN');
  const [due, setDue] = useState<UnitPeriod | null>(null);
  const [line, setLine] = useState('');
  const [item, setItem] = useState('');
  const [q, setQ] = useState('');

  const lineQ = useSettled(line);
  const itemQ = useSettled(item);
  const settledQ = useSettled(q);
  const criteria = { progress: state, due, lineQ, itemQ, q: settledQ };
  const page = usePcPage(criteria);
  const list = useRequestList(warehouseId, criteria, page);
  const rows = useMemo(() => {
    const today = plantToday();

    return (list.data?.orders ?? []).flatMap((order) => requestItemRowsOf(order, { today, itemQ }));
  }, [list.data, itemQ]);

  const refresh = (): void => {
    void queryClient.invalidateQueries({ queryKey: issueRequestKeys.all });
  };

  const reset = (): void => {
    setState('OPEN');
    setDue(null);
    setLine('');
    setItem('');
    setQ('');
    page.onPage(1);
  };

  usePcShortcuts({ F8: refresh });

  const countOf = ({ orders, total }: NonNullable<typeof list.data>): string => {
    const requests = home.issueCount(total);

    return orders.length === total ? t.counts(requests, rows.length) : requests;
  };

  return (
    <main className="pop-ui pu-wh psi-screen" aria-label={t.title}>
      <h1 className="psi-title">{t.title}</h1>
      <PuScreen className="psi-body">
        <div className="psi-cond">
          <PcSelect
            label={t.state}
            value={state}
            options={REQUEST_STATES.map((value) => ({ value, text: t.states[value] }))}
            onChange={setState}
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
            label={t.item}
            placeholder={t.itemSearch}
            value={item}
            isSide
            onChange={setItem}
            onSubmit={refresh}
          />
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

        <PcSection
          title={t.list}
          head={
            list.data === undefined ? null : <span className="psi-note">{countOf(list.data)}</span>
          }
          pages={<PcPageNav of={page} total={list.data?.total} />}
        >
          <PcGrid
            key={[state, due?.from, due?.to, lineQ, itemQ, settledQ, page.page].join('|')}
            label={t.list}
            storageKey="omf-mes:pop-pc:columns:issue-request-item-places"
            columns={requestItemColumns(placeNameOf)}
            rows={rows}
            rowKey={(row) => row.key}
            rowClass={(row) =>
              row.isFirst && row !== rows[0] ? 'is-fixed is-rack-start' : 'is-fixed'
            }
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
      </PuScreen>
    </main>
  );
};
