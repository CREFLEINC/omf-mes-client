import {
  materialShortageOf,
  shortageDay,
  shortagesFirst,
  type MaterialLotPair,
  type MaterialLotPurchaseOrder,
  type MaterialLotPurchaseOrderLine,
  type MaterialLotSupplier,
  type MaterialLotTab,
} from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useRef, useState } from 'react';

import {
  TAB_ORDER,
  isLineUnitMismatch,
  isMaterialLotNoText,
  isMissingRoute,
} from '../../patterns/material-lot-precreate';
import { formatBaseQty, formatPackage, formatQty, isCountUom } from '../../patterns/package-qty';
import {
  PcButton,
  PcChoices,
  PcGrid,
  PcItemSpec,
  PcLoadFailed,
  PcPageNav,
  PcQtyInput,
  PcSearchField,
  PcSearchTools,
  PcSection,
  PcSelect,
  pcMidColumn,
  pcPickColumn,
  pcQtyColumn,
  pcTextColumn,
  rowsBefore,
  usePcRowKeys,
  usePcShortcuts,
  type PcColumn,
  PcSplit,
} from '../../patterns/pop-pc';
import { PopTopPrinter } from '../../patterns/pop-top-status';
import { PuScreen } from '../../patterns/pop-uniform';
import { PopWorkerMissingBanner } from '../../patterns/pop-worker-missing-banner';
import { rowStatusOf } from './batch-view';
import type { BarState } from './issue-bar';
import { ISSUE_UNITS, type IssueUnit } from './issue-unit';
import { LabelDialogs } from './label-dialogs';
import {
  isSelectableIn,
  issuedWhen,
  lotStateText,
  remainderLotIds,
  statusText,
  statusTone,
} from './label-table';
import { canEnterLineQty, lineIssuableQtyOf, linePrintableQtyOf } from './line-qty';
import { isLineCheckable, poUnprintedOf, shortDate } from './po-tables';
import { PrinterChip } from './printer-chip';
import { pairUnprintedOf, supplierUnprintedOf } from './supplier-list';
import { isWaiting, pairKeyOf, type LabelLot } from './types';
import {
  pairRefOf,
  useMaterialLotLabel,
  type MaterialLotLabelWork,
} from './use-material-lot-label';
import { LabelHubViews } from '../pop-label-print/hub-views';
import { PeriodField } from '../pop-work-history/period-field';

const t = messages.popMaterialLotLabel;
const tp = t.precreate;
const periodText = messages.popWorkHistory.period;
const tpo = tp.po;
const tc = tp.threeCols;
const stock = messages.popStockInquiry;

const unitValue = (unit: IssueUnit): string => (unit === null ? 'all' : String(unit));

const UnprintedCount = ({ count }: { count: number }) =>
  count > 0 ? <span className="psi-new">{formatQty(count)}</span> : 0;

type Defaults = Pick<MaterialLotPair, 'defaultsStatus' | 'lotDefaults'>;

const packageCell = ({ defaultsStatus, lotDefaults }: Defaults, hasUnitMismatch = false) => {
  const problem =
    defaultsStatus !== 'OK' ? tc.miss[defaultsStatus] : hasUnitMismatch ? tpo.unitMismatch : null;

  if (problem !== null) return <span className="psi-warn">{problem}</span>;
  if (lotDefaults === null || lotDefaults.packageUomCode === null) return stock.none;

  return `${lotDefaults.packageUomCode} ${formatQty(lotDefaults.packageCount ?? 0)}`;
};

const lotQtyOf = ({ lotDefaults }: Defaults): string =>
  lotDefaults === null ? stock.none : formatQty(lotDefaults.lotQty);

const itemColumns = <Row extends { item: MaterialLotPair['item'] }>(
  noOf: (row: Row, index: number) => number,
): PcColumn<Row>[] => [
  pcMidColumn('no', stock.columns.no, 44, noOf),
  pcTextColumn('itemCode', stock.columns.itemCode, 120, (row) => row.item.code),
  {
    ...pcTextColumn<Row>('itemName', stock.columns.itemName, undefined, (row) => row.item.name),
    cutTo: 160,
  },
  {
    key: 'itemSpec',
    header: messages.common.itemSpec,
    width: 130,
    cutTo: 130,
    render: (row) => <PcItemSpec of={{ itemCode: row.item.code }} />,
  },
];

const orderColumns = (before: number): PcColumn<MaterialLotPurchaseOrder>[] => [
  pcMidColumn('no', stock.columns.no, 44, (_row, index) => before + index + 1),
  pcTextColumn('orderNo', t.pc.orderNo, 104, (po) => po.purchaseOrderNo),
  pcTextColumn('supplier', t.pc.supplier, undefined, (po) => po.supplier.name),
  pcQtyColumn('unprinted', t.pc.unprinted, 66, (po) => (
    <UnprintedCount count={poUnprintedOf(po)} />
  )),
  pcMidColumn('due', t.pc.due, 70, (po) => shortDate(po.expectedReceiptDate)),
  pcQtyColumn('lines', t.pc.itemCount, 52, (po) => formatQty(po.lineCount)),
];

