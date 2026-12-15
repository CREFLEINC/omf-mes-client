import { isPastPlanningDate } from './planning-date-policy';
import { plantToday } from '../../../patterns/plant-time';
import { usePlanningDays, planningDayKey, PlanningDayNotice } from './planning-working-days';
import { useEffect, useId, useState } from 'react';
import { AlertBanner, Button, Dialog, TextField } from '@crefle/web-ui';
import { DatePicker } from '../../../patterns/date-picker';
import { InfoFacts } from '../../../patterns/info-facts';
import { Select } from '../../../patterns/select';
import type { NewProductionPlanDefaults } from '../../production-plan/editor-state';
import {
  validateProductionPlanDraft,
  type ProductionPlanDraft,
} from '../../production-plan/editor-model';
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
export interface PlanAddTarget {
  plantId?: number | null;
  id: string;
  label: string;
  remaining: number;
  unit: string;
  decimalScale?: number;
  defaults: NewProductionPlanDefaults;
  lines: readonly PlanLine[];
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
      : target?.defaults.plannedShiftId || firstShiftId(planShifts.shiftsOf(target?.plantId));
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
  const shifts = planShifts.shiftsOf(target?.plantId);
  const firstShift = firstShiftId(shifts);
  useEffect(() => {
    if (firstShift === '') return;
    setDraft((current) =>
      current.plannedLineId !== '' && current.plannedShiftId === ''
        ? { ...current, plannedShiftId: firstShift }
        : current,
    );
  }, [firstShift]);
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
      title="수동 분배"
      className="dialog-icon-add erp-wo-plan-add-dialog"
      closeOnBackdropClick={false}
      showCloseButton={false}
      onClose={onClose}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            취소
          </Button>
          <Button
            disabled={!valid}
            onClick={() => {
              if (valid && target) onAdd(target.id, draft);
            }}
          >
            추가
          </Button>
        </>
      }
    >
      <div className="erp-wo-plan-add-form">
        {!draft.bomId ? <AlertBanner variant="warning" title="ERP 기본 BOM 확인 필요" /> : null}
        {!draft.routingId ? <AlertBanner variant="warning" title="Routing 확인 필요" /> : null}
        <p className="visually-hidden" id={validationId}>
          ERP W/O와 계획일을 지정하고 추가 편성 가능한 수량 이내에서 생산량과 단위 소수 자릿수를
          확인하세요.
        </p>
        <div className="erp-wo-plan-add-target">
          {target && (
            <InfoFacts
              className="erp-wo-plan-add-summary"
              rows={[
                [
                  {
                    label: '추가 편성 가능',
                    value: `${formatQty(target.remaining)} ${target.unit}`,
                  },
                ],
              ]}
            />
          )}
          <div className="field-cell">
            <span className="field-label">
              계획을 추가할 ERP W/O
              <span className="required-mark" aria-hidden="true">
                {' *'}
              </span>
            </span>
            <Select
              aria-label="계획을 추가할 ERP W/O"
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
              계획일
              <span className="required-mark" aria-hidden="true">
                {' *'}
              </span>
            </span>
            <DatePicker
              min={plantToday()}
              placeholder="계획일 선택"
              aria-label="추가할 계획일"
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
            label="추가할 계획 수량"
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
              생산 라인
            </label>
            <Select
              id={lineId}
              aria-label="추가할 계획 생산 라인"
              placeholder="생산 라인을 선택하세요"
              options={(target?.lines ?? []).map((line) => ({
                value: String(line.id),
                label: `${line.name} (${line.code})`,
              }))}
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
              교대
              {draft.plannedLineId !== '' && (
                <span className="required-mark" aria-hidden="true">
                  {' *'}
                </span>
              )}
            </label>
            <Select
              id={shiftId}
              aria-label="추가할 계획 교대"
              placeholder={shifts?.length === 0 ? '등록된 교대 없음' : '교대를 선택하세요'}
              options={shiftOptions(shifts)}
              value={draft.plannedShiftId === '' ? null : draft.plannedShiftId}
              disabled={!target || draft.plannedLineId === ''}
              onChange={(plannedShiftId) => setDraft((current) => ({ ...current, plannedShiftId }))}
            />
          </div>
        </div>
        {takenBy !== undefined ? (
          <p className="erp-wo-planning-day-notice is-taken" role="alert">
            {`${lineShiftTakenMessage(
              draft.planDate,
              lineName ?? '이 생산 라인',
              planShifts.shiftName(draft.plannedShiftId),
              takenBy,
            )} 다른 날짜나 생산 라인, 교대를 고르세요.`}
          </p>
        ) : taken.isError ? (
          <p className="erp-wo-planning-day-notice is-taken" role="alert">
            이 날짜와 생산 라인의 다른 계획을 확인하지 못했습니다. 창을 닫았다가 다시 여세요.
          </p>
        ) : shifts?.length === 0 && draft.plannedLineId !== '' ? (
          <p className="erp-wo-planning-day-notice is-taken" role="alert">
            이 공장에 등록된 교대가 없습니다. 기준정보 관리의 교대 관리에서 교대를 먼저 등록하세요.
          </p>
        ) : null}
        {calendar.isError ? (
          <p className="erp-wo-planning-day-notice" role="status">
            근무일 정보를 조회하지 못했습니다.
          </p>
        ) : (
          <PlanningDayNotice day={day} />
        )}
      </div>
    </Dialog>
  );
};
