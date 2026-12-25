import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import {
  PcButton,
  PcChoices,
  PcGrid,
  PcLoadFailed,
  PcSearchField,
  PcSearchTools,
  PcSection,
  pcMidColumn,
  pcPickColumn,
  usePcRowKeys,
  usePcShortcuts,
  type PcColumn,
} from '../../patterns/pop-pc';
import { PopTopPrinter } from '../../patterns/pop-top-status';
import { PuScreen } from '../../patterns/pop-uniform';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { LabelPrinterChip } from '../pop-material-lot-label/label-printer';
import { ReasonDialog } from './label-parts';
import { PRINTED_PERIODS, type LabelState } from './split-lots';
import type { useBundleLabels } from './use-bundle-labels';
import type { useSplitLabels } from './use-split-labels';
import { recentWeek } from '../pop-work-history/period';
import { PeriodField } from '../pop-work-history/period-field';

const tp = messages.popWorkHistory.period;

const t = messages.goodsIssueQr;
const stock = messages.popStockInquiry;

const STATES: readonly LabelState[] = ['UNPRINTED', 'PRINTED'];

type LabelWork = ReturnType<typeof useSplitLabels> | ReturnType<typeof useBundleLabels>;

export const PcLabelBoard = <Row,>({
  work,
  kindChoices,
  placeholder,
  title,
  storageKey,
  rows,
  idOf,
  nameOf,
  revealId,
  columns,
  selected,
  chosen,
  isAllOn,
  onToggle,
  onToggleAll,
  asksReason,
  reasonNeed,
  hasElsewhere,
  emptyText,
  loadFailedText,
  preview,
}: {
  work: LabelWork;
  kindChoices: (isLocked: boolean) => ReactNode;
  placeholder: string;
  title: string;
  storageKey: string;
  rows: readonly Row[];
  idOf: (row: Row) => number;
  nameOf: (row: Row) => string;
  revealId: number | null;
  columns: readonly PcColumn<Row>[];
  selected: ReadonlySet<number>;
  chosen: readonly Row[];
  isAllOn: boolean;
  onToggle: (row: Row) => void;
  onToggleAll: (isOn: boolean) => void;
  asksReason: boolean;
  reasonNeed: string;
  hasElsewhere: boolean;
  emptyText: string;
  loadFailedText: string;
  preview: (row: Row) => ReactNode;
}) => {
  const { isBusy, isPrintedTab, tab, current, workerNo } = work;
  const searchRef = useRef<HTMLInputElement>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const [isReasonOpen, setReasonOpen] = useState(false);
  const [recent] = useState(recentWeek);
  const query = work.query.trim();
  const otherState = isPrintedTab ? 'UNPRINTED' : 'PRINTED';
  const shown = rows.find((row) => idOf(row) === cursor) ?? chosen[0];

  useEffect(() => {
    if (revealId !== null) setCursor(revealId);
  }, [revealId]);

  const toggle = (row: Row): void => {
    setCursor(idOf(row));
    if (!isBusy) onToggle(row);
  };

  const submit = (): void => {
    if (isBusy) return;
    if (query === '') void current.refetch();
    else work.submitScan(query);
    searchRef.current?.select();
  };

  const requestPrint = (): void => {
    if (!work.canPrint) return;
    if (asksReason) setReasonOpen(true);
    else void work.startPrint(null);
  };

  const chooseTab = (next: LabelState, keepsQuery = false): void => {
    work.chooseTab(next, keepsQuery);
    setCursor(null);
  };

  usePcShortcuts({ F8: submit, F9: requestPrint });
  usePcRowKeys({
    ids: rows.map(idOf),
    current: cursor,
    onMove: setCursor,
    onToggle: (id) => {
      const row = rows.find((each) => idOf(each) === id);

      if (row !== undefined) toggle(row);
    },
  });

  return (
    <main className="pop-ui pu-wh psi-screen" aria-label={t.title}>
      <h1 className="psi-title">{t.title}</h1>
      <PopTopPrinter>
        <LabelPrinterChip printer={work.printer} isLocked={isBusy} />
      </PopTopPrinter>
      <PopWorkerMissingBanner workerNo={workerNo} />

      <PuScreen className="psi-body is-single">
        <div className="psi-cond">
          <div className="psi-cell">
            {t.pc.kind}
            {kindChoices(isBusy)}
          </div>
          <div className="psi-cell">
            {t.pc.state}
            <PcChoices
              label={t.pc.state}
              value={tab}
              options={STATES.map((value) => ({ value, text: t.pc.states[value] }))}
              isLocked={isBusy}
              onChange={chooseTab}
            />
          </div>
          <PeriodField
            label={tp.by.shipped}
            value={work.dates ?? (isPrintedTab ? recent : null)}
            isLocked={isBusy}
            onChange={work.changeDates}
            onAll={
              isPrintedTab
                ? undefined
                : () => {
                    work.changeDates(null);
                  }
            }
          />
          <PcSearchField
            label={stock.search.label}
            placeholder={placeholder}
            value={work.query}
            inputRef={searchRef}
            isLocked={isBusy}
            onChange={work.changeQuery}
            onSubmit={submit}
          />
          <PcSearchTools
            resetLabel={stock.search.reset}
            submitLabel={stock.search.submit}
            isLocked={isBusy}
            onReset={() => {
              chooseTab('UNPRINTED');
            }}
            onSubmit={submit}
          />
        </div>

        <div className="psi-cols is-label">
          <PcSection
            title={title}
            head={
              work.scanError !== null ? (
                <span className="psi-note is-error" role="alert" title={work.scanError}>
                  {work.scanError}
                </span>
              ) : (
                <>
                  {current.data === undefined ? null : (
                    <span className="psi-note">{t.pc.rows(rows.length)}</span>
                  )}
                  {work.printedNote === null ? null : (
                    <span className="psi-note" role="status" title={work.printedNote}>
                      {work.printedNote}
                    </span>
                  )}
                </>
              )
            }
            tools={
              <>
                <span className="psi-note" role="status">
                  {work.progress !== null
                    ? t.bar.running(work.progress.done + 1, work.progress.total)
                    : workerNo === null
                      ? stock.bar.worker
                      : chosen.length === 0
                        ? null
                        : t.pc.picked(chosen.length)}
                </span>
                {chosen.length === 0 ? null : (
                  <PcButton
                    disabled={isBusy}
                    onClick={() => {
                      onToggleAll(false);
                    }}
                  >
                    {t.bar.clearSelection}
                  </PcButton>
                )}
                <PcButton isPrimary shortcut="F9" disabled={!work.canPrint} onClick={requestPrint}>
                  {isPrintedTab
                    ? chosen.length === 0
                      ? t.bar.reprintNone
                      : t.bar.reprint(chosen.length)
                    : chosen.length === 0
                      ? t.bar.printNone
                      : t.bar.print(chosen.length)}
                </PcButton>
              </>
            }
          >
            <PcGrid
              key={`${tab}|${work.dates?.from ?? ''}|${work.dates?.to ?? ''}|${work.order}|${query}`}
              label={title}
              storageKey={storageKey}
              columns={[
                pcPickColumn({
                  allLabel: t.pc.pickAll,
                  isAllOn,
                  onToggleAll: isPrintedTab
                    ? null
                    : () => {
                        onToggleAll(!isAllOn);
                      },
                  labelOf: nameOf,
                  isOn: (row) => selected.has(idOf(row)),
                  isLocked: isBusy,
                  onToggle: toggle,
                }),
                pcMidColumn('no', stock.columns.no, 44, (_row, index) => index + 1),
                ...columns,
              ]}
              rows={rows}
              rowKey={(row) => String(idOf(row))}
              isCurrent={(row) => idOf(row) === cursor}
              isCursor
              revealKey={cursor}
              rowClass={(row) => selected.has(idOf(row)) && 'is-picked'}
              isLoading={current.isPending && work.plantId !== null}
              onRowClick={toggle}
              empty={
                current.isError ? (
                  <PcLoadFailed
                    title={loadFailedText}
                    retryLabel={t.empty.retry}
                    onRetry={() => void current.refetch()}
                  />
                ) : hasElsewhere ? (
                  <PcLoadFailed
                    title={t.pc.elsewhere(t.pc.states[otherState])}
                    retryLabel={t.pc.showIn(t.pc.states[otherState])}
                    onRetry={() => {
                      chooseTab(otherState, true);
                    }}
                  />
                ) : work.dates !== null ? (
                  tp.empty
                ) : query !== '' ? (
                  t.pc.searchNone
                ) : (
                  emptyText
                )
              }
            />
          </PcSection>

          <PcSection title={t.pc.preview}>
            <div className="psi-panel">
              {shown === undefined ? (
                <p className="psi-message">{t.pc.previewEmpty}</p>
              ) : (
                preview(shown)
              )}
            </div>
          </PcSection>
        </div>
      </PuScreen>

      {isReasonOpen ? (
        <ReasonDialog
          reasons={work.reasons}
          need={reasonNeed}
          confirmLabel={
            isPrintedTab ? t.bar.reprint(chosen.length) : t.reasons.confirm(chosen.length)
          }
          onCancel={() => {
            setReasonOpen(false);
          }}
          onConfirm={(code) => {
            setReasonOpen(false);
            void work.startPrint(code);
          }}
        />
      ) : null}
    </main>
  );
};
