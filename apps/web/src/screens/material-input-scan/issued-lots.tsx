import { messages } from '@omf-mes/i18n';
import type { JSX } from 'react';

import { formatPlantDateTime } from '../../patterns/plant-time';
import { PuChip, PuEmpty, PuNote } from '../../patterns/pop-uniform';
import type { IssuedLotRow } from './queries';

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

export interface IssuedLotsBlockProps {
  rows: readonly IssuedLotRow[] | undefined;
  isError: boolean;
  describeItem: (itemId: number) => string;
  describeUom?: (row: IssuedLotRow) => string;
}

export const IssuedLotsBlock = ({
  rows,
  isError,
  describeItem,
  describeUom,
}: IssuedLotsBlockProps): JSX.Element | null => {
  if (rows === undefined) return isError ? <PuNote tone="warn">{t.loadFailed}</PuNote> : null;
  if (rows.length === 0) return null;
  const pending = pendingIssuedLots(rows);
  return (
    <section className="mi-issued" aria-label={t.title}>
      <div className="mi-issued-head">
        <b>{t.title}</b>
        <span className="n">{t.count(pending.length)}</span>
      </div>
      {pending.length === 0 ? (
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
          </ul>
          <p className="mi-issued-note">{t.note}</p>
        </>
      )}
    </section>
  );
};
