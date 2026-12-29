import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { dotDate } from './board-period';
import { useDistributionCalendar } from './distribution-calendar-query';
import { changeoverTag } from './distribution-summary';
import { useLinePlans } from './line-day-plans';
import { expectedEndsOf, useLineSchedules } from './line-schedules';
import type { PlanShift } from './plan-shifts';
import { shiftPlanDate } from './plan-view-model';
import { isPastPlanningDate, pastPlanningDateMessage } from './planning-date-policy';
import { planningDayKey, planningDayMessage, usePlanningDays } from './planning-working-days';
import { formatQty } from './process-model';
import {
  distributionCells,
  type CycleOperation,
  type DistributionTarget,
  type ExistingPlan,
  type StandardCycle,
} from './segmented-distribution-model';
import { fillableQty, lotNotice } from './lot-multiple';

export interface PlanSlot {
  planDate: string;
  lineId: string;
  lineName: string;
  shiftId: string;
  shiftName: string;
}

type Tone = 'info' | 'warn' | 'error';

const t = messages.erpWoPlanning.slotEditor;

const MIN_WIDTH = 132;
const MIN_HEIGHT = 30;
const GAP = 8;
const SCHEDULE_LOOKBACK_DAYS = 7;
const SLOT = 'slot';

const slotRectOf = (anchor: HTMLElement) => {
  const { top, height } = anchor.getBoundingClientRect();
  const cell = anchor.closest<HTMLElement>('.erp-wo-week-board td') ?? anchor;
  const { left, width } = cell.getBoundingClientRect();
  return { top, height, left, width };
};

