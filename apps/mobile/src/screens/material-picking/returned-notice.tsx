import { AlertBanner } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { Link } from 'react-router';

import type { useOutbox } from '../../patterns/outbox';
import { isUnpickOf } from './bags';
import { issueErrorsOf, reasonsOf } from './issue-errors';
import { isCartIssueOf, isOfOrder, type GoodsIssueLineUpsert, type PickingLine } from './picking';

const t = messages.materialPicking;

interface ReturnedNoticeProps {
  rejected: ReturnType<typeof useOutbox>['rejected'];
  pickingOrderId: number;
  lines: PickingLine[];
}

export const ReturnedNotice = ({ rejected, pickingOrderId, lines }: ReturnedNoticeProps) => {
  const returned = rejected.filter(
    (record) => isOfOrder(record.entry, pickingOrderId) || isUnpickOf(record.entry, pickingOrderId),
  );
  if (returned.length === 0) return null;

  return (
    <AlertBanner variant="error" title={t.returned.title(String(returned.length))}>
      {t.returned.description}
      <ul>
        {returned
          .flatMap((record) => {
            if (isCartIssueOf(record.entry, pickingOrderId)) return reasonsOf(record.error);
            const body = record.entry.body as { lines?: GoodsIssueLineUpsert[] };
            return Array.isArray(body?.lines) ? issueErrorsOf(record.error, body.lines, lines) : [];
          })
          .map((text, index) => (
            <li key={index}>{text}</li>
          ))}
      </ul>
      <p className="picking-out__notice-action">
        <Link to="/rejections" className="screen-notice__action">
          {t.rejected.action}
        </Link>
      </p>
    </AlertBanner>
  );
};