const supplierColumns = (before: number): PcColumn<MaterialLotSupplier>[] => [
  pcMidColumn('no', stock.columns.no, 44, (_row, index) => before + index + 1),
  pcTextColumn('supplier', t.pc.supplier, undefined, (row) => row.supplier.name),
  pcQtyColumn('unprinted', t.pc.unprinted, 70, (row) => (
    <UnprintedCount count={supplierUnprintedOf(row)} />
  )),
  pcQtyColumn('items', t.pc.itemCount, 60, (row) => formatQty(row.pairCount)),
];

const pairColumns = (before: number): PcColumn<MaterialLotPair>[] => [
  ...itemColumns<MaterialLotPair>((_row, index) => before + index + 1),
  pcQtyColumn('unprinted', t.pc.unprinted, 66, (pair) => (
    <UnprintedCount count={pairUnprintedOf(pair)} />
  )),
  pcQtyColumn('lotQty', t.pc.lotQty, 84, lotQtyOf),
  pcMidColumn('package', t.pc.package, 104, (pair) => packageCell(pair)),
  pcQtyColumn('printed', t.pc.printed, 78, (pair) => formatQty(pair.printedCount)),
  pcMidColumn('uom', stock.columns.uom, 48, (pair) => pair.item.baseUomCode),
];

interface Query {
  isError: boolean;
  refetch: () => unknown;
}

const failedOr = (query: Query, emptyText: string) =>
  query.isError ? (
    <PcLoadFailed
      title={t.work.loadFailed}
      retryLabel={t.work.retry}
      onRetry={() => void query.refetch()}
    />
  ) : (
    emptyText
  );

const LeftList = ({ work }: { work: MaterialLotLabelWork }) => {
  const { purchaseOrders, suppliers, pickedPo, pickedSupplier } = work;
  const isLocked = work.isFrozen || work.collecting;

  return work.isPoFlow ? (
    <PcSection
      title={t.pc.orders}
      head={
        purchaseOrders.data === undefined ? null : (
          <span className="psi-note">{t.pc.orderCount(work.poTotal)}</span>
        )
      }
      pages={<PcPageNav of={work.poPage} total={purchaseOrders.data?.total} isLocked={isLocked} />}
    >
      <PcGrid
        key={`po|${work.findQ}|${work.due?.from ?? ''}|${work.due?.to ?? ''}|${String(work.poPage.page)}`}
        label={t.pc.orders}
        storageKey="omf-mes:pop-pc:columns:material-lot:orders"
        columns={orderColumns(rowsBefore(work.poPage))}
        rows={work.poRows}
        rowKey={(po) => String(po.purchaseOrderId)}
        isCurrent={(po) => po.purchaseOrderId === pickedPo?.purchaseOrderId}
        revealKey={pickedPo?.purchaseOrderId ?? null}
        isLoading={purchaseOrders.isPending && work.plantId !== null}
        onRowClick={(po) => {
          if (!isLocked && po.purchaseOrderId !== pickedPo?.purchaseOrderId) work.choosePo(po);
        }}
        empty={
          isMissingRoute(purchaseOrders.error)
            ? null
            : failedOr(
                purchaseOrders,
                work.due !== null ? periodText.empty : work.findQ === '' ? tpo.empty : tpo.noMatch,
              )
        }
      />
    </PcSection>
  ) : (
    <PcSection
      title={t.pc.suppliers}
      head={
        suppliers.data === undefined ? null : (
          <span className="psi-note">{t.pc.supplierCount(work.supplierTotal)}</span>
        )
      }
      pages={<PcPageNav of={work.supplierPage} total={suppliers.data?.total} isLocked={isLocked} />}
    >
      <PcGrid
        key={`supplier|${work.findQ}|${String(work.supplierPage.page)}`}
        label={t.pc.suppliers}
        storageKey="omf-mes:pop-pc:columns:material-lot:suppliers"
        columns={supplierColumns(rowsBefore(work.supplierPage))}
        rows={work.supplierRows}
        rowKey={(row) => String(row.supplier.supplierId)}
        isCurrent={(row) => row.supplier.supplierId === pickedSupplier?.supplierId}
        revealKey={pickedSupplier?.supplierId ?? null}
        isLoading={suppliers.isPending && work.plantId !== null}
        onRowClick={(row) => {
          if (!isLocked && row.supplier.supplierId !== pickedSupplier?.supplierId)
            work.chooseSupplier(row);
        }}
        empty={failedOr(suppliers, work.findQ === '' ? tc.emptySuppliers : tc.noMatchSuppliers)}
      />
    </PcSection>
  );
};

