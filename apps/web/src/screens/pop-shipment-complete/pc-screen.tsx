import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';

import { formatQty } from '../../patterns/package-qty';
import { usePopIdentity } from '../../patterns/pop-identity';
import {
  PcButton,
  PcGrid,
  PcItemSpec,
  PcLoadFailed,
  PcPageNav,
  PcSearchField,
  PcSearchTools,
  PcSection,
  PcSelect,
  PcSplit,
  pcMidColumn,
  pcQtyColumn,
  pcTextColumn,
  rowsBefore,
  usePaused,
  usePcPage,
  usePcRowKeys,
  usePcShortcuts,
  type PcColumn,
} from '../../patterns/pop-pc';
import { PuScreen } from '../../patterns/pop-uniform';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { toApiError } from '../../patterns/request';
import { useWorkerSession } from '../../patterns/worker-session';
import {
  directCodeOf,
  isAlreadyCompleted,
  isCompletable,
  lookupFailureOf,
  scannedCodeOf,
  SHIPMENT_REQUEST_CODE_PREFIX,
  type CompletionResult,
  type SearchRowView,
} from './model';
import { AlreadyView, ResultView } from './outcome-views';
import { PcDetail } from './pc-detail';
import {
  openedShipmentRequestKey,
  shipmentRequestSearchKey,
  useOpenedShipmentRequest,
  useShipmentRequestSearchPage,
} from './queries';
import { blockerText } from './search-dialog';
import { useCompleteRun } from './use-complete-run';
import './uniform.css';
import './pc.css';

const t = messages.popShipmentComplete;
const stock = messages.popStockInquiry;

const ROW_PAUSE_MS = 120;
const SEARCH_PAUSE_MS = 250;

type StatusChoice = 'ALL' | 'READY';
const STATUS_CHOICES: readonly StatusChoice[] = ['ALL', 'READY'];

const columnsAfter = (before: number): PcColumn<SearchRowView>[] => [
  pcMidColumn('no', stock.columns.no, 44, (_row, index) => before + index + 1),
  pcMidColumn('status', t.pc.status, 84, (row) => (
    <span className={row.ready ? 'psi-new' : 'psi-bad'}>
      {row.ready ? t.pc.statuses.READY : t.pc.statuses.BLOCKED}
    </span>
  )),
  pcMidColumn('shipDate', t.pc.shipDate, 92, (row) => row.requestedShipDate),
  pcTextColumn('customer', t.head.customer, 170, (row) => row.customerName || stock.none),
  pcQtyColumn('target', t.pc.target, 84, (row) => formatQty(row.target)),
  pcQtyColumn('picked', t.pc.picked, 84, (row) => formatQty(row.picked)),
  pcMidColumn('uom', stock.columns.uom, 54, (row) => row.uom || stock.none),
  pcTextColumn('itemCode', stock.columns.itemCode, 130, (row) => row.firstItem?.code ?? stock.none),
  pcTextColumn(
    'itemName',
    stock.columns.itemName,
    undefined,
    (row) => row.firstItem?.name ?? stock.none,
  ),
  {
    key: 'itemSpec',
    header: messages.common.itemSpec,
    width: 140,
    render: (row) =>
      row.firstItem === null ? stock.none : <PcItemSpec of={{ itemCode: row.firstItem.code }} />,
  },
  pcQtyColumn('itemCount', t.pc.itemCount, 60, (row) =>
    formatQty(row.firstItem === null ? 0 : row.moreItems + 1),
  ),
  pcQtyColumn('lots', t.pc.lots, 56, (row) => formatQty(row.lotCount)),
  pcTextColumn('reason', t.pc.reason, 250, blockerText),
  pcTextColumn('requestNo', t.pc.requestNo, 150, (row) => row.shipmentRequestNo),
];

const lookupFailedText = (error: unknown, code: string): string => {
  switch (lookupFailureOf(toApiError(error))) {
    case 'otherBusinessUnit':
      return `${t.bu012.otherBusinessUnit}. ${t.bu012.otherBusinessUnitDetail}`;
    case 'notCode':
      return t.scan.notCode(code);
    case 'notFound':
      return t.scan.directNotFound(requestNoOf(code));
    case 'failed':
      return t.pc.loadFailed;
  }
};

const requestNoOf = (code: string): string => code.slice(SHIPMENT_REQUEST_CODE_PREFIX.length);

const passedCodeOf = (params: URLSearchParams): string | null => {
  const no = params.get('no')?.trim() ?? '';

  return no === '' ? null : directCodeOf(no);
};

