import { Button, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { formatLocalDateTime } from '../../patterns/date-display';

const t = messages.workOrderProgress.basis;

export interface BasisBarProps {
  basisAt: Date;
  onRefresh: () => void;
}

export const BasisBar = ({ basisAt, onRefresh }: BasisBarProps) => (
  <div className="list-detail-toolbar">
    <span className="dashboard-refresh-status">{t.label(formatLocalDateTime(basisAt))}</span>
    <Button
      variant="text"
      size="sm"
      className="stock-status-refresh-button is-plain"
      leadingIcon={<Icon name="refresh" size={18} />}
      onClick={onRefresh}
    >
      {t.refresh}
    </Button>
  </div>
);