const ItemList = ({ work }: { work: MaterialLotLabelWork }) => {
  const { pickedPo, pickedSupplier, pairs } = work;
  const [isUnprintedOnly, setUnprintedOnly] = useState(false);
  const isLocked = work.isFrozen || work.collecting;

  if (!work.isPoFlow) {
    return (
      <PcSection
        title={t.pc.items}
        head={
          pickedSupplier === null ? null : <span className="psi-note">{pickedSupplier.name}</span>
        }
        pages={<PcPageNav of={work.pairPage} total={work.pairTotal} isLocked={isLocked} />}
      >
        <PcGrid
          key={`${String(pickedSupplier?.supplierId ?? '')}|${work.findQ}|${String(work.pairPage.page)}`}
          label={t.pc.items}
          storageKey="omf-mes:pop-pc:columns:material-lot:items"
          columns={pairColumns(rowsBefore(work.pairPage))}
          rows={work.pairRows}
          rowKey={(pair) => String(pair.item.itemId)}
          isCurrent={(pair) =>
            pairKeyOf(pair.supplier.supplierId, pair.item.itemId) === work.pickedKey
          }
          revealKey={work.picked?.ref.itemId ?? null}
          isLoading={pickedSupplier !== null && pairs.isPending}
          onRowClick={(pair) => {
            if (
              !isLocked &&
              pairKeyOf(pair.supplier.supplierId, pair.item.itemId) !== work.pickedKey
            )
              work.choosePair({ ref: pairRefOf(pair), row: pair });
          }}
          empty={pickedSupplier === null ? t.pc.pickSupplier : failedOr(pairs, tc.emptyItems)}
        />
      </PcSection>
    );
  }

  return (
    <LineList
      key={pickedPo?.purchaseOrderId ?? 'none'}
      work={work}
      isUnprintedOnly={isUnprintedOnly}
      onUnprintedOnly={setUnprintedOnly}
    />
  );
};

const shortageColumns: PcColumn<MaterialLotPurchaseOrderLine>[] = [
  pcQtyColumn('shortageQty', messages.common.shortage.label, 76, (line) => {
    const shortage = materialShortageOf(line);

    return shortage === null ? null : <span className="psi-bad">{formatQty(shortage.qty)}</span>;
  }),
  pcMidColumn('shortageDate', messages.common.shortage.date, 56, (line) => {
    const shortage = materialShortageOf(line);

    return shortage === null ? null : <span className="psi-bad">{shortageDay(shortage)}</span>;
  }),
];

const matchesItem = (line: MaterialLotPurchaseOrderLine, q: string): boolean => {
  const text = q.trim().toLowerCase();

  return [line.item.code, line.item.name].some((each) => each.toLowerCase().includes(text));
};

