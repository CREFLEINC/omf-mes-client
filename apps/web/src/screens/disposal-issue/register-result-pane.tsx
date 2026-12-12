import { AlertBanner, Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

const t = messages.disposalIssue;

export interface ResultLineSummary {
  ordinal: number;
  item: string;
  lot: string;
  qty: string;
}

export interface CreatedIssueSummary {
  goodsIssueNo: string;
  statusCode: string;
  lines: readonly ResultLineSummary[];
}

export type SubmitOutcome =
  | { kind: 'submitting'; issue: CreatedIssueSummary }
  | { kind: 'submitted'; issue: CreatedIssueSummary }
  | { kind: 'partial'; issue: CreatedIssueSummary };

export interface RegisterResultPaneProps {
  outcome: SubmitOutcome;
  isLocked?: boolean;
  onOpenIssue: () => void;
}

export const RegisterResultPane = ({
  outcome,
  isLocked = false,
  onOpenIssue,
}: RegisterResultPaneProps) => {
  const { issue } = outcome;
  const lockedReasonId = `${issue.goodsIssueNo}-open-locked`;

  return (
    <section className="pane" aria-label={t.result.label}>
      {outcome.kind === 'partial' ? (
        <AlertBanner variant="warning" title={t.result.partialTitle(issue.goodsIssueNo)}>
          {t.result.partialDescription}
        </AlertBanner>
      ) : (
        <AlertBanner
          variant="success"
          title={
            outcome.kind === 'submitted'
              ? t.result.submittedTitle(issue.goodsIssueNo)
              : t.result.createdTitle(issue.goodsIssueNo)
          }
        >
          {outcome.kind === 'submitted' ? t.result.submittedDescription : t.result.submitting}
        </AlertBanner>
      )}

      {outcome.kind === 'submitted' && (
        <p className="field-note">{t.result.submittedNoRequestNo}</p>
      )}

      {outcome.kind === 'partial' && <p className="field-note">{t.result.notSubmittedYet}</p>}

      <dl className="filter-bar">
        <div className="field-cell">
          <dt className="field-label">{t.issueSummary.goodsIssueNo}</dt>
          <dd>{issue.goodsIssueNo}</dd>
        </div>
        <div className="field-cell">
          <dt className="field-label">{t.result.createdStatusCode}</dt>
          <dd>{issue.statusCode}</dd>
        </div>
      </dl>

      <p>{t.result.lineCount(issue.lines.length)}</p>
      <ul>
        {issue.lines.map((line) => (
          <li key={line.ordinal}>{t.result.linePair(line.item, line.lot, line.qty)}</li>
        ))}
      </ul>

      <div className="form-actions">
        <div className="field-cell">
          <Button
            variant="outlined"
            disabled={isLocked}
            aria-describedby={isLocked ? lockedReasonId : undefined}
            onClick={onOpenIssue}
          >
            {t.actions.openIssue}
          </Button>
          {isLocked && (
            <span id={lockedReasonId} className="visually-hidden">
              {t.actionReasons.openIssueLocked}
            </span>
          )}
        </div>
      </div>
    </section>
  );
};
