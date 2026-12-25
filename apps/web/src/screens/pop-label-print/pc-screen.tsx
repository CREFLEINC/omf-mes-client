import { messages } from '@omf-mes/i18n';
import { useRef, useState } from 'react';

import { formatQty } from '../../patterns/package-qty';
import {
  PcButton,
  PcChoices,
  PcGrid,
  PcItemSpec,
  PcLoadFailed,
  PcSearchField,
  PcSearchTools,
  PcSection,
  PcSelect,
  pcMidColumn,
  pcPickColumn,
  pcQtyColumn,
  pcTextColumn,
  usePcRowKeys,
  usePcShortcuts,
  type PcColumn,
  PcSplit,
} from '../../patterns/pop-pc';
import { PopTopPrinter } from '../../patterns/pop-top-status';
import { PuIcon, PuScreen } from '../../patterns/pop-uniform';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { ReasonDialog, shortAt } from '../goods-issue-qr/label-parts';
import { PRINT_FAILED, type LabelState } from '../goods-issue-qr/split-lots';
import { LabelPrinterChip } from '../pop-material-lot-label/label-printer';
import { PeriodField } from '../pop-work-history/period-field';
import { LabelHubViews } from './hub-views';
import { LabelDetail } from './label-detail';
import { isRemaining, labelTimeOf, type PrintLabel } from './labels';
import { usePcLabelPrint, type LabelKindChoice } from './use-label-print';

const t = messages.popLabelPrint;
const issue = messages.goodsIssueQr;
const direct = messages.popDirectLotLabel;
const stock = messages.popStockInquiry;
const period = messages.popWorkHistory.period;

const STATES: readonly LabelState[] = ['UNPRINTED', 'PRINTED'];
const ALL_WAREHOUSES = 'all';

const orNone = (value: string): string => (value === '' ? stock.none : value);

const numberOf = (label: PrintLabel): string =>
  label.kind === 'bundle' ? t.lotCount(label.bundle.lots.length) : label.lot.lotNo;

const kindNameOf = (label: PrintLabel) =>
  label.kind !== 'split' ? (
    t.rowKinds[label.kind]
  ) : isRemaining(label) ? (
    <span className="psi-warn">{issue.pc.remaining}</span>
  ) : (
    issue.group.split(label.splitNo)
  );

const outputOf = ({ issue: issued }: PrintLabel) =>
  issued === null ? (
    issue.pc.unprinted
  ) : issued.lastPrintOutcomeCode === PRINT_FAILED ? (
    <span className="psi-bad">{issue.pc.failed}</span>
  ) : (
    issue.pc.printedTimes(issued.issueCount)
  );

const DOCUMENT_HEADERS: Record<LabelKindChoice, string> = {
  all: t.documentNo,
  split: issue.pc.issueNo,
  bundle: issue.pc.issueNo,
  direct: direct.pc.registrationNo,
};

const PLACE_HEADERS: Record<LabelKindChoice, string> = {
  all: t.place,
  split: issue.pc.destination,
  bundle: issue.pc.destination,
  direct: direct.pc.placeName,
};