const LineList = ({
  work,
  isUnprintedOnly,
  onUnprintedOnly,
}: {
  work: MaterialLotLabelWork;
  isUnprintedOnly: boolean;
  onUnprintedOnly: (isOn: boolean) => void;
}) => {
  const { pickedPo, poLines, lineRows, findQ, overLine } = work;
  const isLocked = work.isFrozen || work.collecting;
  const [typedQ, setTypedQ] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const itemQ =
    typedQ ?? (findQ !== '' && lineRows.some((line) => matchesItem(line, findQ)) ? findQ : '');
  const orderedLines = shortagesFirst(lineRows, materialShortageOf);
  const hasShortage = lineRows.some((line) => materialShortageOf(line) !== null);
  const shown = orderedLines.filter(
    (line) => matchesItem(line, itemQ) && (!isUnprintedOnly || isLineCheckable(line)),
  );
  const checkable = shown.filter(isLineCheckable);
  const isAllOn = checkable.length > 0 && checkable.every(work.isLinePicked);
  const openedId = work.picked === null ? null : work.openedLineId;
  const numbers = new Map(orderedLines.map((line, index) => [line.purchaseOrderLineId, index + 1]));

  const qtyInputs = (): HTMLInputElement[] => [
    ...(searchRef.current
      ?.closest('.psi-section')
      ?.querySelectorAll<HTMLInputElement>('.psi-qty:enabled') ?? []),
  ];

  const stepQty = (input: HTMLInputElement, step: 1 | -1): void => {
    const inputs = qtyInputs();

    (inputs[inputs.indexOf(input) + step] ?? searchRef.current)?.focus();
  };

  const submitItemQ = (): void => {
    if (isMaterialLotNoText(itemQ)) {
      setTypedQ('');
      void work.submitScan(itemQ);
    } else {
      qtyInputs()[0]?.focus();
    }
  };

  const columns: PcColumn<MaterialLotPurchaseOrderLine>[] = [
    pcPickColumn({
      allLabel: t.pc.selectAll,
      isAllOn,
      onToggleAll:
        checkable.length === 0
          ? null
          : () => {
              work.setLinesPicked(checkable, !isAllOn);
            },
      labelOf: (line) => t.pc.selectLine(line.item.code),
      isOn: work.isLinePicked,
      isLocked,
      isPickable: isLineCheckable,
      onToggle: (line) => {
        work.toggleLine(line.purchaseOrderLineId);
      },
    }),
    ...itemColumns<MaterialLotPurchaseOrderLine>(
      (line, index) => numbers.get(line.purchaseOrderLineId) ?? index + 1,
    ),
    ...(hasShortage ? shortageColumns : []),
    pcQtyColumn('issueQty', t.pc.issueQty, 100, (line) =>
      canEnterLineQty(line) ? (
        <PcQtyInput
          label={t.pc.issueQtyOf(line.item.code)}
          value={work.lineQty.get(line.purchaseOrderLineId) ?? ''}
          allowsDecimal={!isCountUom(line.uomCode)}
          isInvalid={work.isLinePicked(line) && work.issueOfLine(line).isOver}
          isLocked={isLocked}
          placeholder={work.isLinePicked(line) ? t.pc.issueQtyAll : undefined}
          onChange={(text) => {
            work.changeLineQty(line, text);
          }}
          onStep={stepQty}
        />
      ) : null,
    ),
    pcQtyColumn('unprintedQty', t.pc.unprintedQty, 84, (line) => {
      const qty = linePrintableQtyOf(line);

      return qty === null ? null : formatQty(qty);
    }),
    pcQtyColumn('sheets', t.pc.sheets, 78, (line) => {
      const { sheets, isOver } = work.issueOfLine(line);

      return isOver ? null : <UnprintedCount count={sheets} />;
    }),
    pcQtyColumn('remaining', t.pc.remaining, 88, (line) => formatQty(line.remainingQty)),
    pcQtyColumn('lotQty', t.pc.lotQty, 80, lotQtyOf),
    pcMidColumn('package', t.pc.package, 104, (line) =>
      packageCell(line, isLineUnitMismatch(line)),
    ),
    pcQtyColumn('printed', t.pc.printed, 78, (line) => formatQty(line.printedCount)),
    pcMidColumn('uom', stock.columns.uom, 48, (line) => line.uomCode),
  ];
  const error =
    work.collectError ??
    (overLine === null
      ? null
      : t.pc.issueQtyOver(
          overLine.item.code,
          formatBaseQty(lineIssuableQtyOf(overLine), overLine.uomCode),
        ));

  return (
    <PcSection
      title={t.pc.lines}
      head={
        <>
          {error !== null ? (
            <span className="psi-note is-error" role="alert" title={error}>
              {error}
            </span>
          ) : pickedPo === null ? null : (
            <span className="psi-note">
              {`${pickedPo.purchaseOrderNo} ${pickedPo.supplier.name}`}
            </span>
          )}
          {poLines.data === undefined ? null : (
            <span className="psi-note is-count" role="status">
              {t.pc.lineCount(shown.length, lineRows.length)}
            </span>
          )}
        </>
      }
      tools={
        pickedPo === null ? undefined : (
          <>
            <label className="psi-cell">
              {t.pc.itemSearch}
              <input
                ref={searchRef}
                type="text"
                className="psi-input psi-find"
                autoComplete="off"
                placeholder={t.pc.itemSearchHint}
                value={itemQ}
                disabled={isLocked}
                onFocus={(event) => {
                  event.target.select();
                }}
                onChange={(event) => {
                  setTypedQ(event.target.value);
                }}
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing) return;
                  if (event.key === 'ArrowUp') event.preventDefault();
                  if (event.key !== 'Enter' && event.key !== 'ArrowDown') return;
                  event.preventDefault();
                  submitItemQ();
                }}
              />
            </label>
            <label className="psi-cell">
              <input
                type="checkbox"
                className="psi-check"
                checked={isUnprintedOnly}
                onChange={(event) => {
                  onUnprintedOnly(event.target.checked);
                }}
              />
              {t.pc.unprintedOnly}
            </label>
          </>
        )
      }
    >
      <PcGrid
        label={t.pc.lines}
        storageKey="omf-mes:pop-pc:columns:material-lot:lines"
        columns={columns}
        rows={shown}
        rowKey={(line) => String(line.purchaseOrderLineId)}
        isCurrent={(line) => line.purchaseOrderLineId === openedId}
        revealKey={openedId}
        rowClass={(line) => work.isLinePicked(line) && 'is-picked'}
        isLoading={pickedPo !== null && poLines.isPending}
        onRowClick={(line) => {
          if (!isLocked && line.purchaseOrderLineId !== openedId) work.openLine(line);
        }}
        empty={
          pickedPo === null
            ? t.pc.pickOrder
            : failedOr(poLines, lineRows.length === 0 ? tpo.emptyLines : t.pc.noLineMatch)
        }
      />
    </PcSection>
  );
};

const whenOf = (value: string | null | undefined): string =>
  value === null || value === undefined ? stock.none : issuedWhen(value) || stock.none;

const issueCountOf = (lot: LabelLot): string =>
  lot.lastIssue === null ? stock.none : t.table.issuedSeq(lot.lastIssue.issueSeq);

