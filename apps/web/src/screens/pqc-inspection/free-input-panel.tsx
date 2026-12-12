import { TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

const t = messages.pqcInspection.noStandard;

export interface FreeInputPanelProps {
  remarks: string;
  onRemarksChange: (value: string) => void;
  isLocked: boolean;
}

export const FreeInputPanel = ({ remarks, onRemarksChange, isLocked }: FreeInputPanelProps) => (
  <section className="pane" aria-label={t.heading}>
    <h2 className="field-label">{t.heading}</h2>

    <p className="field-note">{t.note}</p>

    <TextField
      size="xl"
      label={t.remarks}
      value={remarks}
      disabled={isLocked}
      onChange={(event) => onRemarksChange(event.target.value)}
    />
  </section>
);
