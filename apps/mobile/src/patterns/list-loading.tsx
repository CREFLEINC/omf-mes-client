import { Skeleton } from '@crefle/web-ui';

import './list-loading.css';

export const ListLoading = ({ label, rows = 6 }: { label: string; rows?: number }) => (
  <div className="list-loading" role="status" aria-label={label}>
    {Array.from({ length: rows }, (_, index) => (
      <Skeleton key={index} variant="rect" className="list-loading__row" />
    ))}
  </div>
);
