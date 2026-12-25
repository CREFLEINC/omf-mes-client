import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { formatPlantDateTime } from '../../patterns/plant-time';
import { usePopIdentity } from '../../patterns/pop-identity';
import {
  PcGrid,
  PcItemSpec,
  PcLoadFailed,
  PcSearchField,
  PcSearchTools,
  pcMidColumn,
  pcPickColumn,
  pcQtyColumn,
  pcTextColumn,
  usePcRowKeys,
  usePcShortcuts,
  type PcColumn,
} from '../../patterns/pop-pc';
import { PopTopPrinter } from '../../patterns/pop-top-status';
import { PuIcon, PuScreen, puToast } from '../../patterns/pop-uniform';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { LabelPrinterChip, useLabelPrinter } from '../pop-material-lot-label/label-printer';
import { useReissueReasons } from '../pop-material-lot-label/queries';
import { LabelHubViews } from '../pop-label-print/hub-views';
import { recentWeek, type UnitPeriod } from '../pop-work-history/period';
import { PeriodField } from '../pop-work-history/period-field';
import { ReprintReasonDialog } from '../pop-work-history/reprint-dialog';
import { useUomLookup } from '../production-result/uom-lookup';
import {
  LABEL_TYPES,
  SEARCH_MAX_LENGTH,
  labelHistoryKeys,
  useFailedLabelCount,
  useLabelHistory,
  type DocumentIssue,
  type LabelType,
} from './queries';
import { canReprintIssue, reprintResultView, useLabelReprint } from './reprint';
import { labelTypeText, nameOf } from './view';

const t = messages.popLabelHistory;
const stock = messages.popStockInquiry;
const history = messages.popWorkHistory;

const NO_PICKS: ReadonlySet<number> = new Set();

const orNone = (value: string | null | undefined): string => value || stock.none;

const issuedAtText = (value: string): string => (formatPlantDateTime(value) ?? value).slice(5);

