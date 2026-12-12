import { AlertBanner } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { describeErp } from './issue-detail-pane';

const t = messages.disposalIssue;

export interface PostedIssueSummary {
  goodsIssueNo: string;
  statusCode: string;
  erpMessageQueued: boolean | null;
}

export interface PostResultPaneProps {
  issue: PostedIssueSummary;
}

export const PostResultPane = ({ issue }: PostResultPaneProps) => (
  <section className="pane" aria-label={t.result.postLabel}>
    <AlertBanner variant="success" title={t.result.postedTitle(issue.goodsIssueNo)}>
      {t.result.postedDescription}
    </AlertBanner>

    <dl className="filter-bar">
      <div className="field-cell">
        <dt className="field-label">{t.result.statusCode}</dt>
        <dd>{issue.statusCode}</dd>
      </div>
      <div className="field-cell">
        <dt className="field-label">{t.issueSummary.erp}</dt>
        <dd>{describeErp(issue.erpMessageQueued)}</dd>
      </div>
    </dl>

    <p className="field-note">{t.result.postedNoLines}</p>
  </section>
);
