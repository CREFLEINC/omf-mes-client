import { Button, SearchInput, type SelectOption } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';

import { DateRangeFields } from '../../patterns/date-range-fields';
import { hasChangedFilters } from '../../patterns/filter-more';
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
  /** 범위 안 공장이 하나뿐이라 그 공장으로 정해져 있다 — 공장 칸은 걷었다(사용자 지시 2026-12-05). */
  plantLocked: boolean;
  /** 품목 칸을 좁힐 공장 — 위 줄 사업부의 공장. 빈 값이면 전체 품목. */
  itemPlantId?: string;
  /** 조회 줄 끝의 [생산 오더 직접 등록] — 위쪽 「더보기」 메뉴에서 옮겨 왔다(사용자 지시 2026-12-05). */
  onCreateInternal: () => void;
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
  plantLocked,
  itemPlantId = '',
  onCreateInternal,
  onSearch,
  onReset,
}: WorklistFilterBarProps) => {
  const [draft, setDraft] = useState<Draft>(applied);
  const stateId = useId();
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
          {/* 검색창 없이 순수 선택지만(사용자 지시 2026-12-05) — 선택지가 5개를 넘어도 검색을 켜지 않는다. */}
          <Select
            id={stateId}
            plain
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
            plantId={itemPlantId}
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
            <Button type="button" variant="outlined" onClick={onCreateInternal}>
              생산 오더 직접 등록
            </Button>
          </div>
        </div>
      </form>
    </>
  );
};
