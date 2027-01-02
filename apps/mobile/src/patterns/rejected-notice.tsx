import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { Link } from 'react-router';

import './rejected-notice.css';
import './screen-notice.css';

const t = messages.taskFlow.rejectedNotice;

export interface RejectedNoticeProps {
  title: string;
  reason?: string | null;
}

export const RejectedNotice = ({ title, reason = null }: RejectedNoticeProps) => (
  <div className="rejected-notice" role="alert">
    <Icon name="error" size={20} />
    <span className="rejected-notice__text">
      {title}
      {reason === null ? null : <span className="rejected-notice__reason">{reason}</span>}
    </span>
    <Link to="/rejections" className="screen-notice__action" aria-label={t.actionLabel}>
      {t.action}
    </Link>
  </div>
);
