import { Button, DatePicker, Icon, SearchInput } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

import { PartnerSelect } from '../partner-select';
import type { ListCondition } from './lot-list-state';
import { validatePeriod, type Period } from './period';
import type { TraceDirection } from './types';

const t = messages.traceTree;

export interface TraceFilterBarProps {
  direction: TraceDirection;
  /** 번호 풀기를 부르는 중. */
  scanning: boolean;
  /** 번호 하나(앞뒤 공백 뺌)를 스캔한 것으로 다룬다. */
  onScan: (q: string) => void;
  /** 지금 목록에 걸린 조건. 없으면 처음 값(빈 상대 · 최근 30일). */
  condition: ListCondition | null;
  defaultPeriod: Period;
  /** 상대의 역할 — 자재 기준은 공급사, 제품 기준은 고객. 선택 칸이 그 역할의 거래처만 찾는다. */
  partnerRole: 'SUPPLIER' | 'CUSTOMER';
  onSearch: (condition: ListCondition) => void;
  /**
   * [최근 목록으로]를 쓸 수 있는가 — 목록이 이미 최근이고 고른 LOT 이 없으면 막는다. `onReset` 을 주지 않으면 조회 줄에
   * 두지 않는다(목록 제목 줄로 옮김 · 사용자 결정 2026-12-06).
   */
  canReset?: boolean;
  onReset?: () => void;
  /** [최근 목록으로] 바로 뒤에 잇는 단추(엑셀 내보내기 · 사용자 지시 2026-12-05). */
  trailing?: ReactNode;
}

/**
 * 위 조건 줄(피처 015 R-7) — 번호 칸(Enter·스캔) | 공급사·고객(검색창이 든 선택 칸) + 기간 [찾기] | [최근 목록으로].
 * - 번호 칸은 DS `SearchInput` 의 Enter 로 바로 번호를 푼다(LOT 상태 조회와 같다). 풀고 나면 글자를 골라 두어 다음
 *   스캔이 덮어쓴다.
 * - 조건은 상대와 기간이 모두 있어야 찾는다. 빠진 것은 [찾기] 때 칸 아래 알린다(C-7).
 */
export const TraceFilterBar = ({
  direction,
  scanning,
  onScan,
  condition,
  defaultPeriod,
  partnerRole,
  onSearch,
  canReset = false,
  onReset,
  trailing,
}: TraceFilterBarProps) => {
  const words = direction === 'FORWARD' ? t.material : t.product;
  const [q, setQ] = useState('');
  const scanRef = useRef<HTMLInputElement>(null);
  /** 고른 상대의 `partnerId`(글자). 고르지 않았으면 빈 글자다 — 이름은 선택 칸이 번호로 푼다. */
  const [partner, setPartner] = useState('');
  const [period, setPeriod] = useState<Period>(defaultPeriod);
  const [partnerError, setPartnerError] = useState<string | null>(null);
  const [periodError, setPeriodError] = useState<string | null>(null);
  const periodId = useId();
  const periodErrorId = useId();
  const partnerErrorId = useId();
  const partnerFieldId = useId();

  /* 조건이 바뀌면(주소 · [최근 목록으로]) 칸을 그 조건으로 맞춘다. */
  const appliedKey = JSON.stringify(condition);
  useEffect(() => {
    const applied = JSON.parse(appliedKey) as ListCondition | null;
    setPartner(applied === null ? '' : String(applied.partnerId));
    setPeriod(applied === null ? defaultPeriod : { from: applied.from, to: applied.to });
    setPartnerError(null);
    setPeriodError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 적용된 조건이 바뀔 때만 맞춘다
  }, [appliedKey]);

  const scan = (raw: string) => {
    const value = raw.trim();
    if (value === '' || scanning) return;
    onScan(value);
    scanRef.current?.select();
  };

  const search = () => {
    const reason = validatePeriod(period);
    setPeriodError(reason);
    setPartnerError(partner === '' ? words.partnerRequired : null);
    if (reason !== null || partner === '') return;
    onSearch({ partnerId: Number(partner), from: period.from, to: period.to });
  };

  return (
    <div className="filter-bar trace-tree-filter" role="search" aria-label={t.filterPane}>
      <div className="field-cell trace-tree-filter-scan">
        <SearchInput
          ref={scanRef}
          fullWidth
          label={words.scanLabel}
          placeholder={words.scanPlaceholder}
          value={q}
          loading={scanning}
          clearLabel={messages.common.clear}
          onChange={(event) => setQ(event.target.value)}
          onSearch={scan}
          onClear={() => setQ('')}
        />
      </div>
      <span className="trace-tree-filter-divider" aria-hidden="true" />
      {/*
       * 상대(공급사 · 고객)는 팝업 없이 칸에서 바로 찾는다(사용자 지시 2026-11-30) — 입고 관리의 공급업체 칸처럼 펼친
       * 목록 맨 위에 검색창이 있고, 검색어는 서버로 간다. 지난 자료를 찾는 조건이라 사용 중지 거래처도 찾는다.
       */}
      <div className="field-cell trace-tree-filter-partner">
        <label className="field-label" htmlFor={partnerFieldId}>
          {words.partner}
          <span className="required-mark" aria-hidden="true">
            {' '}
            *
          </span>
        </label>
        <PartnerSelect
          id={partnerFieldId}
          includeInactive
          roleTypeCode={partnerRole}
          placeholder={words.partnerPlaceholder}
          value={partner === '' ? null : partner}
          aria-required
          invalid={partnerError !== null}
          aria-describedby={partnerError === null ? undefined : partnerErrorId}
          onChange={(value) => {
            setPartner(value);
            setPartnerError(null);
          }}
        />
        {partnerError !== null && (
          <span id={partnerErrorId} className="field-error" role="alert">
            {partnerError}
          </span>
        )}
      </div>
      <div className="field-cell trace-tree-filter-period">
        <label className="field-label" htmlFor={periodId}>
          {words.period}
          <span className="required-mark" aria-hidden="true">
            {' '}
            *
          </span>
        </label>
        <DatePicker
          id={periodId}
          mode="range"
          value={[period.from === '' ? null : period.from, period.to === '' ? null : period.to]}
          placeholder={t.periodPlaceholder}
          aria-required
          invalid={periodError !== null}
          aria-describedby={periodError === null ? undefined : periodErrorId}
          onChange={(value) => {
            setPeriod(value === null ? { from: '', to: '' } : { from: value[0], to: value[1] });
            setPeriodError(null);
          }}
        />
        {periodError !== null && (
          <span id={periodErrorId} className="field-error" role="alert">
            {periodError}
          </span>
        )}
      </div>
      <div className="field-cell field-cell-unlabeled">
        <div className="filter-actions">
          <Button leadingIcon={<Icon name="search" size={18} />} onClick={search}>
            {t.search}
          </Button>
        </div>
      </div>
      {(onReset !== undefined || trailing !== undefined) && (
        <div className="field-cell field-cell-unlabeled filter-actions-end">
          <div className="filter-actions">
            {onReset !== undefined && (
              <Button
                variant="outlined"
                leadingIcon={<Icon name="history" size={18} />}
                disabled={!canReset}
                onClick={onReset}
              >
                {t.backToRecent}
              </Button>
            )}
            {trailing}
          </div>
        </div>
      )}
    </div>
  );
};
