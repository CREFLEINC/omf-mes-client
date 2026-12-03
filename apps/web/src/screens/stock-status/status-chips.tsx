import { Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

const t = messages.stockStatus;

/**
 * 탭 줄 오른쪽 품질 상태 칩(사용자 지시 2026-12-02) — 검사 조회 · 판정의 상태 칩과 같은 자리 · 모양(DS 거르기 칩).
 * 누르면 그 품질 상태로 바로 조회하고, 다시 누르면 푼다. 조건 줄의 「품질 상태」 칸과 같은 조건(`qualityStatus`)이다.
 * 칩마다 건수를 붙인다(품질 상태 조건만 뺀 지금 조건 기준). 걸린 코드가 목록에 없어도(사용 중지 등) 칩을 남긴다.
 */
export const QualityStatusChips = ({
  codes,
  counts,
  nameOf,
  selected,
  onChange,
}: {
  /** 코드 → 건수(품질 상태 조건만 뺀 지금 조건 기준). 아직 모르면 `undefined` — 그때는 이름만. */
  counts: Record<string, number | undefined>;
  /** 서버 코드 목록의 쓰는 품질 상태 코드(표시 순서). */
  codes: readonly string[];
  nameOf: (code: string) => string;
  /** 걸린 코드. 고르지 않았으면 빈 문자열. */
  selected: string;
  onChange: (code: string) => void;
}) => {
  const shown = selected === '' || codes.includes(selected) ? codes : [...codes, selected];

  return (
    <div className="inspection-hub-counts" role="group" aria-label={t.fields.qualityStatus}>
      {shown.map((code) => {
        const label = nameOf(code);
        const isActive = code === selected;
        const count = counts[code];
        /* 0 건인 칩은 세우지 않는다 — 걸린 칩은 남겨 풀 수 있게(검사 조회 · 판정 상태 칩과 같다). */
        if (count === 0 && !isActive) return null;

        return (
          <Chip
            key={code}
            variant="filter"
            size="sm"
            selected={isActive}
            aria-pressed={isActive}
            aria-label={isActive ? t.filters.qualityChipOff(label) : t.filters.qualityChipOn(label)}
            onSelectedChange={(next) => {
              onChange(next ? code : '');
            }}
          >
            {count === undefined ? label : t.filters.qualityChipCount(label, count)}
          </Chip>
        );
      })}
    </div>
  );
};
