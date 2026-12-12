import { Breadcrumb, PageHeader } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { ShipmentProcessingCandidateScreen } from './candidate-screen';

const t = messages.shipmentProcessing;

export const ShipmentProcessingScreen = () => (
  <>
    <PageHeader
      title={t.title}
      breadcrumb={
        <Breadcrumb
          items={[{ label: t.breadcrumbRoot }, { label: t.title }]}
          aria-label={messages.common.shell.breadcrumb}
        />
      }
    />
    <ShipmentProcessingCandidateScreen />
  </>
);
