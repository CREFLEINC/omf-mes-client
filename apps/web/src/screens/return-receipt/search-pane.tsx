import { Button, Icon, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';

import { DateRangeFields } from '../../patterns/date-range-fields';
import { hasChangedFilters } from '../../patterns/filter-more';
import { isUsable, type SearchFilters } from './filters';
import type { CodeOptionSource } from './lookups';
import { SelectField } from './select-field';

const t = messages.returnReceipt;

export interface SearchPaneProps {
  applied: SearchFilters;
  /** 처음 값(최근 한 달) — 「초기화」가 되돌리는 값이고, 이 값과 다를 때만 「초기화」가 보인다. */
  defaults: SearchFilters;
  customers: CodeOptionSource;
  isDirect: boolean;
  onApply: (filters: SearchFilters) => void;
  onReset: () => void;
  /** 원 출하 없이 등록 — 못 찾는 것이 정상이라 항상 열려 있다(§5-3). */
  onDirect: () => void;
}

/**
 * 조회 상자 — 출하 기간 · 고객 · 검색어 · [조회] [초기화], 오른쪽 끝에 [원 출하 없이 등록](사용자 결정 2026-12-09 안 A).
 * **기간은 비울 수 없다**(L-3). 조건은 주소가 정본이라 여기서는 초안만 들고 「조회」때 올린다.
 *
 * 검색어는 출하번호 · 지시서 번호 · 고객만 찾는다 — LOT 번호는 찾지 못해 흐린 문구에서 뺐다.
 */
export const SearchPane = ({
  applied,
  defaults,
  customers,
  isDirect,
  onApply,
  onReset,
  onDirect,
}: SearchPaneProps) => {
  const periodId = useId();
  const periodNoteId = `${periodId}-note`;
  const [draft, setDraft] = useState<SearchFilters>(applied);
  const { customerId, from, to, q } = applied;

  useEffect(() => {
    setDraft({ customerId, from, to, q });
  }, [customerId, from, to, q]);

  /*
   * 초기화. **편집 중인 값도 함께 되돌린다** — 조회한 값이 이미 처음 값이면 주소가 바뀌지 않아
   * 되돌림 effect 가 깨어나지 않고, 치던 값이 그대로 남는다.
   */
  const reset = (): void => {
    setDraft(defaults);
    onReset();
  };

  return (
    <div className="pane po-board-filter return-receipt-filter">
      <div className="filter-bar">
        {/* 칸 아래에는 막혔을 때만 이유를 적는다 — 평소에는 안내문이 없다. */}
        <DateRangeFields
          required
          startLabel={t.fields.shipDateFrom}
          endLabel={t.fields.shipDateTo}
          placeholder={messages.common.selectDate}
          describedBy={isUsable(draft) ? undefined : periodNoteId}
          from={draft.from}
          to={draft.to}
          onChange={(from, to) => setDraft((current) => ({ ...current, from, to }))}
          note={
            !isUsable(draft) && (
              <span id={periodNoteId} className="field-note">
                {draft.from === '' || draft.to === ''
                  ? t.search.periodRequired
                  : t.search.periodReversed}
              </span>
            )
          }
        />
        <SelectField
          fitValue
          label={t.fields.customer}
          options={[{ value: '', label: t.all }, ...customers.options]}
          value={draft.customerId}
          placeholder={t.all}
          onChange={(value) => setDraft((current) => ({ ...current, customerId: value }))}
          wide
        />
        <TextField
          containerClassName="return-receipt-keyword"
          leadingIcon={<Icon name="search" size={18} />}
          label={t.fields.keyword}
          value={draft.q}
          placeholder={t.keywordPlaceholder}
          fullWidth
          onChange={(event) => setDraft((current) => ({ ...current, q: event.target.value }))}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && isUsable(draft)) onApply(draft);
          }}
        />
        <div className="field-cell field-cell-unlabeled">
          <div className="filter-actions po-board-actions">
            <Button disabled={!isUsable(draft)} onClick={() => onApply(draft)}>
              {t.actions.search}
            </Button>
            {hasChangedFilters(defaults, draft, applied) && (
              <Button variant="outlined" onClick={reset}>
                {t.actions.reset}
              </Button>
            )}
          </div>
        </div>
        {/* 원 출하를 못 찾았을 때 가는 길 — 조회 줄 오른쪽 끝에 늘 있다. 눌린 채면 오른쪽이 LOT 번호 입력으로 바뀐다. */}
        <div className="field-cell field-cell-unlabeled filter-actions-end">
          <Button variant="outlined" aria-pressed={isDirect} onClick={onDirect}>
            {t.actions.withoutShipment}
          </Button>
        </div>
      </div>
    </div>
  );
};
