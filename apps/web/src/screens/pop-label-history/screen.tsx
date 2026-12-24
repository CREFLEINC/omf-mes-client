import { messages } from '@omf-mes/i18n';
import { useMemo, useState } from 'react';

import { usePopIdentity } from '../../patterns/pop-identity';
import { listDateTimeText } from '../../patterns/pop-list-order';
import { PopTopPrinter } from '../../patterns/pop-top-status';
import {
  PuActionBar,
  PuButton,
  PuChip,
  PuEmpty,
  PuItemName,
  PuLotNo,
  PuScreen,
  PuScrollList,
  PuSection,
  PuSeg,
  PuStack,
  PuTick,
  PuTickOption,
  puCx,
  puToast,
} from '../../patterns/pop-uniform';
import { PuSearchBox } from '../../patterns/pop-uniform/search-box';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { PrinterChip } from '../pop-material-lot-label/printer-chip';
import {
  choosePrinter,
  rememberPrinterName,
  storedPrinterName,
} from '../pop-material-lot-label/printer-choice';
import {
  usePrinters,
  useReissueReasons,
  useShellSelectsPrinter,
} from '../pop-material-lot-label/queries';
import {
  shortDate,
  todayPeriod,
  weekPeriod,
  type Period,
  type PeriodKind,
} from '../pop-work-history/period';
import { PeriodDialog } from '../pop-work-history/period-dialog';
import { ReprintReasonDialog } from '../pop-work-history/reprint-dialog';
import { useUomLookup } from '../production-result/uom-lookup';
import {
  LABEL_TYPES,
  SEARCH_MAX_LENGTH,
  useFailedLabelCount,
  useLabelHistory,
  type DocumentIssue,
  type LabelType,
} from './queries';
import { canReprintIssue, reprintResultView, useLabelReprint } from './reprint';
import './uniform.css';

const t = messages.popLabelHistory;
const period = messages.popWorkHistory.period;
const history = messages.popWorkHistory;

type TypeChoice = 'ALL' | LabelType;

const isLabelType = (code: string): code is LabelType =>
  (LABEL_TYPES as readonly string[]).includes(code);

const at = (value: string | null | undefined): string => listDateTimeText(value) ?? t.none;

const aliasOf = (row: DocumentIssue): string | null =>
  row.label && 'aliasName' in row.label ? (row.label.aliasName ?? null) : null;

const nameOf = (row: DocumentIssue): { code: string; name: string } =>
  row.itemName == null
    ? {
        code: aliasOf(row) === null ? '' : row.target.displayName,
        name: aliasOf(row) ?? row.target.displayName,
      }
    : { code: row.itemCode ?? '', name: row.itemName };

