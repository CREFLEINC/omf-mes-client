import { messages } from '@omf-mes/i18n';
import { useMemo, useState } from 'react';

import { formatPlantDateTime } from '../../patterns/plant-time';
import { usePopIdentity } from '../../patterns/pop-identity';
import { PopTopPrinter } from '../../patterns/pop-top-status';
import {
  PuActionBar,
  PuButton,
  PuChip,
  PuCount,
  PuDialog,
  PuEmpty,
  PuIcon,
  PuNote,
  PuScanField,
  PuScreen,
  PuScrollList,
  PuSection,
  PuSeg,
  PuStack,
  puToast,
  type PuToastTone,
} from '../../patterns/pop-uniform';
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
import { ReasonPicker } from '../pop-material-lot-label/reason-picker';
import {
  findByCode,
  matchesTool,
  LABEL_TARGETS,
  needsReissueReason,
  useToolLabelList,
  type LabelState,
  type LabelTarget,
  type ToolLabelRow,
} from './tool-labels';
import { useToolLabelPrint, type ToolPrintResult } from './tool-print';
import './uniform.css';

const t = messages.popToolLabel;

const shortAt = (value: string): string => (formatPlantDateTime(value) ?? value).slice(5);

const wordingOf = (target: LabelTarget) =>
  target === 'MOLD'
    ? {
        searchLabel: t.search.label,
        notFound: t.search.notFound,
        tableLabel: t.table.label,
        code: t.table.toolCode,
        name: t.table.toolName,
        type: t.table.toolType,
        empty: t.empty,
        printed: t.result.printed,
      }
    : {
        searchLabel: t.equipment.search.label,
        notFound: t.equipment.search.notFound,
        tableLabel: t.equipment.table.label,
        code: t.equipment.table.code,
        name: t.equipment.table.name,
        type: t.equipment.table.type,
        empty: { ...t.empty, ...t.equipment.empty },
        printed: t.equipment.result.printed,
      };

type Wording = ReturnType<typeof wordingOf>;

interface ResultView {
  tone: PuToastTone;
  text: string;
}

const toResultView = (
  results: readonly ToolPrintResult[],
  isReprint: boolean,
  printedText: (count: number) => string,
): ResultView => {
  const count = (outcome: ToolPrintResult['outcome']) =>
    results.filter((each) => each.outcome === outcome).length;
  const printed = count('printed');
  const failed = count('printFailed');
  const notSent = count('notSent');
  const issueFailed = results.filter((each) => each.outcome === 'issueFailed');

  if (count('issueForbidden') > 0) return { tone: 'bad', text: t.result.forbidden };

  const tail = [
    issueFailed.length > 0
      ? t.result.issueFailed(issueFailed.length, issueFailed[0]?.message ?? '')
      : '',
    notSent > 0 ? t.result.notSent(notSent) : '',
  ].join('');

  if (failed > 0) {
    return { tone: 'warn', text: t.result.partial(results.length, printed, failed) + tail };
  }

  if (printed === 0) return { tone: 'bad', text: tail.trim() };

  return {
    tone: tail === '' ? 'ok' : 'warn',
    text: (isReprint ? t.result.reprinted(printed) : printedText(printed)) + tail,
  };
};

