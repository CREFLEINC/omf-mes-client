import {
  Button,
  Chip,
  type Column,
  EmptyState,
  SkeletonText,
  Table,
  TextField,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useEffect, useId, useState } from 'react';

import { hasChangedFilters } from '../../patterns/filter-more';
import { InfoTip } from '../../patterns/info-tip';

import { endAvailability } from './end-policy';
import { FieldLabel } from './field-label';
import { defaultPolicyFilters } from './options';
import { formulaText, isEnded, periodText, scopeText, type ScopeLookups } from './scope';
import type { OperationPolicy, PolicyFilters } from './types';

const t = messages.shotConversion;

export interface RatioListPaneProps {
  items: OperationPolicy[];
  isLoading: boolean;
  /** 전체 건수. 받은 것보다 크면 목록이 잘린 것이다 */
  total: number | null;
  appliedFilters: PolicyFilters;
  onApplyFilters: (next: PolicyFilters) => void;
  lookups: ScopeLookups;
  /** 종료 여부를 재는 기준. **밖에서 받는다** — 안에서 읽으면 시험이 붙들 수 없다 */
  today: string;
  onAdd: () => void;
  onEdit: (policy: OperationPolicy) => void;
  /** 정책을 끝낸다 — 지우는 것이 아니라 유효 종료일을 정하는 일이다 */
  onEnd: (policy: OperationPolicy) => void;
  loadError: ReactNode;
}

/**
 * 비율 정책 표.
 *
 * ⛔ **여기서 「무엇이 이기는가」를 판정하지 않는다** — 그 답은 서버가 준다. 표는 **어떤
 * 정책들이 있는가**를 보이고, 겹칠 때의 규칙을 곁에 적어 둔다.
 */
