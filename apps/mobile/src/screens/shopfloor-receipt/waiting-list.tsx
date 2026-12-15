import { AlertBanner, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import { plantShortDateTime } from '../../patterns/plant-time';
import { rowNumberStyle } from '../../patterns/row-number';
import { useWaitingIssues } from './queries';
import type { GoodsIssue } from './receipt';

const t = messages.shopfloorReceipt.waiting;

const moreItemsOf = (issue: GoodsIssue): number =>
  issue.leadItem ? Math.max(0, (issue.itemCount ?? 0) - 1) : 0;

export const WaitingIssueList = ({
  warehouseId,
  onOpen,
}: {
  warehouseId: number;
  onOpen: (goodsIssueNo: string) => void;
}) => {
  const failureText = useLoadFailure();
  const waiting = useWaitingIssues(warehouseId);
  const list = waiting.data?.items ?? [];

  return (
    <section className="shopfloor-receipt__waiting" aria-label={t.title}>
      <h2 className="shopfloor-receipt__waiting-title">
        {t.title}
        {waiting.data === undefined || waiting.data.total === 0 ? null : (
          <span>{waiting.data.total}</span>
        )}
      </h2>
      {waiting.isPending ? <p role="status">{t.loading}</p> : null}
      {waiting.isError ? (
        <FailureBanner variant="error" title={failureText(waiting.error, t.loadFailed)} />
      ) : null}
      {waiting.isSuccess && list.length === 0 ? (
        <AlertBanner variant="info" title={t.none} />
      ) : null}
      {list.length === 0 ? null : (
        <div className="shopfloor-receipt__box">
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
            <tbody>
              {list.map((issue, index) => {
                const more = moreItemsOf(issue);
                return (
                  <tr
                    key={issue.goodsIssueId}
                    className="shopfloor-receipt__row-open"
                    onClick={() => {
                      onOpen(issue.goodsIssueNo);
                    }}
                  >
                    <td className="shopfloor-receipt__no">{index + 1}</td>
                    <td className="shopfloor-receipt__item">
                      <button
                        type="button"
                        className="shopfloor-receipt__open"
                        aria-label={t.open(issue.goodsIssueNo)}
                      >
                        <span className="shopfloor-receipt__code">
                          {issue.leadItem?.itemCode ?? issue.goodsIssueNo}
                        </span>
                        {more > 0 ? (
                          <span className="shopfloor-receipt__name">{t.moreItems(more)}</span>
                        ) : null}
                      </button>
                    </td>
                    <td className="shopfloor-receipt__num">
                      {issue.lotCount === undefined ? '—' : t.lotCount(issue.lotCount)}
                    </td>
                    <td className="shopfloor-receipt__at">{plantShortDateTime(issue.issuedAt)}</td>
                    <td className="shopfloor-receipt__go">
                      <Icon name="chevron_right" size={20} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