export const PcLabelHistory = () => {
  const queryClient = useQueryClient();
  const { workerNo } = usePopIdentity();
  const uom = useUomLookup();
  const reprint = useLabelReprint(workerNo, uom.labelOf);
  const printer = useLabelPrinter();
  const [isReasonOpen, setReasonOpen] = useState(false);
  const reasons = useReissueReasons(isReasonOpen);

  const [period, setPeriod] = useState<UnitPeriod>(recentWeek);
  const [type, setType] = useState<LabelType | null>(null);
  const [failedOnly, setFailedOnly] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState(NO_PICKS);
  const [cursor, setCursor] = useState<number | null>(null);

  const filter = { period, type, q };
  const list = useLabelHistory({ ...filter, failedOnly });
  const failedCount = useFailedLabelCount(filter);
  const rows = useMemo(() => list.data?.items ?? [], [list.data]);
  const reprintable = useMemo(() => rows.filter(canReprintIssue), [rows]);
  const chosen = reprintable.filter((row) => picked.has(row.documentIssueLogId));
  const isAllOn = reprintable.length > 0 && chosen.length === reprintable.length;
  const isBusy = reprint.isRunning;
  const canReprint = chosen.length > 0 && workerNo !== null && !isBusy;

  const changeCondition = (apply: () => void): void => {
    apply();
    setPicked(NO_PICKS);
    setCursor(null);
  };

  const toggle = (row: DocumentIssue): void => {
    const id = row.documentIssueLogId;

    setCursor(id);
    if (isBusy || !canReprintIssue(row)) return;
    setPicked((previous) => {
      const next = new Set(previous);

      if (!next.delete(id)) next.add(id);

      return next;
    });
  };

  const submit = (): void => {
    if (isBusy) return;
    const value = searchText.trim().slice(0, SEARCH_MAX_LENGTH);

    if (value === '' || value === q) {
      void queryClient.invalidateQueries({ queryKey: labelHistoryKeys.all });
    } else {
      changeCondition(() => {
        setQ(value);
      });
    }
    setSearchText('');
  };

  const reset = (): void => {
    changeCondition(() => {
      setPeriod(recentWeek());
      setType(null);
      setFailedOnly(false);
      setSearchText('');
      setQ('');
    });
  };

  const openReason = (): void => {
    if (canReprint) setReasonOpen(true);
  };

  const startReprint = async (reasonCode: string): Promise<void> => {
    const results = await reprint.run(chosen, {
      reissueReasonCode: reasonCode,
      printerName: printer.printerName,
      shellPrinterName: printer.shellPrinterName,
    });

    if (results.length === 0) return;
    setPicked(NO_PICKS);

    const view = reprintResultView(results);

    puToast(view.text, view.tone);
  };

  const loadMore = (): void => {
    if (list.hasNextPage && !list.isFetching) void list.fetchNextPage();
  };

  usePcShortcuts({ F8: submit, F9: openReason });
  usePcRowKeys({
    ids: rows.map((row) => row.documentIssueLogId),
    current: cursor,
    onMove: (id, index) => {
      setCursor(id);
      if (index >= rows.length - 5) loadMore();
    },
    onToggle: (id) => {
      const row = rows.find((each) => each.documentIssueLogId === id);
      if (row !== undefined) toggle(row);
    },
  });

  const columns: PcColumn<DocumentIssue>[] = [
    pcPickColumn({
      allLabel: t.table.selectAll,
      isAllOn,
      onToggleAll: () => {
        setPicked(isAllOn ? NO_PICKS : new Set(reprintable.map((row) => row.documentIssueLogId)));
      },
      labelOf: (row) => t.table.select(row.lotNo ?? row.target.displayName),
      isOn: (row) => picked.has(row.documentIssueLogId),
      isLocked: isBusy,
      isPickable: canReprintIssue,
      onToggle: toggle,
    }),
    pcMidColumn('no', stock.columns.no, 52, (_row, index) => index + 1),
    pcMidColumn('issuedAt', t.table.issuedAt, 146, (row) => issuedAtText(row.issuedAt)),
    pcMidColumn('type', t.table.type, 92, (row) => labelTypeText(row.documentTypeCode)),
    pcTextColumn('itemCode', stock.columns.itemCode, 128, (row) => orNone(row.itemCode)),
    pcTextColumn('name', t.pc.name, undefined, (row) => nameOf(row).name),
    {
      key: 'itemSpec',
      header: messages.common.itemSpec,
      width: 150,
      render: (row) =>
        row.itemCode == null ? stock.none : <PcItemSpec of={{ itemCode: row.itemCode }} />,
    },
    pcTextColumn('code', t.pc.code, 330, (row) => row.lotNo ?? row.target.displayName),
    pcQtyColumn('issueSeq', t.table.issueSeq, 82, (row) => row.issueSeq),
    pcTextColumn('reason', t.pc.reason, 120, (row) => orNone(row.reissueReasonName)),
    pcTextColumn('worker', t.table.worker, 130, (row) => orNone(row.issuedByName)),
    pcTextColumn('terminal', t.pc.terminal, 120, (row) => orNone(row.terminalName)),
    pcTextColumn('printer', t.pc.printer, 120, (row) => orNone(row.printerName)),
    pcMidColumn('outcome', t.table.outcome, 104, (row) => (
      <span className={row.printOutcome === 'FAILED' ? 'psi-bad' : undefined}>
        {t.outcome[row.printOutcome]}
      </span>
    )),
  ];

  return (
    <main className="pop-ui pu-wh psi-screen" aria-label={t.title}>
      <h1 className="psi-title">{t.title}</h1>
      <PopTopPrinter>
        <LabelPrinterChip printer={printer} isLocked={isBusy} />
      </PopTopPrinter>
      <PopWorkerMissingBanner workerNo={workerNo} />

      <PuScreen className="psi-body is-single">
        <div className="psi-cond" role="group" aria-label={t.filter.label}>
          <LabelHubViews current="history" isLocked={isBusy} />
          <PeriodField
            label={t.pc.period}
            value={period}
            onChange={(next) => {
              changeCondition(() => {
                setPeriod(next);
              });
            }}
          />
          <label className="psi-cell">
            {t.filter.type}
            <select
              className="psi-input psi-state"
              value={type ?? ''}
              onChange={(event) => {
                changeCondition(() => {
                  setType(LABEL_TYPES.find((each) => each === event.target.value) ?? null);
                });
              }}
            >
              <option value="">{t.filter.all}</option>
              {LABEL_TYPES.map((each) => (
                <option key={each} value={each}>
                  {t.types[each]}
                </option>
              ))}
            </select>
          </label>
          <label className="psi-cell">
            {t.table.outcome}
            <select
              className="psi-input psi-state"
              value={failedOnly ? 'FAILED' : ''}
              onChange={(event) => {
                changeCondition(() => {
                  setFailedOnly(event.target.value === 'FAILED');
                });
              }}
            >
              <option value="">{t.filter.all}</option>
              <option value="FAILED">{t.outcome.FAILED}</option>
            </select>
          </label>
          <PcSearchField
            label={stock.search.label}
            placeholder={t.filter.search}
            value={searchText}
            onChange={setSearchText}
            onSubmit={submit}
          />
          <PcSearchTools
            resetLabel={stock.search.reset}
            submitLabel={stock.search.submit}
            isLocked={isBusy}
            onReset={reset}
            onSubmit={submit}
          />
        </div>

        <section className="psi-section">
          <div className="psi-head">
            <h2>{t.table.label}</h2>
            {q === '' ? null : (
              <button
                type="button"
                className="psi-filter"
                aria-label={`${stock.filter.text(q)} ${stock.filter.clear}`}
                onClick={() => {
                  changeCondition(() => {
                    setQ('');
                  });
                }}
              >
                <span>{stock.filter.text(q)}</span>
                <PuIcon name="x" />
              </button>
            )}
            {list.data === undefined ? null : (
              <span className="psi-note">{t.pc.rows(list.data.total)}</span>
            )}
            {failedCount === null || failedCount === 0 ? null : (
              <span className="psi-bad">{t.pc.failed(failedCount)}</span>
            )}
            <div className="psi-tools">
              <span className="psi-note" role="status">
                {reprint.progress !== null
                  ? history.bar.running(reprint.progress.done + 1, reprint.progress.total)
                  : workerNo === null
                    ? t.bar.worker
                    : chosen.length === 0
                      ? null
                      : t.pc.picked(chosen.length)}
              </span>
              {chosen.length === 0 ? null : (
                <button
                  type="button"
                  className="psi-btn"
                  disabled={isBusy}
                  onClick={() => {
                    setPicked(NO_PICKS);
                  }}
                >
                  {t.bar.clear}
                </button>
              )}
              <button
                type="button"
                className="psi-btn is-primary"
                aria-keyshortcuts="F9"
                disabled={!canReprint}
                onClick={openReason}
              >
                {chosen.length === 0 ? history.bar.reprint : t.bar.reprint(chosen.length)}
                <kbd>F9</kbd>
              </button>
            </div>
          </div>
          <PcGrid
            key={JSON.stringify({ ...filter, failedOnly })}
            label={t.table.label}
            storageKey="omf-mes:pop-pc:columns:label-history"
            columns={columns}
            rows={rows}
            rowKey={(row) => String(row.documentIssueLogId)}
            isCurrent={(row) => row.documentIssueLogId === cursor}
            isCursor
            revealKey={cursor}
            rowClass={(row) =>
              !canReprintIssue(row) ? 'is-fixed' : picked.has(row.documentIssueLogId) && 'is-picked'
            }
            isLoading={list.isPending}
            onRowClick={toggle}
            onNearEnd={loadMore}
            empty={
              list.isError ? (
                <PcLoadFailed
                  title={t.empty.loadFailed}
                  retryLabel={t.empty.retry}
                  onRetry={() => void list.refetch()}
                />
              ) : q === '' ? (
                t.empty.title
              ) : (
                t.empty.searchTitle
              )
            }
          />
        </section>
      </PuScreen>

      {isReasonOpen ? (
        <ReprintReasonDialog
          reasons={reasons}
          target={t.bar.target(chosen.length)}
          printerName={printer.printerName}
          onCancel={() => {
            setReasonOpen(false);
          }}
          onConfirm={(code) => {
            setReasonOpen(false);
            void startReprint(code);
          }}
        />
      ) : null}
    </main>
  );
};