const lotTabColumns: Record<MaterialLotTab, PcColumn<LabelLot>[]> = {
  UNPRINTED: [
    pcMidColumn('createdAt', t.pc.createdAt, 120, (lot) => whenOf(lot.createdAt)),
    pcMidColumn('result', t.pc.result, 150, (lot) =>
      lot.lastIssue?.printOutcome === 'FAILED' ? (
        <span className="psi-bad">{t.pc.failed}</span>
      ) : (
        stock.none
      ),
    ),
  ],
  PRINTED: [
    pcMidColumn('createdAt', t.pc.createdAt, 120, (lot) => whenOf(lot.createdAt)),
    pcMidColumn('lastIssuedAt', t.pc.lastIssuedAt, 120, (lot) => whenOf(lot.lastIssue?.issuedAt)),
    pcMidColumn('issueCount', t.pc.issueCount, 84, issueCountOf),
  ],
  RECEIVED: [
    pcMidColumn('receivedAt', t.pc.receivedAt, 120, (lot) => whenOf(lot.receivedAt)),
    pcMidColumn('lastIssuedAt', t.pc.lastIssuedAt, 120, (lot) => whenOf(lot.lastIssue?.issuedAt)),
    pcMidColumn('issueCount', t.pc.issueCount, 84, issueCountOf),
  ],
  VOIDED: [
    pcMidColumn('voidedAt', t.pc.voidedAt, 120, (lot) => whenOf(lot.voidedAt)),
    pcMidColumn('issueCount', t.pc.issueCount, 84, issueCountOf),
  ],
};

const resultText = (state: BarState): string | null => {
  switch (state.kind) {
    case 'running':
      return state.isStopping ? t.bar.stopping : t.bar.progress(state.done, state.total);
    case 'paused':
      return `${t.bar.paused(state.done, state.total)}. ${t.bar.pausedNote(state.remaining)}`;
    case 'done':
      return state.headline === null
        ? null
        : [
            state.headline === 'stopped'
              ? t.bar.stopped(state.unfinished)
              : t.bar.failed(state.unfinished),
            state.retryCount === 0 && state.needsReasonCount > 0
              ? t.pc.needsReason
              : t.bar.next[state.headline],
          ].join('. ');
    default:
      return null;
  }
};

const LotTools = ({ work }: { work: MaterialLotLabelWork }) => {
  const { barState: state, batch, reasons, selected, tab } = work;
  const isBlocked = work.workerNo === null || work.plantId === null || work.isFrozen;

  if (state.kind === 'running') {
    return (
      <PcButton disabled={state.isStopping} onClick={batch.stop}>
        {t.bar.stop}
      </PcButton>
    );
  }

  if (state.kind === 'paused') {
    return (
      <>
        <PcButton onClick={batch.stop}>{t.bar.stop}</PcButton>
        <PcButton isPrimary shortcut="F9" onClick={batch.resume}>
          {t.bar.resume(state.next)}
        </PcButton>
      </>
    );
  }

  if (state.kind === 'done') {
    return (
      <>
        <PcButton onClick={work.confirmResults}>{t.bar.confirm}</PcButton>
        {state.retryCount > 0 ? (
          <PcButton isPrimary shortcut="F9" onClick={work.retryPrint}>
            {t.bar.retry(state.retryCount)}
          </PcButton>
        ) : null}
      </>
    );
  }

  const only = selected.length === 1 ? selected[0] : undefined;
  const canRevise = only !== undefined && isWaiting(only) && only.lastIssue === null;
  const count = state.kind === 'reprint' ? state.count : state.unprinted;
  const pickedText = work.workerNo === null ? t.bar.lead.worker : pickedTextOf(work);

  return (
    <>
      {pickedText === null ? null : (
        <span className="psi-note" role="status">
          {pickedText}
        </span>
      )}
      {state.kind === 'reprint' ? (
        <PcSelect
          label={t.pc.reason}
          value={work.reasonCode ?? ''}
          options={[
            { value: '', text: t.pc.reasonNone },
            ...(reasons.data ?? []).map((reason) => ({ value: reason.code, text: reason.name })),
          ]}
          isWide
          isLocked={work.isFrozen}
          onChange={(code) => {
            work.setReasonCode(code === '' ? null : code);
          }}
        />
      ) : tab === 'VOIDED' ? null : (
        <PcSelect
          label={t.bar.unit.label}
          value={unitValue(work.unit)}
          options={ISSUE_UNITS.map((each) => ({
            value: unitValue(each),
            text: each === null ? t.bar.unit.all : t.bar.unit.each(each),
          }))}
          isLocked={work.isFrozen}
          onChange={(value) => {
            work.chooseUnit(value === 'all' ? null : Number(value));
          }}
        />
      )}
      {tab === 'UNPRINTED' && work.picked !== null ? (
        <>
          <PcButton
            disabled={isBlocked || !canRevise}
            onClick={() => {
              if (only !== undefined) work.openRevise(only);
            }}
          >
            {t.pc.revise}
          </PcButton>
          <PcButton disabled={isBlocked || work.scopedLine !== null} onClick={work.openBatch}>
            {t.pc.create}
          </PcButton>
          <PcButton disabled={isBlocked || work.bulkMax === 0} onClick={work.openBulk}>
            {tp.bulk.action}
          </PcButton>
        </>
      ) : null}
      {(tab === 'UNPRINTED' || tab === 'PRINTED') && work.picked !== null ? (
        <PcButton
          disabled={isBlocked || work.selectedWaiting.length === 0}
          onClick={work.requestVoid}
        >
          {t.bar.voidIdle}
        </PcButton>
      ) : null}
      {tab === 'VOIDED' ? null : (
        <PcButton isPrimary shortcut="F9" disabled={!canIssue(state)} onClick={work.requestIssue}>
          {state.kind === 'reprint'
            ? count === 0
              ? t.reprint.actionIdle
              : t.reprint.action(count)
            : count === 0
              ? t.bar.issueIdle
              : t.bar.issue(count)}
        </PcButton>
      )}
    </>
  );
};

