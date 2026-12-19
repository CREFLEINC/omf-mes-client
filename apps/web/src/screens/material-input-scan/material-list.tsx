import { messages, named } from '@omf-mes/i18n';
import { useEffect, useRef, useState, type JSX } from 'react';

import { groupByItem, sumByUnit } from './item-groups';
import type { ScannedMaterial, WipLotInfo } from './scan';
import type { ReceiptLineStatus, ReceiptLineView } from './types';

import {
  PuButton,
  PuChip,
  PuIcon,
  PuEmpty,
  PuPager,
  puCx,
  useClientPage,
  useFitCount,
  type PuChipTone,
} from '../../patterns/pop-uniform';
import { ListOrderFoot, listDateTimeText, type ListOrder } from '../../patterns/pop-list-order';
import { useDragScroll } from '../../patterns/use-drag-scroll';

const t = messages.materialInputScan;
const g = t.groups;

const OPEN_LOT_LINES = 4;

const reference = messages.common.reference;

export const RECEIPT_STATUS_TONE: Record<ReceiptLineStatus, PuChipTone> = {
  matched: 'ok',
  short: 'warn',
  none: 'warn',
};

export const RECEIPT_STATUS_LABEL: Record<ReceiptLineStatus, string> = {
  matched: t.receiptStatus.matched,
  short: t.receiptStatus.short,
  none: t.receiptStatus.none,
};

const withUnit = (value: number, uom: string): string =>
  uom === '' ? String(value) : `${String(value)} ${uom}`;

const tidy = (value: number): number => Number(value.toFixed(6));

export const wipBasisText = (
  wip: WipLotInfo,
  remaining: number | null,
  uom: string,
): string | null =>
  wip.producedQty === null || remaining === null
    ? null
    : t.wip.basis(
        String(wip.producedQty),
        String(tidy(wip.producedQty - remaining)),
        withUnit(remaining, uom),
      );

export interface QtyProgressProps {
  received: number | null;
  recorded: number;
  uom: string;
}

export const QtyProgress = ({ received, recorded, uom }: QtyProgressProps) => {
  const text = t.pairs.progress(String(recorded), received === null ? null : String(received), uom);
  const isOver = received !== null && recorded > received;
  const max = received !== null && received > 0 ? received : 1;
  const ratio = received === null ? 0 : Math.min(1, recorded / max);

  return (
    <span className="mi-prog">
      <b className="mi-prog-text">{text}</b>
      {received !== null && (
        <span
          className={puCx('pu-progress', isOver && 'mi-over')}
          role="progressbar"
          aria-label={t.pairs.progressLabel}
          aria-valuemin={0}
          aria-valuemax={max}
          aria-valuenow={Math.min(recorded, max)}
          aria-valuetext={text}
        >
          <i style={{ width: `${String(Math.round(ratio * 100))}%` }} />
        </span>
      )}
    </span>
  );
};

export const progressBaselineOf = (
  received: number | null,
  recorded: number,
  wipLeft: number | null,
): number | null =>
  received !== null ? received : wipLeft === null ? null : Number((recorded + wipLeft).toFixed(6));

export const progressStateOf = (
  received: number | null,
  recorded: number,
): { kind: 'none' | 'partial' | 'done' } | { kind: 'over'; over: number } => {
  if (received !== null && recorded > received) return { kind: 'over', over: recorded - received };
  if (received !== null && received > 0 && recorded >= received) return { kind: 'done' };

  return { kind: recorded > 0 ? 'partial' : 'none' };
};

export interface MaterialRow {
  key: string;
  lotId: number;
  lotNo: string;
  itemId: number;
  receipt?: ReceiptLineView;
  material?: ScannedMaterial;
}

