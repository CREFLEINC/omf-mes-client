import { TextArea } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { InfoLabel } from '../../patterns/info-tip';
import { REASON_MAX } from './submission';

const t = messages.expeditedShipment.reason;

export interface ReasonPaneProps {
  value: string;
  error: string | undefined;
  showError: boolean;
  onChange: (value: string) => void;
}

export const ReasonPane = ({ value, error, showError, onChange }: ReasonPaneProps) => {
  const reasonId = useId();

  return (
    <section className="pane" aria-label={messages.expeditedShipment.panes.reason}>
      <h2>{messages.expeditedShipment.panes.reason}</h2>
      <InfoLabel htmlFor={reasonId} label={t.label} info={t.help} required />
      <TextArea
        id={reasonId}
        value={value}
        required
        fullWidth
        rows={3}
        maxLength={REASON_MAX}
        error={showError ? error : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
    </section>
  );
};
