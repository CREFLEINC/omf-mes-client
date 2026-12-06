import { Button, SearchInput } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useState, type ReactNode } from 'react';

import { DateRangeFields } from '../../patterns/date-range-fields';
import {
  FilterMoreButton,
  HiddenFilterChips,
  hasChangedFilters,
  useFilterMore,
  type HiddenFilterChip,
} from '../../patterns/filter-more';

import { codePlaceholder } from './code-options';
import {
  DEFAULT_ISSUE_FILTERS,
  toIssueFilterChips,
  type IssueFilters,
  type RemovableIssueChipKey,
} from './history-filters';
import { SelectField } from './select-field';
import type { SelectOption } from './types';

const t = messages.disposalIssue;

export interface GiFilterBarProps {
  /** 폐기 요청 | 처리 이력 보기 단추 — 조회 상자 맨 앞 칸(사용자 지시 2026-12-07, 예전엔 탭 막대 오른쪽). */
  viewSwitch?: ReactNode;
  /** 주소에 반영된(= 조회에 쓰인) 조건. 편집 중인 값은 이 부품 안에만 있다. */
  appliedFilters: IssueFilters;
  /**
   * 값 목록이 확정되지 않은 코드 셋. **화면이 넘긴다** — 자리표시 상수를 부품이 직접 읽으면
   * 「값이 확정되면 배열만 채운다」는 전환을 화면 수준에서 잴 수 없다.
   */
  issueTypeOptions: SelectOption[];
  reasonOptions: SelectOption[];
  statusOptions: SelectOption[];
  /**
   * 전송 중인가. **첫째 겹**이다 — 조건이 바뀌면 고른 품의가 풀려(수명 표 9행) 나가는 중인
   * 상신의 결과가 다른 맥락에 도착한다. 핸들러 가드(둘째 겹)와 짝이다.
   */
  isLocked?: boolean;
  onSearch: (filters: IssueFilters) => void;
  /** 조건 칩의 ×. 그 조건 하나만 풀고 곧바로 다시 조회한다. **기간은 들어오지 않는다.** */
  onRemoveFilter: (key: RemovableIssueChipKey) => void;
  onReset: () => void;
  /** [조건 더보기] 옆에 둘 갱신 아이콘. */
  refreshSlot?: ReactNode;
}

/**
 * 처리 이력 조회 조건 줄.
 *
 * 트리거 모델은 「모아서 적용, 해제는 즉시」다 — 조건을 고치는 동안 조회가 나가면 반쯤 지운
 * 검색어로 요청이 나간다. 「조회」를 누를 때만 주소가 바뀌고 그때 조회된다.
 *
 * **창고 조건이 없다.** 계약의 출고 목록에 창고 조건이 있으나 이 탭의 조건 축은 **폐기 사유**이고
 * 창고는 열로만 보인다(계획 §5.5) — 조건을 늘리는 것보다 줄이는 것이 먼저다.
 *
 * **출고 유형·폐기 사유·상태 선택지는 비어 있다**(값 목록 미확정). 값을 지어내지 않고, 왜 비어
 * 있는지를 안내가 말한다. **비어 있어도 아무것도 잠기지 않는다** — 조회는 조건 없이도 열려 있다.
 *
 * **대상 조건 줄과 부품을 가른다.** 형태가 같아도 문구·주소 키·칩이 다르고, 한 부품이 둘을
 * 겸하면 한쪽 문구를 고칠 때 다른 탭이 조용히 따라 바뀐다.
 *
 * **보이는 칸은 셋이다**(C-6 · 관리웹 정리 시안 A, 2026-11-20) — 출고일 · 폐기 사유(이 탭의 조건 축) · 출고번호.
 * 출고 유형 · 상태는 「조건 더보기」에 접고, 걸린 값은 칩으로만 알린다. 「초기화」는 바뀐 것이 있을 때만 보인다.
 *
 * 이 화면 슬라이스가 소유한다 — 다른 화면 슬라이스의 같은 이름 부품을 참조하지 않는다.
 */