export const PcShipmentComplete = () => {
  const queryClient = useQueryClient();
  const identity = usePopIdentity();
  const session = useWorkerSession();
  const workerNo = identity.workerNo?.trim() || session?.worker.workerNo?.trim() || null;
  const workerLabel =
    session !== null && session.worker.workerNo === workerNo && session.worker.workerName
      ? `${session.worker.workerName} (${workerNo})`
      : workerNo;
  const [searchParams, setSearchParams] = useSearchParams();

  const [status, setStatus] = useState<StatusChoice>('ALL');
  const [q, setQ] = useState('');
  const [code, setCode] = useState(() => passedCodeOf(searchParams));
  const [result, setResult] = useState<CompletionResult | null>(null);

  const settledQ = usePaused(q.trim(), SEARCH_PAUSE_MS);
  const criteria = { q: settledQ, readyOnly: status === 'READY' };
  const page = usePcPage(criteria, () => {
    if (result === null) select(null);
  });
  const list = useShipmentRequestSearchPage(criteria, page);
  const rows = list.data?.rows ?? [];
  const settledCode = usePaused(code, ROW_PAUSE_MS);
  const isSettling = settledCode !== code;
  const opened = useOpenedShipmentRequest(isSettling ? null : code, 0);
  const completion = isSettling || opened.isError ? undefined : opened.data;

  const complete = useCompleteRun({
    onDone: (done) => {
      setResult(done);
      setCode(null);
    },
    onBlocked: (sent, blockers) => {
      queryClient.setQueryData(openedShipmentRequestKey(sent.code), { ...sent, blockers });
    },
    reread: (_sent, onRead) => {
      void opened.refetch().then(({ data, isSuccess }) => {
        if (isSuccess) onRead(data);
      });
    },
  });

  useEffect(() => {
    if (searchParams.has('no')) setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);

  const select = (next: string | null): void => {
    if (complete.isPending || next === code) return;
    complete.clearFailure();
    complete.resetKey();
    setResult(null);
    setCode(next);
  };

  const changeCondition = (apply: () => void): void => {
    if (complete.isPending) return;
    apply();
    if (result === null) select(null);
  };

  const refresh = (): void => {
    void queryClient.invalidateQueries({ queryKey: shipmentRequestSearchKey });
    if (code !== null) void opened.refetch();
  };

  const submitSearch = (): void => {
    const scanned = scannedCodeOf(q);
    if (scanned === null) {
      refresh();
      return;
    }
    if (complete.isPending) return;
    setQ('');
    if (scanned === code) refresh();
    else select(scanned);
  };

  const reset = (): void => {
    if (complete.isPending) return;
    setStatus('ALL');
    setQ('');
    page.onPage(1);
    select(null);
    setResult(null);
  };

  const canComplete =
    completion !== undefined &&
    isCompletable(completion) &&
    workerNo !== null &&
    !opened.isFetching &&
    !complete.isPending;

  const submit = (): void => {
    if (canComplete) complete.run(completion, workerNo);
  };

  usePcShortcuts({ F8: submitSearch, F9: submit });
  usePcRowKeys({
    ids: rows.map((row) => row.code),
    current: code,
    onMove: select,
  });

  const detail =
    result !== null ? (
      <div className="psc-pc-outcome pu-compact">
        <ResultView result={result} workerNo={workerLabel} />
      </div>
    ) : completion === undefined ? (
      <div
        className="psi-grid-empty psc-pc-empty"
        aria-busy={(code !== null && !opened.isError) || undefined}
      >
        {code === null ? (
          t.pc.awaiting
        ) : opened.isError && !isSettling ? (
          <PcLoadFailed
            title={lookupFailedText(opened.error, code)}
            retryLabel={t.search.retry}
            onRetry={() => void opened.refetch()}
          />
        ) : null}
      </div>
    ) : isAlreadyCompleted(completion) ? (
      <div className="psc-pc-outcome pu-compact">
        <AlreadyView completion={completion} />
      </div>
    ) : (
      <PcDetail key={completion.code} completion={completion} />
    );

  return (
    <main className="pop-ui pu-wh psi-screen" aria-label={t.title}>
      <h1 className="psi-title">{t.title}</h1>
      <PopWorkerMissingBanner workerNo={workerNo} />

      <PuScreen className="psi-body">
        <div className="psi-cond">
          <PcSelect
            label={t.pc.status}
            value={status}
            options={STATUS_CHOICES.map((value) => ({ value, text: t.pc.statuses[value] }))}
            isLocked={complete.isPending}
            onChange={(next) => {
              changeCondition(() => {
                setStatus(next);
              });
            }}
          />
          <PcSearchField
            label={stock.search.label}
            placeholder={t.pc.search}
            value={q}
            onChange={(next) => {
              changeCondition(() => {
                setQ(next);
              });
            }}
            onSubmit={submitSearch}
          />
          <PcSearchTools
            resetLabel={stock.search.reset}
            submitLabel={stock.search.submit}
            isLocked={complete.isPending}
            onReset={reset}
            onSubmit={submitSearch}
          />
        </div>

        <PcSplit axis="y" name="shipment-complete">
          <PcSection
            title={t.search.waitingTitle}
            head={
              list.data === undefined ? null : (
                <span className="psi-note">{t.pc.rows(list.data.total)}</span>
              )
            }
            pages={<PcPageNav of={page} total={list.data?.total} isLocked={complete.isPending} />}
          >
            <PcGrid
              key={`${status}|${settledQ}|${String(page.page)}`}
              label={t.search.caption}
              storageKey="omf-mes:pop-pc:columns:shipment-complete"
              columns={columnsAfter(rowsBefore(page))}
              rows={rows}
              rowKey={(row) => String(row.shipmentRequestId)}
              isCurrent={(row) => row.code === code}
              revealKey={code}
              isLoading={list.isPending}
              onRowClick={(row) => {
                select(row.code);
              }}
              empty={
                list.isError ? (
                  <PcLoadFailed
                    title={t.search.failed}
                    retryLabel={t.search.retry}
                    onRetry={() => void list.refetch()}
                  />
                ) : (
                  t.search.empty
                )
              }
            />
          </PcSection>

          <PcSection
            title={t.head.request}
            head={
              <>
                {code === null ? null : <span className="psi-note">{requestNoOf(code)}</span>}
                {complete.failure === null ? null : (
                  <span className="psi-note is-error" role="alert" title={complete.failure}>
                    {complete.failure}
                  </span>
                )}
              </>
            }
            tools={
              <>
                {workerNo === null ? <span className="psi-note">{stock.bar.worker}</span> : null}
                <PcButton isPrimary shortcut="F9" disabled={!canComplete} onClick={submit}>
                  {complete.isPending ? t.bar.completing : t.bar.complete}
                </PcButton>
              </>
            }
          >
            {detail}
          </PcSection>
        </PcSplit>
      </PuScreen>
    </main>
  );
};
