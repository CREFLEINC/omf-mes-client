import { Button, Dialog, Field, Skeleton, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';

import { LoadErrorAlert } from '../../patterns/load-error-banner';
import { CodeLockTextField, LockedFieldIcon, SaveErrorBanner } from '../../patterns/master';
import { Select } from '../../patterns/select';
import { TimeField, type TimeFieldLabels } from '../../patterns/time-field';
import { useProcessTypeOptions } from '../routing/queries';
import { BreakRows, type BreakDraft } from './break-rows';
import { useSaveShift, useShiftDetail, type Shift } from './queries';

const t = messages.shiftManagement;
const td = t.dialog;

interface Draft {
  shiftCode: string;
  shiftName: string;
  processTypeCode: string;
  startTime: string;
  endTime: string;
  breaks: BreakDraft[];
}

type DraftField = Exclude<keyof Draft, 'breaks' | 'processTypeCode'>;

let breakSequence = 0;
const nextBreakKey = () => `break-${String(++breakSequence)}`;

const START_LABELS: TimeFieldLabels = {
  field: td.start,
  hourList: td.startHour,
  minuteList: td.startMinute,
  hourHead: td.hourHead,
  minuteHead: td.minuteHead,
  placeholder: td.startPlaceholder,
};

const END_LABELS: TimeFieldLabels = {
  field: td.end,
  hourList: td.endHour,
  minuteList: td.endMinute,
  hourHead: td.hourHead,
  minuteHead: td.minuteHead,
  placeholder: td.endPlaceholder,
};

const draftOf = (shift: Shift): Draft => ({
  shiftCode: shift.shiftCode,
  shiftName: shift.shiftName,
  processTypeCode: shift.processTypeCode ?? '',
  startTime: shift.startTime.slice(0, 5),
  endTime: shift.endTime.slice(0, 5),
  breaks: (shift.breaks ?? []).map((item) => ({
    key: nextBreakKey(),
    breakName: item.breakName,
    startTime: item.startTime.slice(0, 5),
    endTime: item.endTime.slice(0, 5),
  })),
});

const withSeconds = (value: string): string => `${value}:00`;

const processTypeOf = (draft: Draft): string | null =>
  draft.processTypeCode === '' ? null : draft.processTypeCode;

export const nextShiftCode = (existingCodes: readonly string[]): string => {
  const taken = new Set(existingCodes.map((code) => code.toUpperCase()));
  for (let index = 1; ; index += 1) {
    const code = `S${String(index).padStart(2, '0')}`;
    if (!taken.has(code)) return code;
  }
};

interface PlantChoice {
  plantId: number;
  plantName: string;
}

export interface EditDialogProps {
  plant: PlantChoice;
  plants: readonly PlantChoice[];
  shift: Shift | null;
  existingShifts: readonly Shift[];
  onClose: () => void;
  onSaved: () => void;
}

export const EditDialog = ({
  plant,
  plants,
  shift,
  existingShifts,
  onClose,
  onSaved,
}: EditDialogProps) => {
  const shiftId = shift?.shiftId ?? null;
  const [plantId, setPlantId] = useState(plant.plantId);
  const plantFieldId = useId();
  const plantLabelId = useId();
  const processTypes = useProcessTypeOptions();
  const codesOf = (id: number) =>
    existingShifts.filter((each) => each.plantId === id).map((each) => each.shiftCode);
  const detail = useShiftDetail(shiftId);
  const [draft, setDraft] = useState<Draft>(
    shift === null
      ? {
          shiftCode: nextShiftCode(codesOf(plant.plantId)),
          shiftName: '',
          processTypeCode: '',
          startTime: '',
          endTime: '',
          breaks: [],
        }
      : draftOf(shift),
  );
  const save = useSaveShift(shiftId, onSaved);

  const loaded = detail.data?.shift;
  useEffect(() => {
    if (loaded !== undefined) setDraft(draftOf(loaded));
  }, [loaded]);

  const editability = detail.data?.editability;
  const codeLocked = shift !== null && editability?.codeEditable === false;
  const waiting = shift !== null && detail.data === undefined;

  const codeTakenLocally =
    !codeLocked &&
    existingShifts.some(
      (each) =>
        each.plantId === plantId &&
        each.shiftId !== shiftId &&
        each.shiftCode === draft.shiftCode.trim(),
    );
  const codeTakenByServer =
    save.error?.kind === 'validation' &&
    save.error.errors.length > 0 &&
    save.error.errors.every((item) => item.code === 'UNIQUE_VIOLATION');
  const codeTaken = codeTakenLocally || codeTakenByServer;

  const missing: Record<DraftField, boolean> = {
    shiftCode: draft.shiftCode.trim() === '',
    shiftName: draft.shiftName.trim() === '',
    startTime: draft.startTime === '',
    endTime: draft.endTime === '',
  };
  const breaksComplete = draft.breaks.every(
    (item) => item.breakName.trim() !== '' && item.startTime !== '' && item.endTime !== '',
  );
  const complete = !Object.values(missing).some(Boolean) && breaksComplete;

  const update = (patch: Partial<Draft>) => {
    for (const field of Object.keys(patch)) save.clearFieldError(field);
    if (patch.shiftCode !== undefined && codeTakenByServer) save.reset();
    setDraft((current) => ({ ...current, ...patch }));
  };

  const submit = () => {
    if (!complete || codeTaken) return;
    const times = { startTime: withSeconds(draft.startTime), endTime: withSeconds(draft.endTime) };
    const breaks = draft.breaks.map((item) => ({
      breakName: item.breakName.trim(),
      startTime: withSeconds(item.startTime),
      endTime: withSeconds(item.endTime),
    }));
    if (shift === null) {
      save.write({
        mode: 'create',
        body: {
          plantId,
          shiftCode: draft.shiftCode.trim(),
          shiftName: draft.shiftName.trim(),
          processTypeCode: processTypeOf(draft),
          ...times,
          breaks,
        },
      });
      return;
    }
    save.write({
      mode: 'update',
      shiftId: shift.shiftId,
      body: {
        ...(codeLocked ? {} : { shiftCode: draft.shiftCode.trim() }),
        shiftName: draft.shiftName.trim(),
        processTypeCode: processTypeOf(draft),
        ...times,
        breaks,
      },
    });
  };

  const typeOptions = processTypes.data ?? [];
  const processTypeOptions = [
    { value: '', label: td.processTypeCommon },
    ...typeOptions,
    ...(draft.processTypeCode === '' ||
    typeOptions.some((option) => option.value === draft.processTypeCode)
      ? []
      : [{ value: draft.processTypeCode, label: draft.processTypeCode }]),
  ];

  const body = () => {
    if (shift !== null && detail.isError)
      return <LoadErrorAlert error={detail.error} onRetry={() => void detail.refetch()} />;
    if (waiting) return <Skeleton variant="rect" height="12rem" aria-label={td.loading} />;
    return (
      <div className="shift-management-form">
        {save.error !== null && !codeTakenByServer && (
          <SaveErrorBanner
            error={save.error}
            onReload={() => {
              save.reset();
              void detail.refetch().then((result) => {
                if (result.data !== undefined) setDraft(draftOf(result.data.shift));
              });
            }}
          />
        )}
        <div className="shift-management-pair">
          {plants.length > 1 ? (
            <div className="field-cell shift-management-dialog-plant">
              <span className="field-label">
                <label htmlFor={plantFieldId}>{td.plant}</label>
                <span className="required-mark" aria-hidden="true">
                  {' '}
                  *
                </span>
              </span>
              <Select
                id={plantFieldId}
                placeholder={td.plantPlaceholder}
                searchable
                searchPlaceholder={t.filters.plantSearchPlaceholder}
                value={String(plantId)}
                options={plants.map((each) => ({
                  value: String(each.plantId),
                  label: each.plantName,
                }))}
                onChange={(value) => {
                  const next = Number(value);
                  if (draft.shiftCode === nextShiftCode(codesOf(plantId)))
                    update({ shiftCode: nextShiftCode(codesOf(next)) });
                  if (codeTakenByServer) save.reset();
                  setPlantId(next);
                }}
              />
            </div>
          ) : (
            <div className="field-cell">
              <span className="field-label shift-management-locked-label">
                <span id={plantLabelId}>{td.plant}</span>
              </span>
              <p className="readonly-value locked-value" aria-labelledby={plantLabelId}>
                <span className="locked-value-text">{plant.plantName}</span>
                <LockedFieldIcon />
              </p>
            </div>
          )}
          <CodeLockTextField
            label={td.code}
            fullWidth
            required
            placeholder={td.codePlaceholder}
            maxLength={50}
            value={draft.shiftCode}
            lockReason={
              codeLocked
                ? td.codeLocked(
                    editability?.referenceCount ?? 0,
                    editability?.referenceCountCapped === true,
                  )
                : null
            }
            error={save.fieldErrors.shiftCode ?? (codeTaken ? td.codeTaken : undefined)}
            onChange={(event) => update({ shiftCode: event.target.value })}
          />
          <TextField
            label={td.name}
            fullWidth
            required
            placeholder={td.namePlaceholder}
            maxLength={200}
            value={draft.shiftName}
            error={save.fieldErrors.shiftName}
            onChange={(event) => update({ shiftName: event.target.value })}
          />
        </div>
        <div className="shift-management-times">
          <Field label={td.start} labelAs="span" required error={save.fieldErrors.startTime}>
            {(ids) => (
              <TimeField
                labels={START_LABELS}
                blockedTimes={draft.endTime === '' ? undefined : [draft.endTime]}
                hour={draft.startTime.slice(0, 2)}
                minute={draft.startTime.slice(3, 5)}
                disabled={false}
                invalid={ids.invalid}
                describedBy={ids.describedById}
                onChange={(hour, minute) => update({ startTime: `${hour}:${minute}` })}
                onClear={() => update({ startTime: '' })}
              />
            )}
          </Field>
          <Field label={td.end} labelAs="span" required error={save.fieldErrors.endTime}>
            {(ids) => (
              <TimeField
                labels={END_LABELS}
                blockedTimes={draft.startTime === '' ? undefined : [draft.startTime]}
                hour={draft.endTime.slice(0, 2)}
                minute={draft.endTime.slice(3, 5)}
                disabled={false}
                invalid={ids.invalid}
                describedBy={ids.describedById}
                onChange={(hour, minute) => update({ endTime: `${hour}:${minute}` })}
                onClear={() => update({ endTime: '' })}
              />
            )}
          </Field>
          <Field label={td.processType} error={save.fieldErrors.processTypeCode}>
            {(ids) => (
              <div className="shift-management-process-type">
                <Select
                  id={ids.controlId}
                  value={draft.processTypeCode}
                  options={processTypeOptions}
                  invalid={ids.invalid}
                  aria-describedby={ids.describedById}
                  onChange={(value) => update({ processTypeCode: value })}
                />
              </div>
            )}
          </Field>
        </div>
        <BreakRows
          rows={draft.breaks}
          fieldErrors={save.fieldErrors}
          onAdd={() =>
            setDraft((current) => ({
              ...current,
              breaks: [
                ...current.breaks,
                { key: nextBreakKey(), breakName: '', startTime: '', endTime: '' },
              ],
            }))
          }
          onChange={(key, patch) => {
            save.reset();
            setDraft((current) => ({
              ...current,
              breaks: current.breaks.map((item) =>
                item.key === key ? { ...item, ...patch } : item,
              ),
            }));
          }}
          onRemove={(key) => {
            save.reset();
            setDraft((current) => ({
              ...current,
              breaks: current.breaks.filter((item) => item.key !== key),
            }));
          }}
        />
      </div>
    );
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={shift === null ? td.addTitle : td.editTitle}
      size="lg"
      showCloseButton={false}
      className={`shift-management-dialog ${shift === null ? 'dialog-icon-add' : 'dialog-icon-edit'}`}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {td.cancel}
          </Button>
          <Button
            loading={save.isSaving}
            disabled={waiting || !complete || codeTaken}
            onClick={submit}
          >
            {td.save}
          </Button>
        </>
      }
    >
      {body()}
    </Dialog>
  );
};
