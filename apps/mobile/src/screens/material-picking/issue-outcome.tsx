import { AlertBanner } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { Link } from 'react-router';

import { Button } from '../../patterns/button';
import { useLotUnits } from '../../patterns/lot-unit';

const t = messages.materialPicking;

export interface SplitLabel {
  lotNo: string;
  splitFromLotNo: string;
  itemId: number;
  itemCode: string;
  qty: string;
}

export type IssueOutcome =
  | {
      kind: 'sent' | 'queued';
      issueNo: string | null;
      bags: number;
      bundleLabels: number;
      splits: SplitLabel[];
    }
  | { kind: 'rejected'; sent: string | null; errors: string[] };

export const IssueOutcomeView = ({
  outcome,
  onDone,
}: {
  outcome: IssueOutcome;
  onDone: () => void;
}) => {
  const splits = outcome.kind === 'rejected' ? [] : outcome.splits;
  const unitOf = useLotUnits(
    splits.map((each) => ({ lotNo: each.splitFromLotNo, itemId: each.itemId })),
  );
  const units = new Set(
    splits.map((each) => unitOf({ lotNo: each.splitFromLotNo, itemId: each.itemId })),
  );
  const [onlyUnit = null] = units.size === 1 ? units : [];
  const splitLegend = t.sent.splitLegend(messages.materialUnit.source[onlyUnit ?? 'lot']);

  return (
    <div className="picking-out">
      {outcome.kind === 'sent' ? (
        <AlertBanner
          variant="success"
          title={outcome.bundleLabels > 0 ? t.sent.bundleTitle : t.sent.title}
        >
          {outcome.issueNo === null ? null : t.sent.issueNo(outcome.issueNo)}
          <span className="picking-out__bags-sent">{t.bags.sent(outcome.bags)}</span>
          {outcome.bundleLabels === 0 ? null : (
            <strong className="picking-out__split-queued">
              {t.sent.bundleLabels(outcome.bundleLabels)}
            </strong>
          )}
          {splits.length === 0 ? null : (
            <div className="picking-out__split" role="group" aria-label={splitLegend}>
              <strong>{t.sent.splitHead(splits.length)}</strong>
              <span className="picking-out__line-note">{splitLegend}</span>
              {splits.map((each) => (
                <div key={each.lotNo} className="picking-out__split-line">
                  <p className="picking-out__issued-row">
                    <strong>{each.itemCode}</strong>
                    <strong>{each.qty}</strong>
                  </p>
                  <span data-full-lot={each.splitFromLotNo} className="picking-out__split-from">
                    {each.splitFromLotNo}
                  </span>
                  <span data-full-lot={each.lotNo} className="picking-out__split-to">
                    {each.lotNo}
                  </span>
                </div>
              ))}
            </div>
          )}
        </AlertBanner>
      ) : null}
      {outcome.kind === 'queued' ? (
        <AlertBanner variant="warning" title={t.queued.title}>
          {t.queued.description}
          <span className="picking-out__split-queued">
            {t.queued.bundleLabels(outcome.bundleLabels)}
          </span>
        </AlertBanner>
      ) : null}
      {outcome.kind === 'rejected' && outcome.sent !== null ? (
        <AlertBanner variant="success" title={t.issueScreen.sent(outcome.sent)} />
      ) : null}
      {outcome.kind === 'rejected' ? (
        <AlertBanner variant="error" title={t.rejected.title}>
          {t.rejected.description}
          {outcome.errors.length === 0 ? null : (
            <ul>
              {outcome.errors.map((text, index) => (
                <li key={index}>{text}</li>
              ))}
            </ul>
          )}
          <p className="picking-out__notice-action">
            <Link to="/rejections" className="screen-notice__action">
              {t.rejected.action}
            </Link>
          </p>
        </AlertBanner>
      ) : null}
      <Button variant="filled" size="2xl" className="picking-out__wide" onClick={onDone}>
        {t.issueScreen.toList}
      </Button>
    </div>
  );
};
