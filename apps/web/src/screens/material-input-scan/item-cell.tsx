import type { ReactNode } from 'react';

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
    <b>{name === '' ? code : name}</b>
    {children !== undefined && <span className="chips">{children}</span>}
  </span>
);
