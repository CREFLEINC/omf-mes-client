import { PageNav as SharedPageNav } from '../../patterns/page-nav';
import type { ListPageSize } from './filters';
import type { PageView } from './pagination';

export interface PageNavProps {
  view: PageView;
  onChange: (page: number) => void;
  /** 쪽 크기 선택 — 주면 「N건 ▾」를 그린다(품질 목록과 같은 10 · 20 · 50건 · #360). */
  sizes?: readonly ListPageSize[];
  onChangeSize?: (size: ListPageSize) => void;
}

/**
 * 쪽 이동 — 공용 쪽 이동 줄(총 N건 · [처음] [이전] n / m [다음] [마지막])로 그린다. 1쪽뿐이거나
 * 0건이어도 늘 보인다(단추는 잠긴 채 · #360). 쪽 크기를 고르면 서버에 그 size 로 다시 받는다.
 */
export const PageNav = ({ view, onChange, sizes, onChangeSize }: PageNavProps) => (
  <SharedPageNav
    meta={{ page: view.page, size: view.size, total: view.total }}
    onChangePage={onChange}
    sizes={sizes}
    onChangeSize={onChangeSize}
    /* 이전 · 다음은 아이콘(사용자 지시 2026-12-06) — 좁은 목록 칸에서 단추 묶음이 칸 밖으로 나가지 않게. */
    iconSteps
  />
);
