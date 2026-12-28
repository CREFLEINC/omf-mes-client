import { messages } from '@omf-mes/i18n';

import { locationMarkerLabel } from '../../patterns/location-label';
import { formatQty } from '../../patterns/package-qty';
import { pcMidColumn, pcQtyColumn, pcTextColumn, type PcColumn } from '../../patterns/pop-pc';
import { puCx } from '../../patterns/pop-uniform';
import {
  lineTextOf,
  type IssueRequestRow,
  type IssueRequestState,
} from '../pop-home/issue-requests';

const t = messages.popChrome.home;
const stock = messages.popStockInquiry;
const states = messages.popIssueRequests.states;
const labels = messages.goodsIssueQr.pc;

const orNone = (value: string | null): string => value ?? stock.none;

const STATE_CLASS: Partial<Record<IssueRequestState, string>> = {
  NO_STOCK: 'psi-bad',
  PICKING: 'psi-new',
};

export const issueRequestColumns = (before: number): PcColumn<IssueRequestRow>[] => [
  pcMidColumn('no', stock.columns.no, 44, (_row, index) => before + index + 1),
  {
    key: 'due',
    header: t.issueDue,
    width: 104,
    render: (row) => (
      <>
        <span
          className={puCx(
            !row.isDone && row.daysLeft !== null && row.daysLeft < 0 && 'psi-bad',
            !row.isDone && row.daysLeft === 0 && 'psi-new',
          )}
        >
          {row.dueDay?.slice(5) ?? t.issueNoDue}
        </span>
        {row.isUrgent && <span className="psi-warn"> {messages.common.urgent}</span>}
      </>
    ),
  },
  pcMidColumn('state', t.issueState, 110, (row) => (
    <span className={row.isDone ? undefined : STATE_CLASS[row.state]}>
      {row.isDone
        ? states.DONE
        : row.state === 'PICKING' && row.pickedItemCount !== null
          ? t.issuePicking(row.pickedItemCount, row.itemCount)
          : t.issueStates[row.state]}
    </span>
  )),
  pcTextColumn('line', labels.line, 140, (row) => lineTextOf(row) || stock.none),
  pcTextColumn('destination', labels.destination, 90, (row) => orNone(row.warehouseCode)),
  pcTextColumn('itemCode', stock.columns.itemCode, 130, (row) => orNone(row.itemCode)),
  pcTextColumn('itemName', stock.columns.itemName, undefined, (row) => orNone(row.itemName)),
  pcQtyColumn('requestedQty', messages.popIssueRequests.requestedQty, 100, (row) =>
    row.requestedQty === null ? (
      stock.none
    ) : (
      <>
        {formatQty(row.requestedQty)}
        {row.uomCode !== null && <span className="psi-note"> {row.uomCode}</span>}
      </>
    ),
  ),
  pcTextColumn('stockPlaces', messages.popIssueRequests.stockPlaces, 170, (row) =>
    row.stockPlaces === null || row.stockPlaces.length === 0
      ? stock.none
      : row.stockPlaces
          .map((place) => locationMarkerLabel({ ...place, aliasName: place.locationAlias }))
          .join(', '),
  ),
  pcQtyColumn('itemCount', messages.popMaterialLotLabel.pc.itemCount, 60, (row) =>
    row.itemCount.toLocaleString('ko-KR'),
  ),
  pcTextColumn(
    'workOrder',
    messages.materialReturn.pc.workOrderNo,
    160,
    (row) => row.workOrderNos.join(', ') || stock.none,
  ),
];
