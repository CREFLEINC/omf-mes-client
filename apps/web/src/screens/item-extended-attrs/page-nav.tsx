import { PageNav as SharedPageNav } from '../../patterns/page-nav';
import type { PageView } from './pagination';

export interface PageNavProps {
  view: PageView;
  onChange: (page: number) => void;
  sizes?: readonly number[];
  onChangeSize?: (size: number) => void;
}

export const PageNav = ({ view, onChange, sizes, onChangeSize }: PageNavProps) => (
  <SharedPageNav
    meta={{ page: view.page, size: view.size, total: view.total }}
    onChangePage={onChange}
    sizes={sizes}
    onChangeSize={onChangeSize}
  />
);