export const toMaterialRows = (
  lines: readonly ReceiptLineView[],
  materials: readonly ScannedMaterial[],
  recordedLots: readonly { lotId: number; lotNo: string; itemId: number }[] = [],
): MaterialRow[] => [
  ...lines.map((line) => {
    const material = materials.find((candidate) => candidate.lotId === line.lotId);

    return {
      key: `receipt-${String(line.shopfloorReceiptLineId)}`,
      lotId: line.lotId,
      lotNo: material?.lotNo ?? line.lotNo ?? reference.unknown,
      itemId: line.itemId,
      receipt: line,
      material,
    };
  }),
  ...materials
    .filter((material) => !lines.some((line) => line.lotId === material.lotId))
    .map((material) => ({
      key: `lot-${String(material.lotId)}`,
      lotId: material.lotId,
      lotNo: material.lotNo,
      itemId: material.itemId,
      material,
    })),
  ...recordedLots
    .filter(
      (lot) =>
        !lines.some((line) => line.lotId === lot.lotId) &&
        !materials.some((material) => material.lotId === lot.lotId),
    )
    .map((lot) => ({
      key: `recorded-${String(lot.lotId)}`,
      lotId: lot.lotId,
      lotNo: lot.lotNo,
      itemId: lot.itemId,
    })),
];

export interface InputRecordView {
  key: string;
  qty: number;
  uomId: number;
  occurredAt: string;
  state: 'pending' | 'sent';
}

const pad2 = (value: number): string => String(value).padStart(2, '0');

export const timeOf = (iso: string, now: Date = new Date()): string => {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  const time = `${pad2(at.getHours())}:${pad2(at.getMinutes())}`;
  const isToday =
    at.getFullYear() === now.getFullYear() &&
    at.getMonth() === now.getMonth() &&
    at.getDate() === now.getDate();

  return isToday ? time : `${pad2(at.getMonth() + 1)}-${pad2(at.getDate())} ${time}`;
};

const RECORDS_SHOWN = 3;

export interface MaterialListProps {
  rows: readonly MaterialRow[];
  isLoading: boolean;
  hasWorkOrder: boolean;
  isError: boolean;
  hideEmpty?: boolean;
  describeItem: (itemId: number) => string;
  nameOfItem?: (itemId: number) => string | undefined;
  describeUom: (uomId: number) => string;
  pendingLotIds: readonly number[];
  wipLeftOf: (lotId: number, wip: WipLotInfo) => number | null;
  recordedQtyOf: (lotId: number) => { qty: number; uomId: number } | null;
  selectedLotId: number | null;
  selectedRecords: readonly InputRecordView[];
  revealKey: number;
  revealLot?: { lotId: number; tick: number } | null;
  summary: { waiting: number; done: number } | null;
  onSelect: (lotId: number) => void;
  canCancelOf?: (lotId: number) => boolean;
  isDoneOf?: (lotId: number) => boolean;
  onCancelInput?: (lotId: number) => void;
  order: ListOrder;
  onOrderChange: (order: ListOrder) => void;
}

