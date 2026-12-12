import { AlertBanner } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

const t = messages.shipmentProcessing;

export const OutcomePane = () => (
  <section className="pane" aria-label={t.panes.outcome}>
    <h2>{t.panes.outcome}</h2>
    <div className="banner-slot">
      <AlertBanner variant="warning" title={t.outcome.irreversible}>
        <ul>
          <li>{t.outcome.inventory}</li>
          <li>{t.outcome.unconfirmed}</li>
        </ul>
      </AlertBanner>
    </div>
  </section>
);
