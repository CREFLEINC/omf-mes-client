import type { MaterialUnit } from '@omf-mes/domain';
import { messages } from '@omf-mes/i18n';
import type { JSX } from 'react';

import { issuedLotUnitOf } from '../../patterns/lot-unit';
import { PopLotNo } from '../../patterns/pop-lot-no';
import { PuChip, PuNote, PuScrollList, type PuChipTone } from '../../patterns/pop-uniform';
import { ItemCell } from './item-cell';
import { RECEIPT_STATUS_LABEL, RECEIPT_STATUS_TONE, type MaterialRow } from './material-rows';
import { qtyDisplay } from './qty-display';
import type { InboundGroupRow, IssuedLotRow, PendingIssueRow } from './queries';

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

export const mergeInboundGroups = (groups: readonly InboundGroupRow[]): InboundGroupRow[] => {
  const merged = new Map<string, InboundGroupRow>();
  groups.forEach((group) => {
    const key = [group.itemId, group.receivedDate, group.expiryDate ?? '', group.uomCode].join('|');
    const same = merged.get(key);
    merged.set(
      key,
      same === undefined
        ? group
        : {
            ...same,
            remainingQty: Number((same.remainingQty + group.remainingQty).toFixed(6)),
            lotCount: same.lotCount + group.lotCount,
          },
    );
  });

  return [...merged.values()];
};

const WAITING_TONE = { WAITING: 'warn', REGISTERED: 'info' } as const;

interface WaitingRow {
  key: string;
  itemCode: string;
  itemName: string;
  lot: string;
  unit?: MaterialUnit | null;
  lotCount: number | null;
  notes: { text: string; tone: PuChipTone }[];
  qtyText: string;
}

export interface IssuedLotsBlockProps {
  rows: readonly IssuedLotRow[] | undefined;
  inboundGroups?: readonly InboundGroupRow[] | null;
  pendingIssues?: readonly PendingIssueRow[];
  receiptRows?: readonly MaterialRow[];
  hasIssued?: boolean;
  isError: boolean;
  inputQtyOf?: (lotId: number) => number;
  itemLabelOf?: (itemId: number) => { code: string; name: string };
  describeItem: (itemId: number) => string;
  describeUom?: (uomId: number) => string;
}

export const IssuedLotsBlock = ({
  rows,
  inboundGroups = null,
  pendingIssues = [],
  receiptRows = [],
  hasIssued = (rows ?? []).length > 0,
  isError,
  inputQtyOf = () => 0,
  describeItem,
  itemLabelOf = (itemId) => ({ code: describeItem(itemId), name: '' }),
  describeUom = () => '',
}: IssuedLotsBlockProps): JSX.Element | null => {
  const issued = rows ?? [];
  const isGrouped = inboundGroups !== null;
  const groups = mergeInboundGroups(inboundGroups ?? []);
  if (
    !isError &&
    !hasIssued &&
    groups.length === 0 &&
    pendingIssues.length === 0 &&
    receiptRows.length === 0
  ) {
    return null;
  }
  const groupedItemIds = new Set(groups.map((group) => group.itemId));
  const isListed = (itemId: number): boolean => !groupedItemIds.has(itemId);

  const lots: WaitingRow[] = [
    ...groups.map((group) => {
      const { code, name } = itemLabelOf(group.itemId);

      return {
        key: `group-${String(group.itemId)}-${group.receivedDate}-${group.expiryDate ?? ''}-${group.uomCode}`,
        itemCode: code,
        itemName: name,
        lot: group.receivedDate,
        lotCount: group.lotCount,
        notes:
          group.expiryDate === undefined
            ? []
            : [{ text: t.expiry(group.expiryDate), tone: 'info' as const }],
        qtyText: qtyDisplay(group.remainingQty, group.uomCode),
      };
    }),
    ...pendingIssuedLots(issued)
      .filter((row) => !isGrouped || (row.inputState === 'NONE' && isListed(row.itemId)))
      .map((row) => ({
        key: `lot-${String(row.lotId)}`,
        itemCode: row.itemCode,
        itemName: row.itemName,
        lot: isGrouped ? '' : row.lotNo,
        unit: issuedLotUnitOf(row),
        lotCount: 1,
        notes: [
          ...(isAdminHandled(row) ? [{ text: t.adminConfirmed, tone: 'info' as const }] : []),
          ...(row.transferredInQty > 0 ? [{ text: t.transferred, tone: 'info' as const }] : []),
        ],
        qtyText: qtyDisplay(row.remainingQty, row.uomCode),
      })),
    ...receiptRows
      .filter((row) => isListed(row.itemId))
      .flatMap(({ key, lotId, lotNo, itemId, receipt }) =>
        receipt === undefined
          ? []
          : [
              {
                key,
                itemCode: receipt.itemCode ?? describeItem(itemId),
                itemName: receipt.itemName ?? '',
                lot: isGrouped ? '' : lotNo,
                lotCount: 1,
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
    ...(isGrouped ? [] : pendingIssues).map((issue, index) => ({
      key: `issue-${String(issue.materialIssueRequestId)}-${String(index)}`,
      itemCode: issue.itemCode,
      itemName: issue.itemName,
      lot: issue.issueWorkDate == null ? '' : t.waitingWorkDate(issue.issueWorkDate.slice(5)),
      lotCount: null,
      notes: [{ text: t.waitingStatus[issue.statusCode], tone: WAITING_TONE[issue.statusCode] }],
      qtyText: qtyDisplay(issue.remainingQty, issue.uomCode),
    })),
  ];

  const title = isGrouped ? t.groupTitle : t.title;
  const heading = (
    <div className="mi-part-head">
      <h2>{title}</h2>
      <span className={pendingIssues.length === 0 ? 'mi-short-only' : undefined}>
        {t.count(lots.length)}
      </span>
      {pendingIssues.length > 0 && <span>{t.waitingCount(pendingIssues.length)}</span>}
    </div>
  );

  return (
    <section className="mi-issued" aria-label={title}>
      {isError && <PuNote tone="warn">{t.loadFailed}</PuNote>}
      {waiting.length === 0 ? (
        <>
          {heading}
          {!isError && <p className="mi-none">{isGrouped ? t.groupEmpty : t.emptyTitle}</p>}
        </>
      ) : (
        <PuScrollList label={title} className="table" heading={heading}>
          <table className="pu-table lg" aria-label={title}>
            {isGrouped ? (
              <colgroup>
                <col style={{ width: '46%' }} />
                <col style={{ width: '20%' }} />
                <col style={{ width: '12%' }} />
                <col style={{ width: '22%' }} />
              </colgroup>
            ) : (
              <colgroup>
                <col style={{ width: '49%' }} />
                <col style={{ width: '31%' }} />
                <col style={{ width: '20%' }} />
              </colgroup>
            )}
            <thead>
              <tr>
                <th scope="col">{g.itemLabel}</th>
                <th scope="col">{isGrouped ? t.receivedDate : g.lotsLabel}</th>
                {isGrouped && <th scope="col">{t.lotCount}</th>}
                <th scope="col">{isGrouped ? t.stockQty : g.remainingLabel}</th>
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
                    {isGrouped ? row.lot : <PopLotNo lotNo={row.lot} unit={row.unit ?? null} />}
                  </td>
                  {isGrouped && <td className="num">{row.lotCount ?? ''}</td>}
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