const pickedTextOf = (work: MaterialLotLabelWork): string | null =>
  work.collecting
    ? tpo.collecting
    : work.checkedLineRows.length > 0
      ? t.bar.lead.lines(work.checkedLineRows.length, work.checkedLineTotal)
      : work.selected.length > 0
        ? t.pc.picked(work.selected.length)
        : null;

const canIssue = (state: BarState): boolean =>
  state.kind === 'pending'
    ? state.unprinted > 0 && !state.isBlocked
    : state.kind === 'reprint'
      ? state.count > 0 &&
        !state.isBlocked &&
        state.reasonName !== null &&
        state.blockedReason === null
      : false;

const lotNoticeOf = (work: MaterialLotLabelWork): { text: string; isBad: boolean } | null => {
  const { barState, generation, tab, reasons, tableLots, scopedLine } = work;

  if (barState.kind === 'reprint') {
    if (barState.blockedReason !== null) return { text: barState.blockedReason, isBad: true };
    if (reasons.isError) return { text: t.reprint.reasonsFailed, isBad: true };
    if (reasons.data?.length === 0) return { text: t.reprint.reasonsEmpty, isBad: true };
  }
  if (work.printedPicked > 0 && tab === 'UNPRINTED')
    return { text: t.pc.alreadyPrinted(work.printedPicked), isBad: true };
  if (
    tab === 'UNPRINTED' &&
    (generation?.status === 'NO_DEFAULT' || generation?.status === 'NO_CONVERSION') &&
    tableLots.length > 0 &&
    (scopedLine === null || tableLots.length === 1)
  )
    return { text: tp.notes.wholeLot[generation.status], isBad: false };
  if (tab === 'UNPRINTED' && work.remaining > 0)
    return { text: tp.notCreatedYet(work.remaining), isBad: false };

  return null;
};

