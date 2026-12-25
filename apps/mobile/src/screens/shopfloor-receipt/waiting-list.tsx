import { AlertBanner, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import { plantShortDateTime, plantToday } from '../../patterns/plant-time';
import { rowNumberStyle } from '../../patterns/row-number';
import { planHeadOf } from '../production-issue/model';
import { useWaitingIssues } from './queries';
import { groupWaitingByDay, type GoodsIssue } from './receipt';
import '../../patterns/list-box.css';

const t = messages.shopfloorReceipt.waiting;

const moreItemsOf = (issue: GoodsIssue): number =>
  issue.leadItem ? Math.max(0, (issue.itemCount ?? 0) - 1) : 0;

const LATE_FROM_DAYS = 2;

export const WaitingIssueList = ({
  warehouseId,
  onOpen,
}: {
  warehouseId: number | 'plant';
  onOpen: (goodsIssueNo: string) => void;
}) => {
  const failureText = useLoadFailure();
  const waiting = useWaitingIssues(warehouseId);
  const list = waiting.data?.issues ?? [];
  const partialIds = waiting.data?.partialIds;
  const groups = groupWaitingByDay(list, plantToday());
  const firstNoOf = new Map<string | null, number>();
  groups.reduce((before, group) => {
    firstNoOf.set(group.day, before);
    return before + group.issues.length;
  }, 1);

  return (
    <section className="shopfloor-receipt__waiting" aria-label={t.title}>
      <h2 className="shopfloor-receipt__waiting-title">
        {t.title}
        {list.length === 0 ? null : <span>{list.length}</span>}
      </h2>
      {waiting.isPending ? <p role="status">{t.loading}</p> : null}
      {waiting.isError ? (
        <FailureBanner variant="error" title={failureText(waiting.error, t.loadFailed)} />
      ) : null}
      {waiting.isSuccess && list.length === 0 ? (
        <AlertBanner variant="info" title={t.none} />
      ) : null}
      {list.length === 0 ? null : (
        <div className="list-box">
          <table className="shopfloor-receipt__table" style={rowNumberStyle(list.length)}>
            <colgroup>
              <col className="shopfloor-receipt__col-no" />
              <col />
              <col className="shopfloor-receipt__col-lots" />
              <col className="shopfloor-receipt__col-at" />
              <col className="shopfloor-receipt__col-go" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col" className="shopfloor-receipt__no">
                  {t.columns.no}
                </th>
                <th scope="col">{t.columns.item}</th>
                <th scope="col" className="shopfloor-receipt__num">
                  {t.columns.lots}
                </th>
                <th scope="col">{t.columns.issuedAt}</th>
                <th scope="col" aria-hidden="true" />
              </tr>
            </thead>
            {groups.map((group) => {
              const firstNo = firstNoOf.get(group.day) ?? 1;
              return (
                <tbody key={group.day ?? ''}>
                  <tr className="shopfloor-receipt__group">
                    <th scope="rowgroup" colSpan={5}>
                      <span className="shopfloor-receipt__group-head">
                        <span>
                          {group.day === null
                            ? ''
                            : planHeadOf({ day: group.day, shift: null }).title}
                        </span>
                        <span className="shopfloor-receipt__group-meta">
                          {group.daysAgo < LATE_FROM_DAYS ? null : (
                            <span className="shopfloor-receipt__group-late">
                              {t.daysAgo(group.daysAgo)}
                            </span>
                          )}
                          <span>{t.groupCount(group.issues.length)}</span>
                        </span>
                      </span>
                    </th>
                  </tr>
                  {group.issues.map((issue, index) => {
                    const more = moreItemsOf(issue);
                    const partial = partialIds?.has(issue.goodsIssueId) === true;
                    return (
                      <tr
                        key={issue.goodsIssueId}
                        className="shopfloor-receipt__row-open"
                        onClick={() => {
                          onOpen(issue.goodsIssueNo);
                        }}
                      >
                        <td className="shopfloor-receipt__no">{firstNo + index}</td>
                        <td className="shopfloor-receipt__item">
                          <button
                            type="button"
                            className="shopfloor-receipt__open"
                            aria-label={t.open(issue.goodsIssueNo)}
                          >
                            <span className="shopfloor-receipt__code">
                              {issue.leadItem?.itemCode ?? issue.goodsIssueNo}
                            </span>
                            {more > 0 || partial ? (
                              <span className="shopfloor-receipt__name">
                                {partial ? (
                                  <span className="shopfloor-receipt__partial">{t.partial}</span>
                                ) : null}
                                {more > 0 ? t.moreItems(more) : null}
                              </span>
                            ) : null}
                          </button>
                        </td>
                        <td className="shopfloor-receipt__num">
                          {issue.lotCount === undefined ? '—' : t.lotCount(issue.lotCount)}
                        </td>
                        <td className="shopfloor-receipt__at">
                          {plantShortDateTime(issue.issuedAt)}
                        </td>
                        <td className="shopfloor-receipt__go">
                          <Icon name="chevron_right" size={20} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              );
            })}
          </table>
        </div>
      )}
    </section>
  );
};
