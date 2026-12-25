import type { DemandWorkOrder } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useMemo, useState, type ReactNode } from 'react';

import { formatBaseQty, formatQty } from '../../patterns/package-qty';
import {
  PcChoices,
  PcItemSpec,
  pcMidColumn,
  pcQtyColumn,
  pcTextColumn,
  type PcColumn,
} from '../../patterns/pop-pc';
import { usePopIdentity } from '../../patterns/pop-identity';
import { useGoodsIssueBundles, type GoodsIssueBundle } from './bundles';
import { demandLinesOf, destinationOf, shortAt } from './label-parts';
import { BundleLabelSheet, SplitLabelSheet } from './label-sheets';
import { PcLabelBoard } from './pc-label-board';
import {
  familyKey,
  isRemainingParent,
  isServerReasoned,
  PRINT_FAILED,
  sourceOf,
  useSplitMaterialLots,
  type SplitMaterialLot,
} from './split-lots';
import { useBundleLabels } from './use-bundle-labels';
import { useSplitLabels, type LabelOrder } from './use-split-labels';

const t = messages.goodsIssueQr;
const stock = messages.popStockInquiry;

const KINDS = ['split', 'bundle'] as const;
type LabelKind = (typeof KINDS)[number];
type KindChoices = (isLocked: boolean) => ReactNode;

const orNone = (value: string): string => (value === '' ? stock.none : value);

const orderHeader = (
  text: string,
  { order, changeOrder }: { order: LabelOrder; changeOrder: (next: LabelOrder) => void },
) => (
  <button
    type="button"
    className="psi-sort"
    title={t.pc.sort(text)}
    onClick={() => {
      changeOrder(order === 'newest' ? 'oldest' : 'newest');
    }}
  >
    {`${text} ${order === 'newest' ? '▼' : '▲'}`}
  </button>
);

const outputOf = (issue: SplitMaterialLot['labelIssue']) =>
  issue === null ? (
    t.pc.unprinted
  ) : issue.lastPrintOutcomeCode === PRINT_FAILED ? (
    <span className="psi-bad">{t.pc.failed}</span>
  ) : (
    t.pc.printedTimes(issue.issueCount)
  );

const itemColumns = <Row extends { item: SplitMaterialLot['item'] }>(): PcColumn<Row>[] => [
  pcTextColumn('itemCode', stock.columns.itemCode, 116, (row) => row.item.itemCode),
  pcTextColumn('itemName', stock.columns.itemName, undefined, (row) => row.item.itemName),
  {
    key: 'itemSpec',
    header: messages.common.itemSpec,
    width: 110,
    render: (row) => <PcItemSpec of={{ itemCode: row.item.itemCode }} />,
  },
];

const WorkOrderFacts = ({ workOrders }: { workOrders: readonly DemandWorkOrder[] | undefined }) =>
  workOrders === undefined || workOrders.length === 0 ? null : (
    <>
      <dt>{t.pc.workOrder}</dt>
      <dd>{workOrders.map((each) => each.workOrderNo).join(', ')}</dd>
      <dt>{t.pc.line}</dt>
      <dd>{orNone(demandLinesOf([workOrders]))}</dd>
    </>
  );

const DestinationFact = ({ to }: { to: SplitMaterialLot['destination'] }) =>
  to === null ? null : (
    <>
      <dt>{t.pc.destination}</dt>
      <dd>{destinationOf(to)}</dd>
    </>
  );