export const PcLabelPrint = ({ initialKind = 'all' }: { initialKind?: LabelKindChoice }) => {
  const work = usePcLabelPrint(initialKind);
  const { rows, kind, isPrinted, isBusy, selected, chosen, cursor, order } = work;
  const searchRef = useRef<HTMLInputElement>(null);
  const [isReasonOpen, setReasonOpen] = useState(false);
  const query = work.query.trim();
  const otherState = isPrinted ? 'UNPRINTED' : 'PRINTED';
  const shown = rows.find((label) => label.key === cursor) ?? chosen[0];

  const submit = (): void => {
    void work.submitSearch();
    searchRef.current?.select();
  };

  const requestPrint = (): void => {
    if (!work.canPrint) return;
    if (work.reasonCount > 0) setReasonOpen(true);
    else void work.startPrint(null);
  };

  usePcShortcuts({ F8: submit, F9: requestPrint });
  usePcRowKeys({
    ids: rows.map((label) => label.key),
    current: cursor,
    onMove: work.moveCursor,
    onToggle: work.toggle,
  });

  const sortHeader = (text: string, mark: string, onSort: () => void) => (
    <button type="button" className="psi-sort" title={issue.pc.sort(text)} onClick={onSort}>
      {`${text}${mark}`}
    </button>
  );
  const atText = isPrinted
    ? issue.pc.lastIssuedAt
    : kind === 'split'
      ? issue.pc.splitAt
      : kind === 'bundle'
        ? issue.pc.issuedAt
        : kind === 'direct'
          ? direct.pc.postedAt
          : t.at;

  const columns: PcColumn<PrintLabel>[] = [
    pcPickColumn({
      allLabel: issue.pc.pickAll,
      isAllOn: work.isAllOn,
      onToggleAll: isPrinted
        ? null
        : () => {
            work.selectAll(!work.isAllOn);
          },
      labelOf: (label) =>
        issue.table.choose(
          label.kind === 'bundle' ? `${label.documentNo} ${label.item.itemCode}` : label.lot.lotNo,
        ),
      isOn: (label) => selected.has(label.key),
      isLocked: isBusy,
      onToggle: (label) => {
        work.toggle(label.key);
      },
    }),
    pcMidColumn('no', stock.columns.no, 44, (_label, index) => index + 1),
    pcMidColumn('kind', t.kind, 82, kindNameOf),
    pcTextColumn('itemCode', stock.columns.itemCode, 116, (label) => label.item.itemCode),
    pcTextColumn('itemName', stock.columns.itemName, undefined, (label) => label.item.itemName),
    {
      key: 'itemSpec',
      header: messages.common.itemSpec,
      width: 110,
      render: (label) => <PcItemSpec of={{ itemCode: label.item.itemCode }} />,
    },
    pcTextColumn('number', t.number, kind === 'bundle' ? 90 : 340, numberOf),
    {
      ...pcQtyColumn<PrintLabel>('qty', issue.pc.qty, 72, (label) => (
        <span className={label.isQtyChanged ? 'psi-warn' : undefined}>{formatQty(label.qty)}</span>
      )),
      title: (label) => (label.isQtyChanged ? issue.table.qtyChanged : null),
    },
    pcMidColumn('uom', stock.columns.uom, 46, (label) => label.uomCode),
    pcTextColumn('documentNo', DOCUMENT_HEADERS[kind], 150, (label) => orNone(label.documentNo)),
    ...(kind === 'split' || kind === 'bundle'
      ? [pcTextColumn<PrintLabel>('line', issue.pc.line, 84, (label) => orNone(label.lines))]
      : []),
    pcTextColumn(
      'place',
      sortHeader(PLACE_HEADERS[kind], order === 'place' ? ' ▲' : '', () => {
        work.changeOrder('place');
      }),
      96,
      (label) => orNone(label.place),
    ),
    pcMidColumn(
      'at',
      sortHeader(atText, order === 'place' ? '' : order === 'newest' ? ' ▼' : ' ▲', () => {
        work.changeOrder(order === 'newest' ? 'oldest' : 'newest');
      }),
      104,
      (label) => shortAt(labelTimeOf(label, isPrinted)),
    ),
    pcMidColumn('output', issue.pc.output, 66, outputOf),
  ];

  const kindChoices: LabelKindChoice[] = ['all', ...work.kinds];
  const failedText = work.failedKinds.map((each) => t.kinds[each]).join(', ');

  return (
    <main className="pop-ui pu-wh psi-screen" aria-label={t.title}>
      <h1 className="psi-title">{t.title}</h1>
      <PopTopPrinter>
        <LabelPrinterChip printer={work.printer} isLocked={isBusy} />
      </PopTopPrinter>
      <PopWorkerMissingBanner workerNo={work.workerNo} />

      <PuScreen className="psi-body">
        <div className="psi-cond">
          <LabelHubViews current="labels" isLocked={isBusy} />
          {work.isWarehouseTerminal ? null : (
            <PcSelect
              label={direct.warehouse.label}
              value={
                work.chosenWarehouseId === null ? ALL_WAREHOUSES : String(work.chosenWarehouseId)
              }
              options={[
                { value: ALL_WAREHOUSES, text: direct.warehouse.all },
                ...work.plantWarehouses.map((each) => ({
                  value: String(each.warehouseId),
                  text: `${each.warehouseCode} ${each.warehouseName}`,
                })),
              ]}
              isWide
              isLocked={isBusy}
              onChange={(value) => {
                work.changeWarehouse(value === ALL_WAREHOUSES ? null : Number(value));
              }}
            />
          )}
          <div className="psi-cell">
            {issue.pc.state}
            <PcChoices
              label={issue.pc.state}
              value={work.state}
              options={STATES.map((value) => ({ value, text: issue.pc.states[value] }))}
              isLocked={isBusy}
              onChange={work.changeState}
            />
          </div>
          <PeriodField
            label={t.period}
            value={work.dates}
            isLocked={isBusy}
            onChange={work.changeDates}
            onAll={
              isPrinted
                ? undefined
                : () => {
                    work.changeDates(null);
                  }
            }
          />
          <PcSearchField
            label={stock.search.label}
            placeholder={t.search}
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
            onReset={work.reset}
            onSubmit={submit}
          />
        </div>

        <PcSplit axis="x" name="label-print" className="is-label">
          <PcSection
            title={t.list}
            head={
              <>
                {work.kinds.length < 2 ? null : (
                  <PcChoices
                    label={t.kind}
                    value={kind}
                    options={kindChoices.map((value) => ({
                      value,
                      text: issue.pc.kindOf(t.kinds[value], work.countOf(value)),
                    }))}
                    isLocked={isBusy}
                    onChange={work.changeKind}
                  />
                )}
                {work.batchNo === null ? null : (
                  <button
                    type="button"
                    className="psi-filter"
                    aria-label={`${work.batchNo} ${stock.filter.clear}`}
                    disabled={isBusy}
                    onClick={work.clearBatch}
                  >
                    <span>{direct.pc.batch(work.batchNo)}</span>
                    <PuIcon name="x" />
                  </button>
                )}
                {failedText === '' || work.isAllFailed ? null : (
                  <span className="psi-note is-error" role="alert">
                    {t.partlyFailed(failedText)}
                  </span>
                )}
                {work.searchError !== null ? (
                  <span className="psi-note is-error" role="alert" title={work.searchError}>
                    {work.searchError}
                  </span>
                ) : work.printedNote === null ? null : (
                  <span className="psi-note" role="status" title={work.printedNote}>
                    {work.printedNote}
                  </span>
                )}
              </>
            }
            tools={
              <>
                <span className="psi-note" role="status">
                  {work.progress !== null
                    ? issue.bar.running(work.progress.done + 1, work.progress.total)
                    : work.workerNo === null
                      ? stock.bar.worker
                      : chosen.length === 0
                        ? null
                        : issue.pc.picked(chosen.length)}
                </span>
                {chosen.length === 0 ? null : (
                  <PcButton
                    disabled={isBusy}
                    onClick={() => {
                      work.selectAll(false);
                    }}
                  >
                    {issue.bar.clearSelection}
                  </PcButton>
                )}
                <PcButton isPrimary shortcut="F9" disabled={!work.canPrint} onClick={requestPrint}>
                  {isPrinted
                    ? chosen.length === 0
                      ? issue.bar.reprintNone
                      : issue.bar.reprint(chosen.length)
                    : chosen.length === 0
                      ? issue.bar.printNone
                      : issue.bar.print(chosen.length)}
                </PcButton>
              </>
            }
          >
            <PcGrid
              key={`${work.state}|${kind}|${order}|${work.dates?.from ?? ''}|${work.dates?.to ?? ''}`}
              label={t.list}
              storageKey={`omf-mes:pop-pc:columns:label-print:${kind}`}
              columns={columns}
              rows={rows}
              rowKey={(label) => label.key}
              isCurrent={(label) => label.key === cursor}
              isCursor
              revealKey={cursor}
              rowClass={(label) => selected.has(label.key) && 'is-picked'}
              isLoading={work.isLoading}
              onRowClick={(label) => {
                work.toggle(label.key);
              }}
              empty={
                work.isAllFailed ? (
                  <PcLoadFailed
                    title={t.loadFailed}
                    retryLabel={issue.empty.retry}
                    onRetry={work.refetch}
                  />
                ) : work.isElsewhere ? (
                  <PcLoadFailed
                    title={issue.pc.elsewhere(issue.pc.states[otherState])}
                    retryLabel={issue.pc.showIn(issue.pc.states[otherState])}
                    onRetry={() => {
                      work.changeState(otherState, true);
                    }}
                  />
                ) : query !== '' ? (
                  issue.pc.searchNone
                ) : isPrinted ? (
                  t.printedEmpty
                ) : work.dates !== null ? (
                  period.empty
                ) : (
                  t.unprintedEmpty
                )
              }
            />
          </PcSection>

          <PcSection title={issue.pc.preview}>
            <div className="psi-panel">
              {shown === undefined ? (
                <p className="psi-message">{issue.pc.previewEmpty}</p>
              ) : (
                <LabelDetail label={shown} />
              )}
            </div>
          </PcSection>
        </PcSplit>
      </PuScreen>

      {isReasonOpen ? (
        <ReasonDialog
          reasons={work.reasons}
          need={isPrinted ? issue.reasons.need : issue.reasons.needFailed(work.reasonCount)}
          confirmLabel={
            isPrinted ? issue.bar.reprint(chosen.length) : issue.reasons.confirm(chosen.length)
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
