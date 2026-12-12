import { AlertBanner, Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useNavigate } from 'react-router';

const MATERIAL_ISSUE_REQUEST_PATH = '/production/material-issue-requests?new=1';

export const FixedTermsPane = () => {
  const t = messages.emergencyWorkOrder.fixedTerms;
  const navigate = useNavigate();
  const terms = [t.type, t.approval, t.materialRequest, t.resource];

  return (
    <section className="pane emergency-work-order-pane" aria-label={t.title}>
      <h2 className="pane-title">{t.title}</h2>

      <dl className="emergency-work-order-terms">
        {terms.map((term) => (
          <div className="emergency-work-order-term" key={term.label}>
            <dt className="field-label">{term.label}</dt>
            <dd>
              <strong>{term.value}</strong>
              {'note' in term && <p>{term.note}</p>}
            </dd>
            {term === t.materialRequest && (
              <Button
                className="emergency-work-order-term-link"
                variant="outlined"
                onClick={() => {
                  void navigate(MATERIAL_ISSUE_REQUEST_PATH);
                }}
              >
                {t.materialRequestLink}
              </Button>
            )}
          </div>
        ))}
      </dl>

      <div className="banner-slot">
        <AlertBanner variant="info">{t.internalOrder}</AlertBanner>
      </div>
    </section>
  );
};
