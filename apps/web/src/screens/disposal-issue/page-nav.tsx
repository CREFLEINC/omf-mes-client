import { PageNav as SharedPageNav } from '../../patterns/page-nav';
import type { ListPageSize } from './filters';
import type { PageView } from './pagination';

export interface PageNavProps {
  isLocked?: boolean;
  view: PageView;
  onChange: (page: number) => void;
  sizes?: readonly ListPageSize[];
  onChangeSize?: (size: ListPageSize) => void;
}

export const PageNav = ({
  view,
  isLocked = false,
  onChange,
  sizes,
  onChangeSize,
}: PageNavProps) => (
  <SharedPageNav
    meta={{ page: view.page, size: view.size, total: view.total }}
    disabled={isLocked}
    onChangePage={onChange}
    sizes={sizes}
    onChangeSize={onChangeSize}
  />
);
