import { messages } from '@omf-mes/i18n';
import { useRef, useState } from 'react';

import { formatPlantDateTime } from '../../patterns/plant-time';
import { usePopIdentity } from '../../patterns/pop-identity';
import {
  PcButton,
  PcChoices,
  PcGrid,
  PcLoadFailed,
  PcPageNav,
  PcSearchField,
  PcSearchTools,
  PcSection,
  PcSelect,
  pcMidColumn,
  pcPickColumn,
  pcTextColumn,
  rowsBefore,
  usePaused,
  usePcPage,
  usePcRowKeys,
  usePcShortcuts,
  type PcColumn,
} from '../../patterns/pop-pc';
import { PuScreen, puToast } from '../../patterns/pop-uniform';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { LabelHubViews } from '../pop-label-print/hub-views';
import { useReissueReasons } from '../pop-material-lot-label/queries';
import { ReasonDialog, ToolPrinter, toResultView, useToolPrinter, wordingOf } from './parts';
import {
  LABEL_TARGETS,
  needsReissueReason,
  useFindTool,
  useToolLabelPage,
  type LabelState,
  type LabelTarget,
  type ToolLabelRow,
} from './tool-labels';
import { useToolLabelPrint } from './tool-print';

const t = messages.popToolLabel;
const stock = messages.popStockInquiry;

const STATES = ['all', 'UNPRINTED', 'PRINTED'] as const;
type StateFilter = (typeof STATES)[number];
type Picks = ReadonlyMap<number, ToolLabelRow>;

const SEARCH_PAUSE_MS = 250;
const NO_PICKS: Picks = new Map();

const shortAt = (value: string): string => (formatPlantDateTime(value) ?? value).slice(5);

