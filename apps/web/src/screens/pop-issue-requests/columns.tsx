import { messages } from '@omf-mes/i18n';

import { formatQty } from '../../patterns/package-qty';
import {
  PcItemSpec,
  pcMidColumn,
  pcQtyColumn,
  pcTextColumn,
  type PcColumn,
} from '../../patterns/pop-pc';
import { puCx } from '../../patterns/pop-uniform';
import { lineTextOf, type IssueRequestRow } from '../pop-home/issue-requests';
import type { RequestItemRow, RequestItemState } from './model';

const t = messages.popIssueRequests;
const stock = messages.popStockInquiry;
const labels = messages.goodsIssueQr.pc;

const STATE_CLASS: Partial<Record<RequestItemState, string>> = {
  NO_STOCK: 'psi-bad',
  PICKING: 'psi-new',
};

const dueClassOf = ({ isDone, daysLeft }: IssueRequestRow): string | undefined => {
  if (isDone || daysLeft === null) return undefined;

  return puCx(daysLeft < 0 && 'psi-bad', daysLeft === 0 && 'psi-new');
};

const qtyText = (qty: number | null): string => (qty === null ? stock.none : formatQty(qty));

export const requestItemColumns = (
  placeNameOf: (locationId: number, locationCode: string) => string,
): PcColumn<RequestItemRow>[] => [
  pcMidColumn('no', stock.columns.no, 44, (_row, index) => index + 1),
  pcMidColumn('due', messages.popChrome.home.issueDue, 84, ({ request }) => (
    <span className={dueClassOf(request)}>
      {request.dueDay?.slice(5) ?? messages.popChrome.home.issueNoDue}
    </span>
  )),
  pcMidColumn('state', t.state, 84, (row) => (
    <span className={STATE_CLASS[row.state]}>{t.items.states[row.state]}</span>
  )),
  pcTextColumn('line', labels.line, 110, (row) => lineTextOf(row.request) || stock.none),
  pcTextColumn(
    'destination',
    labels.destination,
    76,
    (row) => row.request.warehouseCode ?? stock.none,
  ),
  pcTextColumn('itemCode', stock.columns.itemCode, 120, (row) => row.itemCode || stock.none),
  pcTextColumn('itemName', stock.columns.itemName, undefined, (row) => row.itemName || stock.none),
  {
    key: 'itemSpec',
    header: messages.common.itemSpec,
    width: 130,
    render: (row) => <PcItemSpec spec={row.itemSpec} />,
  },
  pcQtyColumn('requested', t.items.requested, 68, (row) => qtyText(row.requestedQty)),
  pcQtyColumn('picked', t.items.picked, 68, (row) => qtyText(row.pickedQty)),
  pcQtyColumn('remaining', t.items.remaining, 68, (row) => <b>{qtyText(row.remainingQty)}</b>),
  pcMidColumn('uom', stock.columns.uom, 48, (row) => row.uomCode ?? stock.none),
  pcTextColumn(
    'places',
    t.items.places,
    240,
    (row) =>
      row.places
        .map((place) =>
          t.items.place(placeNameOf(place.locationId, place.locationCode), formatQty(place.qty)),
        )
        .join(', ') || stock.none,
  ),
  pcTextColumn(
    'workOrder',
    messages.materialReturn.pc.workOrderNo,
    146,
    (row) => row.request.workOrderNos.join(', ') || stock.none,
  ),
  pcTextColumn('requestNo', t.requestNo, 152, (row) => row.request.requestNo ?? stock.none),
];
