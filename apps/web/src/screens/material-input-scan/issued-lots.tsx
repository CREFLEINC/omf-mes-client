import { messages } from '@omf-mes/i18n';
import type { JSX } from 'react';

import { formatPlantDateTime } from '../../patterns/plant-time';
import { PuChip, PuEmpty, PuNote } from '../../patterns/pop-uniform';
import type { IssuedLotRow, PendingIssueRow } from './queries';

const t = messages.materialInputScan.issuedLots;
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
          <ul className="mi-issued-list">
            {pending.map((row) => {
              const uom = row.uomCode ?? describeUom?.(row) ?? '';
              const qty = qtyFormat.format(row.remainingQty);
              const at = formatPlantDateTime(row.lastIssuedAt)?.slice(5) ?? null;
              return (
                <li key={row.lotId} className="mi-issued-row">
                  <span className="mi-issued-main">
                    <b>{row.lotNo}</b>
                    <small>
                      {t.item(row.itemCode ?? describeItem(row.itemId), row.itemName ?? '')}
                      {at === null ? '' : ` ${t.issuedAt(at)}`}
                    </small>
                  </span>
                  <span className="mi-issued-side">
                    {isAdminHandled(row) && <PuChip tone="info">{t.adminConfirmed}</PuChip>}
                    <span className="mi-issued-qty">
                      {t.remaining(uom === '' ? qty : `${qty} ${uom}`)}
                    </span>
                  </span>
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
