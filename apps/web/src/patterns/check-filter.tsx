import { Checkbox, Radio, RadioGroup } from '@crefle/web-ui';
import { useId } from 'react';

export interface FilterOption<T extends string> {
  value: T;
  label: string;
}

export interface CheckFilterProps<T extends string> {
  /** 묶음 이름 — 줄 앞에 작게 보이고, 묶음의 접근 이름도 된다(「상태」). */
  label: string;
  /** 「전체」 칸의 글자. 아무것도 고르지 않은 상태가 「전체」다. */
  allLabel: string;
  options: readonly FilterOption<T>[];
  /** 고른 값. 비면 「전체」. */
  selected: readonly T[];
  /** 누르면 바로 알린다 — 조회는 부르는 쪽이 낸다. 「전체」를 누르면 빈 배열이다. */
  onChange: (next: T[]) => void;
}

/**
 * 여럿 고르는 조건 줄 — 표 바로 위 한 줄의 작은 확인칸(W/O 진행현황 상태 줄과 같은 자리 · 크기). 맨 앞 「전체」는 아무것도
 * 고르지 않은 상태이고, 누르면 고른 것을 모두 푼다(사용자 지시 2026-12-04 「참고해서 compact 하게」).
 */
export const CheckFilter = <T extends string>({
  label,
  allLabel,
  options,
  selected,
  onChange,
}: CheckFilterProps<T>) => (
  <div className="check-filter" role="group" aria-label={label}>
    <span className="check-filter-label" aria-hidden="true">
      {label}
    </span>
    <Checkbox
      checked={selected.length === 0}
      onChange={() => {
        if (selected.length > 0) onChange([]);
      }}
    >
      {allLabel}
    </Checkbox>
    {options.map((option) => (
      <Checkbox
        key={option.value}
        checked={selected.includes(option.value)}
        onChange={() =>
          onChange(
            selected.includes(option.value)
              ? selected.filter((value) => value !== option.value)
              : [...selected, option.value],
          )
        }
      >
        {option.label}
      </Checkbox>
    ))}
  </div>
);

export interface RadioFilterProps<T extends string> {
  label: string;
  allLabel: string;
  options: readonly FilterOption<T>[];
  /** 고른 값. 빈 문자열이면 「전체」. */
  value: T | '';
  onChange: (next: T | '') => void;
}

/** 하나만 고르는 조건 줄 — `CheckFilter` 와 같은 모양의 라디오(「전체」가 빈 값). */
export const RadioFilter = <T extends string>({
  label,
  allLabel,
  options,
  value,
  onChange,
}: RadioFilterProps<T>) => {
  const name = useId();

  return (
    <div className="check-filter">
      <span className="check-filter-label" aria-hidden="true">
        {label}
      </span>
      <RadioGroup
        name={name}
        aria-label={label}
        orientation="horizontal"
        value={value}
        onChange={(next) => onChange(next as T | '')}
      >
        <Radio value="">{allLabel}</Radio>
        {options.map((option) => (
          <Radio key={option.value} value={option.value}>
            {option.label}
          </Radio>
        ))}
      </RadioGroup>
    </div>
  );
};
