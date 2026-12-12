import { AlertBanner } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

const t = messages.expeditedShipment;

export const OutcomePane = () => (
  <section className="pane" aria-label={t.panes.outcome}>
    <h2>{t.panes.outcome}</h2>
    <div className="banner-slot">
      <AlertBanner variant="warning" title={t.outcome.irreversible}>
        <ul>
          <li>{t.outcome.receipt}</li>
          <li>{t.outcome.shipment}</li>
          <li>{t.outcome.unconfirmed}</li>
          <li>{t.outcome.rollback}</li>
          <li>{t.outcome.skipped}</li>
          <li>{t.outcome.qualityGate}</li>
        </ul>
      </AlertBanner>
    </div>
  </section>
);
