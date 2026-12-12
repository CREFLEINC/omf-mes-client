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

export interface PlanSlot {
  planDate: string;
  lineId: string;
  lineName: string;
  shiftId: string;
  shiftName: string;
}

type Tone = 'info' | 'warn' | 'error';

const MIN_WIDTH = 132;
const MIN_HEIGHT = 30;
const GAP = 8;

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
  anchor: HTMLElement;
  slot: PlanSlot;
  plantId: number | null;
  remaining: number;
  unit: string;
  decimalScale?: number;
  cycle?: StandardCycle | null;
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

  const [qty, setQty] = useState(String(remaining));
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (!touched && max !== undefined) setQty(String(Math.min(remaining, max)));
  }, [max, remaining, touched]);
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
    .join(', ');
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
                ? ['error', `${facts}, 수량을 넣으세요`]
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
                          `${facts}, 최대보다 ${formatQty(Number((value - max).toFixed(6)))} 많음`,
                        ]
                      : ['info', takenUnknown ? `${facts}, 칸 확인 중` : facts];
  const dayNote = tone === 'error' ? null : planningDayMessage(day);
  const valid = tone !== 'error' && !takenUnknown;

  const width = Math.max(rect.width, MIN_WIDTH);
  const height = Math.max(rect.height, MIN_HEIGHT);
  const left = Math.max(
    GAP,
    Math.min(rect.left + rect.width / 2 - width / 2, window.innerWidth - width - GAP),
  );
  const top = rect.top + rect.height / 2 - height / 2;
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
        {[message, dayNote].filter(Boolean).join(', ')}
      </p>
    </>,
    document.body,
  );
};