export const GiFilterBar = ({
  viewSwitch,
  appliedFilters,
  issueTypeOptions,
  reasonOptions,
  statusOptions,
  isLocked = false,
  onSearch,
  onRemoveFilter,
  onReset,
  refreshSlot,
}: GiFilterBarProps) => {
  const more = useFilterMore();
  const [filters, setFilters] = useState<IssueFilters>(appliedFilters);

  /*
   * 주소가 정본이다 — 뒤로가기·초기화로 주소가 **바뀌면** 편집 중인 값도 그 값으로 되돌아간다.
   *
   * **되돌림을 참조가 아니라 값으로 판정한다.** 부모는 렌더할 때마다 주소에서 값을 새로 읽으므로
   * 내용이 같아도 참조가 달라질 수 있고(조회 응답이 도착해 다시 그려질 때가 그렇다),
   * 참조로 판정하면 그때마다 사용자가 치던 값이 사라진다(`omf-mes#43`).
   */
  const {
    from: appliedFrom,
    to: appliedTo,
    issueType: appliedIssueType,
    reason: appliedReason,
    status: appliedStatus,
    q: appliedQ,
  } = appliedFilters;

  useEffect(() => {
    setFilters({
      from: appliedFrom,
      to: appliedTo,
      issueType: appliedIssueType,
      reason: appliedReason,
      status: appliedStatus,
      q: appliedQ,
    });
  }, [appliedFrom, appliedTo, appliedIssueType, appliedReason, appliedStatus, appliedQ]);

  const search = (): void => {
    onSearch(filters);
  };

  /**
   * 초기화. **자기 편집 상태를 함께 비운다.**
   *
   * 부모에게만 알리면 아직 조회하지 않은 값은 주소가 바뀌지 않아 되돌림 effect도 깨어나지
   * 않는다 — 그러면 **「초기화」를 눌렀는데 고른 기간이 그대로 남는다.**
   */
  const reset = (): void => {
    setFilters(DEFAULT_ISSUE_FILTERS);
    onReset();
  };

  const nameOf = (options: readonly SelectOption[], code: string): string =>
    options.find((option) => option.value === code)?.label ?? code;

  /* 접힌 칸(출고 유형 · 상태)의 조건만 칩으로 — 보이는 칸의 값을 칩으로 겹쳐 적지 않는다. 펼치면 칸에 값이 보인다. */
  const hiddenChips = more.isOpen
    ? []
    : toIssueFilterChips({
        /* 접힌 코드 칸의 칩은 코드 대신 선택지 이름으로 읽힌다(#360) — 거둘 때 쓰는 키는 그대로다. */
        ...appliedFilters,
        issueType: nameOf(issueTypeOptions, appliedFilters.issueType),
        status: nameOf(statusOptions, appliedFilters.status),
      }).flatMap((chip): HiddenFilterChip<RemovableIssueChipKey>[] =>
        chip.removeLabel !== null && (chip.key === 'issueType' || chip.key === 'status')
          ? [{ key: chip.key, label: chip.label, removeLabel: chip.removeLabel }]
          : [],
      );
  const isChanged = hasChangedFilters(DEFAULT_ISSUE_FILTERS, filters, appliedFilters);

  /**
   * 값 목록이 비어 있는 코드 칸은 **「전체」도 붙이지 않는다.** 고를 것이 하나도 없는데
   * 「전체」만 있으면 목록이 준비된 것처럼 보인다 — 왜 비었는지는 안내가 말한다.
   */
  const codeOptions = (options: SelectOption[]): SelectOption[] =>
    options.length === 0 ? options : [{ value: '', label: t.filters.all }, ...options];

  return (
    <>
      <div className="filter-bar">
        {viewSwitch}
        <DateRangeFields
          clearable
          startLabel={t.historyFields.periodFrom}
          endLabel={t.historyFields.periodTo}
          info={t.historyFilters.periodNote}
          placeholder={messages.common.selectDate}
          disabled={isLocked}
          from={filters.from}
          to={filters.to}
          onChange={(from, to) => {
            setFilters((prev) => ({ ...prev, from, to }));
          }}
        />

        <SelectField
          label={t.historyFields.reason}
          options={codeOptions(reasonOptions)}
          value={filters.reason}
          placeholder={reasonOptions.length === 0 ? codePlaceholder() : t.filters.all}
          disabled={isLocked}
          onChange={(value) => {
            setFilters((prev) => ({ ...prev, reason: value }));
          }}
        />

        <SearchInput
          label={t.historyFields.q}
          placeholder={t.historyFilters.qPlaceholder}
          value={filters.q}
          disabled={isLocked}
          onChange={(event) => {
            setFilters((prev) => ({ ...prev, q: event.target.value }));
          }}
          /* 엔터로도 조회된다 — 검색칸에서 엔터가 아무 일도 하지 않으면 멈춘 것으로 읽힌다. */
          onSearch={search}
          clearLabel={messages.common.clear}
        />

        {/* 조회와 초기화는 짝이라 함께 줄바꿈되게 묶고, 조건 줄 오른쪽 끝에 세운다(배치 규범 2-1 · #360). */}
        <div className="field-cell field-cell-unlabeled filter-actions-end">
          <div className="filter-actions">
            <Button disabled={isLocked} onClick={search}>
              {messages.common.search}
            </Button>
            {isChanged && (
              <Button variant="outlined" disabled={isLocked} onClick={reset}>
                {messages.common.reset}
              </Button>
            )}
            <FilterMoreButton open={more.isOpen} controlsId={more.id} onToggle={more.toggle} />
            {/* 갱신 아이콘 — [조건 더보기] 바로 옆(사용자 지시 2026-12-06). */}
            {refreshSlot}
          </div>
        </div>
      </div>

      {/* `hidden` 은 감싸는 상자에 둔다 — `.filter-bar` 의 display 가 속성을 덮는다. */}
      <div id={more.id} hidden={!more.isOpen}>
        <div className="filter-bar">
          <SelectField
            label={t.historyFields.issueType}
            options={codeOptions(issueTypeOptions)}
            value={filters.issueType}
            placeholder={issueTypeOptions.length === 0 ? codePlaceholder() : t.filters.all}
            disabled={isLocked}
            onChange={(value) => {
              setFilters((prev) => ({ ...prev, issueType: value }));
            }}
          />

          <SelectField
            label={t.historyFields.status}
            options={codeOptions(statusOptions)}
            value={filters.status}
            placeholder={statusOptions.length === 0 ? codePlaceholder() : t.filters.all}
            disabled={isLocked}
            onChange={(value) => {
              setFilters((prev) => ({ ...prev, status: value }));
            }}
          />
        </div>
      </div>

      <HiddenFilterChips open={false} chips={hiddenChips} onRemove={onRemoveFilter} />
    </>
  );
};
