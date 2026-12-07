import { Button, Icon, IconButton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useCallback, useEffect, useId, useRef, useState } from 'react';

import { DateRangeFields } from '../../patterns/date-range-fields';
import { Select } from '../../patterns/select';
import { FieldLabel } from './field-label';
import {
  MAX_PERIOD_DAYS,
  QUICK_PERIODS,
  periodProblemOf,
  quickPeriodOf,
  type DashboardFilters,
  type PeriodProblem,
  type QuickPeriod,
} from './filters';

/** 범위가 겹칠 때 이름을 고르는 순서 — 기본 기간(이번 달)이 먼저다. */
const QUICK_MATCH_ORDER: readonly QuickPeriod[] = [
  'thisMonth',
  ...QUICK_PERIODS.filter((quick) => quick !== 'thisMonth'),
];

const t = messages.dashboard;

export interface DashboardFilterBarProps {
  /** 주소에 반영된(= 조회에 쓰인) 조건. 기간 두 칸을 고치는 동안의 초안만 이 부품이 따로 든다. */
  filters: DashboardFilters;
  onChange: (filters: DashboardFilters) => void;
  onRefresh: () => void;
  /** 재조회 중(수동 · 자동 모두). 그동안 「갱신」을 막는다 — 같은 요청을 겹쳐 보내지 않는다. */
  isRefreshing: boolean;
  /** 공장 시각의 오늘(YYYY-MM-DD) — 빠른 선택과 미래 날짜 막기에만 쓴다. */
  today: string;
  /** 서버가 기간을 거절한 이유(400 field dateFrom · dateTo). 없으면 `undefined`. */
  periodError?: string;
}

const problemText = (problem: PeriodProblem): string => {
  switch (problem) {
    case 'order':
      return t.filters.periodOrder;
    case 'tooLong':
      return t.filters.periodTooLong(MAX_PERIOD_DAYS);
    case 'future':
      return t.filters.periodFuture;
  }
};

/**
 * 기준 조건 — **접힌 기간 단추와 갱신 아이콘뿐이다**(사용자 지시 2026-12-05). 탭 줄 오른쪽 끝에 놓이고, 기간 단추를
 * 누르면 아래로 기간 칸(드롭다운 + 두 날짜)이 펼쳐진다. 빠른 항목을 고르거나 바깥을 누르거나 Esc 면 접힌다.
 * 공장 칸은 걷었다 — 데이터 범위가 공장 하나인 사용자는 화면이 그 공장으로 묻는다(`screen.tsx`).
 *
 * ⭐ **고르는 즉시 반영한다.** 형제 조회 화면들은 「모아서 적용」(조회 버튼)인데 여기는 다르다:
 * 자유 입력 칸이 없고 컨트롤이 둘뿐이라, 고르고 나서 다시 「조회」를 눌러야 하는 것은 한 걸음이
 * 남는 것이지 오조작을 막아 주지 않는다. 편집 중인 값을 따로 들지 않으므로 주소와 화면이
 * 어긋나는 갈래 자체가 생기지 않는다.
 *
 * 「갱신」은 조건을 바꾸는 것이 아니라 **같은 조건을 다시 묻는** 버튼이다. 테두리 · 글자 없이 아이콘만 두고,
 * 곁에 적던 「N분마다 자동 갱신 · 마지막 갱신 …」 안내도 걷었다(사용자 지시 2026-12-05). 갱신에 실패하면
 * 화면 위 오류 배너가 알린다.
 *
 * 이 화면 슬라이스가 소유한다 — 다른 화면 슬라이스의 같은 이름 부품을 참조하지 않는다.
 */
