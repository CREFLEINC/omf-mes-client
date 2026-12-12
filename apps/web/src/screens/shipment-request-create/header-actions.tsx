import { Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';

import type { CreatedShipmentRequestView } from './types';

const t = messages.shipmentRequestCreate;

export interface HeaderActionsProps {
  summary: string;
  shortage: string | null;
  inspectionSkipped?: string | null;
  submitBlockReason: string | null;
  banner: ReactNode;
  created: CreatedShipmentRequestView | null;
  onSubmit: () => void;
}

export const HeaderActions = ({
  summary,
  shortage,
  inspectionSkipped = null,
  submitBlockReason,
  banner,
  created,
  onSubmit,
}: HeaderActionsProps) => {
  const reasonId = useId();

  return (
    <div className="sr-create-actions">
      {banner}
      <div className="sr-create-actions-row">
        <span className="sr-create-summary">{summary}</span>
        {shortage !== null && <span className="sr-create-shortage">{shortage}</span>}
        {inspectionSkipped !== null && (
          <span className="sr-create-skipped">{inspectionSkipped}</span>
        )}
        {created !== null ? (
          <span role="status" className="sr-create-action-note is-done">
            <span>{t.result.title}</span>
            <span>{t.result.shipmentRequestNo(created.shipmentRequestNo)}</span>
            <span>{t.result.lineCount(created.lineCount)}</span>
          </span>
        ) : (
          submitBlockReason !== null && (
            <span id={reasonId} className="sr-create-action-note">
              {submitBlockReason}
            </span>
          )
        )}
        <Button
          disabled={submitBlockReason !== null}
          aria-describedby={submitBlockReason === null || created !== null ? undefined : reasonId}
          onClick={onSubmit}
        >
          {t.actions.submit}
        </Button>
      </div>
    </div>
  );
};
