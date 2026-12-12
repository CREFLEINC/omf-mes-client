import { Icon } from '@crefle/web-ui';
import { Link } from 'react-router';

import { NotificationCard, type NotificationCardProps } from './notification-card';
import { toTargetLink } from './target-link';

export type NotificationRowProps = NotificationCardProps;

export const NotificationRow = ({ view, title, ...card }: NotificationRowProps) => {
  const link = toTargetLink(view, title);

  return (
    <div className="notification-row">
      <NotificationCard view={view} title={title} {...card} />
      {link !== null && (
        <Link className="notification-target-link" to={link.to} aria-label={link.label}>
          {link.shortLabel}
          <Icon name="arrow_forward" size={16} aria-hidden />
        </Link>
      )}
    </div>
  );
};