export const PopToolLabelScreen = () => {
  const { workerNo } = usePopIdentity();
  const printing = useToolLabelPrint(workerNo);
  const [target, setTarget] = useState<LabelTarget>('MOLD');
  const list = useToolLabelList(target);
  const w = wordingOf(target);

  const [tab, setTab] = useState<LabelState>('UNPRINTED');
  const [query, setQuery] = useState('');
  const [scanError, setScanError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [isReasonOpen, setReasonOpen] = useState(false);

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

  const isPrintedTab = tab === 'PRINTED';
  const all = useMemo(() => list.data?.rows ?? [], [list.data]);
  const inTab = useMemo(() => all.filter((row) => row.state === tab), [all, tab]);
  const rows = useMemo(() => inTab.filter((row) => matchesTool(row, query)), [inTab, query]);
  const unprintedCount = list.data?.unprintedCount ?? null;

  const chosen = inTab.filter((row) => selected.has(row.id));
  const asksReason = chosen.some(needsReissueReason);
  const reasons = useReissueReasons(asksReason);
  const isBusy = printing.isRunning;
  const canPrint = chosen.length > 0 && workerNo !== null && !isBusy;
  const allOn = rows.length > 0 && rows.every((row) => selected.has(row.id));

  const [revealId, setRevealId] = useState<number | null>(null);

  const chooseTab = (next: LabelState): void => {
    setTab(next);
    setSelected(new Set());
    setScanError(null);
    setQuery('');
  };

  const chooseTarget = (next: LabelTarget): void => {
    setTarget(next);
    chooseTab('UNPRINTED');
    setRevealId(null);
  };

  const toggle = (id: number): void => {
    setSelected((previous) => {
      const next = new Set(previous);

      if (next.has(id)) next.delete(id);
      else next.add(id);

      return next;
    });
  };

  const selectAll = (on: boolean): void => {
    setSelected(on ? new Set(rows.map((row) => row.id)) : new Set());
  };

  const submitScan = (value: string): void => {
    const code = value.trim();

    if (code === '') return;

    const found = findByCode(all, code);

    if (found === undefined) {
      setQuery('');
      setScanError(w.notFound);
      return;
    }

    setScanError(null);

    if (found.state === tab) {
      setSelected((previous) => new Set([...previous, found.id]));
      setQuery('');
      setRevealId(found.id);
      return;
    }

    setTab(found.state);
    setSelected(new Set([found.id]));
    setQuery(found.code);
  };

  const startPrint = async (reasonCode: string | null): Promise<void> => {
    const results = await printing.run(chosen, {
      printerName: headPrinter?.printerName ?? null,
      shellPrinterName: isPrinterSelectable ? (headPrinter?.printerName ?? null) : null,
      reissueReasonCode: reasonCode,
    });

    setSelected(new Set());
    const view = toResultView(results, isPrintedTab, w.printed);

    puToast(view.text, view.tone);
  };

  const actionBar = (
    <PuActionBar label={t.bar.label}>
      <PuButton
        variant="primary"
        icon="print"
        disabled={!canPrint}
        onClick={() => {
          if (asksReason) setReasonOpen(true);
          else void startPrint(null);
        }}
      >
        {isPrintedTab
          ? chosen.length === 0
            ? t.bar.reprintNone
            : t.bar.reprint(chosen.length)
          : chosen.length === 0
            ? t.bar.printNone
            : t.bar.print(chosen.length)}
      </PuButton>
    </PuActionBar>
  );

  const body = list.isError ? (
    <PuEmpty icon="bad" title={w.empty.loadFailedTitle} hint={w.empty.loadFailedBody}>
      <PuButton
        onClick={() => {
          void list.refetch();
        }}
      >
        {w.empty.retry}
      </PuButton>
    </PuEmpty>
  ) : list.isPending ? null : rows.length > 0 ? (
    <ToolTable
      rows={rows}
      wording={w}
      hasCavity={target === 'MOLD'}
      isPrinted={isPrintedTab}
      selected={selected}
      isLocked={isBusy}
      onToggle={toggle}
      listKey={`${target}|${tab}|${query}`}
      revealId={revealId}
    />
  ) : query.trim() !== '' ? (
    <PuEmpty
      icon="search"
      title={w.empty.searchTitle(isPrintedTab ? t.tabs.printed : t.tabs.unprinted)}
      hint={w.empty.searchNone}
    />
  ) : isPrintedTab ? (
    <PuEmpty icon="print" title={w.empty.printedTitle} hint={w.empty.printedBody} />
  ) : (
    <PuEmpty icon="box" title={w.empty.unprintedTitle} hint={w.empty.unprintedBody} />
  );

  return (
    <main className="pop-ui ptl-screen" aria-label={t.title}>
      <h1 className="ptl-title">{t.title}</h1>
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

      <PuScreen className="ptl-body" actionBar={actionBar}>
        <PuStack fill>
          <PuSection className="ptl-top" grow={false}>
            <div className="pu-field ptl-target">
              <span className="pu-label">{t.target.label}</span>
              <PuSeg
                label={t.target.label}
                value={target}
                options={LABEL_TARGETS.map((each) => ({
                  value: each,
                  disabled: isBusy,
                  label: t.target[each],
                }))}
                onChange={(next) => {
                  if (next !== target) chooseTarget(next);
                }}
              />
            </div>
            <div className="ptl-scan">
              <PuScanField
                label={w.searchLabel}
                value={query}
                disabled={isBusy}
                error={scanError}
                manual={{ search: true }}
                onChange={(value) => {
                  setQuery(value);
                  setScanError(null);
                }}
                onSubmit={submitScan}
              >
                {query.trim() === '' ? null : (
                  <PuNote
                    action={
                      <PuButton
                        size="sm"
                        onClick={() => {
                          setQuery('');
                        }}
                      >
                        {t.search.clearFilter}
                      </PuButton>
                    }
                  >
                    {t.search.filtered(query.trim())}
                  </PuNote>
                )}
              </PuScanField>
            </div>
          </PuSection>

          <PuSection
            className="ptl-list"
            head={
              <PuSeg
                label={t.tabs.label}
                value={tab}
                options={(['UNPRINTED', 'PRINTED'] as const).map((each) => ({
                  value: each,
                  disabled: isBusy,
                  label:
                    each === 'UNPRINTED' ? (
                      <>
                        {t.tabs.unprinted}
                        <PuCount>{unprintedCount === null ? '?' : unprintedCount}</PuCount>
                      </>
                    ) : (
                      t.tabs.printed
                    ),
                }))}
                onChange={(next) => {
                  if (next !== tab) chooseTab(next);
                }}
              />
            }
            meta={
              <>
                <PuButton
                  size="sm"
                  disabled={rows.length === 0 || allOn || isBusy}
                  onClick={() => {
                    selectAll(true);
                  }}
                >
                  {t.bar.selectAll(rows.length)}
                </PuButton>
                <PuButton
                  size="sm"
                  disabled={chosen.length === 0 || isBusy}
                  onClick={() => {
                    selectAll(false);
                  }}
                >
                  {t.bar.clearSelection}
                </PuButton>
              </>
            }
          >
            {printing.progress === null ? null : (
              <PuNote live>
                {t.bar.running(printing.progress.done + 1, printing.progress.total)}
              </PuNote>
            )}
            {body}
          </PuSection>
        </PuStack>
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

const ToolTable = ({
  rows,
  wording,
  hasCavity,
  isPrinted,
  selected,
  isLocked,
  onToggle,
  listKey,
  revealId,
}: {
  rows: readonly ToolLabelRow[];
  wording: Wording;
  hasCavity: boolean;
  isPrinted: boolean;
  selected: ReadonlySet<number>;
  isLocked: boolean;
  onToggle: (id: number) => void;
  listKey: string;
  revealId: number | null;
}) => (
  <div className="ptl-table" role="group" aria-label={wording.tableLabel}>
    <PuScrollList key={listKey} label={wording.tableLabel} className="table" revealKey={revealId}>
      <table className="pu-table lg is-auto">
        <thead>
          <tr>
            <th className="fit mid">{t.table.select}</th>
            <th className="fit">{wording.code}</th>
            <th>{wording.name}</th>
            <th className="fit mid">{wording.type}</th>
            {hasCavity ? <th className="fit mid">{t.table.cavityCount}</th> : null}
            {isPrinted ? (
              <>
                <th className="fit mid">{t.table.issueCount}</th>
                <th className="fit mid">{t.table.lastIssuedAt}</th>
              </>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const isChecked = selected.has(row.id);

            return (
              <tr
                key={row.id}
                data-scroll-row={row.id}
                className={isChecked ? 'is-on' : undefined}
                onClick={
                  isLocked
                    ? undefined
                    : () => {
                        onToggle(row.id);
                      }
                }
              >
                <td className="fit mid">
                  <button
                    type="button"
                    role="checkbox"
                    className="ptl-box"
                    aria-checked={isChecked}
                    aria-label={t.table.choose(row.code)}
                    disabled={isLocked}
                    onClick={(event) => {
                      event.stopPropagation();
                      onToggle(row.id);
                    }}
                  >
                    {isChecked ? <PuIcon name="check" /> : null}
                  </button>
                </td>
                <td className="fit ptl-codecol">
                  <span className="pu-mono ptl-code" title={row.code}>
                    {row.code}
                  </span>
                  {!isPrinted && row.labelIssue !== null ? (
                    <>
                      {' '}
                      <PuChip tone="warn">{t.table.printFailed}</PuChip>
                    </>
                  ) : null}
                </td>
                <td title={row.name}>
                  <span className="ptl-one">{row.name}</span>
                </td>
                <td className="fit mid">{row.typeName}</td>
                {hasCavity ? <td className="fit mid">{row.cavityCount}</td> : null}
                {isPrinted ? (
                  <>
                    <td className="fit mid">
                      {row.labelIssue === null
                        ? '–'
                        : t.table.issueCountValue(row.labelIssue.issueCount)}
                    </td>
                    <td className="fit mid">
                      {row.labelIssue?.lastIssuedAt == null
                        ? '–'
                        : shortAt(row.labelIssue.lastIssuedAt)}
                    </td>
                  </>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </PuScrollList>
  </div>
);

const ReasonDialog = ({
  reasons,
  count,
  onCancel,
  onConfirm,
}: {
  reasons: ReturnType<typeof useReissueReasons>;
  count: number;
  onCancel: () => void;
  onConfirm: (code: string) => void;
}) => {
  const [code, setCode] = useState<string | null>(null);

  return (
    <PuDialog
      title={t.reasons.title}
      wide
      onClose={onCancel}
      footer={
        <>
          <PuButton onClick={onCancel}>{messages.popUniform.dialog.cancel}</PuButton>
          <PuButton
            variant="primary"
            icon="print"
            disabled={code === null}
            onClick={() => {
              if (code !== null) onConfirm(code);
            }}
          >
            {t.reasons.confirm(count)}
          </PuButton>
        </>
      }
    >
      <div className="ptl-reasons">
        <ReasonPicker
          reasons={reasons.data ?? []}
          isLoading={reasons.isPending}
          isError={reasons.isError}
          selected={code}
          isLocked={false}
          onSelect={setCode}
          label={t.reasons.label}
          hint={code === null ? <PuChip tone="bad">{t.reasons.need}</PuChip> : undefined}
        />
      </div>
    </PuDialog>
  );
};
