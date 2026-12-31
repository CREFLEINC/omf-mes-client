import type { ReactNode } from 'react';

import '../../patterns/sticky-list-head.css';
import './stock-card.css';
import { qtyText } from './lot-table';

export const StockCard = ({
  code,
  name,
  qty,
  uom,
  children,
}: {
  code: string;
  name: string | null;
  qty: number | null;
  uom: string;
  children?: ReactNode;
}) => (
  <div className="sticky-list-head">
    <div className="stock-card">
      <div className="stock-card__head">
        <div className="stock-card__item">
          <p>{code}</p>
          {name === null ? null : <p>{name}</p>}
        </div>
        {qty === null ? null : (
          <p className="stock-card__qty">
            <strong>{qtyText(qty)}</strong> <small>{uom}</small>
          </p>
        )}
      </div>
      {children}
    </div>
  </div>
);
