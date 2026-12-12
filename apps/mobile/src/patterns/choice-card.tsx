import { Icon } from '@crefle/web-ui';
import type { ReactNode } from 'react';

import './choice-card.css';

export interface ChoiceCardProps {
  icon: string;
  title: ReactNode;
  children?: ReactNode;
  aside?: { value: string; label: string };
  selected?: boolean;
  muted?: boolean;
  onClick: () => void;
}

export const ChoiceCard = ({
  icon,
  title,
  children,
  aside,
  selected = false,
  muted = false,
  onClick,
}: ChoiceCardProps) => (
  <button
    type="button"
    className={[
      'choice-card',
      selected ? 'choice-card--selected' : '',
      muted ? 'choice-card--muted' : '',
    ]
      .filter((name) => name !== '')
      .join(' ')}
    aria-pressed={selected ? true : undefined}
    onClick={onClick}
  >
    <span className="choice-card__tile" aria-hidden="true">
      <Icon name={selected ? 'check' : icon} size={24} />
    </span>
    <span className="choice-card__body">
      <strong className="choice-card__title">{title}</strong>
      {children}
    </span>
    {aside === undefined ? null : (
      <span className="choice-card__aside">
        <b>{aside.value}</b>
        <small>{aside.label}</small>
      </span>
    )}
    <Icon name="chevron_right" size={24} className="choice-card__chevron" />
  </button>
);