export const PopLabelHistoryScreen = () => {
  const { workerNo } = usePopIdentity();
  const uom = useUomLookup();
  const reprint = useLabelReprint(workerNo, uom.labelOf);
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const [isReasonOpen, setReasonOpen] = useState(false);
  const [periodKind, setPeriodKind] = useState<PeriodKind>('week');
  const [customPeriod, setCustomPeriod] = useState<Period | null>(null);
  const [isPeriodOpen, setPeriodOpen] = useState(false);
  const [type, setType] = useState<TypeChoice>('ALL');
  const [failedOnly, setFailedOnly] = useState(false);
  const [search, setSearch] = useState('');

  const chosenPeriod =
    periodKind === 'custom' && customPeriod !== null
      ? customPeriod
      : periodKind === 'today'
        ? todayPeriod()
        : weekPeriod();
  const q = search.trim().slice(0, SEARCH_MAX_LENGTH);

  const filter = { period: chosenPeriod, type: type === 'ALL' ? null : type, q };
  const list = useLabelHistory({ ...filter, failedOnly });
  const failedCount = useFailedLabelCount(filter);
  const rows = list.data?.items ?? [];
  const total = list.data?.total ?? 0;

  const reprintable = useMemo(() => rows.filter(canReprintIssue), [rows]);
  const chosen = reprintable.filter((row) => picked.has(row.documentIssueLogId));
  const allOn = reprintable.length > 0 && chosen.length === reprintable.length;
  const isBusy = reprint.isRunning;
  const reasons = useReissueReasons(isReasonOpen);

  const printers = usePrinters();
  const printerSelectable = useShellSelectsPrinter();
  const isPrinterSelectable = printerSelectable.data === true;
  const [pickedPrinter, setPickedPrinter] = useState<string | null>(null);
  const [rememberedPrinter] = useState(storedPrinterName);
  const headPrinter = choosePrinter(
    printers.data ?? [],
    pickedPrinter,
    isPrinterSelectable ? rememberedPrinter : null,
  ).printer;

  const clearPicked = (): void => {
    setPicked(new Set());
  };

  const toggle = (id: number): void => {
    setPicked((previous) => {
      const next = new Set(previous);

      if (next.has(id)) next.delete(id);
      else next.add(id);

      return next;
    });
  };

  const startReprint = async (reasonCode: string): Promise<void> => {
    const results = await reprint.run(chosen, {
      reissueReasonCode: reasonCode,
      printerName: headPrinter?.printerName ?? null,
      shellPrinterName: isPrinterSelectable ? (headPrinter?.printerName ?? null) : null,
    });

    if (results.length === 0) return;
    setPicked(new Set());

    const view = reprintResultView(results);

    puToast(view.text, view.tone);
  };

  const actionBar = (
    <PuActionBar
      label={t.bar.label}
      lead={
        <span className="pu-lead">
          {reprint.progress !== null
            ? history.bar.running(reprint.progress.done + 1, reprint.progress.total)
            : workerNo === null
              ? t.bar.worker
              : chosen[0] === undefined
                ? t.bar.awaiting
                : t.bar.picked(nameOf(chosen[0]).name, chosen.length)}
        </span>
      }
    >
      {chosen.length === 0 ? null : (
        <PuButton disabled={isBusy} onClick={clearPicked}>
          {t.bar.clear}
        </PuButton>
      )}
      <PuButton
        variant="primary"
        icon="print"
        disabled={chosen.length === 0 || workerNo === null || isBusy}
        onClick={() => {
          setReasonOpen(true);
        }}
      >
        {chosen.length === 0 ? history.bar.reprint : t.bar.reprint(chosen.length)}
      </PuButton>
    </PuActionBar>
  );

  const choosePeriod = (next: PeriodKind): void => {
    if (next === 'custom') {
      setPeriodOpen(true);
      return;
    }
    setPeriodKind(next);
    clearPicked();
  };

  return (
    <main className="pop-ui pu-wh plh-screen" aria-label={t.title}>
      <h1 className="plh-title">{t.title}</h1>
      <PopTopPrinter>
        <PrinterChip
          printers={printers.data}
          selected={headPrinter}
          isLoading={printers.isPending}
          isError={printers.isError}
          isLocked={isBusy}
          onRetry={() => {
            void printers.refetch();
          }}
          onSelect={(name) => {
            setPickedPrinter(name);
            rememberPrinterName(name);
          }}
        />
      </PopTopPrinter>

      <PopWorkerMissingBanner workerNo={workerNo} />

      <PuScreen className="plh-body" actionBar={actionBar}>
        <PuStack fill>
          <div className="plh-filter" role="group" aria-label={t.filter.label}>
            <PuSeg<PeriodKind>
              label={t.filter.period}
              value={periodKind}
              onChange={choosePeriod}
              options={[
                { value: 'today', label: period.today },
                { value: 'week', label: period.week },
                {
                  value: 'custom',
                  label:
                    periodKind === 'custom' && customPeriod !== null
                      ? period.range(shortDate(customPeriod.from), shortDate(customPeriod.to))
                      : period.custom,
                },
              ]}
            />
            <PuSeg<TypeChoice>
              label={t.filter.type}
              value={type}
              onChange={(next) => {
                setType(next);
                clearPicked();
              }}
              options={[
                { value: 'ALL', label: t.filter.all },
                ...LABEL_TYPES.map((each) => ({ value: each, label: t.types[each] })),
              ]}
            />
            <div className="plh-failed">
              <PuTickOption
                checked={failedOnly}
                onToggle={() => {
                  setFailedOnly((value) => !value);
                  clearPicked();
                }}
              >
                {t.filter.failedOnly}
                {failedCount === null || failedCount === 0 ? null : <b>{failedCount}</b>}
              </PuTickOption>
            </div>
            <div className="plh-search">
              <PuSearchBox
                bare
                label={t.filter.search}
                value={search}
                onChange={(value) => {
                  setSearch(value);
                  clearPicked();
                }}
              />
            </div>
          </div>

          <PuSection className="plh-list" bodyClassName="plh-list-body" label={t.table.label}>
            {list.isError ? (
              <PuEmpty icon="bad" title={t.empty.loadFailed}>
                <PuButton
                  onClick={() => {
                    void list.refetch();
                  }}
                >
                  {t.empty.retry}
                </PuButton>
              </PuEmpty>
            ) : rows.length === 0 && !list.isPending ? (
              <PuEmpty icon="print" title={q === '' ? t.empty.title : t.empty.searchTitle} />
            ) : (
              <PuScrollList
                className="table"
                key={JSON.stringify({ ...filter, failedOnly })}
                label={t.table.label}
                total={total}
                onNearEnd={() => {
                  if (list.hasNextPage && !list.isFetching) void list.fetchNextPage();
                }}
              >
                <table className="pu-table lg pick" aria-label={t.table.label}>
                  <colgroup>
                    <col className="plh-col-pick" />
                    <col className="plh-col-time" />
                    <col className="plh-col-type" />
                    <col />
                    <col className="plh-col-lot" />
                    <col className="plh-col-count" />
                    <col className="plh-col-worker" />
                    <col className="plh-col-outcome" />
                  </colgroup>
                  <thead>
                    <tr>
                      <th>
                        <PuTick
                          checked={allOn}
                          label={t.table.selectAll}
                          disabled={isBusy || reprintable.length === 0}
                          onToggle={() => {
                            setPicked(
                              allOn
                                ? new Set()
                                : new Set(reprintable.map((row) => row.documentIssueLogId)),
                            );
                          }}
                        />
                      </th>
                      <th>{t.table.issuedAt}</th>
                      <th>{t.table.type}</th>
                      <th>{t.table.target}</th>
                      <th>{t.table.lotNo}</th>
                      <th>{t.table.issueSeq}</th>
                      <th>{t.table.worker}</th>
                      <th>{t.table.outcome}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => {
                      const isPickable = canReprintIssue(row);
                      const isChecked = picked.has(row.documentIssueLogId);
                      const { code, name } = nameOf(row);

                      return (
                        <tr
                          key={row.documentIssueLogId}
                          data-scroll-row={row.documentIssueLogId}
                          className={puCx(isChecked && 'is-on', !isPickable && 'plh-fixed')}
                          onClick={
                            isBusy || !isPickable
                              ? undefined
                              : () => {
                                  toggle(row.documentIssueLogId);
                                }
                          }
                        >
                          <td className="mid">
                            {isPickable ? (
                              <PuTick
                                checked={isChecked}
                                label={t.table.select(row.lotNo ?? row.target.displayName)}
                                disabled={isBusy}
                                onToggle={() => {
                                  toggle(row.documentIssueLogId);
                                }}
                              />
                            ) : null}
                          </td>
                          <td className="mid">{at(row.issuedAt)}</td>
                          <td className="mid">
                            {isLabelType(row.documentTypeCode)
                              ? t.types[row.documentTypeCode]
                              : row.documentTypeCode}
                          </td>
                          <td>
                            <PuItemName code={code} name={name} />
                          </td>
                          <td>{row.lotNo == null ? null : <PuLotNo lotNo={row.lotNo} />}</td>
                          <td className="mid">
                            <div>{t.table.issueSeqValue(row.issueSeq)}</div>
                            {row.reissueReasonName == null ? null : (
                              <div className="plh-sub">{row.reissueReasonName}</div>
                            )}
                          </td>
                          <td className="mid" title={row.issuedByName}>
                            {row.issuedByName}
                          </td>
                          <td className="mid">
                            {row.printOutcome === 'FAILED' ? (
                              <PuChip tone="bad">{t.outcome.FAILED}</PuChip>
                            ) : (
                              <span className="plh-sub">{t.outcome[row.printOutcome]}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </PuScrollList>
            )}
          </PuSection>
        </PuStack>
      </PuScreen>

      {isReasonOpen ? (
        <ReprintReasonDialog
          reasons={reasons}
          target={t.bar.target(chosen.length)}
          printerName={headPrinter?.printerName ?? null}
          onCancel={() => {
            setReasonOpen(false);
          }}
          onConfirm={(code) => {
            setReasonOpen(false);
            void startReprint(code);
          }}
        />
      ) : null}

      {isPeriodOpen ? (
        <PeriodDialog
          initial={customPeriod ?? chosenPeriod}
          onCancel={() => {
            setPeriodOpen(false);
          }}
          onConfirm={(next) => {
            setPeriodOpen(false);
            setCustomPeriod(next);
            setPeriodKind('custom');
            clearPicked();
          }}
        />
      ) : null}
    </main>
  );
};
