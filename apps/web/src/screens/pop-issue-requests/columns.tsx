import { messages } from '@omf-mes/i18n';

import { pcMidColumn, pcQtyColumn, pcTextColumn, type PcColumn } from '../../patterns/pop-pc';
import { puCx } from '../../patterns/pop-uniform';
import {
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

const dueClassOf = ({ isDone, daysLeft }: IssueRequestRow): string | undefined => {
  if (isDone || daysLeft === null) return undefined;

  return puCx(daysLeft < 0 && 'psi-bad', daysLeft === 0 && 'psi-new');
};

export const issueRequestColumns = (before: number): PcColumn<IssueRequestRow>[] => [
  pcMidColumn('no', stock.columns.no, 44, (_row, index) => before + index + 1),
  pcMidColumn('due', home.issueDue, 100, (row) => (
    <span className={dueClassOf(row)}>{row.dueDay?.slice(5) ?? home.issueNoDue}</span>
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
