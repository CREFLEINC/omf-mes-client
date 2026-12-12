import { Card as DsCard, type CardProps } from '@crefle/web-ui';
import { forwardRef } from 'react';

import './card.css';

export type { CardProps };

const CardRoot = forwardRef<HTMLElement, CardProps>(
  ({ surface = 'base', interactive, className, ...rest }, ref) => (
    <DsCard
      ref={ref}
      surface={surface}
      interactive={interactive}
      className={['pda-card', interactive === true ? 'pda-card--interactive' : '', className]
        .filter((name) => name !== undefined && name !== '')
        .join(' ')}
      {...rest}
    />
  ),
);

CardRoot.displayName = 'Card';

export const Card = Object.assign(CardRoot, {
  Header: DsCard.Header,
  Body: DsCard.Body,
  Footer: DsCard.Footer,
});
