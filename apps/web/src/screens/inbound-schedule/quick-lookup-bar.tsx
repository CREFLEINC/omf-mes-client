import { Checkbox } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { ItemSelect } from '../../patterns/item-select';
import type { ScheduleFilters } from './filters';
import type { PeriodInput } from './period';
import { SelectField } from './select-field';

const t = messages.inboundSchedule;

export interface QuickLookupBarProps {
  appliedPeriod: PeriodInput;
  appliedFilters: ScheduleFilters;
  onApply: (period: PeriodInput, filters: ScheduleFilters) => void;
}

/**
 * 빠른 조회 — 세 가지 찾는 길(사용자 결정 2026-10-20). 앞의 둘은 조건 줄에, 셋째는 「조건 더보기」 안에 있다
 * (관리웹 정리 시안 A, 2026-11-20 — 보이는 조건은 납기 · 공급업체 · 품목 셋).
 *
 * 1. **공급업체** — 선택 칸이다. 펼친 목록 맨 위 검색창에 이름이나 코드를 쳐서 거르고(`patterns/select.tsx`),
 *    고르는 즉시 조회한다.
 * 2. **품목** — 공급업체와 같은 선택 칸이다(사용자 지시 2026-11-30 「팝업 뜨게 하지 말고 select 에서 검색창이 들어있는
 *    형태로」). 펼친 목록 맨 위 검색창에 품목코드나 이름을 치면 서버가 찾고, 고르는 즉시 조회한다. 예전에는 코드를
 *    치고 Enter — 후보가 여럿이면 품목 선택 창이 떴다.
 * 3. **오늘 도착 · 지연** — 확인칸(`QuickToggles`). 켜고 끄는 즉시 조회한다
 *
 * ⭐ **빠른 조회는 «즉시 적용»이다.** 나머지 조건(공장 · 발주번호 · 미완료만)은 「모아서 적용」(조회 단추)인데, 빠른 조회는
 * 한 번의 동작이 곧 조회다. 둘 다 같은 주소를 고친다.
 */
export const QuickLookupBar = ({ appliedPeriod, appliedFilters, onApply }: QuickLookupBarProps) => {
  const itemFieldId = useId();

  const apply = (patch: Partial<ScheduleFilters>): void => {
    onApply(appliedPeriod, { ...appliedFilters, ...patch });
  };

  return (
    <div className="po-board-quick">
      {/* C-19 보통 — 참조 선택칸. 고른 공급사 이름이 길어도 칸 폭은 그대로다(말줄임). */}
      <SelectField
        filterWidth="md"
        label={t.quick.supplier}
        partners
        options={[{ value: '', label: t.filters.all }]}
        value={appliedFilters.supplier}
        onChange={(value) => {
          if (value !== appliedFilters.supplier) apply({ supplier: value });
        }}
      />

      {/* C-19 보통 — 품목 선택 칸. 지난 발주를 찾는 조건이라 사용 중지 품목도 찾는다. 고른 이름이 길면 말줄임한다. */}
      <div className="field-cell filter-field-md inbound-quick-item">
        <label className="field-label" htmlFor={itemFieldId}>
          {t.quick.item}
        </label>
        <ItemSelect
          id={itemFieldId}
          includeInactive
          leadingOptions={[{ value: '', label: t.filters.all }]}
          value={appliedFilters.item}
          onChange={(value) => {
            if (value !== appliedFilters.item) apply({ item: value });
          }}
        />
      </div>
    </div>
  );
};

export interface QuickTogglesProps {
  appliedPeriod: PeriodInput;
  appliedFilters: ScheduleFilters;
  /** 공장 달력의 오늘(`YYYY-MM-DD`). 「오늘 도착」이 쓴다. */
  today: string;
  /** 기본 기간(오늘 앞뒤 2주). 「오늘 도착」을 풀면 여기로 돌아간다. */
  fallbackPeriod: PeriodInput;
  onApply: (period: PeriodInput, filters: ScheduleFilters) => void;
}

/**
 * 빠른 조회의 확인칸 — 오늘 도착 · 지연. 켜고 끄는 즉시 조회한다. 「조건 더보기」 맨 앞에 놓인다(관리웹 정리 시안 A,
 * 2026-11-20). 걸린 지연은 접혀 있어도 칩이 보이고, 오늘 도착은 납기 칸이 오늘 하루로 보인다.
 */
export const QuickToggles = ({
  appliedPeriod,
  appliedFilters,
  today,
  fallbackPeriod,
  onApply,
}: QuickTogglesProps) => {
  const isToday = appliedPeriod.from === today && appliedPeriod.to === today;

  return (
    <div className="field-cell field-cell-unlabeled">
      <div className="check-group check-group-row">
        <Checkbox
          checked={isToday}
          onChange={(event) => {
            onApply(
              event.target.checked ? { from: today, to: today } : fallbackPeriod,
              appliedFilters,
            );
          }}
        >
          {t.quick.today}
        </Checkbox>
        <Checkbox
          checked={appliedFilters.overdueOnly}
          onChange={(event) => {
            onApply(appliedPeriod, { ...appliedFilters, overdueOnly: event.target.checked });
          }}
        >
          {t.quick.overdue}
        </Checkbox>
      </div>
    </div>
  );
};
