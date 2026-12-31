import { Skeleton } from '@crefle/web-ui';

import './list-loading.css';

export const ListLoading = ({ label, rows = 6 }: { label: string; rows?: number }) => (
  <div className="list-loading" role="status" aria-label={label}>
    {Array.from({ length: rows }, (_, index) => (
      <Skeleton key={index} variant="rect" className="list-loading__row" />
    ))}
  </div>
);

export const LoadingRows = ({
  label,
  columns,
  rows = 6,
}: {
  label: string;
  columns: number;
  rows?: number;
}) => (
  <tbody className="loading-rows">
    {Array.from({ length: rows }, (_, row) => (
      <tr key={row}>
        {Array.from({ length: columns }, (_, column) => (
          <td key={column}>
            {row === 0 && column === 0 ? (
              <span role="status" aria-label={label}>
                <Skeleton variant="rect" className="loading-rows__cell" />
              </span>
            ) : (
              <Skeleton variant="rect" className="loading-rows__cell" />
            )}
          </td>
        ))}
      </tr>
    ))}
  </tbody>
);
