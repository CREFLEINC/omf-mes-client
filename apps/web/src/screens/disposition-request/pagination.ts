import type { PageMeta } from './types';

export interface PageView {
  page: number;
  /** 한 쪽 건수 · 전체 건수 — 공용 쪽 이동 줄(총 N건 · n / m)에 그대로 넘긴다(#360). */
  size: number;
  total: number;
  /** 조건에 맞는 대상은 있는데 이 쪽에는 없다 — 「첫 쪽으로」를 낸다. */
  isBeyondLast: boolean;
}

/** 쪽 이동의 경계 — 이 화면 슬라이스가 소유한다. 다른 화면 슬라이스의 같은 이름 파일을 참조하지 않는다. */
export const toPageView = (meta: PageMeta): PageView => {
  const size = meta.size > 0 ? meta.size : 1;
  const page = meta.page > 0 ? meta.page : 1;

  return {
    page,
    size,
    total: meta.total,
    isBeyondLast: meta.total > 0 && page > Math.ceil(meta.total / size),
  };
};
