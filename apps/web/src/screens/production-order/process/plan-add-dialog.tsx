import { useEffect, useId, useState } from 'react';
import { AlertBanner, Button, Dialog, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { DatePicker } from '../../../patterns/date-picker';
import { InfoFacts } from '../../../patterns/info-facts';
import { plantToday } from '../../../patterns/plant-time';
import { Select } from '../../../patterns/select';
import type { NewProductionPlanDefaults } from '../../production-plan/editor-state';
import {
  validateProductionPlanDraft,
  type ProductionPlanDraft,
} from '../../production-plan/editor-model';
import { isPastPlanningDate } from './planning-date-policy';
import { usePlanningDays, planningDayKey, PlanningDayNotice } from './planning-working-days';
import { formatQty } from './process-model';
import {
  lineShiftTakenBy,
  lineShiftTakenMessage,
  takenLineShifts,
  useTakenLineShifts,
  type SlotHolder,
} from './line-day-plans';
import { firstShiftId, shiftOptions, usePlanShifts } from './plan-shifts';
import { shiftPlanDate } from './plan-view-model';
import type { PlanLine } from './plan-step';
import { lotNotice } from './lot-multiple';
import { lineSelectOptions } from './process-lines';

const t = messages.erpWoPlanning.addDialog;
const c = messages.erpWoPlanning.common;
export interface PlanAddTarget {
  plantId?: number | null;
  id: string;
  label: string;
  remaining: number;
  unit: string;
  decimalScale?: number;
  lotSize?: number | null;
  defaults: NewProductionPlanDefaults;
  lines: readonly PlanLine[];
  processIds?: readonly number[];
}
export interface PlanAddExisting {
  planDate: string;
  plannedLineId: string;
  plannedShiftId: string;
  orderNo: string;
  targetId?: string;
  label?: string;
}
const NO_EXISTING: readonly PlanAddExisting[] = [];
const NO_ORDER_IDS: readonly number[] = [];
export const PlanAddDialog = ({
  targets,
  initialOrder,
  existing = NO_EXISTING,
  orderIds = NO_ORDER_IDS,
  onClose,
  onAdd,
}: {
  targets: readonly PlanAddTarget[];
  initialOrder?: string;
  existing?: readonly PlanAddExisting[];
  orderIds?: readonly number[];
  onClose: () => void;
  onAdd: (id: string, draft: ProductionPlanDraft) => void;
}) => {
  const validationId = useId();
  const lineId = useId();
  const shiftId = useId();
  const planShifts = usePlanShifts();
  const initial =
    targets.find((target) => target.id === initialOrder) ??
    (targets.length === 1 ? targets[0] : undefined);
  const [id, setId] = useState(initial?.id ?? '');
  const here = takenLineShifts(existing.map((row) => ({ ...row, by: row.orderNo })));
  const freeDate = (planDate: string, lineId: string, shift: string) => {
    let date = planDate;
    for (
      let day = 0;
      day < 366 && date && lineShiftTakenBy(here, date, lineId, shift) !== undefined;
      day++
    )
      date = shiftPlanDate(date, 1);
    return date;
  };
  const defaultShift = (target: PlanAddTarget | undefined, lineValue: string) =>
    lineValue === ''
      ? ''
      : target?.defaults.plannedShiftId ||
        firstShiftId(planShifts.shiftsOf(target?.plantId, target?.processIds));
  const makeDraft = (target?: PlanAddTarget): ProductionPlanDraft => ({
    bomId: '',
    routingId: '',
    planDate: '',
    plannedLineId: '',
    plannedQty: '',
    remarks: '',
    ...target?.defaults,
    plannedShiftId: defaultShift(target, target?.defaults.plannedLineId ?? ''),
    ...(target?.defaults.planDate
      ? {
          planDate: freeDate(
            target.defaults.planDate,
            target.defaults.plannedLineId ?? '',
            defaultShift(target, target.defaults.plannedLineId ?? ''),
          ),
        }
      : {}),
    ...(target?.plantId ? { planDateSourceCode: 'SYSTEM' as const } : {}),
    ...(target
      ? {
          plannedQty: String(
            Math.min(target.remaining, Number(target.defaults.plannedQty) || target.remaining),
          ),
        }
      : {}),
  });
  const [draft, setDraft] = useState(() => makeDraft(initial));
  const target = targets.find((target) => target.id === id);
  const shifts = planShifts.shiftsOf(target?.plantId, target?.processIds);
  const firstShift = firstShiftId(shifts);
  const usableShiftIds = (shifts ?? []).map((shift) => String(shift.id)).join(',');
  useEffect(() => {
    if (firstShift === '') return;
    const usable = new Set(usableShiftIds.split(','));
    setDraft((current) =>
      current.plannedLineId !== '' && !usable.has(current.plannedShiftId)
        ? { ...current, plannedShiftId: firstShift }
        : current,
    );
  }, [firstShift, usableShiftIds]);
  const calendar = usePlanningDays(
    target?.plantId
      ? [
          {
            plantId: target.plantId,
            productionLineId: draft.plannedLineId ? Number(draft.plannedLineId) : null,
            from: draft.planDate,
            to: draft.planDate,
          },
        ]
      : [],
  );
  const day = target?.plantId
    ? calendar.data?.get(
        planningDayKey(
          target.plantId,
          draft.plannedLineId ? Number(draft.plannedLineId) : null,
          draft.planDate,
        ),
      )
    : undefined;
  const slotReady = draft.planDate !== '' && draft.plannedLineId !== '';
  const taken = useTakenLineShifts(
    target?.plantId ? [target.plantId] : [],
    draft.planDate,
    draft.planDate,
    orderIds,
    slotReady,
  );
  const hereRow = slotReady
    ? existing.find(
        (row) =>
          lineShiftTakenBy(
            takenLineShifts([{ ...row, by: row.orderNo }]),
            draft.planDate,
            draft.plannedLineId,
            draft.plannedShiftId,
          ) !== undefined,
      )
    : undefined;
  const otherBy =
    slotReady && hereRow === undefined && taken.data !== undefined
      ? lineShiftTakenBy(taken.data, draft.planDate, draft.plannedLineId, draft.plannedShiftId)
      : undefined;
  const takenBy: SlotHolder | undefined =
    hereRow !== undefined
      ? hereRow.targetId === id && hereRow.label !== undefined
        ? { by: hereRow.orderNo, plan: hereRow.label }
        : { by: hereRow.orderNo }
      : otherBy === undefined
        ? undefined
        : { by: otherBy };
  const slotUnknown = slotReady && takenBy === undefined && !!target?.plantId && !taken.isSuccess;
  const lineName = target?.lines.find((line) => String(line.id) === draft.plannedLineId)?.name;
  const qty = Number(draft.plannedQty);
  const scale = 10 ** (target?.decimalScale ?? 6);
  const offLot =
    target && qty < target.remaining ? lotNotice(qty, target.lotSize, target.remaining) : null;
  const valid =
    !!target &&
    takenBy === undefined &&
    !slotUnknown &&
    target.remaining > 0 &&
    !isPastPlanningDate(draft.planDate) &&
    Number.isFinite(qty) &&
    qty > 0 &&
    qty <= target.remaining &&
    Math.abs(qty * scale - Math.round(qty * scale)) < 0.00001 &&
    Object.keys(validateProductionPlanDraft(draft)).length === 0;
  return (
    <Dialog
      open
      title={t.title}
      className="dialog-icon-add erp-wo-plan-add-dialog"
      closeOnBackdropClick={false}
      showCloseButton={false}
      onClose={onClose}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {c.cancel}
          </Button>
          <Button
            disabled={!valid}
            onClick={() => {
              if (valid && target) onAdd(target.id, draft);
            }}
          >
            {c.add}
          </Button>
        </>
      }
    >
      <div className="erp-wo-plan-add-form">
        {!draft.bomId ? <AlertBanner variant="warning" title={t.bomMissing} /> : null}
        {!draft.routingId ? <AlertBanner variant="warning" title={t.routingMissing} /> : null}
        <p className="visually-hidden" id={validationId}>
          {t.validationHint}
        </p>
        <div className="erp-wo-plan-add-target">
          {target && (
            <InfoFacts
              className="erp-wo-plan-add-summary"
              rows={[
                [
                  {
                    label: t.addable,
                    value: `${formatQty(target.remaining)} ${target.unit}`,
                  },
                ],
              ]}
            />
          )}
          <div className="field-cell">
            <span className="field-label">
              {t.targetOrder}
              <span className="required-mark" aria-hidden="true">
                {' *'}
              </span>
            </span>
            <Select
              aria-label={t.targetOrder}
              aria-required="true"
              value={id}
              options={targets
                .filter((target) => target.remaining > 0)
                .map((target) => ({ value: target.id, label: target.label }))}
              onChange={(id) => {
                setId(id);
                setDraft(makeDraft(targets.find((target) => target.id === id)));
              }}
            />
          </div>
        </div>
        <div className="erp-wo-plan-add-fields">
          <div className="field-cell">
            <span className="field-label">
              {c.planDate}
              <span className="required-mark" aria-hidden="true">
                {' *'}
              </span>
            </span>
            <DatePicker
              min={plantToday()}
              placeholder={t.planDatePlaceholder}
              aria-label={t.planDateAria}
              aria-required="true"
              value={draft.planDate}
              disabled={!target}
              onChange={(planDate) =>
                setDraft((current) => ({
                  ...current,
                  planDate,
                  ...(target?.plantId ? { planDateSourceCode: 'USER' as const } : {}),
                }))
              }
            />
          </div>
          <TextField
            label={t.qty}
            required
            inputMode="decimal"
            disabled={!target}
            value={draft.plannedQty}
            onChange={(event) =>
              setDraft((current) => ({ ...current, plannedQty: event.target.value }))
            }
          />
          <div className="field-cell erp-wo-plan-add-line">
            <label className="field-label" htmlFor={lineId}>
              {c.line}
            </label>
            <Select
              id={lineId}
              aria-label={t.lineAria}
              placeholder={t.linePlaceholder}
              options={lineSelectOptions(
                target?.lines ?? [],
                (line) => `${line.name} (${line.code})`,
              )}
              value={draft.plannedLineId === '' ? null : draft.plannedLineId}
              disabled={!target}
              onChange={(plannedLineId) =>
                setDraft((current) => ({
                  ...current,
                  plannedLineId,
                  plannedShiftId: current.plannedShiftId || firstShift,
                }))
              }
            />
          </div>
          <div className="field-cell erp-wo-plan-add-shift">
            <label className="field-label" htmlFor={shiftId}>
              {c.shift}
              {draft.plannedLineId !== '' && (
                <span className="required-mark" aria-hidden="true">
                  {' *'}
                </span>
              )}
            </label>
            <Select
              id={shiftId}
              aria-label={t.shiftAria}
              placeholder={shifts?.length === 0 ? t.noShifts : t.shiftPlaceholder}
              options={shiftOptions(shifts)}
              value={draft.plannedShiftId === '' ? null : draft.plannedShiftId}
              disabled={!target || draft.plannedLineId === ''}
              onChange={(plannedShiftId) => setDraft((current) => ({ ...current, plannedShiftId }))}
            />
          </div>
        </div>
        {offLot !== null && (
          <p className="erp-wo-planning-day-notice is-holiday" role="status">
            {offLot}
          </p>
        )}
        {takenBy !== undefined ? (
          <p className="erp-wo-planning-day-notice is-taken" role="alert">
            {messages.erpWoPlanning.slots.pickOtherHint(
              lineShiftTakenMessage(
                draft.planDate,
                lineName ?? t.thisLine,
                planShifts.shiftName(draft.plannedShiftId),
                takenBy,
              ),
            )}
          </p>
        ) : taken.isError ? (
          <p className="erp-wo-planning-day-notice is-taken" role="alert">
            {t.takenCheckFailed}
          </p>
        ) : shifts?.length === 0 && draft.plannedLineId !== '' ? (
          <p className="erp-wo-planning-day-notice is-taken" role="alert">
            {t.noShiftsRegistered}
          </p>
        ) : null}
        {calendar.isError ? (
          <p className="erp-wo-planning-day-notice" role="status">
            {c.calendarFailed}
          </p>
        ) : (
          <PlanningDayNotice day={day} />
        )}
      </div>
    </Dialog>
  );
};
