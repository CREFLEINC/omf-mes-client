import { Icon } from '@crefle/web-ui';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { dotDate } from './board-period';
import { useDistributionCalendar } from './distribution-calendar-query';
import { lineShiftTakenBy, useTakenLineShifts } from './line-day-plans';
import { isPastPlanningDate, pastPlanningDateMessage } from './planning-date-policy';
import { planningDayKey, planningDayMessage, usePlanningDays } from './planning-working-days';
import { formatQty } from './process-model';
import type { StandardCycle } from './segmented-distribution-model';

/** 판에서 고른 빈 칸 — 날 · 생산 라인 · 교대. */
export interface PlanSlot {
  planDate: string;
  lineId: string;
  lineName: string;
  shiftId: string;
  shiftName: string;
}

/** 말풍선 색 — 안내 · 경고(넣을 수는 있다) · 막힘. */
type Tone = 'info' | 'warn' | 'error';

/* 칸보다 좁게 그리지 않는다 — 월 보기 칸(약 30px)에서도 수량과 [✓]가 들어간다. */
const MIN_WIDTH = 132;
const MIN_HEIGHT = 30;
const GAP = 8;

/**
 * 판의 빈 칸 입력(사용자 결정 2026-12-03 「수동 입력 C안」) — 창 없이 누른 칸이 바로 입력 칸이 된다.
 *
 * 칸 위에 같은 자리 · 같은 크기로 겹쳐 그린다(월 보기처럼 칸이 좁으면 넓힌다). 처음 수량은 칸 최대(교대 가동 시간 × 기준 수량 ÷
 * 표준 C/T)와 남은 수량 중 작은 값. 칸 위 말풍선 한 줄에 「최대 · 남은」과 그 칸의 근무일 안내를 보인다. Enter 는 추가, Esc 와
 * 칸 밖 누르기는 취소. 칸 최대를 넘기면 주황(넣을 수는 있다), 남은 수량 · 소수 자릿수를 넘기거나 넣을 수 없는 칸이면
 * 빨강이고 추가를 막는다.
 */
