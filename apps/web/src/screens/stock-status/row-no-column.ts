import type { Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import type { PageView } from './pagination';

export const rowsBeforePage = ({ page, size }: Pick<PageView, 'page' | 'size'>): number =>
  (page - 1) * size;

export const rowNoColumn = <T>(rows: readonly T[], before: number): Column<T> => {
  const numbers = new Map(rows.map((row, index) => [row, before + index + 1]));

  return {
    key: 'rowNo',
    header: messages.stockStatus.rowDetail.rowNo,
    width: '56px',
    align: 'center',
    render: (row) => String(numbers.get(row) ?? ''),
  };
};
