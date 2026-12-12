import { Button, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { Link } from 'react-router';

import { DISPOSITION_REQUEST_SCREEN_PATH } from '../disposition-request/filters';
import type { ActiveLine } from './line-draft';
import type { WarehouseView } from './types';

const t = messages.returnReceipt;

export interface Outcome {
  receiptNo: string;
  lines: ActiveLine[];
  warehouse: WarehouseView;
  locationCode: string;
  totalText: string | null;
}

export interface OutcomeLineProps {
  outcome: Outcome;
  onAnother: () => void;
}

export const dispositionRequestHref = (outcome: Outcome): string => {
  const params = new URLSearchParams();
  const first = outcome.lines[0];
  if (outcome.lines.length === 1 && first !== undefined) {
    params.set('lot', String(first.source.lotId));
  } else {
    params.set('wh', String(outcome.warehouse.warehouseId));
  }

  return `${DISPOSITION_REQUEST_SCREEN_PATH}?${params.toString()}`;
};

export const OutcomeLine = ({ outcome, onAnother }: OutcomeLineProps) => (
  <div
    className="iqc-verdict-band return-receipt-check"
    data-tone="success"
    role="status"
    aria-label={t.check.done}
  >
    <span className="return-receipt-check-text">
      <span className="iqc-verdict-band-state">
        <Icon name="check_circle" size={20} aria-hidden />
        {t.check.done}
      </span>
      <span className="iqc-verdict-band-item">{`${t.fields.receiptNo} ${outcome.receiptNo}`}</span>
      <span className="iqc-verdict-band-item">{t.outcome.lines(outcome.lines.length)}</span>
      {outcome.totalText !== null && (
        <span className="iqc-verdict-band-item">{outcome.totalText}</span>
      )}
    </span>
    <span className="iqc-verdict-band-end">
      <Button variant="outlined" onClick={onAnother}>
        {t.actions.registerAnother}
      </Button>
      <Link className="action-link-button" to={dispositionRequestHref(outcome)}>
        {`${t.actions.openDisposition} →`}
      </Link>
    </span>
  </div>
);