const LotList = ({
  work,
  cursor,
  onToggle,
}: {
  work: MaterialLotLabelWork;
  cursor: number | null;
  onToggle: (lot: LabelLot) => void;
}) => {
  const { tab, picked, checked, lots, generation, isShowingResults, snapshot, batch } = work;
  const pageIds = work.pageSelectable.map((lot) => lot.lotId);
  const isAllOn = pageIds.length > 0 && pageIds.every((id) => checked.has(id));
  const isLineResult = snapshot?.fromLines === true;
  const isPaged = work.isLotsPaged && !isShowingResults;
  const before = isPaged ? rowsBefore(work.lotPage) : 0;
  const isEmptyView = picked === null && !isLineResult;
  const remainders =
    tab === 'UNPRINTED'
      ? remainderLotIds(
          work.tableShown,
          work.pickedRow?.lotDefaults?.lotQty ?? work.openedLine?.lotDefaults?.lotQty ?? null,
          lots.hasNextPage,
        )
      : new Set<number>();
  const scannedId = work.scanned?.tab === tab ? work.scanned.lot.lotId : null;
  const inspection = work.openedLine?.inspectionRequired ?? work.pickedRow?.inspectionRequired;
  const notice = isEmptyView || isShowingResults ? null : lotNoticeOf(work);
  const progress = resultText(work.barState);

  const noteOf = (lot: LabelLot): string =>
    [
      lot.lotId === scannedId ? t.pc.noteScanned : null,
      remainders.has(lot.lotId) ? tp.remainder : null,
      lot.labelQtyChanged ? tp.qtyChanged : null,
    ]
      .filter((note) => note !== null)
      .join(', ');

  const columns: PcColumn<LabelLot>[] = [
    ...(isShowingResults || tab === 'VOIDED'
      ? []
      : [
          pcPickColumn<LabelLot>({
            allLabel: t.pc.selectAll,
            isAllOn,
            onToggleAll:
              pageIds.length === 0 ? null : isAllOn ? work.clearPageLots : work.selectPageLots,
            labelOf: (lot) =>
              t.table.rowName(lot.lotNo, `${formatQty(lot.labelQty)} ${lot.uomCode}`),
            isOn: (lot) => checked.has(lot.lotId),
            isLocked: work.isFrozen,
            isPickable: (lot) => isSelectableIn(tab, lot),
            onToggle,
          }),
        ]),
    pcMidColumn('no', stock.columns.no, 44, (_lot, index) => before + index + 1),
    ...(isLineResult
      ? [
          pcTextColumn<LabelLot>('itemCode', stock.columns.itemCode, 128, (lot) => lot.itemCode),
          pcTextColumn<LabelLot>('itemName', stock.columns.itemName, 220, (lot) => lot.itemName),
        ]
      : []),
    pcTextColumn('lotNo', t.pc.lotNo, 340, (lot) => lot.lotNo),
    pcQtyColumn('qty', t.pc.qty, 90, (lot) => formatQty(lot.labelQty)),
    pcMidColumn('uom', stock.columns.uom, 56, (lot) => lot.uomCode),
    pcMidColumn('status', t.pc.lotStatus, 120, lotStateText),
    ...(isShowingResults
      ? [
          pcMidColumn<LabelLot>('result', t.pc.result, 170, (lot) => {
            const status = rowStatusOf(lot.lotId, batch);
            const tone = statusTone(status);

            return (
              <span
                className={tone === 'bad' ? 'psi-bad' : tone === 'warn' ? 'psi-warn' : undefined}
              >
                {statusText(status)}
              </span>
            );
          }),
        ]
      : lotTabColumns[tab]),
    pcMidColumn('package', t.pc.package, 150, (lot) => formatPackage(lot.package) ?? stock.none),
    pcTextColumn(
      'supplierLotNo',
      t.pc.supplierLotNo,
      undefined,
      (lot) => lot.supplierLotNo ?? stock.none,
    ),
    pcTextColumn('note', t.pc.note, 150, noteOf),
  ];

  const emptyText =
    tab === 'UNPRINTED' && work.scopedLine === null && generation?.status === 'NO_OPEN_PO'
      ? tp.notes.NO_OPEN_PO
      : tab === 'UNPRINTED' && work.scopedLine === null && generation?.status === 'NO_CONVERSION'
        ? tp.notes.NO_CONVERSION
        : tp.empty[tab];

  return (
    <PcSection
      title={isShowingResults ? t.pc.results : t.pc.lots}
      head={
        <>
          {isEmptyView || isShowingResults ? null : (
            <PcChoices
              label={tp.tabsLabel}
              value={tab}
              options={TAB_ORDER.map((value) => ({
                value,
                text:
                  value === 'UNPRINTED' && work.unprintedCount !== null
                    ? t.pc.tabCount(t.pc.tabs[value], work.unprintedCount)
                    : t.pc.tabs[value],
              }))}
              isLocked={work.isFrozen}
              onChange={work.chooseTab}
            />
          )}
          {progress === null ? null : (
            <span
              className={
                work.barState.kind === 'done' && work.barState.headline !== 'stopped'
                  ? 'psi-note is-error'
                  : 'psi-note'
              }
              role="status"
              title={progress}
            >
              {progress}
            </span>
          )}
          {notice === null ? null : (
            <span
              className={notice.isBad ? 'psi-note is-error' : 'psi-note'}
              role="status"
              title={notice.text}
            >
              {notice.text}
            </span>
          )}
          {picked === null || isShowingResults ? null : (
            <span className="psi-note" title={`${picked.ref.itemCode} ${picked.ref.itemName}`}>
              {`${picked.ref.itemCode} ${picked.ref.itemName}`}
            </span>
          )}
          {inspection === true && picked !== null && !isShowingResults ? (
            <span className="psi-note">{t.pc.inspection}</span>
          ) : null}
        </>
      }
      tools={<LotTools work={work} />}
      pages={
        isPaged ? (
          <PcPageNav of={work.lotPage} total={lots.data?.total} isLocked={work.isFrozen} />
        ) : null
      }
    >
      <PcGrid
        key={`${work.pickedKey ?? ''}|${String(work.openedLineId)}|${tab}|${String(isShowingResults)}|${String(before)}`}
        label={isShowingResults ? t.pc.results : t.pc.lots}
        storageKey="omf-mes:pop-pc:columns:material-lot:lots"
        columns={columns}
        rows={isEmptyView ? [] : work.tableShown}
        rowKey={(lot) => String(lot.lotId)}
        isCurrent={(lot) => lot.lotId === cursor}
        isCursor
        revealKey={cursor}
        rowClass={(lot) => checked.has(lot.lotId) && 'is-picked'}
        isLoading={work.isLoadingLots && !lots.isError && work.tableShown.length === 0}
        onRowClick={onToggle}
        onNearEnd={() => {
          if (!isShowingResults && lots.hasNextPage && !lots.isFetching) void lots.fetchNextPage();
        }}
        empty={
          isEmptyView
            ? t.pc.pickItem
            : failedOr({ isError: lots.isError, refetch: work.refreshLots }, emptyText)
        }
      />
    </PcSection>
  );
};