export const MaterialList = ({
  rows,
  isLoading,
  hasWorkOrder,
  isError,
  hideEmpty = false,
  describeItem,
  nameOfItem,
  describeUom,
  pendingLotIds,
  recordedQtyOf,
  wipLeftOf,
  selectedLotId,
  selectedRecords,
  revealKey,
  revealLot = null,
  summary,
  onSelect,
  canCancelOf,
  onCancelInput,
  isDoneOf,
  order,
  onOrderChange,
}: MaterialListProps) => {
  const fitRef = useRef<HTMLUListElement>(null);
  const fitCount = useFitCount(fitRef, { fallback: 0 });
  const [openItem, setOpenItem] = useState<number | null>(null);
  const dragLots = useDragScroll<HTMLUListElement>();
  const groups = groupByItem(rows);
  const openGroup = groups.find((group) => group.itemId === openItem && group.rows.length > 1);
  const reserved = openGroup === undefined ? 0 : Math.min(openGroup.rows.length, OPEN_LOT_LINES);
  const size = fitCount > 0 ? Math.max(1, fitCount - reserved) : Math.max(1, groups.length);
  const paged = useClientPage(groups, size);
  const groupIndexOf = (lotId: number | null): number =>
    groups.findIndex((group) => group.rows.some((row) => row.lotId === lotId));
  const { showIndex } = paged;

  const selectedIndex = groupIndexOf(selectedLotId);
  useEffect(() => {
    if (selectedIndex >= 0) showIndex(selectedIndex);
    /* eslint-disable-next-line react-hooks/exhaustive-deps -- 고른 LOT이 바뀌거나 스캔할 때만 넘긴다. */
  }, [selectedLotId, revealKey]);

  useEffect(() => {
    if (revealLot === null) return;
    const index = groupIndexOf(revealLot.lotId);
    if (index >= 0) showIndex(index);
    /* eslint-disable-next-line react-hooks/exhaustive-deps -- 방금 투입한 LOT이 바뀔 때만 넘긴다. */
  }, [revealLot]);

  const toggleItem = (itemId: number, index: number): void => {
    setOpenItem((current) => (current === itemId ? null : itemId));
    showIndex(index);
  };

  const uomOfRow = (row: MaterialRow): string => {
    const uomId = row.receipt?.uomId ?? recordedQtyOf(row.lotId)?.uomId ?? row.material?.uomId;
    return uomId === undefined ? '' : describeUom(uomId);
  };

  const warningsOf = (row: MaterialRow): string[] => {
    const { material, receipt } = row;
    const recorded = recordedQtyOf(row.lotId)?.qty ?? 0;
    const progress = progressStateOf(receipt?.receivedQty ?? null, recorded);
    return [
      receipt !== undefined && receipt.status !== 'matched'
        ? RECEIPT_STATUS_LABEL[receipt.status]
        : null,
      material !== undefined && receipt !== undefined && material.uomId !== receipt.uomId
        ? t.scanned.unitMismatch
        : null,
      material?.isHeld === true ? t.scanned.heldMark : null,
      material !== undefined && material.fourMChange !== null ? t.scanned.fourMChangeMark : null,
      progress.kind === 'over' ? t.scanned.overMark(withUnit(progress.over, uomOfRow(row))) : null,
    ].filter((warning): warning is string => warning !== null);
  };

  const groupSummaryOf = (
    grouped: readonly MaterialRow[],
  ): { item: string; warnings: string[]; progress: QtyProgressProps | null } => {
    const first = grouped[0] as MaterialRow;
    const item = named(
      first.receipt?.itemName ?? nameOfItem?.(first.itemId),
      first.receipt?.itemCode ?? describeItem(first.itemId),
    );
    const warnings = [...new Set(grouped.flatMap(warningsOf))];
    const knowsReceived = grouped.every((row) => row.receipt !== undefined);
    const received = sumByUnit(
      grouped.map((row) => ({
        qty: knowsReceived ? (row.receipt?.receivedQty ?? null) : null,
        uom: uomOfRow(row),
      })),
    );
    const recorded = sumByUnit(
      grouped.map((row) => ({ qty: recordedQtyOf(row.lotId)?.qty ?? 0, uom: uomOfRow(row) })),
    );
    if (received.kind === 'mixed' || recorded.kind === 'mixed') {
      return { item, warnings, progress: null };
    }
    const uom =
      recorded.kind === 'sum' ? recorded.uom : received.kind === 'sum' ? received.uom : '';
    return {
      item,
      warnings,
      progress: {
        received: received.kind === 'sum' ? received.qty : null,
        recorded: recorded.kind === 'sum' ? recorded.qty : 0,
        uom,
      },
    };
  };

  const lotItem = (row: MaterialRow, grouped = false): JSX.Element => {
    const { material, receipt } = row;
    const isPending = material !== undefined && pendingLotIds.includes(row.lotId);
    const done = recordedQtyOf(row.lotId);
    const isDone = isDoneOf?.(row.lotId) === true;
    const isSelected = !isDone && row.lotId === selectedLotId;
    const uomId = receipt?.uomId ?? done?.uomId ?? material?.uomId;
    const uom = uomId === undefined ? '' : describeUom(uomId);
    const itemCode = receipt?.itemCode ?? describeItem(row.itemId);
    const itemName = receipt?.itemName ?? nameOfItem?.(row.itemId);
    const wip = material?.wip ?? null;
    const isUnitMismatch =
      material !== undefined && receipt !== undefined && material.uomId !== receipt.uomId;
    const progress = progressStateOf(
      progressBaselineOf(
        receipt?.receivedQty ?? null,
        done?.qty ?? 0,
        wip === null ? null : wipLeftOf(row.lotId, wip),
      ),
      done?.qty ?? 0,
    );
    const records = isSelected ? [...selectedRecords].reverse() : [];
    const receivedAt = listDateTimeText(receipt?.receivedAt);
    const wipBasis = wip === null ? null : wipBasisText(wip, wipLeftOf(row.lotId, wip), uom);
    const more = records.length - RECORDS_SHOWN;

    const canCancel = canCancelOf?.(row.lotId) === true;
    const body = (
      <>
        <span className="pu-item-top">
          <span className="no">{named(itemName, itemCode)}</span>
          <span className="chips">
            {wip !== null && <PuChip>{t.wip.chip(wip.operationSeq, wip.processName)}</PuChip>}
            {material?.inputPath === 'LIST' && <PuChip>{t.wipPick.listMark}</PuChip>}
            {receipt !== undefined && receipt.status !== 'matched' && (
              <PuChip tone={RECEIPT_STATUS_TONE[receipt.status]}>
                {RECEIPT_STATUS_LABEL[receipt.status]}
              </PuChip>
            )}
            {isUnitMismatch && <PuChip tone="warn">{t.scanned.unitMismatch}</PuChip>}
            {material?.isHeld === true && <PuChip tone="warn">{t.scanned.heldMark}</PuChip>}
            {material !== undefined && material.fourMChange !== null && (
              <PuChip tone="warn">{t.scanned.fourMChangeMark}</PuChip>
            )}
            {isPending ? (
              <span className="mi-state info">
                <i className="dot" aria-hidden="true" />
                {t.scanned.pendingMark}
              </span>
            ) : progress.kind === 'over' ? (
              <PuChip tone="warn">{t.scanned.overMark(withUnit(progress.over, uom))}</PuChip>
            ) : progress.kind === 'done' || (receipt === undefined && isDone) ? (
              <span className="mi-state ok">
                <PuIcon name="ok" />
                {t.scanned.completeMark}
              </span>
            ) : null}
          </span>
        </span>
        <span className="pu-item-sub mi-pair">
          <span className="mi-field">
            <span>{t.pairs.lotLabel}</span>
            <b className="mi-lot-no">{row.lotNo}</b>
          </span>
          {receivedAt !== null && (
            <span className="mi-field">
              <span>{t.pairs.receivedAtLabel}</span>
              <b>{receivedAt}</b>
            </span>
          )}
          <span className="mi-field mi-field-qty">
            <span>{t.pairs.progressLabel}</span>
            <QtyProgress
              received={receipt?.receivedQty ?? null}
              recorded={done?.qty ?? 0}
              uom={uom}
            />
          </span>
          {isDone && canCancel && (
            <PuButton
              size="sm"
              className="mi-cancel"
              aria-label={t.cancelInput.openLabel(row.lotNo)}
              onClick={() => {
                onCancelInput?.(row.lotId);
              }}
            >
              {t.cancelInput.open}
            </PuButton>
          )}
          {wipBasis !== null && <b className="mi-wip-basis">{wipBasis}</b>}
        </span>
        {records.length > 0 && (
          <span className="mi-recs">
            <span>{t.scanned.recordsTitle}</span>
            {records.slice(0, RECORDS_SHOWN).map((record) => {
              const unit = describeUom(record.uomId);

              return (
                <span key={record.key} className="mi-rec">
                  <span className="q">
                    {unit === '' ? String(record.qty) : `${String(record.qty)} ${unit}`}
                  </span>
                  <span className="t">{timeOf(record.occurredAt)}</span>
                  <PuChip tone={record.state === 'pending' ? 'info' : 'ok'}>
                    {record.state === 'pending' ? t.scanned.pendingState : t.scanned.sentState}
                  </PuChip>
                </span>
              );
            })}
            {more > 0 && <span>{t.scanned.recordsMore(more)}</span>}
          </span>
        )}
      </>
    );

    return (
      <li key={row.key} data-lot-id={row.lotId} className={puCx('mi-row', grouped && 'is-grouped')}>
        {isDone ? (
          <div className="pu-item mi-item is-done">{body}</div>
        ) : (
          <button
            type="button"
            className={puCx('pu-item mi-item', isSelected && 'is-selected')}
            aria-pressed={isSelected}
            onClick={() => {
              onSelect(row.lotId);
            }}
          >
            {body}
          </button>
        )}
      </li>
    );
  };

  const hasRows = rows.length > 0;

  return (
    <>
      <div className="mi-list-area">
        {isLoading && !hasRows ? (
          <PuEmpty icon="clock" title={t.loading.receipt} />
        ) : !hasRows && (isError || hideEmpty) ? null : !hasRows ? (
          hasWorkOrder ? (
            <PuEmpty icon="box" title={t.empty.receiptTitle} hint={t.empty.receiptHint} />
          ) : (
            <PuEmpty icon="list" title={t.empty.notQueriedTitle} hint={t.empty.notQueriedHint} />
          )
        ) : null}
        <ul
          ref={fitRef}
          className="pu-list pu-fit mi-rows"
          aria-label={t.scanned.materialsLabel}
          style={hasRows ? undefined : { display: 'none' }}
        >
          {paged.items.map((group) => {
            const first = group.rows[0] as MaterialRow;
            if (group.rows.length === 1) return lotItem(first);
            const isOpen = group === openGroup;
            const summary = groupSummaryOf(group.rows);
            const isSelected = group.rows.some((row) => row.lotId === selectedLotId);
            return (
              <li
                key={`item-${String(group.itemId)}`}
                className={puCx('mi-row mi-group', isOpen && 'is-open')}
              >
                <button
                  type="button"
                  className={puCx(
                    'mi-group-toggle',
                    isOpen && 'is-open',
                    isSelected && 'is-selected',
                  )}
                  aria-expanded={isOpen}
                  aria-label={g.toggle(summary.item, group.rows.length)}
                  onClick={() => {
                    toggleItem(group.itemId, groups.indexOf(group));
                  }}
                >
                  <span className="mi-group-mark" aria-hidden="true">
                    {isOpen ? '▾' : '▸'}
                  </span>
                  <span className="mi-lot-item">{summary.item}</span>
                  <span className="mi-group-count">{g.lotCount(group.rows.length)}</span>
                  <span className="mi-group-side">
                    {summary.warnings.map((warning) => (
                      <PuChip key={warning} tone="warn">
                        {warning}
                      </PuChip>
                    ))}
                    {summary.progress === null ? (
                      <b className="mi-prog-text">{g.mixedUnit}</b>
                    ) : (
                      <QtyProgress {...summary.progress} />
                    )}
                  </span>
                </button>
                {isOpen && (
                  <ul
                    ref={dragLots}
                    className="mi-group-lots"
                    aria-label={g.toggle(summary.item, group.rows.length)}
                  >
                    {group.rows.map((row) => lotItem(row, true))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      <ListOrderFoot
        className="mi-foot"
        order={order}
        onOrder={(next) => {
          onOrderChange(next);
          paged.setPage(1);
        }}
        showOrder={hasRows}
      >
        {summary !== null && (
          <span className="mi-summary">
            <span>{t.scanned.summaryWaiting(summary.waiting)}</span>
            <span className="sep" aria-hidden="true">
              ·
            </span>
            <span className="done">{t.scanned.summaryDone(summary.done)}</span>
          </span>
        )}
        <PuPager
          total={groups.length}
          page={paged.page}
          pages={paged.pages}
          onPage={paged.setPage}
          label={t.scanned.materialsLabel}
        />
      </ListOrderFoot>
    </>
  );
};
