import type { PickingReceiptState } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { pcMidColumn, pcQtyColumn, pcTextColumn, type PcColumn } from '../../patterns/pop-pc';
import { puCx } from '../../patterns/pop-uniform';
import { toPlantDateTimeParts } from '../../patterns/plant-time';
import {
  firstAndMore,
  lineTextOf,
  type IssueRequestRow,
  type IssueRequestState,
} from '../pop-home/issue-requests';

const t = messages.popIssueRequests;
const home = messages.popChrome.home;
const stock = messages.popStockInquiry;
const labels = messages.goodsIssueQr.pc;

const STATE_CLASS: Partial<Record<IssueRequestState, string>> = {
  NO_STOCK: 'psi-bad',
  PICKING: 'psi-new',
};

export const RECEIPT_CLASS: Record<PickingReceiptState, string | undefined> = {
  IN_TRANSIT: 'psi-new',
  PARTIAL: 'psi-warn',
  RECEIVED: undefined,
};

const dueClassOf = ({ daysLeft }: IssueRequestRow, isSettled: boolean): string | undefined => {
  if (isSettled || daysLeft === null) return undefined;

  return puCx(daysLeft < 0 && 'psi-bad', daysLeft === 0 && 'psi-new');
};

export const issueRequestColumns = (before: number): PcColumn<IssueRequestRow>[] => [
  pcMidColumn('no', stock.columns.no, 44, (_row, index) => before + index + 1),
  pcMidColumn('due', home.issueDue, 100, (row) => (
    <span className={dueClassOf(row, row.isDone)}>{row.dueDay?.slice(5) ?? home.issueNoDue}</span>
  )),
  pcMidColumn('state', t.state, 110, (row) => (
    <span className={row.isDone ? undefined : STATE_CLASS[row.state]}>
      {t.states[row.isDone ? 'DONE' : row.state]}
    </span>
  )),
  pcTextColumn('line', labels.line, 200, (row) => lineTextOf(row) || stock.none),
  pcTextColumn('destination', labels.destination, 120, (row) => row.warehouseCode ?? stock.none),
  pcQtyColumn('itemCount', messages.popMaterialLotLabel.pc.itemCount, 80, (row) =>
    row.itemCount.toLocaleString('ko-KR'),
  ),
  pcTextColumn(
    'workOrder',
    messages.materialReturn.pc.workOrderNo,
    undefined,
    (row) => row.workOrderNos.join(', ') || stock.none,
  ),
  pcTextColumn('requestNo', t.requestNo, 220, (row) => row.requestNo ?? stock.none),
];

const issuedTimeOf = ({ issuedAt }: IssueRequestRow): string => {
  const parts = toPlantDateTimeParts(issuedAt);

  return parts === null ? stock.none : `${parts.date.slice(5)} ${parts.time}`;
};

const receiptStateCell = ({ receiptState, isDone, state }: IssueRequestRow) => {
  const progress = isDone ? 'DONE' : state;
  if (receiptState === null)
    return <span className={isDone ? undefined : STATE_CLASS[state]}>{t.states[progress]}</span>;

  return (
    <>
      <span className={RECEIPT_CLASS[receiptState]}>{t.states[receiptState]}</span>
      {isDone ? null : `, ${t.states[state]}`}
    </>
  );
};

export const receiptRequestColumns = (
  before: number,
  isIncoming: boolean,
  warehouseCodeOf: (row: IssueRequestRow) => string,
): PcColumn<IssueRequestRow>[] => [
  pcMidColumn('no', stock.columns.no, 44, (_row, index) => before + index + 1),
  {
    ...pcMidColumn('state', t.state, 140, receiptStateCell),
    title: ({ receiptState, isDone, state }) =>
      receiptState === null || isDone ? null : `${t.states[receiptState]}, ${t.states[state]}`,
  },
  pcMidColumn('due', home.issueDue, 84, (row) => (
    <span
      className={dueClassOf(
        row,
        row.receiptState === 'RECEIVED' || (row.isDone && row.receiptState === null),
      )}
    >
      {row.dueDay?.slice(5) ?? home.issueNoDue}
    </span>
  )),
  pcMidColumn('issuedAt', t.receipt.issuedAt, 104, issuedTimeOf),
  pcQtyColumn('late', t.receipt.late, 60, (row) =>
    row.receiptLateDays > 0 ? (
      <span className="psi-bad">{t.receipt.lateDays(row.receiptLateDays)}</span>
    ) : null,
  ),
  pcTextColumn(
    'material',
    t.receipt.material,
    undefined,
    ({ itemName, itemCode, otherItemCount }) => {
      const lead = itemName ?? itemCode;

      if (lead === null) return stock.none;
      return otherItemCount === 0 ? lead : home.issueMore(lead, otherItemCount);
    },
  ),
  pcQtyColumn('itemCount', messages.popMaterialLotLabel.pc.itemCount, 64, (row) =>
    row.itemCount.toLocaleString('ko-KR'),
  ),
  pcTextColumn('line', labels.line, 150, (row) => lineTextOf(row) || stock.none),
  isIncoming
    ? pcTextColumn('source', t.receipt.source, 90, warehouseCodeOf)
    : pcTextColumn('destination', labels.destination, 90, (row) => row.warehouseCode ?? stock.none),
  pcTextColumn(
    'workOrder',
    messages.materialReturn.pc.workOrderNo,
    170,
    (row) => firstAndMore(row.workOrderNos) || stock.none,
  ),
  pcTextColumn('requestNo', t.requestNo, 170, (row) => row.requestNo ?? stock.none),
];
