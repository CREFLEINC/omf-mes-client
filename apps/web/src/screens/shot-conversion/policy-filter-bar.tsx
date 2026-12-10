import { Button, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';

import { hasChangedFilters } from '../../patterns/filter-more';
import { InfoTip } from '../../patterns/info-tip';
import { Select } from '../../patterns/select';

import { FieldLabel } from './field-label';
import type { ScopeFilter } from './scope';
import type { PolicyFilters } from './types';

const t = messages.shotConversion;

/** 조회 줄의 조건 — 기준일은 서버가 거르고, 범위는 받은 목록을 화면이 거른다. */
export interface BoardFilters extends PolicyFilters {
  scope: ScopeFilter;
}

/**
 * 처음 조건. 기준일을 비운 채로 시작한다 — 끝난 정책이 곧 이력이라 감추지 않는다(2026-12-11 사용자 결정 「종료까지 전체」).
 */
export const DEFAULT_BOARD_FILTERS: BoardFilters = { effectiveOn: '', scope: '' };

const SCOPE_OPTIONS: { value: ScopeFilter; label: string }[] = [
  { value: '', label: t.board.scopeAny },
  { value: 'itemId', label: t.scope.itemId },
  { value: 'processId', label: t.scope.processId },
  { value: 'plantId', label: t.scope.plantId },
  { value: 'businessUnitId', label: t.scope.businessUnitId },
  { value: 'ALL', label: t.board.scopeAll },
];

export interface PolicyFilterBarProps {
  appliedFilters: BoardFilters;
  onApplyFilters: (next: BoardFilters) => void;
  /** 조회 줄 끝 [적용 확인] — 툴 · 품목 · 공정으로 어느 정책이 걸리는지 묻는 창을 연다. */
  onOpenPreview: () => void;
}

/**
 * 조회 줄 — 기준일 · 범위 · [조회] · ⓘ(겹칠 때의 규칙), 오른쪽 끝 [적용 확인](입고 관리 짜임 · 2026-12-11 안 A).
 */
export const PolicyFilterBar = ({
  appliedFilters,
  onApplyFilters,
  onOpenPreview,
}: PolicyFilterBarProps) => {
  const effectiveOnId = useId();
  const scopeId = useId();
  const [draft, setDraft] = useState<BoardFilters>(appliedFilters);
  const { effectiveOn: appliedEffectiveOn, scope: appliedScope } = appliedFilters;

  /* 밖에서 조건이 되돌려지면(빈 목록의 초기화) 초안도 따라간다. */
  useEffect(() => {
    setDraft({ effectiveOn: appliedEffectiveOn, scope: appliedScope });
  }, [appliedEffectiveOn, appliedScope]);

  const reset = (): void => {
    setDraft(DEFAULT_BOARD_FILTERS);
    onApplyFilters(DEFAULT_BOARD_FILTERS);
  };

  return (
    <div className="filter-bar shot-conversion-filter">
      <div className="field-cell shot-conversion-date-field">
        {/* 비우면 끝난 정책까지 본다는 뜻은 라벨 옆 ⓘ 로. */}
        <FieldLabel
          htmlFor={effectiveOnId}
          label={t.ratioList.effectiveOnLabel}
          info={t.ratioList.effectiveOnNote}
        />
        <TextField
          id={effectiveOnId}
          type="date"
          value={draft.effectiveOn}
          onChange={(event) => setDraft((prev) => ({ ...prev, effectiveOn: event.target.value }))}
        />
      </div>
      <div className="field-cell shot-conversion-scope-field">
        <span className="field-label">
          <label htmlFor={scopeId}>{t.board.scopeLabel}</label>
        </span>
        <Select
          id={scopeId}
          plain
          options={SCOPE_OPTIONS}
          value={draft.scope}
          onChange={(value) => setDraft((prev) => ({ ...prev, scope: value as ScopeFilter }))}
        />
      </div>
      {/* 조회와 초기화는 짝이라 함께 줄바꿈되게 묶는다(배치 규범 2-1). */}
      <div className="filter-actions field-cell-unlabeled">
        <Button variant="filled" onClick={() => onApplyFilters(draft)}>
          {messages.common.search}
        </Button>
        {hasChangedFilters(DEFAULT_BOARD_FILTERS, draft, appliedFilters) && (
          <Button variant="outlined" onClick={reset}>
            {messages.common.reset}
          </Button>
        )}
        {/* 겹치는 것이 정상이다 — 공장 기본 위에 품목 예외를 얹는다. 겹칠 때의 규칙은 ⓘ 로. */}
        <InfoTip text={t.ratioList.overlapNote} />
      </div>
      <div className="field-cell field-cell-unlabeled shot-conversion-preview-open">
        <Button variant="outlined" onClick={onOpenPreview}>
          {t.board.previewAction}
        </Button>
      </div>
    </div>
  );
};
