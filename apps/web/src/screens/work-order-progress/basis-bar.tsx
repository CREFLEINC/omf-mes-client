import { IconButton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

const t = messages.workOrderProgress.basis;

export interface BasisBarProps {
  onRefresh: () => void;
}

export const BasisBar = ({ onRefresh }: BasisBarProps) => (
  <IconButton
    icon="refresh"
    aria-label={t.refresh}
    title={t.refresh}
    className="stock-status-refresh-button is-plain"
    onClick={onRefresh}
  />
);
