import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { Link } from 'react-router';

import './rejected-notice.css';
import './screen-notice.css';

const t = messages.taskFlow.rejectedNotice;

export interface RejectedNoticeProps {
  title: string;
}

export const RejectedNotice = ({ title }: RejectedNoticeProps) => (
  <div className="rejected-notice" role="alert">
    <Icon name="error" size={20} />
    <span className="rejected-notice__text">{title}</span>
    <Link to="/rejections" className="screen-notice__action" aria-label={t.actionLabel}>
      {t.action}
    </Link>
  </div>
);
