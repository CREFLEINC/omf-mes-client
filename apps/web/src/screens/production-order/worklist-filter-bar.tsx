import { Button, SearchInput, type SelectOption } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';

import { DateRangeFields } from '../../patterns/date-range-fields';
import {
  FilterMoreButton,
  HiddenFilterChips,
  hasChangedFilters,
  useFilterMore,
} from '../../patterns/filter-more';
import { ItemSelect } from '../../patterns/item-select';
import { Select } from '../../patterns/select';
import { DEFAULT_WORKLIST_FILTER, isWorklistFilter } from './worklist-model';
import type { WorklistFilters } from './worklist-queries';

const t = messages.erpWorkOrderFlow.filters;

type Draft = Pick<WorklistFilters, 'state' | 'q' | 'plannedFrom' | 'plannedTo' | 'item' | 'plant'>;

export interface WorklistFilterBarProps {
  applied: Draft;
  /** 처리 상태 선택지. 「전체」부터 처리 순서대로이고, 이름 뒤 건수는 화면이 붙여 넘긴다. */
  stateOptions: SelectOption[];
  /** 세션 데이터 범위 안 공장. 「전체」는 이 컴포넌트가 앞에 붙인다. */
  plantOptions: SelectOption[];
  /** 범위 안 공장이 하나뿐이라 그 공장으로 정해져 있고 바꿀 수 없다. */
  plantLocked: boolean;
  onSearch: (draft: Draft) => void;
  onReset: () => void;
}

/** 조회 조건 줄의 처음 값. 공장이 하나로 정해져 있으면 그 공장이 처음 값이다. */
const initialDraft = (plant: string): Draft => ({
  state: DEFAULT_WORKLIST_FILTER,
  q: '',
  plannedFrom: '',
  plannedTo: '',
  item: '',
  plant,
});

/**
 * C-6 조회 조건 한 줄: 처리 상태(좁음), 번호 검색(보통), 계획 시작일 기간(보통), 품목(보통), [초기화], [조회], [조건 더보기].
 * 칸 폭은 C-19의 세 가지(배치 클래스 filter-field-*), 간격은 하나다. Enter로도 조회한다.
 * 처리 상태는 페이지 머리 탭 대신 이 줄의 선택 칸으로 고른다(사용자 지시 2026-11-27). 다른 칸처럼 [조회]를 눌러야 걸린다.
 *
 * 공장은 「조건 더보기」에 접는다(C-6). 접힌 공장 조건이 걸려 있으면 칩으로만 알린다.
 * 범위 안 공장이 하나로 정해져 있으면 바꿀 수 없는 범위라 칩을 세우지 않는다.
 * 「초기화」는 조건 줄의 칸이 처음 값과 다를 때만 보인다.
 */
export const WorklistFilterBar = ({
  applied,
  stateOptions,
  plantOptions,
  plantLocked,
  onSearch,
  onReset,
}: WorklistFilterBarProps) => {
  const [draft, setDraft] = useState<Draft>(applied);
  const more = useFilterMore();
  const stateId = useId();
  const plantId = useId();
  const itemId = useId();
  const { state, q, plannedFrom, plannedTo, item, plant } = applied;
  useEffect(
    () => setDraft({ state, q, plannedFrom, plannedTo, item, plant }),
    [state, q, plannedFrom, plannedTo, item, plant],
  );
  const isChanged = hasChangedFilters(initialDraft(plantLocked ? plant : ''), draft, {
    state,
    q,
    plannedFrom,
    plannedTo,
    item,
    plant,
  });
  const plantLabel = plantOptions.find((option) => option.value === plant)?.label ?? plant;
  /* 접힌 칸(공장)의 조건만 칩으로 — 보이는 칸의 값을 칩으로 겹쳐 적지 않는다. */
  const hiddenChips =
    plantLocked || plant === '' ? [] : [{ key: 'plant' as const, label: t.plantChip(plantLabel) }];

  return (
    <>
      <form
        className="filter-bar erp-wo-filter-bar"
        aria-label={t.pane}
        onSubmit={(event) => {
          event.preventDefault();
          onSearch(draft);
        }}
      >
        <div className="field-cell filter-field-sm">
          <label className="field-label" htmlFor={stateId}>
            {t.state}
          </label>
          <Select
            id={stateId}
            value={draft.state}
            options={stateOptions}
            onChange={(value) => {
              if (isWorklistFilter(value)) setDraft((current) => ({ ...current, state: value }));
            }}
          />
        </div>
        <div className="field-cell filter-field-md erp-wo-filter-q">
          <SearchInput
            fullWidth
            label={t.q}
            placeholder={t.qPlaceholder}
            value={draft.q}
            clearLabel={messages.common.clear}
            onChange={(event) => setDraft((current) => ({ ...current, q: event.target.value }))}
            onSearch={() => onSearch(draft)}
          />
        </div>
        <DateRangeFields
          clearable
          startLabel={t.plannedFrom}
          endLabel={t.plannedTo}
          /* 칸 폭을 고정(156px)해 흐린 글자는 짧게 — 「날짜를 선택하세요」는 그 폭에 잘린다(사용자 지시 2026-12-02). */
          placeholder={t.datePlaceholder}
          from={draft.plannedFrom}
          to={draft.plannedTo}
          onChange={(plannedFrom, plannedTo) =>
            setDraft((current) => ({ ...current, plannedFrom, plannedTo }))
          }
        />
        {/*
         * 품목은 팝업 없이 칸에서 바로 찾는다(사용자 지시 2026-11-30) — 입고 관리의 공급업체 칸처럼 펼친 목록 맨 위에
         * 검색창이 있고, 검색어는 서버로 간다. 지난 자료를 찾는 조회 조건이라 사용 중지 품목도 찾는다.
         */}
        <div className="field-cell filter-field-md">
          <label className="field-label" htmlFor={itemId}>
            {t.item}
          </label>
          <ItemSelect
            id={itemId}
            includeInactive
            leadingOptions={[{ value: '', label: t.allItems }]}
            value={draft.item}
            onChange={(item) => setDraft((current) => ({ ...current, item }))}
          />
        </div>
        <div className="field-cell field-cell-unlabeled filter-actions-end">
          <div className="filter-actions">
            {isChanged && (
              <Button type="button" variant="outlined" onClick={onReset}>
                {messages.common.reset}
              </Button>
            )}
            <Button type="submit">{messages.common.search}</Button>
            <FilterMoreButton open={more.isOpen} controlsId={more.id} onToggle={more.toggle} />
          </div>
        </div>
      </form>

      {/* `hidden` 은 감싸는 상자에 둔다 — `.filter-bar` 의 display 가 속성을 덮는다. */}
      <div id={more.id} hidden={!more.isOpen}>
        <div className="filter-bar erp-wo-filter-bar erp-wo-filter-more">
          <div className="field-cell filter-field-sm">
            <label className="field-label" htmlFor={plantId}>
              {t.plant}
            </label>
            <Select
              id={plantId}
              value={draft.plant}
              disabled={plantLocked}
              options={
                plantLocked ? plantOptions : [{ value: '', label: t.allPlants }, ...plantOptions]
              }
              onChange={(value) => setDraft((current) => ({ ...current, plant: value }))}
            />
          </div>
        </div>
      </div>

      <HiddenFilterChips
        open={more.isOpen}
        chips={hiddenChips}
        onRemove={() => onSearch({ state, q, plannedFrom, plannedTo, item, plant: '' })}
      />
    </>
  );
};
