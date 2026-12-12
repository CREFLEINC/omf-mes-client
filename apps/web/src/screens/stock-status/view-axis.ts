
export type ViewAxis = 'item' | 'lot' | 'location';

export const VIEW_AXES: readonly ViewAxis[] = ['item', 'lot', 'location'];

export const DEFAULT_VIEW: ViewAxis = 'item';

const isViewAxis = (value: string): value is ViewAxis =>
  (VIEW_AXES as readonly string[]).includes(value);

export const readViewAxis = (raw: string | null): ViewAxis => {
  const value = raw ?? '';

  return isViewAxis(value) ? value : DEFAULT_VIEW;
};

export interface GroupByQuery {
  groupBy?: 'LOT' | 'LOCATION';
}

export const toGroupByQuery = (view: ViewAxis): GroupByQuery => {
  switch (view) {
    case 'item':
      return {};
    case 'lot':
      return { groupBy: 'LOT' };
    case 'location':
      return { groupBy: 'LOCATION' };
  }
};

export type GroupAxis = 'item' | 'location';

export const groupAxisOf = (view: ViewAxis): GroupAxis | null => {
  switch (view) {
    case 'item':
    case 'lot':
    case 'location':
      return null;
  }
};
