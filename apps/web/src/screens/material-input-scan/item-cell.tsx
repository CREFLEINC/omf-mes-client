import type { ReactNode } from 'react';

import { PopItemName } from '../../patterns/pop-lot-no';

export const ItemCell = ({
  code,
  name,
  children,
}: {
  code: string;
  name: string;
  children?: ReactNode;
}) => (
  <span className="mi-item-cell">
    {name !== '' && <span className="code">{code}</span>}
    <PopItemName text={name === '' ? code : name} />
    {children !== undefined && <span className="chips">{children}</span>}
  </span>
);