export const PlanSlotEditor = ({
  anchor,
  slot,
  plantId,
  remaining,
  unit,
  decimalScale,
  cycle,
  blockedReason,
  orderIds,
  onAdd,
  onClose,
}: {
  /** 누른 칸의 [+] — 이 자리에 겹쳐 그린다. */
  anchor: HTMLElement;
  slot: PlanSlot;
  plantId: number | null;
  remaining: number;
  unit: string;
  decimalScale?: number;
  cycle?: StandardCycle | null;
  /** 넣을 수 없는 까닭(기본 BOM · Routing 확인 필요). 있으면 추가를 막는다. */
  blockedReason?: string;
  orderIds: readonly number[];
  onAdd: (qty: string) => void;
  onClose: () => void;
}) => {
  const tipId = useId();
  const box = useRef<HTMLFormElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [rect, setRect] = useState(() => anchor.getBoundingClientRect());
  useLayoutEffect(() => {
    const place = () => setRect(anchor.getBoundingClientRect());
    place();
    window.addEventListener('resize', place);
    document.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      document.removeEventListener('scroll', place, true);
    };
  }, [anchor]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (box.current?.contains(target) || anchor.contains(target)) return;
      onClose();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [anchor, onClose]);

  const lineId = Number(slot.lineId);
  const taken = useTakenLineShifts(
    plantId ? [plantId] : [],
    slot.planDate,
    slot.planDate,
    orderIds,
    plantId !== null,
  );
  const otherBy = taken.data
    ? lineShiftTakenBy(taken.data, slot.planDate, slot.lineId, slot.shiftId)
    : undefined;
  const calendar = usePlanningDays(
    plantId ? [{ plantId, productionLineId: lineId, from: slot.planDate, to: slot.planDate }] : [],
  );
  const day = plantId
    ? calendar.data?.get(planningDayKey(plantId, lineId, slot.planDate))
    : undefined;
  /* 칸 최대 수량 — 자동 분배와 같은 교대 가동 시간(휴식 뺀 값)으로 센다. 표준 C/T 를 모르면 보이지 않는다. */
  const capacity = useDistributionCalendar(
    plantId && cycle
      ? [
          {
            key: 'slot',
            plantId,
            productionLineId: lineId,
            from: slot.planDate,
            to: slot.planDate,
            capacity: { cycleTimeSec: cycle.seconds, decimalScale: decimalScale ?? 0 },
          },
        ]
      : [],
  );
  const seconds = capacity.data
    ?.get('slot')
    ?.days.find((item) => item.date === slot.planDate)
    ?.shifts?.find((shift) => String(shift.shiftId) === slot.shiftId)?.availableSeconds;
  const scale = 10 ** (decimalScale ?? 6);
  const max =
    cycle && seconds !== undefined
      ? Math.floor((seconds * cycle.qty * scale) / cycle.seconds + 1e-9) / scale
      : undefined;

  /* 처음 수량은 남은 수량 — 칸 최대 수량을 알면 그만큼까지. 사람이 고치면 그대로 둔다. */
  const [qty, setQty] = useState(String(remaining));
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (!touched && max !== undefined) setQty(String(Math.min(remaining, max)));
  }, [max, remaining, touched]);
  /* 처음 수량은 늘 골라 둔다 — 칸 최대가 늦게 와 값이 바뀌어도 바로 덮어 쓸 수 있게. */
  useLayoutEffect(() => {
    if (!touched && document.activeElement === field.current) field.current?.select();
  }, [qty, touched]);

  const text = qty.trim();
  const value = Number(text);
  const facts = [
    max === undefined ? null : `최대 ${formatQty(max)}`,
    `남은 ${formatQty(remaining)}`,
  ]
    .filter(Boolean)
    .join(' · ');
  const takenUnknown = plantId !== null && !taken.isSuccess && !taken.isError;
  const [tone, message]: [Tone, string] =
    blockedReason !== undefined
      ? ['error', blockedReason]
      : isPastPlanningDate(slot.planDate)
        ? ['error', pastPlanningDateMessage()]
        : otherBy !== undefined
          ? ['error', `${otherBy} 계획이 이미 있는 칸입니다`]
          : taken.isError
            ? ['error', '이 칸의 다른 계획을 확인하지 못했습니다. 닫았다가 다시 누르세요']
            : remaining <= 0
              ? ['error', '남은 수량이 없습니다']
              : text === '' || !Number.isFinite(value) || value <= 0
                ? ['error', `${facts} · 수량을 넣으세요`]
                : value > remaining
                  ? ['error', `남은 ${formatQty(remaining)}보다 많습니다`]
                  : Math.abs(value * scale - Math.round(value * scale)) >= 0.00001
                    ? [
                        'error',
                        (decimalScale ?? 0) === 0
                          ? '정수로 넣으세요'
                          : `소수 ${decimalScale}자리까지 넣을 수 있습니다`,
                      ]
                    : max !== undefined && value > max
                      ? [
                          'warn',
                          `${facts} · 최대보다 ${formatQty(Number((value - max).toFixed(6)))} 많음`,
                        ]
                      : ['info', takenUnknown ? `${facts} · 칸 확인 중` : facts];
  const dayNote = tone === 'error' ? null : planningDayMessage(day);
  const valid = tone !== 'error' && !takenUnknown;

  const width = Math.max(rect.width, MIN_WIDTH);
  const height = Math.max(rect.height, MIN_HEIGHT);
  const left = Math.max(
    GAP,
    Math.min(rect.left + rect.width / 2 - width / 2, window.innerWidth - width - GAP),
  );
  const top = rect.top + rect.height / 2 - height / 2;
  /* 말풍선은 칸 위 — 화면 위가 모자라면 칸 아래로. */
  const below = top < 48;

  return createPortal(
    <>
      <form
        ref={box}
        className="erp-wo-slot-editor"
        data-tone={tone}
        aria-label="계획 추가"
        style={{ top, left, width, height }}
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) onAdd(text);
        }}
      >
        <input
          ref={field}
          autoFocus
          aria-label={`${dotDate(slot.planDate)} ${slot.lineName} ${slot.shiftName} 생산량 (${unit})`}
          aria-describedby={tipId}
          aria-invalid={tone === 'error' || undefined}
          inputMode="decimal"
          /* 칸이 좁아 비밀번호 관리 확장의 아이콘이 수량을 가린다 — 수량 칸이라 끈다. */
          autoComplete="off"
          data-1p-ignore=""
          data-lpignore="true"
          value={qty}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => {
            setTouched(true);
            setQty(event.target.value);
          }}
        />
        <button type="submit" className="erp-wo-slot-ok" aria-label="추가" disabled={!valid}>
          <Icon name="check" size={16} aria-hidden />
        </button>
      </form>
      <p
        id={tipId}
        role="status"
        className="erp-wo-slot-tip"
        data-tone={tone}
        data-below={below || undefined}
        style={{
          left: left + width / 2,
          top: below ? top + height + GAP : top - GAP,
        }}
      >
        {[message, dayNote].filter(Boolean).join(' · ')}
      </p>
    </>,
    document.body,
  );
};