export const PcMaterialLotLabel = () => {
  const work = useMaterialLotLabel({ isPaged: true });
  const { barState, batch, printers, tab, scanFound, scanError, workerNo } = work;
  const isLocked = work.isFrozen || work.collecting;
  const [pane, setPane] = useState<'left' | 'lots'>('left');
  const [cursor, setCursor] = useState<number | null>(null);
  const selectableLots = work.tableShown.filter((lot) => isSelectableIn(tab, lot));

  const toggleLot = (lot: LabelLot): void => {
    setPane('lots');
    setCursor(lot.lotId);
    if (!work.isFrozen && isSelectableIn(tab, lot)) work.toggle(lot.lotId);
  };

  const submit = (): void => {
    if (isLocked) return;
    if (work.scanText.trim() === '' && work.findQ === '') {
      void (work.isPoFlow ? work.purchaseOrders : work.suppliers).refetch();
      work.refreshLots();
      return;
    }
    void work.submitScan(work.scanText);
  };

  const issue = (): void => {
    if (barState.kind === 'paused') batch.resume();
    else if (barState.kind === 'done') {
      if (barState.retryCount > 0) work.retryPrint();
    } else if (canIssue(barState)) work.requestIssue();
  };

  usePcShortcuts({ F8: submit, F9: issue });

  const leftIds = work.isPoFlow
    ? work.poRows.map((po) => po.purchaseOrderId)
    : work.supplierRows.map((row) => row.supplier.supplierId);
  const leftCurrent = work.isPoFlow
    ? (work.pickedPo?.purchaseOrderId ?? null)
    : (work.pickedSupplier?.supplierId ?? null);

  usePcRowKeys({
    ids: pane === 'lots' ? selectableLots.map((lot) => lot.lotId) : leftIds,
    current: pane === 'lots' ? cursor : leftCurrent,
    onMove: (id, index) => {
      if (pane === 'lots') setCursor(id);
      else if (isLocked || id === leftCurrent) return;
      else if (work.isPoFlow) {
        const po = work.poRows[index];

        if (po !== undefined) work.choosePo(po);
      } else {
        const row = work.supplierRows[index];

        if (row !== undefined) work.chooseSupplier(row);
      }
    },
    onToggle: (id) => {
      const lot = pane === 'lots' ? selectableLots.find((each) => each.lotId === id) : undefined;

      if (lot !== undefined) toggleLot(lot);
    },
  });

  const storedMissing = work.printerChoice.missingStoredName;

  return (
    <main className="pop-ui pu-wh psi-screen" aria-label={t.title}>
      <h1 className="psi-title">{t.title}</h1>
      <PopTopPrinter>
        <PrinterChip
          printers={printers.data}
          selected={work.headPrinter}
          isLoading={printers.isPending}
          isError={printers.isError}
          isLocked={work.isLocked}
          onRetry={() => {
            void printers.refetch();
          }}
          onSelect={work.choosePrinterName}
          showNone
          noneLabel={messages.productionResult.flow.work.printerNone}
        />
      </PopTopPrinter>
      <PopWorkerMissingBanner workerNo={workerNo} />

      <PuScreen className="psi-body">
        <div className="psi-cond">
          <LabelHubViews current="material" isLocked={isLocked} />
          {work.poRouteMissing ? null : (
            <div className="psi-cell">
              {t.pc.view}
              <PcChoices
                label={t.pc.view}
                value={work.leftView}
                options={[
                  { value: 'PO', text: t.pc.views.PO },
                  { value: 'SUPPLIER', text: t.pc.views.SUPPLIER },
                ]}
                isLocked={isLocked}
                onChange={(view) => {
                  setPane('left');
                  work.chooseLeftView(view);
                }}
              />
            </div>
          )}
          {work.isPoFlow ? (
            <PeriodField
              label={periodText.by.due}
              value={work.due}
              isLocked={isLocked}
              onChange={work.changeDue}
              onAll={() => {
                work.changeDue(null);
              }}
            />
          ) : null}
          <PcSearchField
            label={stock.search.label}
            placeholder={t.pc.search}
            value={work.scanText}
            inputRef={work.scanInputRef}
            isLocked={isLocked || work.plantId === null}
            onChange={work.changeScan}
            onSubmit={submit}
          />
          {scanError !== null ? (
            <span className="psi-note is-error" role="alert" title={scanError}>
              {scanError}
            </span>
          ) : scanFound !== null ? (
            <span className="psi-note" role="status">
              {t.pc.found(t.pc.tabs[scanFound])}
            </span>
          ) : storedMissing !== null ? (
            <span className="psi-note" title={t.printer.storedMissing(storedMissing)}>
              {t.printer.storedMissing(storedMissing)}
            </span>
          ) : null}
          <PcSearchTools
            resetLabel={stock.search.reset}
            submitLabel={stock.search.submit}
            isLocked={isLocked}
            onReset={() => {
              setPane('left');
              setCursor(null);
              work.reset();
              work.scanInputRef.current?.focus();
            }}
            onSubmit={submit}
          />
        </div>

        <PcSplit axis="y" name="material-lot">
          <PcSplit
            axis="x"
            name="material-lot:items"
            className="is-material-lot"
            onClickCapture={() => {
              setPane('left');
            }}
          >
            <LeftList work={work} />
            <ItemList work={work} />
          </PcSplit>
          <LotList work={work} cursor={cursor} onToggle={toggleLot} />
        </PcSplit>
      </PuScreen>
      <LabelDialogs work={work} />
    </main>
  );
};
