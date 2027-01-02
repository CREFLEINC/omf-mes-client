import { Icon } from '@crefle/web-ui';

import './screen.css';
import './cancelled-notice.css';

export const CancelledNotice = ({
  title,
  facts = [],
}: {
  title: string;
  facts?: readonly { label: string; value: string }[];
}) => (
  <section className="cancelled-notice" aria-label={title}>
    <h3 className="cancelled-notice__title">
      <Icon name="block" size={24} />
      {title}
    </h3>
    {facts.length === 0 ? null : (
      <dl className="issue-cancel__facts">
        {facts.map(({ label, value }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    )}
  </section>
);
