import { Button, Checkbox, Icon, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useState, type FormEvent } from 'react';

import { hasChangedFilters } from '../../patterns/filter-more';
import { EMPTY_FILTERS, type QueueFilters } from './filters';
import { ItemFilterField } from './item-filter-field';
import {
  EMPTY_DRAFT,
  hasError,
  toDraft,
  type DraftFilters,
  toFilters,
  validateDraft,
  type QueueDraft,
} from './queue-draft';
import { SupplierFilterField } from './supplier-filter-field';

/**
 * 좌측 검사 대기 큐의 조건 줄 — **품목·공급사·의뢰번호 셋뿐이다.**
 *
 * ⭐ 검사 유형과 「아직 안 끝난 것만」은 여기 없다. 조건이 아니라 **이 화면이 무엇인지의
 * 정의**라서 `filters.ts` 가 고정 축으로 늘 싣는다 — 끄고 켤 수 있는 것처럼 보이면 안 된다.
 *
 * ⛔ **번호가 아닌 값을 조용히 무시하지 않는다.** 무시하면 사용자는 자기가 좁혔다고 믿는데
 * 결과는 좁혀지지 않은 상태가 된다. 칸마다 따로 잡아 **멀쩡한 칸까지 고치라고 하지 않는다.**
 * 이제 품목·공급사는 골라서 넣으므로 이 오류는 **주소를 손으로 고친 자리**에서만 선다.
 *
 * ⛔ **사용자에게 내부 번호를 치라고 하지 않는다**(omf-all-around#40). 품목·공급사 칸은
 * `inputMode="numeric"` 으로 번호를 받고 있었다 — 품목 `12588`·거래처 `1063` 을 외우는
 * 검사자는 없다. 품목은 공용 선택 창으로, 공급사는 같은 모양의 검색 창으로 고른다(#133).
 *
 * 이 화면이 소유한다 — 다른 화면 슬라이스의 같은 이름 부품을 참조하지 않는다.
 */

const t = messages.iqcInspection.filters;

export interface QueueFilterBarProps {
  /** 주소가 담은 조건. **정본이다** — 편집 중이던 값도 이것이 바뀌면 따라 되돌아간다 */
  appliedFilters: QueueFilters;
  onSearch: (filters: DraftFilters) => void;
  /** 「대기·진행만 보기」를 켜고 끄면 **바로 조회한다**(#185 · OQC · PQC 와 같다). */
  onTogglePendingOnly: (pendingOnly: boolean) => void;
  onReset: () => void;
  /** 「대기·진행만 보기」를 이 줄에 둔다(기본). 부품 IQC 화면은 「오늘 입고」 옆에 따로 둔다(#225). */
  showPendingOnly?: boolean;
}

export const QueueFilterBar = ({
  appliedFilters,
  onSearch,
  onTogglePendingOnly,
  onReset,
  showPendingOnly = true,
}: QueueFilterBarProps) => {
  const [draft, setDraft] = useState<QueueDraft>(() => toDraft(appliedFilters));
  const [showErrors, setShowErrors] = useState(false);

  /*
   * 주소가 정본이다 — 뒤로가기·초기화로 주소가 **바뀌면** 편집 중인 값도 그 값으로 되돌아간다.
   *
   * **되돌림을 참조가 아니라 값으로 판정한다.** 부모는 렌더할 때마다 주소에서 값을 새로 읽으므로
   * 내용이 같아도 참조가 달라질 수 있고(조회 응답이 도착해 다시 그려질 때가 그렇다),
   * 참조로 판정하면 그때마다 사용자가 치던 값이 사라진다.
   */
  const { itemId, supplierId, keyword } = appliedFilters;

  useEffect(() => {
    setDraft(toDraft({ itemId, supplierId, keyword }));
    setShowErrors(false);
  }, [itemId, supplierId, keyword]);

  const errors = validateDraft(draft);

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();

    /* 틀린 값을 실어 보내지 않는다. 그 대신 어느 칸이 틀렸는지 보인다. */
    if (hasError(errors)) {
      setShowErrors(true);
      return;
    }

    setShowErrors(false);
    onSearch(toFilters(draft));
  };

  /**
   * 초기화. **자기 편집 상태를 함께 비운다.**
   *
   * 부모에게만 알리면 아직 조회하지 않은 값은 주소가 바뀌지 않아 되돌림 effect 도 깨어나지
   * 않는다 — 그러면 **「초기화」를 눌렀는데 치던 값이 그대로 남는다.**
   */
  const reset = (): void => {
    setDraft(EMPTY_DRAFT);
    setShowErrors(false);
    onReset();
  };

  const errorOf = (invalid: boolean) => (showErrors && invalid ? t.identifierInvalid : undefined);

  /*
   * 「초기화」는 바뀐 것이 있을 때만 보인다(C-6) — 치던 값이나 조회에 쓰인 값(탭 줄 상태 칩 · 「대기·진행만 보기」 포함)이
   * 처음 값과 다를 때. 초기화가 그 모두를 처음으로 되돌리기 때문이다.
   */
  const isChanged =
    hasChangedFilters(EMPTY_DRAFT, draft) || hasChangedFilters(EMPTY_FILTERS, appliedFilters);

  return (
    <form className="filter-bar" onSubmit={submit}>
      <ItemFilterField
        /* IQC 는 들어오는 자재를 검사한다 — 제품 유형은 고를 일이 없다(사용자 지시 2026-10-30). */
        excludeItemTypeCodes={['FINISHED']}
        value={draft.item}
        onChange={(value) => {
          setDraft({ ...draft, item: value });
        }}
      />
      <SupplierFilterField
        value={draft.supplier}
        onChange={(value) => {
          setDraft({ ...draft, supplier: value });
        }}
      />
      <TextField
        leadingIcon={<Icon name="search" size={18} />}
        label={t.keyword}
        placeholder={t.keywordPlaceholder}
        value={draft.keyword}
        onChange={(event) => setDraft({ ...draft, keyword: event.target.value })}
      />
      {showPendingOnly && (
        <div className="field-cell field-cell-unlabeled iqc-inspection-pending-only">
          <Checkbox
            checked={appliedFilters.pendingOnly}
            onChange={(event) => onTogglePendingOnly(event.target.checked)}
          >
            {messages.common.inspectionHub.pendingOnly}
          </Checkbox>
        </div>
      )}
      {/* 조회·초기화는 한 덩어리로 그 줄의 오른쪽 끝에 선다(줄이 바뀌어도 그 줄의 끝). */}
      <div className="filter-actions field-cell-unlabeled iqc-inspection-filter-actions">
        {/* 조회는 이 줄의 주 동작 — 주 색(filled · 빨강)으로(#133 · 담당자 지시). */}
        <Button type="submit" variant="filled">
          {t.apply}
        </Button>
        {isChanged && (
          <Button type="button" variant="outlined" onClick={reset}>
            {t.reset}
          </Button>
        )}
      </div>
    </form>
  );
};
