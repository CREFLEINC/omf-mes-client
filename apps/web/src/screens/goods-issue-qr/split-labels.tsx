import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode } from 'react';

import { locationMarkerLabel } from '../../patterns/location-label';
import { formatBaseQty } from '../../patterns/package-qty';
import { PopTopPrinter } from '../../patterns/pop-top-status';
import {
  PuActionBar,
  PuButton,
  PuChip,
  PuCount,
  PuDialog,
  PuEmpty,
  PuHelpButton,
  PuItemName,
  PuNote,
  PuPickTile,
  PuScanField,
  PuScreen,
  PuScrollList,
  PuSection,
  PuSeg,
  PuStack,
} from '../../patterns/pop-uniform';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { LabelPrinterChip } from '../pop-material-lot-label/label-printer';
import {
  DemandWorkOrderRows,
  LabelStatus,
  LotNoText,
  ReasonDialog,
  demandLinesOf,
  destinationOf,
  shortAt,
} from './label-parts';
import { SplitLabelSheet } from './label-sheets';
import {
  PRINTED_PERIODS,
  isRemainingParent,
  isServerReasoned,
  nextIssueSeq,
  sourceOf,
  type LabelState,
  type PrintedPeriod,
  type SplitLotGroup,
  type SplitMaterialLot,
} from './split-lots';
import { useSplitLabels } from './use-split-labels';
import './uniform.css';

const t = messages.goodsIssueQr;

const sourceText = (lot: SplitMaterialLot): string => {
  const source = sourceOf(lot);
  if (source === null) return '';
  return source.kind === 'issue'
    ? t.preview.source.issue(source.no, source.lineNo)
    : t.preview.source.picking(source.no, source.lineNo);
};

const groupSourceText = (lot: SplitMaterialLot): string => {
  const source = sourceOf(lot);
  if (source === null) return '';
  return source.kind === 'issue'
    ? t.group.issue(source.no, String(source.lineNo))
    : t.group.picking(source.no, String(source.lineNo));
};

