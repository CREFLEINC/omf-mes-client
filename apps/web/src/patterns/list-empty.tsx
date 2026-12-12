import { EmptyState, Icon } from '@crefle/web-ui';
import type { ReactNode } from 'react';

export interface ListEmptyProps {
  title: ReactNode;
  description?: ReactNode;
  icon?: string;
  live?: boolean;
  action?: ReactNode;
}

export const ListEmpty = ({
  title,
  description,
  icon = 'assignment',
  live,
  action,
}: ListEmptyProps) => (
  <EmptyState
    size="sm"
    live={live}
    className="list-empty"
    icon={
      <span className="inspection-standard-empty-icon">
        <Icon name={icon} size={20} />
      </span>
    }
    title={title}
    description={description}
    action={action}
  />
);

export const ListEmptyRow = ({ colSpan, ...props }: ListEmptyProps & { colSpan: number }) => (
  <tr className="list-empty-row">
    <td colSpan={colSpan}>
      <ListEmpty {...props} />
    </td>
  </tr>
);
