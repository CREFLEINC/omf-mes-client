import { messages } from '@omf-mes/i18n';
import type { JSX } from 'react';

import { PopLotNo } from '../../patterns/pop-lot-no';
import { PuChip, PuNote, PuScrollList, type PuChipTone } from '../../patterns/pop-uniform';
import { ItemCell } from './item-cell';
import { RECEIPT_STATUS_LABEL, RECEIPT_STATUS_TONE, type MaterialRow } from './material-rows';
import { qtyDisplay } from './qty-display';
import type { IssuedLotRow, PendingIssueRow } from './queries';

const t = messages.materialInputScan.issuedLots;
const g = messages.materialInputScan.groups;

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

interface WaitingRow {
  key: string;
  itemCode: string;
  itemName: string;
  lot: string;
  notes: { text: string; tone: PuChipTone }[];
  qtyText: string;
}

export interface IssuedLotsBlockProps {
  rows: readonly IssuedLotRow[] | undefined;
  pendingIssues?: readonly PendingIssueRow[];
  receiptRows?: readonly MaterialRow[];
  hasIssued?: boolean;
  isError: boolean;
  inputQtyOf?: (lotId: number) => number;
  describeItem: (itemId: number) => string;
  describeUom?: (uomId: number) => string;
}

export const IssuedLotsBlock = ({
  rows,
  pendingIssues = [],
  receiptRows = [],
  hasIssued = (rows ?? []).length > 0,
  isError,
  inputQtyOf = () => 0,
  describeItem,
  describeUom = () => '',
}: IssuedLotsBlockProps): JSX.Element | null => {
  const issued = rows ?? [];
  if (!isError && !hasIssued && pendingIssues.length === 0 && receiptRows.length === 0) {
    return null;
  }

  const lots: WaitingRow[] = [
    ...pendingIssuedLots(issued).map((row) => ({
      key: `lot-${String(row.lotId)}`,
      itemCode: row.itemCode,
      itemName: row.itemName,
      lot: row.lotNo,
      notes: [
        ...(isAdminHandled(row) ? [{ text: t.adminConfirmed, tone: 'info' as const }] : []),
        ...(row.transferredInQty > 0 ? [{ text: t.transferred, tone: 'info' as const }] : []),
      ],
      qtyText: qtyDisplay(row.remainingQty, row.uomCode),
    })),
    ...receiptRows.flatMap(({ key, lotId, lotNo, itemId, receipt }) =>
      receipt === undefined
        ? []
        : [
            {
              key,
              itemCode: receipt.itemCode ?? describeItem(itemId),
              itemName: receipt.itemName ?? '',
              lot: lotNo,
              notes:
                receipt.status === 'matched'
                  ? []
                  : [
                      {
                        text: RECEIPT_STATUS_LABEL[receipt.status],
                        tone: RECEIPT_STATUS_TONE[receipt.status],
                      },
                    ],
              qtyText: qtyDisplay(
                Number((receipt.receivedQty - inputQtyOf(lotId)).toFixed(6)),
                describeUom(receipt.uomId),
              ),
            },
          ],
    ),
  ];
  const waiting: WaitingRow[] = [
    ...lots,
    ...pendingIssues.map((issue, index) => ({
      key: `issue-${String(issue.materialIssueRequestId)}-${String(index)}`,
      itemCode: issue.itemCode,
      itemName: issue.itemName,
      lot: issue.issueWorkDate == null ? '' : t.waitingWorkDate(issue.issueWorkDate.slice(5)),
      notes: [{ text: t.waitingStatus[issue.statusCode], tone: WAITING_TONE[issue.statusCode] }],
      qtyText: qtyDisplay(issue.remainingQty, issue.uomCode),
    })),
  ];

  const heading = (
    <div className="mi-part-head">
      <h2>{t.title}</h2>
      <span className={pendingIssues.length === 0 ? 'mi-short-only' : undefined}>
        {t.count(lots.length)}
      </span>
      {pendingIssues.length > 0 && <span>{t.waitingCount(pendingIssues.length)}</span>}
    </div>
  );

  return (
    <section className="mi-issued" aria-label={t.title}>
      {isError && <PuNote tone="warn">{t.loadFailed}</PuNote>}
      {waiting.length === 0 ? (
        <>
          {heading}
          {!isError && <p className="mi-none">{t.emptyTitle}</p>}
        </>
      ) : (
        <PuScrollList label={t.title} className="table" heading={heading}>
          <table className="pu-table lg" aria-label={t.title}>
            <colgroup>
              <col style={{ width: '49%' }} />
              <col style={{ width: '31%' }} />
              <col style={{ width: '20%' }} />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">{g.itemLabel}</th>
                <th scope="col">{g.lotsLabel}</th>
                <th scope="col">{g.remainingLabel}</th>
              </tr>
            </thead>
            <tbody>
              {waiting.map((row) => (
                <tr key={row.key} data-scroll-row={row.key}>
                  <td>
                    <ItemCell code={row.itemCode} name={row.itemName}>
                      {row.notes.length === 0
                        ? undefined
                        : row.notes.map((note) => (
                            <PuChip key={note.text} tone={note.tone}>
                              {note.text}
                            </PuChip>
                          ))}
                    </ItemCell>
                  </td>
                  <td className="mi-lot">
                    <PopLotNo lotNo={row.lot} />
                  </td>
                  <td className="num">{row.qtyText}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </PuScrollList>
      )}
    </section>
  );
};
