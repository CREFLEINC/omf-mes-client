import { messages } from '@omf-mes/i18n';

const t = messages.partsIqcInspection;

export interface VerdictOption {
  value: string;
  label: string;
}

/** 기본 판정 셋 — 합격 · 불합격 · 보류(IQC · 출하 OQC 결과 입력 창). */
const DEFAULT_OPTIONS: readonly VerdictOption[] = (['ACCEPTED', 'REJECTED', 'HELD'] as const).map(
  (value) => ({ value, label: t.judgment[value] ?? value }),
);

export interface VerdictButtonsProps {
  /** 묶음의 접근 이름 — 「종합 판정」. */
  label: string;
  /** 고른 판정(자동 판정이 채운 값 포함) — 아직 없으면 `null`. */
  value: string | null;
  /**
   * 고를 판정 — 기본은 합격 · 불합격 · 보류. PQC 는 공통코드에서 읽은 목록을 그대로 넘긴다(값이 늘면 칸이 는다 — 화면에
   * 값을 못박지 않는다).
   */
  options?: readonly VerdictOption[];
  disabled?: boolean;
  onChange: (judgmentCode: string) => void;
}

/**
 * 종합 판정 단추(결과 입력 창 · 사용자 결정 2026-11-30 시안 C) — 펼침 목록 대신 판정을 한 번에 누른다. 고른 칸은 판정 색
 * (합격 초록 · 불합격 빨강 · 보류 노랑, 그 밖의 값은 진한 채움)으로 채운다. 고른 칸을 다시 눌러도 풀리지 않는다 — 판정은 필수다.
 */
export const VerdictButtons = ({
  label,
  value,
  options = DEFAULT_OPTIONS,
  disabled = false,
  onChange,
}: VerdictButtonsProps) => (
  <div className="iqc-verdict-buttons" role="group" aria-label={label}>
    {options.map((option) => (
      <button
        key={option.value}
        type="button"
        data-judgment={option.value}
        aria-pressed={value === option.value}
        disabled={disabled}
        onClick={() => {
          if (value !== option.value) onChange(option.value);
        }}
      >
        {option.label}
      </button>
    ))}
  </div>
);