export const RatioListPane = ({
  items,
  isLoading,
  total,
  appliedFilters,
  onApplyFilters,
  lookups,
  today,
  onAdd,
  onEdit,
  onEnd,
  loadError,
}: RatioListPaneProps) => {
  const effectiveOnId = useId();
  const [draft, setDraft] = useState<string>(appliedFilters.effectiveOn);
  const { effectiveOn: appliedEffectiveOn } = appliedFilters;

  /* 밖에서 조건이 되돌려지면(초기화) 초안도 그것을 따라간다. */
  useEffect(() => {
    setDraft(appliedEffectiveOn);
  }, [appliedEffectiveOn]);

  /*
   * ⛔ **초안을 손으로 거둔다 — 위 효과에 맡기지 않는다.** 효과는 «적용된 값이 달라졌을 때»만
   * 돈다. 적용된 기준일이 이미 비어 있는데 칸에만 날짜가 남아 있으면 효과가 돌지 않아 칸이
   * 그대로 남고, 그 상태로 「조회」를 누르면 거둔 줄 알았던 조건이 되살아난다.
   */
  const resetAll = (): void => {
    setDraft(defaultPolicyFilters.effectiveOn);
    onApplyFilters(defaultPolicyFilters);
  };

  const columns: Column<OperationPolicy>[] = [
    {
      key: 'scope',
      header: t.fields.scope,
      /* 범위가 곧 여는 손잡이다 — 줄마다 단추를 세우면 표가 조작으로 덮인다. */
      render: (row) => (
        <button type="button" className="link-cell" onClick={() => onEdit(row)}>
          {scopeText(row, lookups)}
        </button>
      ),
    },
    {
      key: 'valueNumeric',
      header: t.fields.ratio,
      width: '92px',
      align: 'end',
      render: (row) => row.valueNumeric ?? t.fields.notRecorded,
    },
    {
      key: 'period',
      header: t.fields.period,
      align: 'center',
      width: '240px',
      /*
       * ⭐ **끝난 정책을 감추지 않고 표식을 붙인다** — 이 화면에는 지우는 길이 없어
       * 끝난 것이 곧 이력이다. 감추면 「왜 지금 값이 이것인지」를 되짚을 수 없다.
       *
       * ⛔ **표식을 «범위» 칸에 붙이지 않는다.** 범위는 축을 이어 만든 조립된 문장이고 값
       * 이름에 괄호가 들어갈 수 있어, 거기 붙이면 값 이름의 일부로 읽힌다. 끝났다는 것은
       * «기간»의 성질이다.
       */
      render: (row) => (
        <>
          {periodText(row)}
          {isEnded(row, today) && (
            <>
              {' '}
              <Chip variant="status" status="idle">
                {t.ratioList.ended}
              </Chip>
            </>
          )}
        </>
      ),
    },
    {
      key: 'formula',
      header: t.fields.formula,
      width: '128px',
      /* 값이 없으면 식을 지어내지 않는다 — 없다는 사실을 그대로 밝힌다(G-9). */
      render: (row) => formulaText(row) ?? t.fields.notRecorded,
    },
    {
      key: 'end',
      header: '',
      align: 'center',
      width: '116px',
      /*
       * ⭐ **못 하면 감추지 않고 사유와 함께 잠근다**(공유계약 G-2) — 감추면 「왜 이 줄에는
       * 종료가 없지」가 되고 그 답이 화면에 없다.
       *
       * 접근 이름에 대상을 담는다 — 줄이 여럿일 때 「정책 종료」만으로는 어느 것인지 모른다.
       */
      render: (row) => {
        const availability = endAvailability(row);

        return (
          <Button
            variant="outlined"
            size="sm"
            onClick={() => onEnd(row)}
            disabled={!availability.can}
            aria-label={t.end.label(scopeText(row, lookups))}
            title={availability.reason ?? undefined}
          >
            {t.end.action}
          </Button>
        );
      },
    },
  ];

  const emptySlot =
    appliedFilters.effectiveOn === '' ? (
      <EmptyState
        size="sm"
        live
        title={t.ratioList.emptyTitle}
        description={t.ratioList.emptyDescription}
      />
    ) : (
      <EmptyState
        size="sm"
        live
        title={t.ratioList.noMatchTitle}
        description={t.ratioList.noMatchDescription}
        action={
          <Button variant="outlined" onClick={resetAll}>
            {messages.common.reset}
          </Button>
        }
      />
    );

  const listSlot = (): ReactNode => {
    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.ratioList.loading}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <div className="wide-table shot-conversion-table shot-conversion-policy-table">
        <Table
          density="compact"
          caption={<span className="shot-conversion-table-caption">{t.ratioList.paneTitle}</span>}
          columns={columns}
          rows={items}
          getRowId={(row) => String(row.operationPolicyId)}
          empty={emptySlot}
        />
      </div>
    );
  };

  const truncated = total !== null && total > items.length;

  /*
   * 상자(`비율 정책` 구획)와 제목 줄(이름 · 건수 · 목록 접기)은 화면이 목록 자리에 세운다(#350) — 여기는 그 안의
   * 기준일 줄과 표만.
   */
  return (
    <>
      <div className="filter-bar shot-conversion-policy-filter">
        <div className="field-cell">
          {/* 비우면 끝난 정책까지 본다는 뜻은 라벨 옆 ⓘ 로(관리웹 정리 시안 A). */}
          <FieldLabel
            htmlFor={effectiveOnId}
            label={t.ratioList.effectiveOnLabel}
            info={t.ratioList.effectiveOnNote}
          />
          <TextField
            id={effectiveOnId}
            type="date"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
        </div>
        {/* 규범 2-1 — 뜻이 짝인 액션이 줄바꿈으로 갈라지지 않게 한 덩어리로 묶는다. */}
        <div className="field-cell field-cell-unlabeled filter-actions-end">
          <div className="filter-actions">
            <Button onClick={() => onApplyFilters({ effectiveOn: draft })}>
              {messages.common.search}
            </Button>
            {/* 「초기화」는 편집 중이거나 적용된 기준일이 처음 값과 다를 때만 보인다(C-6). */}
            {hasChangedFilters(defaultPolicyFilters, { effectiveOn: draft }, appliedFilters) && (
              <Button variant="outlined" onClick={resetAll}>
                {messages.common.reset}
              </Button>
            )}
            <span className="inspection-standard-filter-divider" aria-hidden />
            <Button variant="outlined" onClick={onAdd}>
              {t.actions.addPolicy}
            </Button>
            {/*
             * ⭐ **겹치는 것이 정상이다** — 공장 기본 위에 품목 예외를 얹는 것이 이 표의 쓰임이다.
             * 겹칠 때의 규칙은 ⓘ 로 둔다(관리웹 정리 시안 A). 제목은 목록 제목 줄로 갔으니 이 줄 끝에 선다.
             */}
            <InfoTip text={t.ratioList.overlapNote} />
          </div>
        </div>
      </div>

      {truncated && total !== null && (
        <p className="field-note" role="status">
          {t.ratioList.listTruncated(items.length, total)}
        </p>
      )}

      {listSlot()}
    </>
  );
};