export const PcToolLabel = () => {
  const { workerNo } = usePopIdentity();
  const printing = useToolLabelPrint(workerNo);
  const printer = useToolPrinter();
  const searchRef = useRef<HTMLInputElement>(null);

  const [target, setTarget] = useState<LabelTarget>('MOLD');
  const [state, setState] = useState<StateFilter>('all');
  const [query, setQuery] = useState('');
  const [picks, setPicks] = useState(NO_PICKS);
  const [lookupCount, setLookupCount] = useState(0);
  const [cursor, setCursor] = useState<number | null>(null);
  const [isReasonOpen, setReasonOpen] = useState(false);

  const settledQ = usePaused(query.trim(), SEARCH_PAUSE_MS);
  const page = usePcPage([target, state, settledQ], () => {
    setCursor(null);
  });
  const list = useToolLabelPage(target, state === 'all' ? null : state, settledQ, page);
  const findTool = useFindTool();
  const w = wordingOf(target);
  const rows = list.data?.rows ?? [];
  const rowIds = rows.map((row) => row.id);
  const unprinted = rows.filter((row) => row.state === 'UNPRINTED');
  const chosen = [...picks.values()]
    .map((pick) => rows.find((row) => row.id === pick.id) ?? pick)
    .sort((a, b) => a.code.localeCompare(b.code, 'en-US'));
  const asksReason = chosen.some(needsReissueReason);
  const reasons = useReissueReasons(asksReason);
  const isBusy = printing.isRunning;
  const isLooking = lookupCount > 0;
  const canPrint = chosen.length > 0 && workerNo !== null && !isBusy && !isLooking;
  const isAllOn = rowIds.length > 0 && rowIds.every((id) => picks.has(id));

  const clear = (): void => {
    setPicks(NO_PICKS);
    setCursor(null);
  };

  const pickOnPage = (picked: readonly ToolLabelRow[]): void => {
    setPicks((previous) => {
      const next = new Map(previous);

      for (const id of rowIds) next.delete(id);
      for (const row of picked) next.set(row.id, row);

      return next;
    });
  };

  const toggle = (id: number): void => {
    const row = rows.find((each) => each.id === id);

    setCursor(id);
    if (isBusy || row === undefined) return;
    setPicks((previous) => {
      const next = new Map(previous);

      if (!next.delete(id)) next.set(id, row);

      return next;
    });
  };

  const pickByCode = async (code: string): Promise<void> => {
    setLookupCount((count) => count + 1);
    try {
      const found = await findTool(target, code);

      if (found === null) return;
      setPicks((previous) => new Map(previous).set(found.id, found));
      setCursor(found.id);
      setState('all');
    } catch {
      puToast(w.empty.loadFailedTitle, 'bad');
    } finally {
      setLookupCount((count) => count - 1);
    }
  };

  const submit = (): void => {
    if (isBusy) return;

    const code = query.trim();

    searchRef.current?.select();
    void list.refetch();
    if (code !== '') void pickByCode(code);
  };

  const reset = (): void => {
    setState('all');
    setQuery('');
    clear();
  };

  const startPrint = async (reasonCode: string | null): Promise<void> => {
    const isReprint = chosen.every(needsReissueReason);
    const results = await printing.run(chosen, {
      ...printer.options,
      reissueReasonCode: reasonCode,
    });

    clear();
    const view = toResultView(results, isReprint, w.printed);

    puToast(view.text, view.tone);
  };

  const requestPrint = (): void => {
    if (!canPrint) return;
    if (asksReason) setReasonOpen(true);
    else void startPrint(null);
  };

  usePcShortcuts({ F8: submit, F9: requestPrint });
  usePcRowKeys({
    ids: rowIds,
    current: cursor,
    onMove: (id) => {
      setCursor(id);
    },
    onToggle: toggle,
  });

  const columns: PcColumn<ToolLabelRow>[] = [
    pcPickColumn({
      allLabel: t.pc.pickAll,
      isAllOn,
      onToggleAll: () => {
        pickOnPage(isAllOn ? [] : rows);
      },
      labelOf: (row) => t.table.choose(row.code),
      isOn: (row) => picks.has(row.id),
      isLocked: isBusy,
      onToggle: (row) => {
        toggle(row.id);
      },
    }),
    pcMidColumn('no', stock.columns.no, 52, (_row, index) => rowsBefore(page) + index + 1),
    {
      key: 'code',
      header: w.code,
      width: 200,
      title: (row) => row.code,
      render: (row) => <b>{row.code}</b>,
    },
    pcTextColumn('name', w.name, undefined, (row) => row.name),
    pcTextColumn('type', w.type, 130, (row) => row.typeName),
    ...(target === 'MOLD'
      ? [pcMidColumn<ToolLabelRow>('cavity', t.table.cavityCount, 90, (row) => row.cavityCount)]
      : []),
    pcMidColumn('count', t.table.issueCount, 100, (row) =>
      row.labelIssue === null ? (
        <span className="psi-new">{t.tabs.unprinted}</span>
      ) : (
        t.table.issueCountValue(row.labelIssue.issueCount)
      ),
    ),
    pcMidColumn('outcome', t.pc.outcome, 104, (row) => {
      const outcome = row.labelIssue?.lastPrintOutcome;

      return outcome === undefined || outcome === null ? (
        stock.none
      ) : (
        <span className={outcome === 'FAILED' ? 'psi-bad' : undefined}>
          {t.pc.outcomes[outcome]}
        </span>
      );
    }),
    pcMidColumn('lastIssuedAt', t.table.lastIssuedAt, 120, (row) =>
      row.labelIssue?.lastIssuedAt == null ? stock.none : shortAt(row.labelIssue.lastIssuedAt),
    ),
  ];

  return (
    <main className="pop-ui pu-wh psi-screen" aria-label={t.title}>
      <h1 className="psi-title">{t.title}</h1>
      <ToolPrinter printer={printer} isLocked={isBusy} />
      <PopWorkerMissingBanner workerNo={workerNo} />

      <PuScreen className="psi-body">
        <div className="psi-cond">
          <LabelHubViews current="tool" isLocked={isBusy} />
          <div className="psi-cell">
            {t.target.label}
            <PcChoices
              label={t.target.label}
              value={target}
              options={LABEL_TARGETS.map((each) => ({ value: each, text: t.target[each] }))}
              isLocked={isBusy || isLooking}
              onChange={(next) => {
                setTarget(next);
                reset();
              }}
            />
          </div>
          <PcSelect
            label={t.pc.state}
            value={state}
            options={STATES.map((value) => ({ value, text: t.pc.states[value] }))}
            isLocked={isBusy}
            onChange={(next) => {
              setState(next);
              setCursor(null);
            }}
          />
          <PcSearchField
            label={stock.search.label}
            placeholder={w.searchLabel}
            value={query}
            inputRef={searchRef}
            isLocked={isBusy}
            onChange={(next) => {
              setQuery(next);
              setCursor(null);
            }}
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

        <PcSection
          title={w.tableLabel}
          head={
            list.data === undefined ? null : (
              <span className="psi-note">{t.pc.rows(list.data.total)}</span>
            )
          }
          tools={
            <>
              <span className="psi-note" role="status">
                {printing.progress !== null
                  ? t.bar.running(printing.progress.done + 1, printing.progress.total)
                  : workerNo === null
                    ? stock.bar.worker
                    : chosen.length === 0
                      ? null
                      : t.pc.picked(chosen.length)}
              </span>
              {chosen.length === 0 ? null : (
                <PcButton disabled={isBusy} onClick={clear}>
                  {t.bar.clearSelection}
                </PcButton>
              )}
              <PcButton
                disabled={isBusy || unprinted.length === 0}
                onClick={() => {
                  pickOnPage(unprinted);
                }}
              >
                {t.pc.pickUnprinted}
              </PcButton>
              <PcButton isPrimary shortcut="F9" disabled={!canPrint} onClick={requestPrint}>
                {chosen.length === 0 ? t.bar.printNone : t.bar.print(chosen.length)}
              </PcButton>
            </>
          }
          pages={<PcPageNav of={page} total={list.data?.total} isLocked={isBusy} />}
        >
          <PcGrid
            key={`${target}|${state}|${settledQ}|${String(page.page)}`}
            label={w.tableLabel}
            storageKey={`omf-mes:pop-pc:columns:tool-label:${target}`}
            columns={columns}
            rows={rows}
            rowKey={(row) => String(row.id)}
            isCurrent={(row) => row.id === cursor}
            isCursor
            revealKey={cursor}
            rowClass={(row) => picks.has(row.id) && 'is-picked'}
            isLoading={list.isPending}
            onRowClick={(row) => {
              toggle(row.id);
            }}
            empty={
              list.isError ? (
                <PcLoadFailed
                  title={w.empty.loadFailedTitle}
                  retryLabel={w.empty.retry}
                  onRetry={() => void list.refetch()}
                />
              ) : settledQ !== '' || state !== 'all' ? (
                w.empty.searchNone
              ) : (
                w.empty.unprintedTitle
              )
            }
          />
        </PcSection>
      </PuScreen>

      {isReasonOpen ? (
        <ReasonDialog
          reasons={reasons}
          count={chosen.length}
          onCancel={() => {
            setReasonOpen(false);
          }}
          onConfirm={(code) => {
            setReasonOpen(false);
            void startPrint(code);
          }}
        />
      ) : null}
    </main>
  );
};
