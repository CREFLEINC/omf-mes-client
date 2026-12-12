import { Icon } from '@crefle/web-ui';

import './result-head.css';

export interface ResultHeadProps {
  tone: 'success' | 'pending';
  title: string;
  description?: string;
}

export const ResultHead = ({ tone, title, description }: ResultHeadProps) => (
  <div className={`result-head result-head--${tone}`} role="status">
    <span className="result-head__mark" aria-hidden="true">
      <Icon name={tone === 'success' ? 'check' : 'cloud_upload'} size={36} />
    </span>
    <h2 className="result-head__title">{title}</h2>
    {description === undefined ? null : <p className="result-head__description">{description}</p>}
  </div>
);
