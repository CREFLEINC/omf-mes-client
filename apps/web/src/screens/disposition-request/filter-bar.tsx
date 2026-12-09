import { Button, Icon, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';

import { hasChangedFilters } from '../../patterns/filter-more';
import { Select } from '../../patterns/select';
import { sourceCodeOptions, stageOptions, type CodeOption } from './codes';
import { EMPTY_FILTERS, type TargetFilters } from './filters';
import type { CodeOptionSource } from './lookups';

const t = messages.dispositionRequest;

interface SelectCellProps {
  label: string;
  options: CodeOption[];
  value: string;
  wide?: boolean;
  onChange: (value: string) => void;
}

/**
 * 디자인 시스템 `Select`에는 `label` prop이 없다 — 라벨을 직접 붙이고 `htmlFor`로 잇는다(배치 규범 3).
 * 칸 아래에 안내문은 달지 않는다(사용자 지시 2026-11-29).
 */
const SelectCell = ({ label, options, value, wide, onChange }: SelectCellProps) => {
  const id = useId();
  const isPending = options.length === 0;
  const choices = isPending ? [] : [{ value: '', label: t.all }, ...options];

  return (
    <div className={wide === true ? 'field-cell wide-select' : 'field-cell'}>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <Select
        id={id}
        fitValue={wide === true}
        options={choices}
        value={value === '' && isPending ? null : value}
        placeholder={isPending ? t.codePlaceholder : t.all}
        onChange={(next) => onChange(next ?? '')}
      />
    </div>
  );
};

/**
 * 상태 칸의 선택지 — **「전체」와 「부적합 없음」 둘이다.** 의뢰 전 · 판정 대기 · 판정 완료는 서버가 대상 목록을 그 상태로
 * 걸러 주지 못해(부적합 목록은 기간이 필수다) 고를 수 없는 값을 늘어놓지 않는다. 다른 화면이 그 값을 주소에 실어 들어오면
 * 그 값만 함께 보여 무엇이 걸려 있는지 알린다 — 목록 위 알림이 까닭을 말한다.
 */
const stageChoices = (current: string): CodeOption[] =>
  stageOptions().filter((option) => option.value === 'NONE' || option.value === current);

export interface FilterBarProps {
  applied: TargetFilters;
  warehouses: CodeOptionSource;
  onApply: (filters: TargetFilters) => void;
  onReset: () => void;
}

/**
 * 조회 상자 — 원천 · 상태 · 창고 · 검색어 · [조회] [초기화] 한 줄(사용자 결정 2026-12-09 안 A). 「조건 더보기」는 없다 —
 * 창고도 같은 줄에 있다. 조건은 주소가 정본이라 여기서는 초안만 들고 「조회」때 올린다. 「초기화」는 바뀐 것이 있을 때만 보인다.
 */
export const FilterBar = ({ applied, warehouses, onApply, onReset }: FilterBarProps) => {
  const [draft, setDraft] = useState<TargetFilters>(applied);
  const { warehouseId, sourceCode, stage, q } = applied;

  useEffect(() => {
    setDraft({ warehouseId, sourceCode, stage, q });
  }, [warehouseId, sourceCode, stage, q]);

  /*
   * 초기화. **편집 중인 값도 함께 비운다** — 조회한 값이 이미 처음 값이면 주소가 바뀌지 않아
   * 되돌림 effect 가 깨어나지 않고, 치던 값이 그대로 남는다.
   */
  const reset = (): void => {
    setDraft(EMPTY_FILTERS);
    onReset();
  };

  return (
    <div className="pane po-board-filter disposition-request-filter">
      <div className="filter-bar">
        {/* 원천 — 서버가 파생하는 축이고 화면은 «거르는 축»으로만 쓴다(스펙 §5-1-1). */}
        <SelectCell
          label={t.fields.sourceCode}
          options={sourceCodeOptions()}
          value={draft.sourceCode}
          onChange={(value) => setDraft((current) => ({ ...current, sourceCode: value }))}
        />
        <SelectCell
          label={t.fields.stage}
          options={stageChoices(draft.stage)}
          value={draft.stage}
          onChange={(value) => setDraft((current) => ({ ...current, stage: value }))}
        />
        {/* 창고 — 판정 대상은 불량창고에 들어온 LOT 이라 선택지는 불량창고 목록이다. */}
        <SelectCell
          label={t.fields.warehouse}
          options={warehouses.options}
          value={draft.warehouseId}
          wide
          onChange={(value) => setDraft((current) => ({ ...current, warehouseId: value }))}
        />
        <TextField
          containerClassName="disposition-request-keyword"
          leadingIcon={<Icon name="search" size={18} />}
          label={t.fields.keyword}
          value={draft.q}
          placeholder={t.keywordPlaceholder}
          fullWidth
          onChange={(event) => setDraft((current) => ({ ...current, q: event.target.value }))}
          onKeyDown={(event) => {
            if (event.key === 'Enter') onApply(draft);
          }}
        />
        <div className="field-cell field-cell-unlabeled">
          <div className="filter-actions po-board-actions">
            <Button onClick={() => onApply(draft)}>{messages.common.search}</Button>
            {hasChangedFilters(EMPTY_FILTERS, draft, applied) && (
              <Button variant="outlined" onClick={reset}>
                {messages.common.reset}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
