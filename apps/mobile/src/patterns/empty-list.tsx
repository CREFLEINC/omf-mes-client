import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { Button } from './button';
import './empty-list.css';

export const EmptyList = ({
  text,
  refreshing,
  onRefresh,
}: {
  text: string;
  refreshing: boolean;
  onRefresh: () => void;
}) => (
  <div className="empty-list">
    <Icon name="assignment" size={48} />
    <p role="status">{text}</p>
    <Button variant="outlined" size="xl" loading={refreshing} onClick={onRefresh}>
      {messages.common.shell.refresh}
    </Button>
  </div>
);