const PcSplitLabels = ({ kindChoices }: { kindChoices: KindChoices }) => {
  const split = useSplitLabels(t.pc.partial);
  const { groups, isPrintedTab, revealKey } = split;
  const rows = useMemo(() => groups.flatMap((group) => group.lots), [groups]);
  const orderInGroup = useMemo(
    () =>
      new Map(groups.flatMap((group) => group.lots.map((lot, index) => [lot.lotId, index + 1]))),
    [groups],
  );

  const columns: PcColumn<SplitMaterialLot>[] = [
    pcTextColumn('issueNo', t.pc.issueNo, 144, (lot) => orNone(sourceOf(lot)?.no ?? '')),
    pcTextColumn('line', t.pc.line, 84, (lot) => orNone(demandLinesOf([lot.demandWorkOrders]))),
    pcTextColumn(
      'destination',
      t.pc.destination,
      78,
      (lot) => lot.destination?.warehouseCode ?? stock.none,
    ),
    ...itemColumns<SplitMaterialLot>(),
    pcMidColumn('kind', t.pc.kindColumn, 66, (lot) =>
      isRemainingParent(lot) ? (
        <span className="psi-warn">{t.pc.remaining}</span>
      ) : (
        t.group.split(orderInGroup.get(lot.lotId) ?? 1)
      ),
    ),
    pcTextColumn('lotNo', t.pc.lotNo, 350, (lot) => lot.lotNo),
    {
      ...pcQtyColumn<SplitMaterialLot>('qty', t.pc.qty, 72, (lot) => (
        <span className={lot.labelQtyChanged ? 'psi-warn' : undefined}>{formatQty(lot.qty)}</span>
      )),
      title: (lot) => (lot.labelQtyChanged ? t.table.qtyChanged : null),
    },
    pcMidColumn('uom', stock.columns.uom, 46, (lot) => lot.uomCode),
    isPrintedTab
      ? pcMidColumn('lastIssuedAt', orderHeader(t.pc.lastIssuedAt, split), 104, (lot) =>
          lot.labelIssue === null ? stock.none : shortAt(lot.labelIssue.lastIssuedAt),
        )
      : pcMidColumn('splitAt', orderHeader(t.pc.splitAt, split), 104, (lot) =>
          shortAt(lot.splitAt),
        ),
    pcMidColumn('output', t.pc.output, 66, (lot) =>
      isServerReasoned(lot) ? t.pc.unprinted : outputOf(lot.labelIssue),
    ),
  ];

  return (
    <PcLabelBoard
      work={split}
      kindChoices={kindChoices}
      placeholder={t.pc.splitSearch}
      title={t.table.label}
      storageKey="omf-mes:pop-pc:columns:issue-label:splits"
      rows={rows}
      idOf={(lot) => lot.lotId}
      nameOf={(lot) => t.table.choose(lot.lotNo)}
      revealId={
        revealKey === null
          ? null
          : (rows.find((lot) => familyKey(lot) === revealKey && split.selected.has(lot.lotId))
              ?.lotId ?? null)
      }
      columns={columns}
      selected={split.selected}
      chosen={split.printList}
      isAllOn={split.allOn}
      onToggle={(lot) => {
        split.toggle(lot.lotId);
      }}
      onToggleAll={split.selectAll}
      asksReason={split.asksReason}
      reasonNeed={isPrintedTab ? t.reasons.need : t.reasons.needFailed(split.needReasonCount)}
      hasElsewhere={split.searchElsewhere !== null}
      emptyText={
        isPrintedTab ? t.empty.printedTitle(t.periods[split.period]) : t.empty.unprintedTitle
      }
      loadFailedText={t.empty.loadFailedTitle}
      preview={(lot) => (
        <>
          <figure className="psi-label-figure">
            <SplitLabelSheet lot={lot} />
          </figure>
          <dl className="psi-facts">
            <dt>{t.pc.item}</dt>
            <dd>{`${lot.item.itemCode} ${lot.item.itemName}`}</dd>
            <dt>{t.pc.qty}</dt>
            <dd>{formatBaseQty(lot.qty, lot.uomCode)}</dd>
            {lot.parentLot === null ? null : (
              <>
                <dt>{t.pc.parentLot}</dt>
                <dd>{lot.parentLot.lotNo}</dd>
              </>
            )}
            {isRemainingParent(lot) && lot.location !== null ? (
              <>
                <dt>{t.pc.location}</dt>
                <dd>
                  {lot.location.aliasName === null
                    ? lot.location.locationCode
                    : `${lot.location.aliasName} (${lot.location.locationCode})`}
                </dd>
              </>
            ) : null}
            <WorkOrderFacts workOrders={lot.demandWorkOrders} />
            <DestinationFact to={lot.destination} />
          </dl>
        </>
      )}
    />
  );
};

