import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { BottomActionBar } from './bottom-action-bar';
import './empty-list.css';

export const EmptyList = ({ text }: { text: string }) => (
  <div className="empty-list">
    <Icon name="assignment" size={48} />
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
