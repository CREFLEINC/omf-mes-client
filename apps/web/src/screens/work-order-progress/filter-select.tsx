import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { Select } from '../../patterns/select';

const t = messages.workOrderProgress.filters;

export interface FilterSelectProps {
  label: string;
  /** 고를 수 있는 값들. 「전체」는 이 부품이 앞에 붙인다. */
  options: { value: string; label: string }[];
  value: string;
  /** 선택지를 받지 못해 고를 수 없다. 칸 아래에 안내문은 달지 않는다(사용자 지시 2026-11-29). */
  disabled: boolean;
  /** 칸 폭을 주는 배치 클래스(`filter-field-md` 등 · C-19). */
  className?: string;
  /** 선택지가 5개 이하여도 펼친 목록 맨 위에 검색창을 둔다. 주지 않으면 공용 선택 칸의 규칙(5개 초과)을 따른다. */
  searchable?: boolean;
  /** 「코드 · 이름」이 칸보다 길면 글자를 줄여 다 보인다(`Select` 의 같은 이름). */
  fitValue?: boolean;
  onChange: (value: string) => void;
}

/**
 * 조회 조건의 선택칸 하나.
 *
 * 라벨과 선택칸의 배선(`htmlFor` · 「전체」 선택지)이 칸마다 같아서, 세 번 베껴 쓰면 한
 * 곳만 고쳐지는 자리가 된다 — 그 배선을 여기 한 번만 둔다.
 *
 * ⚠ 이 부품은 **화면의 조합물**이지 디자인 시스템의 부품이 아니다(라벨 + Select).
 * 세 번째 사용처가 생기면 그때 승격을 따진다.
 */
export const FilterSelect = ({
  label,
  options,
  value,
  disabled,
  className,
  searchable = false,
  fitValue = false,
  onChange,
}: FilterSelectProps) => {
  const id = useId();

  return (
    <div className={className === undefined ? 'field-cell' : `field-cell ${className}`}>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <Select
        disabled={disabled}
        id={id}
        options={[{ value: '', label: t.all }, ...options]}
        searchable={searchable}
        fitValue={fitValue}
        value={value}
        onChange={onChange}
      />
    </div>
  );
};
