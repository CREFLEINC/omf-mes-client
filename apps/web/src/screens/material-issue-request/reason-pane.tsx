import { Button, Radio, RadioGroup, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { InfoTip } from '../../patterns/info-tip';
import type { LookupResult } from './lookups';

const t = messages.materialIssueRequest;

export interface ReasonPaneProps {
  reasons: LookupResult;
  reasonCode: string;
  onChangeReason: (value: string) => void;
  remarks: string;
  onChangeRemarks: (value: string) => void;
  reasonError?: string;
  remarksError?: string;
  info?: string;
  isLocked: boolean;
}

export const ReasonPane = ({
  reasons,
  reasonCode,
  onChangeReason,
  remarks,
  onChangeRemarks,
  reasonError,
  remarksError,
  info,
  isLocked,
}: ReasonPaneProps) => {
  const groupName = useId();
  const reasonErrorId = useId();

  return (
    <section className="pane material-issue-request-pane" aria-label={t.panes.reason}>
      <div className="field-cell">
        {info === undefined ? (
          <span className="field-label">{t.formFields.reason}</span>
        ) : (
          <span className="info-label">
            <span className="field-label">{t.formFields.reason}</span>
            <InfoTip text={info} />
          </span>
        )}
        <RadioGroup
          name={groupName}
          orientation="horizontal"
          value={reasonCode}
          disabled={isLocked}
          aria-label={t.formFields.reason}
          aria-describedby={reasonError === undefined ? undefined : reasonErrorId}
          onChange={onChangeReason}
        >
          {reasons.entries.map((entry) => (
            <Radio key={entry.value} value={entry.value}>
              {entry.label}
            </Radio>
          ))}
        </RadioGroup>

        {reasonError !== undefined && (
          <span id={reasonErrorId} className="field-error">
            {reasonError}
          </span>
        )}

        {reasons.isError ? (
          <span className="field-note">
            {t.codes.reasonFailed}{' '}
            <Button variant="text" size="sm" onClick={reasons.refetch}>
              {t.actions.retry}
            </Button>
          </span>
        ) : (
          !reasons.isLoading &&
          reasons.entries.length === 0 && <span className="field-note">{t.codes.reasonEmpty}</span>
        )}
      </div>

      <div className="field-cell">
        <TextField
          fullWidth
          label={t.formFields.remarks}
          value={remarks}
          disabled={isLocked}
          error={remarksError}
          onChange={(event) => {
            onChangeRemarks(event.target.value);
          }}
        />
      </div>
    </section>
  );
};
