import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { BottomActionBar } from './bottom-action-bar';
import './empty-list.css';

export const EmptyList = ({
  text,
  compact = false,
  slim = false,
  icon = 'assignment',
}: {
  text: string;
  compact?: boolean;
  slim?: boolean;
  icon?: string;
}) => (
  <div
    className={['empty-list', compact && 'empty-list--compact', slim && 'empty-list--slim']
      .filter(Boolean)
      .join(' ')}
  >
    <Icon name={icon} size={slim ? 22 : 48} />
    <p role="status">{text}</p>
  </div>
);

export const RefreshBar = ({
  refreshing,
  onRefresh,
}: {
  refreshing: boolean;
  onRefresh: () => void;
}) => (
  <BottomActionBar
    secondary={{ label: messages.common.shell.refresh, busy: refreshing, onClick: onRefresh }}
  />
);