export const PlanSlotEditor = ({
  anchor,
  slot,
  plantId,
  remaining,
  unit,
  decimalScale,
  lotSize,
  cycle,
  blockedReason,
  orderIds,
  itemId,
  cycleOperations,
  processIds,
  shifts,
  existing,
  onAdd,
  onClose,
}: {
  anchor: HTMLElement;
  slot: PlanSlot;
  plantId: number | null;
  remaining: number;
  unit: string;
  decimalScale?: number;
  lotSize?: number | null;
  cycle?: StandardCycle | null;
  blockedReason?: string;
  orderIds: readonly number[];
  itemId?: number;
  cycleOperations?: readonly CycleOperation[];
  processIds?: readonly number[];
  shifts?: readonly PlanShift[];
  existing: readonly Omit<ExistingPlan, 'owner'>[];
  onAdd: (qty: string) => void;
  onClose: () => void;
}) => {
  const tipId = useId();
  const box = useRef<HTMLFormElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [rect, setRect] = useState(() => slotRectOf(anchor));
  useLayoutEffect(() => {
    const place = () => setRect(slotRectOf(anchor));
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
  const plants = plantId ? [plantId] : [];
  const others = useLinePlans(plants, slot.planDate, slot.planDate, orderIds, plantId !== null);
  const schedules = useLineSchedules(
    plants,
    shiftPlanDate(slot.planDate, -SCHEDULE_LOOKBACK_DAYS),
    slot.planDate,
    plantId !== null && Boolean(cycle),
  );
  const lineItemIds =
    itemId === undefined
      ? []
      : [
          ...new Set([
            itemId,
            ...(others.data ?? [])
              .filter((plan) => plan.lineId === slot.lineId)
              .flatMap((plan) => (plan.itemId === undefined ? [] : [plan.itemId])),
          ]),
        ].slice(0, 20);
  const calendar = usePlanningDays(
    plantId ? [{ plantId, productionLineId: lineId, from: slot.planDate, to: slot.planDate }] : [],
  );
  const day = plantId
    ? calendar.data?.get(planningDayKey(plantId, lineId, slot.planDate))
    : undefined;
  const capacity = useDistributionCalendar(
    plantId && cycle && !others.isPending
      ? [
          {
            key: SLOT,
            plantId,
            productionLineId: lineId,
            from: slot.planDate,
            to: slot.planDate,
            capacity: { cycleTimeSec: cycle.seconds, decimalScale: decimalScale ?? 0 },
            ...(processIds?.[0] === undefined ? {} : { processId: processIds[0] }),
            ...(lineItemIds.length > 0 ? { itemIds: lineItemIds } : {}),
          },
        ]
      : [],
  );
  const scale = 10 ** (decimalScale ?? 6);
  const resolved = capacity.data?.get(SLOT);
  const target: DistributionTarget = {
    id: SLOT,
    label: slot.lineName,
    unit,
    pending: remaining,
    lines: [{ id: lineId, code: '', name: slot.lineName }],
    ...(itemId === undefined ? {} : { itemId }),
    ...(decimalScale === undefined ? {} : { decimalScale }),
    ...(cycleOperations === undefined ? {} : { cycleOperations }),
    ...(cycle ? { bottleneckCycleTimeSec: cycle.seconds, cycleQty: cycle.qty } : {}),
    ...(shifts === undefined ? {} : { shifts }),
  };
  const cell =
    cycle && resolved !== undefined && others.data !== undefined
      ? distributionCells(
          [target],
          [
            {
              id: SLOT,
              owner: SLOT,
              start: slot.planDate,
              end: slot.planDate,
              lineId: slot.lineId,
              shiftId: slot.shiftId,
              mode: 'equal',
              quantity: String(remaining),
              daily: {},
              includeHolidays: true,
            },
          ],
          existing.map((row) => ({ ...row, owner: SLOT })),
          new Map([[SLOT, resolved.days]]),
          others.data,
          {
            lines: new Map(resolved.line === undefined ? [] : [[SLOT, resolved.line]]),
            expectedEnds: expectedEndsOf(schedules.data),
          },
        )[0]
      : undefined;
  const max = cell?.capacity;

  const [qty, setQty] = useState(String(remaining));
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (!touched && max !== undefined)
      setQty(String(fillableQty(remaining, max, lotSize, decimalScale)));
  }, [max, remaining, touched, lotSize, decimalScale]);
  useLayoutEffect(() => {
    if (!touched && document.activeElement === field.current) field.current?.select();
  }, [qty, touched]);

  const text = qty.trim();
  const value = Number(text);
  const facts = [
    max === undefined ? null : t.max(formatQty(max)),
    cell?.changeover === undefined ? null : changeoverTag(cell.changeover),
    t.remaining(formatQty(remaining)),
  ]
    .filter(Boolean)
    .join(', ');
  const offLot = value < remaining ? lotNotice(value, lotSize, remaining) : null;
  const checking =
    plantId !== null &&
    (others.isLoading || capacity.isLoading || (Boolean(cycle) && schedules.isPending));
  const [tone, message]: [Tone, string] =
    blockedReason !== undefined
      ? ['error', blockedReason]
      : isPastPlanningDate(slot.planDate)
        ? ['error', pastPlanningDateMessage()]
        : remaining <= 0
          ? ['error', t.noRemaining]
          : text === '' || !Number.isFinite(value) || value <= 0
            ? ['error', t.enterQty(facts)]
            : value > remaining
              ? ['error', t.overRemaining(formatQty(remaining))]
              : Math.abs(value * scale - Math.round(value * scale)) >= 0.00001
                ? [
                    'error',
                    (decimalScale ?? 0) === 0 ? t.integerOnly : t.decimals(decimalScale ?? 0),
                  ]
                : max !== undefined && value > max
                  ? ['warn', t.overMax(facts, formatQty(Number((value - max).toFixed(6))))]
                  : offLot !== null
                    ? ['warn', offLot]
                    : ['info', checking ? t.checking(facts) : facts];
  const dayNote = tone === 'error' ? null : planningDayMessage(day);
  const valid = tone !== 'error' && !checking;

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
        aria-label={t.formLabel}
        style={{ top, left, width, height }}
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) onAdd(text);
        }}
      >
        <input
          ref={field}
          autoFocus
          aria-label={t.inputLabel(dotDate(slot.planDate), slot.lineName, slot.shiftName, unit)}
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
        <button
          type="submit"
          className="erp-wo-slot-ok"
          aria-label={messages.erpWoPlanning.common.add}
          disabled={!valid}
        >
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
