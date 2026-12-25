import { IconButton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { formatLocalDateTime } from '../../patterns/date-display';

const t = messages.workOrderProgress.basis;

export interface BasisBarProps {
  basisAt: Date;
  onRefresh: () => void;
}

export const BasisBar = ({ basisAt, onRefresh }: BasisBarProps) => (
  <>
    <IconButton
      icon="refresh"
      aria-label={t.refresh}
      title={t.refresh}
      className="stock-status-refresh-button is-plain"
      onClick={onRefresh}
    />
    <span className="dashboard-refresh-status">{t.label(formatLocalDateTime(basisAt))}</span>
  </>
);
