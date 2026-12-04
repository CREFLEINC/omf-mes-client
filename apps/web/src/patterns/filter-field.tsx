import { useId, type ReactNode } from 'react';

export interface FilterFieldProps {
  /** 칸 위에 보이는 이름. 칸의 접근 이름도 된다(`<label htmlFor>`). */
  label: string;
  /** 칸 폭 클래스(`filter-field-sm` · `filter-field-md` · `filter-field-lg`) 등. */
  className?: string;
  /** 칸을 그린다 — 받은 `id` 를 칸의 `id` 로 넘겨야 이름이 칸에 이어진다. */
  children: (id: string) => ReactNode;
}

/**
 * 조회 줄 칸 하나 — 위에 이름, 아래에 칸(W/O 진행현황 · 작업계획 · 입고 관리의 조회 줄과 같은 모양).
 * 이름 속성이 없는 DS 칸(날짜 선택 · 공용 선택 칸)에 이름을 붙일 때 쓴다. 검색 칸(`SearchInput`)처럼 이름을 스스로
 * 그리는 칸은 감싸지 않는다.
 */
export const FilterField = ({ label, className, children }: FilterFieldProps) => {
  const id = useId();

  return (
    <div className={className === undefined ? 'field-cell' : `field-cell ${className}`}>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      {children(id)}
    </div>
  );
};