export const DashboardFilterBar = ({
  filters,
  onChange,
  onRefresh,
  isRefreshing,
  today,
  periodError,
}: DashboardFilterBarProps) => {
  const periodId = useId();
  const panelId = `${periodId}-panel`;
  /* 기간 칸은 접힌 채로 들어온다(사용자 지시 2026-12-05). */
  const [open, setOpen] = useState(false);
  /*
   * 바깥 누름 판정 — 펼친 칸 안의 누름(DS 드롭다운 · 달력이 화면 다른 곳에 그려져도 React 트리로는 안쪽이다)은
   * 캡처 단계에서 표시해 두고, 문서에 닿은 누름 중 표시가 없는 것만 바깥으로 친다.
   */
  const pressedInside = useRef(false);
  const periodNoteId = `${periodId}-note`;
  /* 고를 수 없는 기간(92일 초과 등)을 골랐을 때의 안내 — 조회하지 않고 칸 옆에 남긴다. */
  const [problem, setProblem] = useState<PeriodProblem | null>(null);
  /* 「직접 지정」을 고른 상태 — 지금 기간이 빠른 항목과 같아도 달력을 켜 둔다. */
  const [customPicked, setCustomPicked] = useState(false);
  /*
   * 두 칸을 고치는 동안의 초안 — 한 칸만 바꾼 값은 여기 들고 있다가 두 값이 맞는 기간이 될 때만 적용한다
   * (종전 기간 달력이 두 날을 다 고른 뒤 한 번 적용하던 것과 같다). 맞지 않으면 버리지 않고 안내만 한다.
   */
  const [draft, setDraft] = useState<{ from: string; to: string } | null>(null);
  const shownFrom = filters.dateFrom === '' ? today : filters.dateFrom;
  const shownTo = filters.dateTo === '' ? today : filters.dateTo;
  const periodNote = problem === null ? periodError : problemText(problem);
  /*
   * 주소의 기간이 빠른 항목과 정확히 같으면 그 항목, 아니면 「직접 지정」. 기본 기간 「이번 달」을 먼저 맞춘다 —
   * 1일에는 「오늘」, 7일에는 「최근 7일」과 범위가 같아 기본 기간이 다른 이름으로 보였다.
   */
  const matchedQuick = QUICK_MATCH_ORDER.find((quick) => {
    const [from, to] = quickPeriodOf(quick, today);

    return from === shownFrom && to === shownTo;
  });
  const selected: QuickPeriod | 'custom' =
    customPicked || matchedQuick === undefined ? 'custom' : matchedQuick;

  const applyPeriod = (from: string, to: string): void => {
    const found = periodProblemOf(from, to, today);
    setProblem(found);
    if (found === null) {
      setDraft(null);
      onChange({ ...filters, dateFrom: from, dateTo: to });
    }
  };

  /* 칸 하나를 바꿨을 때 — 초안에 담고, 두 값이 모두 있을 때만 적용을 시도한다. */
  const editPeriod = (from: string, to: string): void => {
    setDraft({ from, to });
    if (from === '' || to === '') return;
    applyPeriod(from, to);
  };

  /* 접을 때는 고치던 초안 · 안내를 버린다 — 다시 펴면 적용된 기간에서 시작한다. */
  const close = useCallback((): void => {
    setOpen(false);
    setDraft(null);
    setProblem(null);
    setCustomPicked(false);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    /* 펼친 누름이 남긴 표시는 지운다 — 다음 누름부터 판정한다. */
    pressedInside.current = false;
    const onPointerDown = (): void => {
      if (!pressedInside.current) close();
      pressedInside.current = false;
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !event.defaultPrevented) close();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, close]);

  /* 서버가 기간을 거절하면 펼쳐 이유를 보인다 — 접힌 채면 왜 숫자가 안 오는지 모른다. */
  useEffect(() => {
    if (periodError !== undefined) setOpen(true);
  }, [periodError]);

  /* 접힌 단추의 글 — 빠른 항목이면 그 이름(「이번 달」), 아니면 날짜 범위. */
  const summary =
    matchedQuick === undefined ? `${shownFrom} ~ ${shownTo}` : t.filters.quick[matchedQuick];

  return (
    <div className="dashboard-toolbar">
      <div
        className="dashboard-period-fold"
        onPointerDownCapture={() => {
          pressedInside.current = true;
        }}
      >
        <Button
          variant="text"
          size="sm"
          className="dashboard-period-toggle"
          leadingIcon={<Icon name="calendar_month" size={18} />}
          trailingIcon={<Icon name={open ? 'expand_less' : 'expand_more'} size={18} />}
          aria-label={t.filters.periodButton(summary)}
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          onClick={() => {
            if (open) close();
            else setOpen(true);
          }}
        >
          {summary}
        </Button>
        {open && (
          <div
            id={panelId}
            className="filter-bar dashboard-filter-bar dashboard-period-panel"
            role="group"
            aria-label={t.filters.period}
          >
            {/*
             * ⭐ 기간(사용자 확정 2026-10-16) — DS 드롭다운(오늘 · 어제 · 최근 7일 · 이번 달 · 직접 지정) + DS 기간 달력
             * (「직접 지정」일 때만 켬). 기본은 이번 달이다(사용자 지시 2026-12-05 · `screen.tsx`). 미래 날짜는 달력이
             * 막고(`max`), 92일 초과는 고른 뒤 칸 옆에 안내하고 조회하지 않는다. 서버가 거절한 이유(400)도 같은 자리에 선다.
             */}
            <div className="field-cell dashboard-period-cell">
              <FieldLabel htmlFor={periodId} label={t.filters.period} />
              <div className="dashboard-period">
                <Select
                  id={periodId}
                  className="dashboard-period-select"
                  options={[...QUICK_PERIODS, 'custom' as const].map((key) => ({
                    value: key,
                    label: key === 'custom' ? t.filters.customPeriod : t.filters.quick[key],
                  }))}
                  value={selected}
                  onChange={(value) => {
                    if (value === 'custom') {
                      setCustomPicked(true);
                      return;
                    }
                    const quick = QUICK_PERIODS.find((key) => key === value);
                    if (quick === undefined) return;
                    setCustomPicked(false);
                    const [from, to] = quickPeriodOf(quick, today);
                    applyPeriod(from, to);
                    /* 빠른 항목은 고르면 끝이다 — 접는다. */
                    setOpen(false);
                  }}
                />
                {/*
                 * 시작일 · 종료일 두 칸 — 「직접 지정」일 때만 켠다. 다른 항목이면 꺼진 채 그 항목이 계산한 기간을 그대로 보인다.
                 */}
                <DateRangeFields
                  hideLabels
                  startLabel={messages.common.startDate}
                  endLabel={messages.common.endDate}
                  max={today}
                  from={draft?.from ?? shownFrom}
                  to={draft?.to ?? shownTo}
                  disabled={selected !== 'custom'}
                  invalid={periodNote !== undefined}
                  describedBy={periodNote === undefined ? undefined : periodNoteId}
                  onChange={editPeriod}
                />
              </div>
              {periodNote !== undefined && (
                <span id={periodNoteId} className="field-error" role="alert">
                  {periodNote}
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/*
       * 갱신 아이콘 하나(사용자 지시 2026-12-05). 재조회 중(수동 · 자동 모두)에는 막고 아이콘을 돌린다 —
       * 자동 갱신이 도는 순간에 눌러도 요청이 겹치지 않는다.
       */}
      <IconButton
        icon="refresh"
        className="dashboard-refresh-button"
        aria-label={t.filters.refresh}
        title={t.filters.refresh}
        aria-busy={isRefreshing}
        disabled={isRefreshing}
        onClick={onRefresh}
      />
    </div>
  );
};