export const SplitLotLabels = ({
  kindSwitch,
}: {
  kindSwitch: (isLocked: boolean) => ReactNode;
}) => {
  const split = useSplitLabels();
  const {
    workerNo,
    plantId,
    isBusy,
    tab,
    isPrintedTab,
    chooseTab,
    period,
    order,
    query,
    current,
    unprintedCount,
    rows,
    groups,
    packageNotes,
    selected,
    chosen,
    toggle,
    setGroupPicked,
    selectAll,
    allOn,
    canPrint,
    reasons,
    printedNote,
  } = split;
  const [reasonCode, setReasonCode] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ index: number } | null>(null);
  const [isReasonOpen, setReasonOpen] = useState(false);

  const actionBar = (
    <PuActionBar
      label={t.bar.label}
      lead={
        <span className="pu-lead">
          {chosen[0] === undefined
            ? isPrintedTab
              ? t.bar.awaitingReprint
              : t.bar.awaiting
            : t.bar.picked(
                chosen[0].item.itemName,
                new Set(chosen.map((lot) => lot.item.itemId)).size - 1,
                chosen.length,
              )}
        </span>
      }
    >
      <PuButton
        variant="primary"
        icon="print"
        disabled={!canPrint}
        onClick={() => {
          setReasonCode(null);
          if (split.asksReason) setReasonOpen(true);
          else setPreview({ index: 0 });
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

  const list = current.isError ? (
    <PuEmpty icon="bad" title={t.empty.loadFailedTitle} hint={t.empty.loadFailedBody}>
      <PuButton
        onClick={() => {
          void current.refetch();
        }}
      >
        {t.empty.retry}
      </PuButton>
    </PuEmpty>
  ) : current.isPending && plantId !== null ? null : rows.length > 0 ? (
    <PuScrollList
      key={`${tab}|${period}|${order}|${query}`}
      label={t.table.label}
      unit={t.group.unit}
      revealKey={split.revealKey}
    >
      <div className="giq-groups" role="group" aria-label={t.table.label}>
        {groups.map((group) => (
          <SplitGroupCard
            key={group.key}
            group={group}
            packageNote={packageNotes.get(group.key)}
            selected={selected}
            isLocked={isBusy}
            onToggle={toggle}
            onToggleAll={setGroupPicked}
          />
        ))}
      </div>
    </PuScrollList>
  ) : (
    <EmptyList
      tab={tab}
      period={period}
      query={query}
      elsewhere={split.searchElsewhere}
      onShowElsewhere={() => {
        chooseTab(isPrintedTab ? 'UNPRINTED' : 'PRINTED', true);
      }}
    />
  );

  return (
    <main className="pop-ui pu-wh giq-screen" aria-label={t.title}>
      <h1 className="giq-title">{t.title}</h1>
      <PopTopPrinter>
        <LabelPrinterChip printer={split.printer} isLocked={isBusy} />
      </PopTopPrinter>

      <PopWorkerMissingBanner workerNo={workerNo} />

      <PuScreen className="giq-body" actionBar={actionBar}>
        <PuStack fill>
          <div className="giq-top">
            {kindSwitch(isBusy)}
            <div className="giq-scan">
              <PuScanField
                bare
                label={t.search.label}
                value={query}
                disabled={isBusy}
                error={split.scanError}
                manual={{ search: true }}
                onChange={split.changeQuery}
                onSubmit={split.submitScan}
              >
                {query.trim() === '' ? null : (
                  <PuNote
                    action={
                      <PuButton size="sm" onClick={split.clearQuery}>
                        {t.search.clearFilter}
                      </PuButton>
                    }
                  >
                    {t.search.filtered(query.trim())}
                  </PuNote>
                )}
              </PuScanField>
            </div>
            {isPrintedTab ? (
              <PuSeg
                label={t.periods.label}
                value={period}
                options={PRINTED_PERIODS.map((each) => ({
                  value: each,
                  label: t.periods[each],
                  disabled: isBusy,
                }))}
                onChange={split.changePeriod}
              />
            ) : null}
          </div>

          <PuSection
            className="giq-list"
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
                <PuSeg
                  label={t.order.label}
                  value={order}
                  options={(['newest', 'oldest'] as const).map((each) => ({
                    value: each,
                    label: t.order[each],
                  }))}
                  onChange={split.changeOrder}
                />
                <PuHelpButton title={t.help.title}>
                  <div className="giq-help">
                    <p>{t.help.intro}</p>
                    <ul>
                      {t.help.items.map((item) => (
                        <li key={item.term}>
                          <b>{item.term}</b> {item.text}
                        </li>
                      ))}
                    </ul>
                  </div>
                </PuHelpButton>
                {isPrintedTab ? null : (
                  <PuButton
                    size="sm"
                    disabled={rows.length === 0 || allOn || isBusy}
                    onClick={() => {
                      selectAll(true);
                    }}
                  >
                    {t.bar.selectAll(rows.length)}
                  </PuButton>
                )}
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
            {printedNote === null ? null : (
              <PuNote
                tone="ok"
                live
                action={
                  <PuButton
                    size="sm"
                    onClick={() => {
                      chooseTab('PRINTED');
                    }}
                  >
                    {t.result.showPrinted}
                  </PuButton>
                }
              >
                {printedNote}
              </PuNote>
            )}
            {split.progress === null ? null : (
              <PuNote live>{t.bar.running(split.progress.done + 1, split.progress.total)}</PuNote>
            )}
            {current.data?.truncated === true ? (
              <PuNote tone="warn">{t.cutOff(current.data.items.length)}</PuNote>
            ) : null}
            {list}
          </PuSection>
        </PuStack>
      </PuScreen>

      {isReasonOpen ? (
        <ReasonDialog
          reasons={reasons}
          need={isPrintedTab ? t.reasons.need : t.reasons.needFailed(split.needReasonCount)}
          confirmLabel={
            isPrintedTab ? t.bar.reprint(chosen.length) : t.reasons.confirm(chosen.length)
          }
          onCancel={() => {
            setReasonOpen(false);
          }}
          onConfirm={(code) => {
            setReasonCode(code);
            setReasonOpen(false);
            setPreview({ index: 0 });
          }}
        />
      ) : null}
      {preview === null ? null : (
        <PreviewDialog
          lots={split.printList}
          index={preview.index}
          isReprint={isPrintedTab}
          onMove={(index) => {
            setPreview({ index });
          }}
          onCancel={() => {
            setPreview(null);
          }}
          onPrint={() => {
            setPreview(null);
            void split.startPrint(reasonCode);
          }}
        />
      )}
    </main>
  );
};

const SplitGroupCard = ({
  group,
  packageNote,
  selected,
  isLocked,
  onToggle,
  onToggleAll,
}: {
  group: SplitLotGroup;
  packageNote: string | undefined;
  selected: ReadonlySet<number>;
  isLocked: boolean;
  onToggle: (lotId: number) => void;
  onToggleAll: (group: SplitLotGroup, on: boolean) => void;
}) => {
  const [first] = group.lots;
  const isOn = group.lots.every((lot) => selected.has(lot.lotId));

  if (first === undefined) return null;

  const lineCodes = demandLinesOf(group.lots.map((lot) => lot.demandWorkOrders));

  return (
    <section
      className="giq-group"
      data-scroll-row={group.key}
      aria-label={`${first.item.itemName} ${sourceOf(first)?.no ?? ''}`.trim()}
    >
      <header>
        <PuItemName code={first.item.itemCode} name={first.item.itemName} />
        <div className="giq-origin">
          <span>
            {t.group.parentLot} <span title={group.parentLotNo}>{group.parentLotNo}</span>
          </span>
          <span className="giq-origin-line">
            <span>{groupSourceText(first)}</span>
            <span>{t.group.splitAt(shortAt(first.splitAt))}</span>
            {lineCodes === '' ? null : <span>{t.group.productionLine(lineCodes)}</span>}
            {packageNote === undefined ? null : <span title={packageNote}>{packageNote}</span>}
          </span>
        </div>
        <PuButton
          size="sm"
          disabled={isLocked}
          aria-label={t.group.toggleOf(first.item.itemName, isOn, group.lots.length)}
          onClick={() => {
            onToggleAll(group, !isOn);
          }}
        >
          {isOn ? t.bar.clearSelection : t.group.selectAll(group.lots.length)}
        </PuButton>
      </header>
      <div className="giq-tiles">
        {group.lots.map((lot, index) => (
          <PuPickTile
            key={lot.lotId}
            checked={selected.has(lot.lotId)}
            label={t.table.choose(lot.lotNo)}
            disabled={isLocked}
            className="giq-tile"
            onToggle={() => {
              onToggle(lot.lotId);
            }}
          >
            <span className="giq-kind">
              <b>{isRemainingParent(lot) ? t.table.kindRemaining : t.group.split(index + 1)}</b>
              {lot.labelQtyChanged ? <PuChip tone="warn">{t.table.qtyChanged}</PuChip> : null}
            </span>
            {isRemainingParent(lot) || lot.lotNo.startsWith(group.parentLotNo) ? null : (
              <span className="giq-sub">{lot.lotNo}</span>
            )}
            {isServerReasoned(lot) ? null : <LabelStatus issue={lot.labelIssue} />}
            <span className="giq-qty">{formatBaseQty(lot.qty, lot.uomCode)}</span>
          </PuPickTile>
        ))}
      </div>
    </section>
  );
};

const EmptyList = ({
  tab,
  period,
  query,
  elsewhere,
  onShowElsewhere,
}: {
  tab: LabelState;
  period: PrintedPeriod;
  query: string;
  elsewhere: SplitMaterialLot | null;
  onShowElsewhere: () => void;
}) => {
  if (query.trim() !== '') {
    return (
      <PuEmpty
        icon="search"
        title={t.empty.searchTitle(tab === 'UNPRINTED' ? t.tabs.unprinted : t.tabs.printed)}
        hint={
          elsewhere === null
            ? t.empty.searchNone
            : tab === 'UNPRINTED'
              ? t.empty.searchInPrinted(elsewhere.lotNo)
              : t.empty.searchInUnprinted(elsewhere.lotNo)
        }
      >
        {elsewhere === null ? null : (
          <PuButton onClick={onShowElsewhere}>
            {tab === 'UNPRINTED' ? t.empty.showInPrinted : t.empty.showInUnprinted}
          </PuButton>
        )}
      </PuEmpty>
    );
  }

  return tab === 'UNPRINTED' ? (
    <PuEmpty icon="box" title={t.empty.unprintedTitle} hint={t.empty.unprintedBody} />
  ) : (
    <PuEmpty
      icon="print"
      title={t.empty.printedTitle(t.periods[period])}
      hint={t.empty.printedBody}
    />
  );
};

const PreviewDialog = ({
  lots,
  index,
  isReprint,
  onMove,
  onCancel,
  onPrint,
}: {
  lots: readonly SplitMaterialLot[];
  index: number;
  isReprint: boolean;
  onMove: (index: number) => void;
  onCancel: () => void;
  onPrint: () => void;
}) => {
  const lot = lots[Math.min(index, lots.length - 1)];

  if (lot === undefined) return null;

  return (
    <PuDialog
      title={isReprint ? t.preview.reprintTitle : t.preview.title}
      wide
      onClose={onCancel}
      footer={
        <>
          <PuButton onClick={onCancel}>{t.preview.close}</PuButton>
          <PuButton variant="primary" icon="print" onClick={onPrint}>
            {isReprint ? t.preview.reprint(lots.length) : t.preview.print(lots.length)}
          </PuButton>
        </>
      }
    >
      <div className="giq-preview">
        <figure className="giq-label">
          <b>{isRemainingParent(lot) ? t.preview.kindRemaining : t.preview.kind}</b>
          <SplitLabelSheet lot={lot} />
          {isReprint || isServerReasoned(lot) ? (
            <span className="giq-label-reissue">
              {isServerReasoned(lot)
                ? `${t.preview.reissue(nextIssueSeq(lot))} (${t.preview.lotSplitReason})`
                : t.preview.reissue(nextIssueSeq(lot))}
            </span>
          ) : null}
        </figure>
        <dl className="giq-meta">
          {isRemainingParent(lot) ? (
            <>
              <dt>{t.preview.remainBag}</dt>
              <dd>
                {t.preview.remainValue(
                  formatBaseQty(lot.qty, lot.uomCode),
                  sourceText(lot),
                  lot.location === null ? '' : locationMarkerLabel(lot.location),
                )}
              </dd>
            </>
          ) : (
            <>
              <dt>{t.preview.bag}</dt>
              <dd>
                {t.preview.bagValue(
                  formatBaseQty(lot.qty, lot.uomCode),
                  sourceText(lot),
                  destinationOf(lot.destination),
                )}
              </dd>
            </>
          )}
          {lot.parentLot === null ? null : (
            <>
              <dt>{t.preview.parent}</dt>
              <dd className="pu-mono">
                <LotNoText lotNo={lot.parentLot.lotNo} />
              </dd>
            </>
          )}
          <DemandWorkOrderRows workOrders={lot.demandWorkOrders} />
        </dl>
        {lots.length > 1 ? (
          <nav className="giq-preview-pager" aria-label={t.preview.page(index + 1, lots.length)}>
            <PuButton
              disabled={index <= 0}
              onClick={() => {
                onMove(index - 1);
              }}
            >
              {t.preview.prev}
            </PuButton>
            <span>{t.preview.page(index + 1, lots.length)}</span>
            <PuButton
              disabled={index >= lots.length - 1}
              onClick={() => {
                onMove(index + 1);
              }}
            >
              {t.preview.next}
            </PuButton>
          </nav>
        ) : null}
      </div>
    </PuDialog>
  );
};
