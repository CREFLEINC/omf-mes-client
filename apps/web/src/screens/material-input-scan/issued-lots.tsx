import { messages } from '@omf-mes/i18n';
import { useState, type JSX } from 'react';

import { formatPlantDateTime } from '../../patterns/plant-time';
import { PuChip, PuEmpty, PuNote } from '../../patterns/pop-uniform';
import { useDragScroll } from '../../patterns/use-drag-scroll';
import { groupByItem, sumByUnit } from './item-groups';
import type { IssuedLotRow, PendingIssueRow } from './queries';

const t = messages.materialInputScan.issuedLots;
const g = messages.materialInputScan.groups;
const qtyFormat = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 });

export const pendingIssuedLots = (rows: readonly IssuedLotRow[]): IssuedLotRow[] =>
  rows
    .filter((row) => row.inputState !== 'SCANNED' && row.remainingQty > 0)
    .sort((left, right) => {
      const l =
        left.lastIssuedAt === undefined ? Number.POSITIVE_INFINITY : Date.parse(left.lastIssuedAt);
      const r =
        right.lastIssuedAt === undefined
          ? Number.POSITIVE_INFINITY
          : Date.parse(right.lastIssuedAt);
      return r - l;
    });

export const isAdminHandled = (row: IssuedLotRow): boolean =>
  row.inputState === 'CONFIRMED' || row.inputState === 'FILLED';

const withUom = (qty: number, uom: string): string => {
  const text = qtyFormat.format(qty);
  return uom === '' ? text : `${text} ${uom}`;
};

const IssuedLotCells = ({
  row,
  uomOf,
}: {
  row: IssuedLotRow;
  uomOf: (row: IssuedLotRow) => string;
}): JSX.Element => {
  const at = formatPlantDateTime(row.lastIssuedAt)?.slice(5) ?? null;
  return (
    <>
      <b className="mi-lot-no">{row.lotNo}</b>
      <span className="mi-lot-at">{at === null ? '' : t.issuedAt(at)}</span>
      <span className="mi-issued-side">
        {isAdminHandled(row) && <PuChip tone="info">{t.adminConfirmed}</PuChip>}
        <span className="mi-issued-qty">{t.remaining(withUom(row.remainingQty, uomOf(row)))}</span>
      </span>
    </>
  );
};

const WAITING_TONE = { WAITING: 'warn', REGISTERED: 'info' } as const;

export interface IssuedLotsBlockProps {
  rows: readonly IssuedLotRow[] | undefined;
  pendingIssues?: readonly PendingIssueRow[];
  isError: boolean;
  describeItem: (itemId: number) => string;
  describeUom?: (row: IssuedLotRow) => string;
}

export const IssuedLotsBlock = ({
  rows,
  pendingIssues = [],
  isError,
  describeItem,
  describeUom,
}: IssuedLotsBlockProps): JSX.Element | null => {
  const [openItems, setOpenItems] = useState<ReadonlySet<number>>(new Set());
  const dragList = useDragScroll<HTMLUListElement>();
  const toggle = (itemId: number): void => {
    setOpenItems((current) => {
      const next = new Set(current);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  };
  const uomOf = (row: IssuedLotRow): string => row.uomCode ?? describeUom?.(row) ?? '';
  if (rows === undefined) return isError ? <PuNote tone="warn">{t.loadFailed}</PuNote> : null;
  if (rows.length === 0 && pendingIssues.length === 0) return null;
  const pending = pendingIssuedLots(rows);
  const isDone = pending.length === 0 && pendingIssues.length === 0;
  return (
    <section className="mi-issued" aria-label={t.title}>
      <div className="mi-issued-head">
        <b>{t.title}</b>
        <span className="n">
          {t.count(pending.length)}
          {pendingIssues.length > 0 && ` · ${t.waitingCount(pendingIssues.length)}`}
        </span>
      </div>
      {isDone ? (
        <PuEmpty icon="check" title={t.emptyTitle} />
      ) : (
        <>
          <ul ref={dragList} className="mi-issued-list">
            {groupByItem(pending).map((group) => {
              const first = group.rows[0] as IssuedLotRow;
              const item = t.item(
                first.itemCode ?? describeItem(first.itemId),
                first.itemName ?? '',
              );
              if (group.rows.length === 1) {
                return (
                  <li key={first.lotId} className="mi-issued-row mi-lot-line">
                    <span className="mi-lot-item">{item}</span>
                    <IssuedLotCells row={first} uomOf={uomOf} />
                  </li>
                );
              }
              const isOpen = openItems.has(group.itemId);
              const total = sumByUnit(
                group.rows.map((lot) => ({ qty: lot.remainingQty, uom: uomOf(lot) })),
              );
              return (
                <li key={`item-${String(group.itemId)}`} className="mi-group">
                  <button
                    type="button"
                    className={isOpen ? 'mi-group-toggle is-open' : 'mi-group-toggle'}
                    aria-expanded={isOpen}
                    aria-label={g.toggle(item, group.rows.length)}
                    onClick={() => {
                      toggle(group.itemId);
                    }}
                  >
                    <span className="mi-group-mark" aria-hidden="true">
                      {isOpen ? '▾' : '▸'}
                    </span>
                    <span className="mi-lot-item">{item}</span>
                    <span className="mi-group-count">{g.lotCount(group.rows.length)}</span>
                    <span className="mi-issued-side">
                      {group.rows.some(isAdminHandled) && (
                        <PuChip tone="info">{t.adminConfirmed}</PuChip>
                      )}
                      <span className="mi-issued-qty">
                        {total.kind === 'mixed'
                          ? g.mixedUnit
                          : total.kind === 'sum'
                            ? t.remaining(withUom(total.qty, total.uom))
                            : null}
                      </span>
                    </span>
                  </button>
                  {isOpen && (
                    <ul className="mi-group-lots">
                      {group.rows.map((lot) => (
                        <li key={lot.lotId} className="mi-issued-row mi-lot-line">
                          <IssuedLotCells row={lot} uomOf={uomOf} />
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
            {pendingIssues.map((issue, index) => {
              const qty = qtyFormat.format(issue.remainingQty);
              const workDate = issue.issueWorkDate?.slice(5) ?? null;
              return (
                <li
                  key={`${String(issue.materialIssueRequestId)}-${String(index)}`}
                  className="mi-issued-row"
                >
                  <span className="mi-issued-main">
                    <b>{t.item(issue.itemCode, issue.itemName)}</b>
                    <small>
                      {issue.materialIssueRequestNo}
                      {workDate === null ? '' : ` ${t.waitingWorkDate(workDate)}`}
                    </small>
                  </span>
                  <span className="mi-issued-side">
                    <PuChip tone={WAITING_TONE[issue.statusCode]}>
                      {t.waitingStatus[issue.statusCode]}
                    </PuChip>
                    <span className="mi-issued-qty">
                      {t.waitingRemaining(`${qty} ${issue.uomCode}`.trim())}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="mi-issued-note">{pending.length > 0 ? t.note : t.waitingNote}</p>
        </>
      )}
    </section>
  );
};
