import { messages } from '@omf-mes/i18n';

import { plantToday } from '../../patterns/plant-time';
import { PuChip, PuEmpty, PuNote, PuScrollList, PuSection, puCx } from '../../patterns/pop-uniform';
import { issueRequestRowsOf, type IssueRequestRow, type IssueRequestState } from './issue-requests';
import { useIssueRequests } from './queries';

const t = messages.popChrome.home;

const STATE_TONES = {
  NO_STOCK: 'bad',
  PICKING: 'info',
  WAITING: 'idle',
} as const satisfies Record<IssueRequestState, string>;

const firstAndMore = (values: readonly string[]): string => {
  const [first = '', ...rest] = values;
  return rest.length === 0 ? first : t.issueMore(first, rest.length);
};

const DueCell = ({ row }: { row: IssueRequestRow }) => {
  const urgent = row.isUrgent ? <span className="hir-urgent">{messages.common.urgent}</span> : null;

  if (row.dueDay === null || row.daysLeft === null)
    return (
      <td className="hir-none">
        {t.issueNoDue}
        {urgent}
      </td>
    );

  return (
    <td
      className={puCx('hir-due', row.daysLeft < 0 && 'is-late', row.daysLeft === 0 && 'is-today')}
    >
      <b>{row.dueDay.slice(5)}</b>
      {urgent}
    </td>
  );
};

const DestinationCell = ({ row }: { row: IssueRequestRow }) => {
  if (row.lineCodes.length === 0)
    return (
      <td className="hir-two">
        <b>{row.warehouseCode ?? '–'}</b>
      </td>
    );

  return (
    <td className="hir-two">
      <b>{firstAndMore(row.lineCodes)}</b>
      {row.warehouseCode !== null && <span>{t.issueArrivesAt(row.warehouseCode)}</span>}
    </td>
  );
};

const MaterialCell = ({ row }: { row: IssueRequestRow }) => {
  const name = row.itemName ?? row.itemCode ?? '–';

  return (
    <td className="hir-two">
      <b>{row.otherItemCount === 0 ? name : t.issueMore(name, row.otherItemCount)}</b>
      <span className="hir-refs">
        {row.itemName !== null && row.itemCode !== null && <span>{row.itemCode}</span>}
        {row.workOrderNos.length > 0 && <span>{firstAndMore(row.workOrderNos)}</span>}
      </span>
    </td>
  );
};

const stateText = (row: IssueRequestRow): string =>
  row.state === 'PICKING' && row.pickedItemCount !== null
    ? t.issuePicking(row.pickedItemCount, row.itemCount)
    : t.issueStates[row.state];

export const IssueRequestCard = ({
  titleId,
  warehouseId,
}: {
  titleId: string;
  warehouseId: number;
}) => {
  const requests = useIssueRequests(warehouseId);
  const rows = issueRequestRowsOf(requests.data ?? [], plantToday());

  return (
    <PuSection
      labelId={titleId}
      title={t.issueTitle}
      className="home-issues"
      meta={
        rows.length > 0 && !requests.isError ? (
          <b className="home-total">{t.issueCount(rows.length)}</b>
        ) : undefined
      }
    >
      {requests.isError ? (
        <PuNote tone="bad">{t.issueFailed}</PuNote>
      ) : requests.isPending ? null : rows.length === 0 ? (
        <PuEmpty icon="ok" title={t.issueNone} />
      ) : (
        <PuScrollList className="table" label={t.issueTitle} total={rows.length}>
          <table className="pu-table lg" aria-label={t.issueTitle}>
            <colgroup>
              <col className="hir-col-due" />
              <col className="hir-col-to" />
              <col />
              <col className="hir-col-state" />
            </colgroup>
            <thead>
              <tr>
                <th>{t.issueDue}</th>
                <th>{t.issueTo}</th>
                <th>{t.issueMaterial}</th>
                <th>{t.issueState}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.pickingOrderId} data-scroll-row={row.pickingOrderId}>
                  <DueCell row={row} />
                  <DestinationCell row={row} />
                  <MaterialCell row={row} />
                  <td className="mid">
                    <PuChip tone={STATE_TONES[row.state]}>{stateText(row)}</PuChip>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </PuScrollList>
      )}
    </PuSection>
  );
};
