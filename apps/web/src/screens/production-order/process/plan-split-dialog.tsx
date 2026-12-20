import { messages } from '@omf-mes/i18n';
import { type ReactNode, useId, useState } from 'react';
import { Button, Chip, Dialog, TextField } from '@crefle/web-ui';
import { useApiClient } from '../../../patterns/api-context';
import { DatePicker } from '../../../patterns/date-picker';
import { ItemSpec } from '../../../patterns/item-spec';
import { plantToday } from '../../../patterns/plant-time';
import { Select } from '../../../patterns/select';
import type { ProductionPlanEditorStateRow } from '../../production-plan/editor-state';
import { validPlanSplit, type PlanSplitPart } from '../../production-plan/quantity-split';
import { shiftPlanDate } from './plan-view-model';
import { isPastPlanningDate } from './planning-date-policy';
import {
  resolvePlanningDays,
  usePlanningDays,
  planningDayKey,
  planningHolidayLabel,
  type PlanningDay,
} from './planning-working-days';
import { formatQty } from './process-model';

const ph = messages.erpWorkOrderFlow.process.placeholders;
const t = messages.erpWoPlanning.split;
const c = messages.erpWoPlanning.common;

export const PlanSplitDialog = ({
  row,
  plantId = null,
  planName,
  identity,
  lineName,
  unit,
  decimalScale,
  onClose,
  onApply,
}: {
  row: ProductionPlanEditorStateRow;
  plantId?: number | null;
  planName: string;
  identity?: { orderNo: string; itemCode: string; itemName: string };
  lineName: string;
  unit: string;
  decimalScale: number;
  onClose: () => void;
  onApply: (parts: PlanSplitPart[]) => void;
}) => {
  const validationId = useId();
  const { client } = useApiClient();
  const [calendarBusy, setCalendarBusy] = useState(false);
  const total = Number(row.draft.plannedQty);
  const scale = 10 ** decimalScale;
  const [count, setCount] = useState('1');
  const [method, setMethod] = useState('equal');
  const [per, setPer] = useState('');
  const [dates, setDates] = useState('sequence');
  const [includeHolidays, setIncludeHolidays] = useState(false);
  const [start, setStart] = useState(row.draft.planDate);
  const generate = (number: number, fixed?: number, planDates?: string[]): PlanSplitPart[] => {
    const whole = Math.round(total * scale);
    return Array.from({ length: number }, (_, i) => ({
      plannedQty: String(
        (fixed === undefined
          ? Math.floor(whole / number) + (i < whole % number ? 1 : 0)
          : Math.min(fixed, whole - i * fixed)) / scale,
      ),
      planDate: planDates?.[i] ?? (dates === 'sequence' ? shiftPlanDate(start, i) : start),
      ...(plantId
        ? { planDateSourceCode: dates === 'sequence' ? ('SYSTEM' as const) : ('USER' as const) }
        : {}),
    }));
  };
  const [parts, setParts] = useState<PlanSplitPart[]>(() =>
    generate(1).map((part) => ({
      ...part,
      ...(plantId ? { planDateSourceCode: row.draft.planDateSourceCode ?? 'USER' } : {}),
    })),
  );
  const [holidayDays, setHolidayDays] = useState<PlanningDay[]>([]);
  const [removedHolidays, setRemovedHolidays] = useState<string[]>([]);
  const [holidayDates, setHolidayDates] = useState<Record<string, string>>({});
  const [holidayQuantities, setHolidayQuantities] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [conditionsDirty, setConditionsDirty] = useState(false);
  const lastHolidayDate =
    parts
      .map((part) => part.planDate)
      .sort()
      .at(-1) ?? start;
  const visibleHolidays = holidayDays.filter(
    (day) =>
      !removedHolidays.includes(day.date) &&
      dates === 'sequence' &&
      day.date >= start &&
      day.date <= lastHolidayDate &&
      !parts.some((part) => part.planDate === day.date),
  );
  const appliedParts: PlanSplitPart[] = [
    ...parts,
    ...visibleHolidays
      .filter((day) => Number(holidayQuantities[day.date] || '0') !== 0)
      .map((day) => ({
        planDate: holidayDates[day.date] ?? day.date,
        plannedQty: holidayQuantities[day.date]!,
        planDateSourceCode: 'USER' as const,
      })),
  ].sort((a, b) => a.planDate.localeCompare(b.planDate));
  const sumUnits = appliedParts.reduce(
    (sum, part) => sum + Math.round((Number(part.plannedQty) || 0) * scale),
    0,
  );
  const difference = (Math.round(total * scale) - sumUnits) / scale;
  const valid =
    validPlanSplit(total, appliedParts, decimalScale) &&
    !appliedParts.some((part) => isPastPlanningDate(part.planDate));
  const preview = async () => {
    const fixed = Math.round(Number(per) * scale);
    const number =
      method === 'fixed' ? Math.ceil(Math.round(total * scale) / fixed) : Number(count);
    if (
      !Number.isInteger(number) ||
      number < 2 ||
      number > 12 ||
      shiftPlanDate(start, 0) === '' ||
      isPastPlanningDate(start) ||
      (method === 'fixed' &&
        (!Number.isFinite(fixed) ||
          fixed <= 0 ||
          Number(Number(per).toFixed(decimalScale)) !== Number(per)))
    ) {
      setError(t.invalidConditions);
      return;
    }
    setCalendarBusy(true);
    setConditionsDirty(true);
    try {
      let planDates: string[] | undefined;
      let holidays: PlanningDay[] = [];
      if (plantId && dates === 'sequence') {
        const calendar = await resolvePlanningDays(client, [
          {
            plantId,
            productionLineId: row.draft.plannedLineId ? Number(row.draft.plannedLineId) : null,
            from: start,
            to: shiftPlanDate(start, 365),
          },
        ]);
        holidays = [...calendar.values()].filter((day) => day.statusCode === 'HOLIDAY');
        planDates = [];
        for (
          let date = start;
          date <= shiftPlanDate(start, 365) && planDates.length < number;
          date = shiftPlanDate(date, 1)
        ) {
          const day = calendar.get(
            planningDayKey(
              plantId,
              row.draft.plannedLineId ? Number(row.draft.plannedLineId) : null,
              date,
            ),
          );
          if (includeHolidays || day?.statusCode !== 'HOLIDAY') planDates.push(date);
        }
        if (planDates.length < number) throw new Error(t.notEnoughDates);
      }
      const next = generate(number, method === 'fixed' ? fixed : undefined, planDates).map(
        (part) =>
          includeHolidays && holidays.some((day) => day.date === part.planDate)
            ? { ...part, planDateSourceCode: 'USER' as const }
            : part,
      );
      setParts(
        method === 'manual'
          ? next.map((part, i) => ({ ...part, plannedQty: parts[i]?.plannedQty ?? '' }))
          : next,
      );
      setHolidayDays(holidays);
      setHolidayQuantities({});
      setHolidayDates({});
      setRemovedHolidays([]);
      setConditionsDirty(false);
      setCount(String(number));
      setError('');
    } catch (error) {
      setError(error instanceof Error ? error.message : t.holidayFailed);
    } finally {
      setCalendarBusy(false);
    }
  };
  const calendar = usePlanningDays(
    plantId
      ? [
          ...parts,
          ...visibleHolidays.map((day) => ({ planDate: holidayDates[day.date] ?? day.date })),
        ].map((part) => ({
          plantId,
          productionLineId: row.draft.plannedLineId ? Number(row.draft.plannedLineId) : null,
          from: part.planDate,
          to: part.planDate,
        }))
      : [],
  );
  const dayOf = (date: string) =>
    plantId
      ? calendar.data?.get(
          planningDayKey(
            plantId,
            row.draft.plannedLineId ? Number(row.draft.plannedLineId) : null,
            date,
          ),
        )
      : undefined;
  const displayRows = [
    ...parts.map((part, index) => ({ part, index, day: undefined as PlanningDay | undefined })),
    ...visibleHolidays.map((day) => ({
      part: {
        planDate: holidayDates[day.date] ?? day.date,
        plannedQty: holidayQuantities[day.date] ?? '0',
      },
      index: -1,
      day,
    })),
  ].sort((a, b) => a.part.planDate.localeCompare(b.part.planDate) || a.index - b.index);
  let sequence = 0;
  const numberedRows = displayRows.map((item) => ({
    ...item,
    sequence: Number(item.part.plannedQty) > 0 ? ++sequence : null,
  }));
  const facts: [string, ReactNode][] = [
    [t.facts.plan, planName],
    [c.itemCode, identity?.itemCode ?? '—'],
    [c.itemName, identity?.itemName ?? '—'],
    [messages.common.itemSpec, <ItemSpec of={{ itemCode: identity?.itemCode }} />],
    [t.facts.qty, `${formatQty(total)} ${unit}`],
    [c.erpWo, identity?.orderNo ?? '—'],
    [c.planDate, row.draft.planDate],
    [c.line, lineName || '—'],
  ];
  return (
    <Dialog
      open
      title={t.title}
      className="dialog-icon-split erp-wo-plan-split-dialog"
      closeOnBackdropClick={false}
      onClose={onClose}
      footer={
        <>
          <span className="erp-wo-split-footer-count">{t.footerCount(appliedParts.length)}</span>
          <Button variant="outlined" onClick={onClose}>
            {c.cancel}
          </Button>
          <Button
            aria-describedby={!valid || conditionsDirty ? validationId : undefined}
            disabled={!valid || conditionsDirty || calendarBusy}
            onClick={() => {
              if (valid && !conditionsDirty) onApply(appliedParts);
            }}
          >
            {t.apply}
          </Button>
        </>
      }
    >
      <div className="erp-wo-split-content" aria-busy={calendarBusy}>
        {calendar.isError && (
          <p className="erp-wo-planning-day-notice" role="status">
            {c.calendarFailed}
          </p>
        )}
        <p className="visually-hidden" id={validationId}>
          {t.validationHint}
        </p>
        <dl className="erp-wo-split-facts">
          {facts
            .filter(([label, value]) => label !== t.facts.plan || !!value)
            .map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
        </dl>
        <section className="erp-wo-split-section">
          <h3>{t.conditions}</h3>
          <div className="erp-wo-split-conditions">
            <TextField
              containerClassName="erp-wo-split-input"
              size="md"
              label={t.count}
              required={method !== 'fixed'}
              aria-label={t.count}
              placeholder={ph.splitCount}
              inputMode="numeric"
              value={count}
              disabled={calendarBusy || method === 'fixed'}
              onChange={(event) => {
                setCount(event.target.value);
                setConditionsDirty(true);
              }}
            />
            <div className="field-cell no-optional-mark">
              <span className="field-label">{t.method}</span>
              <Select
                disabled={calendarBusy}
                aria-label={t.method}
                value={method}
                onChange={(value) => {
                  setMethod(value);
                  setConditionsDirty(true);
                }}
                options={[
                  { value: 'equal', label: t.methods.equal },
                  { value: 'fixed', label: t.methods.fixed },
                  { value: 'manual', label: t.methods.manual },
                ]}
              />
            </div>
            {method === 'fixed' && (
              <TextField
                containerClassName="erp-wo-split-input"
                disabled={calendarBusy}
                size="md"
                label={t.perPlanQtyWithUnit(unit)}
                required
                aria-label={t.perPlanQty}
                placeholder={ph.perPlanQty}
                inputMode="decimal"
                value={per}
                onChange={(event) => {
                  setPer(event.target.value);
                  setConditionsDirty(true);
                }}
              />
            )}
            <div className="field-cell no-optional-mark">
              <span className="field-label">{t.dates}</span>
              <Select
                disabled={calendarBusy}
                aria-label={t.dates}
                value={dates}
                onChange={(value) => {
                  setDates(value);
                  setConditionsDirty(true);
                }}
                options={[
                  { value: 'same', label: t.dateModes.same },
                  { value: 'sequence', label: t.dateModes.sequence },
                  { value: 'manual', label: t.dateModes.manual },
                ]}
              />
            </div>
            <div className="erp-wo-split-period-actions">
              <div className="field-cell">
                <span className="field-label">
                  {t.start}
                  <span className="required-mark" aria-hidden="true">
                    {' *'}
                  </span>
                </span>
                <DatePicker
                  min={plantToday()}
                  disabled={calendarBusy}
                  size="md"
                  aria-label={t.start}
                  aria-required="true"
                  value={start}
                  onChange={(value) => {
                    setStart(value);
                    setConditionsDirty(true);
                  }}
                />
              </div>
              <label className="erp-wo-split-holiday-option">
                <input
                  type="checkbox"
                  checked={includeHolidays}
                  disabled={calendarBusy || dates !== 'sequence'}
                  onChange={(event) => {
                    setIncludeHolidays(event.target.checked);
                    setConditionsDirty(true);
                  }}
                />
                {t.includeHolidays}
              </label>
              <Button
                className="erp-wo-split-action"
                size="md"
                variant="tonal"
                disabled={calendarBusy}
                onClick={preview}
              >
                {calendarBusy ? t.checkingHolidays : t.applyConditions}
              </Button>
            </div>
          </div>
          {error && <p role="alert">{error}</p>}
        </section>
        <section className="erp-wo-split-section">
          <div className="erp-wo-split-heading">
            <h3>{t.plans(appliedParts.length)}</h3>
            <Button
              className="erp-wo-split-action"
              size="md"
              variant="tonal"
              disabled={calendarBusy || parts.length >= 12}
              onClick={() => {
                setCount(String(parts.length + 1));
                setParts((current) => [
                  ...current,
                  {
                    plannedQty: '',
                    planDate: start,
                    ...(plantId ? { planDateSourceCode: 'USER' as const } : {}),
                  },
                ]);
              }}
            >
              {t.addPlan}
            </Button>
          </div>
          <div className="erp-wo-split-table-scroll">
            <table className="erp-wo-split-table">
              <colgroup>
                <col style={{ width: '70px' }} />
                <col />
                <col />
                <col style={{ width: '110px' }} />
                <col style={{ width: '60px' }} />
              </colgroup>
              <thead>
                <tr>
                  <th>{t.columns.sequence}</th>
                  <th>
                    {t.columns.qty(unit)}
                    <span className="required-mark" aria-hidden="true">
                      {' *'}
                    </span>
                  </th>
                  <th>
                    {c.planDate}
                    <span className="required-mark" aria-hidden="true">
                      {' *'}
                    </span>
                  </th>
                  <th>{t.columns.dayType}</th>
                  <th>
                    <span className="visually-hidden">{t.columns.remove}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {numberedRows.map(({ part, index: i, day, sequence }) => {
                  const status =
                    dayOf(part.planDate) ?? (day?.date === part.planDate ? day : undefined);
                  const holiday = status?.statusCode === 'HOLIDAY';
                  const label = holiday
                    ? planningHolidayLabel(status)
                    : status?.statusCode === 'WORKING'
                      ? t.dayTypes.working
                      : status?.statusCode === 'PARTIAL'
                        ? t.dayTypes.partial
                        : t.dayTypes.unset;
                  return (
                    <tr key={day ? `holiday-${day.date}` : i}>
                      <td data-align="end">{sequence ?? '—'}</td>
                      <td data-align="end">
                        <TextField
                          containerClassName="erp-wo-split-input"
                          size="md"
                          disabled={calendarBusy}
                          inputMode="decimal"
                          aria-label={day ? t.holidayQty(day.date) : t.planQty(i + 1)}
                          placeholder={ph.plannedQty}
                          aria-required="true"
                          value={part.plannedQty}
                          onChange={(event) =>
                            day
                              ? setHolidayQuantities((current) => ({
                                  ...current,
                                  [day.date]: event.target.value,
                                }))
                              : setParts((current) =>
                                  current.map((p, index) =>
                                    index === i ? { ...p, plannedQty: event.target.value } : p,
                                  ),
                                )
                          }
                        />
                      </td>
                      <td data-align="center">
                        <DatePicker
                          min={plantToday()}
                          size="md"
                          disabled={calendarBusy}
                          aria-label={day ? t.holidayDate(day.date) : t.planDate(i + 1)}
                          aria-required="true"
                          value={part.planDate}
                          onChange={(planDate) =>
                            day
                              ? setHolidayDates((current) => ({ ...current, [day.date]: planDate }))
                              : setParts((current) =>
                                  current.map((p, index) =>
                                    index === i
                                      ? {
                                          ...p,
                                          planDate,
                                          ...(plantId
                                            ? { planDateSourceCode: 'USER' as const }
                                            : {}),
                                        }
                                      : p,
                                  ),
                                )
                          }
                        />
                      </td>
                      <td data-align="center">
                        <Chip variant="status" size="sm" status={holiday ? 'warning' : 'idle'}>
                          {label}
                        </Chip>
                      </td>
                      <td data-align="center">
                        <Button
                          size="md"
                          variant="outlined"
                          aria-label={day ? t.holidayRemove(day.date) : t.planRemove(i + 1)}
                          disabled={calendarBusy || (!day && parts.length <= 1)}
                          onClick={() => {
                            if (day) setRemovedHolidays((current) => [...current, day.date]);
                            else {
                              setCount(String(parts.length - 1));
                              setParts((current) => current.filter((_, index) => index !== i));
                            }
                          }}
                        >
                          −
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <dl className="erp-wo-split-totals" aria-live="polite">
            <div>
              <dt>{t.facts.qty}</dt>
              <dd>
                {formatQty(total)} {unit}
              </dd>
            </div>
            <div>
              <dt>{t.sum}</dt>
              <dd>
                {formatQty(sumUnits / scale)} {unit}
              </dd>
            </div>
            <div>
              <dt>{difference < 0 ? t.excess : t.unallocated}</dt>
              <dd>
                {formatQty(Math.abs(difference))} {unit}
              </dd>
            </div>
          </dl>
          {!valid && parts.length > 1 && (
            <p className="field-note" role="status">
              {t.matchTotal(formatQty(total), unit)}
            </p>
          )}
        </section>
      </div>
    </Dialog>
  );
};