const PcBundleLabels = ({ kindChoices }: { kindChoices: KindChoices }) => {
  const bundles = useBundleLabels(t.pc.partial);
  const { rows, isPrintedTab, revealKey } = bundles;

  const columns: PcColumn<GoodsIssueBundle>[] = [
    pcTextColumn('issueNo', t.pc.issueNo, 156, (bundle) => bundle.goodsIssueNo),
    pcTextColumn('line', t.pc.line, 110, (bundle) =>
      orNone(demandLinesOf([bundle.demandWorkOrders])),
    ),
    pcTextColumn('destination', t.pc.destination, 130, (bundle) =>
      orNone(destinationOf(bundle.destination)),
    ),
    ...itemColumns<GoodsIssueBundle>(),
    pcQtyColumn('lotCount', t.pc.lotCount, 66, (bundle) => formatQty(bundle.lots.length)),
    pcQtyColumn('qty', t.pc.qty, 84, (bundle) => formatQty(bundle.qty)),
    pcMidColumn('uom', stock.columns.uom, 52, (bundle) => bundle.uomCode),
    pcMidColumn('issuedAt', orderHeader(t.pc.issuedAt, bundles), 110, (bundle) =>
      shortAt(bundle.issuedAt),
    ),
    pcMidColumn('output', t.pc.output, 74, (bundle) => outputOf(bundle.labelIssue)),
  ];

  return (
    <PcLabelBoard
      work={bundles}
      kindChoices={kindChoices}
      placeholder={t.pc.bundleSearch}
      title={t.bundle.list}
      storageKey="omf-mes:pop-pc:columns:issue-label:bundles"
      rows={rows}
      idOf={(bundle) => bundle.labelLineId}
      nameOf={(bundle) =>
        t.bundle.choose(bundle.goodsIssueNo, bundle.item.itemCode, bundle.uomCode)
      }
      revealId={
        rows.find(
          (bundle) =>
            String(bundle.goodsIssueId) === revealKey && bundles.selected.has(bundle.labelLineId),
        )?.labelLineId ?? null
      }
      columns={columns}
      selected={bundles.selected}
      chosen={bundles.chosen}
      isAllOn={bundles.isAllOn}
      onToggle={(bundle) => {
        bundles.setPicked([bundle], !bundles.selected.has(bundle.labelLineId));
      }}
      onToggleAll={(isOn) => {
        if (isOn) bundles.setPicked(rows, true);
        else bundles.clearPicked();
      }}
      asksReason={bundles.reasonCount > 0}
      reasonNeed={isPrintedTab ? t.reasons.need : t.bundle.needFailed(bundles.reasonCount)}
      hasElsewhere={bundles.elsewhere !== null}
      emptyText={
        isPrintedTab ? t.bundle.printedEmpty(t.periods[bundles.period]) : t.bundle.unprintedEmpty
      }
      loadFailedText={t.bundle.loadFailedTitle}
      preview={(bundle) => (
        <>
          <figure className="psi-label-figure">
            <BundleLabelSheet bundle={bundle} />
          </figure>
          <dl className="psi-facts">
            <dt>{t.pc.issueNo}</dt>
            <dd>{bundle.goodsIssueNo}</dd>
            <dt>{t.pc.item}</dt>
            <dd>{`${bundle.item.itemCode} ${bundle.item.itemName}`}</dd>
            <dt>{t.pc.qty}</dt>
            <dd>{formatBaseQty(bundle.qty, bundle.uomCode)}</dd>
            <WorkOrderFacts workOrders={bundle.demandWorkOrders} />
            <DestinationFact to={bundle.destination} />
            <dt>{t.bundle.lots}</dt>
            <dd>
              <ul className="psi-lots" aria-label={t.bundle.lots}>
                {bundle.lots.map((lot) => (
                  <li key={lot.lotId}>
                    <span>{lot.lotNo}</span>
                    <span>{formatBaseQty(lot.qty, bundle.uomCode)}</span>
                  </li>
                ))}
              </ul>
            </dd>
          </dl>
        </>
      )}
    />
  );
};

export const PcGoodsIssueLabel = () => {
  const { plantId = null } = usePopIdentity();
  const [kind, setKind] = useState<LabelKind>('split');
  const split = useSplitMaterialLots(plantId, 'UNPRINTED', 'week');
  const bundle = useGoodsIssueBundles(plantId, 'UNPRINTED', 'week');
  const counts: Record<LabelKind, number | null> = {
    split: split.data?.unprintedCount ?? null,
    bundle: bundle.data?.unprintedCount ?? null,
  };
  const kindChoices: KindChoices = (isLocked) => (
    <PcChoices
      label={t.kinds.label}
      value={kind}
      options={KINDS.map((value) => ({
        value,
        text: t.pc.kindOf(t.kinds[value], counts[value]),
      }))}
      isLocked={isLocked}
      onChange={setKind}
    />
  );

  return kind === 'split' ? (
    <PcSplitLabels kindChoices={kindChoices} />
  ) : (
    <PcBundleLabels kindChoices={kindChoices} />
  );
};
