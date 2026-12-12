import { AlertBanner, useToast } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { useMasterDataPlant, useOnMasterDataPlantChange } from '../../patterns/master-data-plant';
import { usePlantsAndOaCodes } from '../../patterns/oa-access';
import { useApiClient } from '../../patterns/api-context';
import { SaveErrorBanner, codeLockMessage, useMasterWrite } from '../../patterns/master';
import { toApiError } from '../../patterns/request';
import {
  ListAddButton,
  PaneListHead,
  PaneSplitter,
  useFitToViewport,
  usePaneSplit,
} from '../../patterns/po-board';
import { PaneHeightSplitter, useSplitOrientation } from '../../patterns/split-orientation';
import { calendarCodeBase } from './calendar-code';
import { CalendarFormDialog } from './calendar-form-dialog';
import { CalendarListPane } from './calendar-list-pane';
import { CALENDAR_FORM_FIELDS, validateCalendar } from './calendar-validation';
import { defaultCalendarFilters } from './filters';
import { ApplicationFormDialog } from './application-form-dialog';
import { ApplicationPane } from './application-pane';
import {
  TARGET_TYPES,
  unassignedPlantCount,
  type WorkCalendarApplication,
} from './application-targets';
import { BulkFormDialog } from './bulk-form-dialog';
import { EffectivePane } from './effective-pane';
import { expandDates } from './bulk-days';
import { validateBulkRange } from './bulk-validation';
import { DayFormDialog } from './day-form-dialog';
import { DAY_FORM_FIELDS, validateDay } from './day-validation';
import { byDate, type WorkCalendarDay } from './day-status';
import { LoadErrorBanner } from './load-error-banner';
import { MonthGridPane } from './month-grid-pane';
import { monthRange, type YearMonth } from './month-grid';
import { applicationNote, deactivateAvailability } from './retire-actions';
import { RetireConfirmDialog } from './retire-confirm-dialog';
import {
  dayFormValuesFrom,
  emptyFormValues,
  formValuesFrom,
  toCalendarCreate,
  toCalendarUpdate,
  toDayUpdate,
} from './mappers';
import {
  applicationKeys,
  calendarDayKeys,
  calendarDetailPath,
  calendarKeys,
  EFFECTIVE_CALENDAR_KEY,
  isTruncated,
  useCalendarApplications,
  useCalendarDays,
  useCalendarDetail,
  useCalendarList,
  useEffectiveCalendar,
  useEquipmentGroupTargets,
  useEquipmentTargets,
  useNextCalendarCode,
  useOtherPlantCalendarIds,
  usePlantApplications,
  usePlantTargets,
} from './queries';
import type {
  BulkFormValues,
  CalendarFilters,
  CalendarFormValues,
  DayFormValues,
  WorkCalendar,
} from './types';

const t = messages.workCalendar;

const NO_ITEMS: never[] = [];

type WorkCalendarDayUpdateResult = components['schemas']['WorkCalendarDayUpdateResult'];

type DialogState = { mode: 'create' } | { mode: 'edit'; workCalendarId: number };

const useDayWrite = (workCalendarId: number | null, onDone: (appliedCount: number) => void) => {
  const { client } = useApiClient();

  return useMasterWrite<WorkCalendarDay[], WorkCalendarDayUpdateResult>({
    request: (days, headers) =>
      client.PUT('/mdm/work-calendars/{workCalendarId}/days', {
        params: {
          path: { workCalendarId: workCalendarId ?? 0 },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
        body: { days },
      }),
    etagPath: null,
    invalidateKeys: [calendarDayKeys.all],
    knownFields: DAY_FORM_FIELDS,
    onSuccess: (result) => onDone(result.appliedCount),
  });
};

const useApplicationWrite = (onDone: () => void) => {
  const { client } = useApiClient();

  return useMasterWrite<
    { targetTypeCode: string; targetId: number; workCalendarId?: number },
    unknown
  >({
    request: (variables, headers) =>
      client.PUT('/mdm/work-calendar-applications', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body: {
          targetTypeCode: variables.targetTypeCode as 'PLANT' | 'EQUIPMENT_GROUP',
          targetId: variables.targetId,
          ...(variables.workCalendarId === undefined
            ? {}
            : { workCalendarId: variables.workCalendarId }),
        },
      }),
    etagPath: null,
    invalidateKeys: [applicationKeys.all, EFFECTIVE_CALENDAR_KEY, calendarKeys.all],
    knownFields: ['targetId'],
    onSuccess: onDone,
  });
};

const useDeactivateWrite = (
  workCalendarId: number | null,
  onDone: (saved: WorkCalendar) => void,
) => {
  const { client } = useApiClient();

  return useMasterWrite<void, WorkCalendar>({
    request: (_variables, headers) =>
      client.POST('/mdm/work-calendars/{workCalendarId}:deactivate', {
        params: {
          path: { workCalendarId: workCalendarId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
      }),
    etagPath: workCalendarId === null ? null : calendarDetailPath(workCalendarId),
    invalidateKeys: [calendarKeys.all],
    knownFields: [],
    onSuccess: onDone,
  });
};

export interface WorkCalendarScreenProps {
  initialMonth?: YearMonth;
}

const currentMonth = (): YearMonth => {
  const now = new Date();

  return { year: now.getFullYear(), month: now.getMonth() + 1 };
};

export const WorkCalendarScreen = ({
  initialMonth = currentMonth(),
}: WorkCalendarScreenProps = {}) => {
  const { client } = useApiClient();
  const toast = useToast();
  const [filters, setFilters] = useState<CalendarFilters>(defaultCalendarFilters);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [values, setValues] = useState<CalendarFormValues>(() => emptyFormValues());
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
  const [retiring, setRetiring] = useState(false);
  const [selected, setSelected] = useState<WorkCalendar | null>(null);
  const syncSelected = (saved: WorkCalendar): void => {
    setSelected((current) => (current?.workCalendarId === saved.workCalendarId ? saved : current));
  };
  const [yearMonth, setYearMonth] = useState<YearMonth>(initialMonth);
  const [editingDate, setEditingDate] = useState<string | null>(null);
  const [dayValues, setDayValues] = useState<DayFormValues>(() => dayFormValuesFrom(undefined));
  const [dayErrors, setDayErrors] = useState<Record<string, string>>({});
  const [bulk, setBulk] = useState<BulkFormValues | null>(null);
  const [bulkErrors, setBulkErrors] = useState<Record<string, string>>({});
  const [assigning, setAssigning] = useState(false);
  const [targetTypeCode, setTargetTypeCode] = useState<string>(TARGET_TYPES.plant);
  const [targetId, setTargetId] = useState('');
  const [effectiveEquipmentId, setEffectiveEquipmentId] = useState('');

  const plant = useMasterDataPlant();
  const plantId = plant.plantId === '' ? null : Number(plant.plantId);
  const otherPlant = useOtherPlantCalendarIds(plantId);
  useOnMasterDataPlantChange(plant, () => setSelected(null));
  const calendars = useCalendarList(filters);
  /* 계약이 기간을 반드시 요구한다 — 보이는 달의 처음과 끝을 그대로 싣는다. */
  const range = monthRange(yearMonth);
  const days = useCalendarDays(selected?.workCalendarId ?? null, range);
  const applications = useCalendarApplications(selected?.workCalendarId ?? null);
  const plantApplications = usePlantApplications();
  const plantTargets = usePlantTargets().filter(
    (target) => plant.plantIds === null || plant.plantIds.has(Number(target.value)),
  );
  const equipmentTargets = useEquipmentTargets(selected !== null, plantId);
  const effective = useEffectiveCalendar(
    effectiveEquipmentId === '' ? null : Number(effectiveEquipmentId),
  );
  const equipmentGroupTargets = useEquipmentGroupTargets(
    assigning && targetTypeCode === TARGET_TYPES.equipmentGroup,
    plantId,
  );

  const editingId = dialog?.mode === 'edit' ? dialog.workCalendarId : null;
  const detail = useCalendarDetail(editingId);

  const received = calendars.data?.items ?? NO_ITEMS;
  const isPlantPending = plant.isChecking || otherPlant.isPending;
  const items = isPlantPending
    ? NO_ITEMS
    : received.filter((item) => !otherPlant.ids.has(item.workCalendarId));
  const listTruncated =
    calendars.data !== undefined && isTruncated(calendars.data.page, received.length);

  const isCreate = dialog?.mode === 'create';

  const plantLookup = usePlantsAndOaCodes();
  const [autoCode, setAutoCode] = useState<string | null>(null);
  const codePlant =
    plantId === null
      ? undefined
      : plantLookup.data?.plants.find((item) => item.plantId === plantId)?.plantCode;
  const codeSuggestion = useNextCalendarCode(
    !isCreate || plant.isChecking || (plantId !== null && codePlant === undefined)
      ? null
      : calendarCodeBase(codePlant ?? null, initialMonth.year),
  );
  if (
    isCreate &&
    codeSuggestion !== null &&
    codeSuggestion !== autoCode &&
    values.calendarCode === (autoCode ?? '')
  ) {
    setAutoCode(codeSuggestion);
    setValues({ ...values, calendarCode: codeSuggestion });
    setLocalErrors(({ calendarCode: _filled, ...rest }) => rest);
  }

  const write = useMasterWrite<CalendarFormValues, WorkCalendar>({
    request: (formValues, headers) =>
      isCreate
        ?
          client.POST('/mdm/work-calendars', {
            params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
            body: toCalendarCreate(formValues),
          })
        : client.PUT('/mdm/work-calendars/{workCalendarId}', {
            params: {
              path: { workCalendarId: editingId ?? 0 },
              header: {
                'Idempotency-Key': headers['Idempotency-Key'],
                'If-Match': headers['If-Match'] ?? '',
              },
            },
            body: toCalendarUpdate(formValues, detail.data?.editability.codeEditable ?? false),
          }),
    etagPath: editingId === null ? null : calendarDetailPath(editingId),
    invalidateKeys: [calendarKeys.all],
    knownFields: CALENDAR_FORM_FIELDS,
    onSuccess: (saved) => {
      syncSelected(saved);
      setDialog(null);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const dayWrite = useDayWrite(selected?.workCalendarId ?? null, (appliedCount) => {
    setEditingDate(null);
    toast.show({ variant: 'success', description: t.dayForm.saved(appliedCount) });
  });

  const bulkWrite = useDayWrite(selected?.workCalendarId ?? null, (appliedCount) => {
    setBulk(null);
    toast.show({ variant: 'success', description: t.bulk.applied(appliedCount) });
  });

  const deactivateWrite = useDeactivateWrite(editingId, (saved) => {
    syncSelected(saved);
    setRetiring(false);
    setDialog(null);
    toast.show({ variant: 'success', description: messages.common.saved });
  });

  const resetIfIdle = (target: { isSaving: boolean; reset: () => void }): void => {
    if (target.isSaving) return;

    target.reset();
  };

  const resetEditing = (): void => {
    resetIfIdle(write);
    resetIfIdle(deactivateWrite);
  };

  const openCreate = (): void => {
    resetEditing();
    setLocalErrors({});
    setValues(emptyFormValues());
    setAutoCode(null);
    setDialog({ mode: 'create' });
  };

  const openEdit = (calendar: WorkCalendar): void => {
    resetEditing();
    setLocalErrors({});
    setValues(formValuesFrom(calendar));
    setDialog({ mode: 'edit', workCalendarId: calendar.workCalendarId });
  };

  const closeDialog = (): void => {
    resetEditing();
    setRetiring(false);
    setDialog(null);
  };

  const changeValues = (patch: Partial<CalendarFormValues>): void => {
    setValues((current) => ({ ...current, ...patch }));

    for (const field of Object.keys(patch)) {
      setLocalErrors((current) => {
        if (!(field in current)) return current;
        const next = { ...current };
        delete next[field];
        return next;
      });
      write.clearFieldError(field);
    }
  };

  const save = (): void => {
    const errors = validateCalendar(values);
    setLocalErrors(errors);

    if (Object.keys(errors).length > 0) return;

    write.write(values);
  };

  const calendar = detail.data?.workCalendar ?? null;
  const deactivate = deactivateAvailability(calendar);

  const openDay = (date: string): void => {
    resetIfIdle(dayWrite);
    setDayErrors({});
    setDayValues(dayFormValuesFrom(byDate(days.data?.items ?? NO_ITEMS).get(date)));
    setEditingDate(date);
  };

  const changeDayValues = (patch: Partial<DayFormValues>): void => {
    setDayValues((current) => ({ ...current, ...patch }));

    for (const field of Object.keys(patch)) {
      setDayErrors((current) => {
        if (!(field in current)) return current;
        const next = { ...current };
        delete next[field];
        return next;
      });
      dayWrite.clearFieldError(field);
    }
  };

  const saveDay = (): void => {
    if (editingDate === null) return;

    const errors = validateDay(dayValues);
    setDayErrors(errors);

    if (Object.keys(errors).length > 0) return;

    dayWrite.write([toDayUpdate(editingDate, dayValues)]);
  };

  const bulkDates = bulk === null ? [] : expandDates(bulk.from, bulk.to, bulk.weekdays);

  const openBulk = (): void => {
    resetIfIdle(bulkWrite);
    setBulkErrors({});
    setBulk({ ...range, weekdays: [], day: dayFormValuesFrom(undefined) });
  };

  const applyBulk = (): void => {
    if (bulk === null) return;

    const errors = { ...validateBulkRange(bulk), ...validateDay(bulk.day) };
    setBulkErrors(errors);

    if (Object.keys(errors).length > 0) return;
    if (bulkDates.length === 0) return;

    bulkWrite.write(bulkDates.map((date) => toDayUpdate(date, bulk.day)));
  };

  const applicationWrite = useApplicationWrite(() => {
    setAssigning(false);
    toast.show({ variant: 'success', description: t.applications.assigned });
  });

  const releaseWrite = useApplicationWrite(() => {
    toast.show({ variant: 'success', description: t.applications.released });
  });

  const targetOptions =
    targetTypeCode === TARGET_TYPES.plant ? plantTargets : equipmentGroupTargets;

  const unassignedPlants = unassignedPlantCount(
    plantTargets.map((target) => target.value),
    plantApplications.data?.items ?? NO_ITEMS,
  );

  const codeLockReason =
    dialog?.mode === 'edit' && detail.data !== undefined
      ? codeLockMessage(detail.data.editability)
      : null;

  const { splitRef } = useFitToViewport();
  const split = usePaneSplit('omf-mes:work-calendar:split', 0.4);
  const layout = useSplitOrientation('omf-mes:work-calendar:split-orientation', 'column');
  const isStacked = layout.orientation === 'column';
  const listCollapse = {
    collapsed: split.collapsed,
    onToggle: split.toggleCollapsed,
    collapseLabel: messages.common.inspectionHub.listCollapse,
    expandLabel: messages.common.inspectionHub.listExpand,
    count: calendars.data?.page.total,
    detail: split.detail,
    layout: layout.control,
  };

  return (
    <div className="screen">

      {listTruncated && (
        <div className="banner-slot">
          <AlertBanner variant="warning">
            {t.listTruncated(received.length, calendars.data?.page.total ?? received.length)}
          </AlertBanner>
        </div>
      )}

      <div
        ref={splitRef}
        className={`po-board-split work-calendar-split${isStacked ? ' is-stacked' : ''}`}
        style={{ ...split.style, ...layout.style }}
        data-left-collapsed={split.collapsed ? 'true' : undefined}
      >
        <CalendarListPane
          head={
            <PaneListHead
              title={t.listTitle}
              collapse={listCollapse}
              action={<ListAddButton label={t.actions.addCalendarTarget} onClick={openCreate} />}
            />
          }
          items={items}
          isLoading={calendars.isLoading || isPlantPending}
          appliedFilters={filters}
          onApplyFilters={setFilters}
          onSelect={(row) =>
            setSelected((current) => (current?.workCalendarId === row.workCalendarId ? null : row))
          }
          selectedId={selected?.workCalendarId ?? null}
          loadError={
            calendars.isError ? (
              <LoadErrorBanner
                error={toApiError(calendars.error)}
                onRetry={() => void calendars.refetch()}
              />
            ) : null
          }
        />

        <PaneSplitter
          label={messages.common.inspectionHub.splitter}
          ratio={split.ratio}
          onChange={split.commit}
          onReset={split.reset}
          collapse={listCollapse}
        />
        {isStacked && (
          <PaneHeightSplitter
            label={messages.common.inspectionHub.heightSplitter}
            height={layout.listHeight}
            onChange={layout.changeListHeight}
            onReset={layout.resetListHeight}
            collapse={listCollapse}
          />
        )}

        <div className="pane-stack work-calendar-workspace">
          <MonthGridPane
            calendarName={selected === null ? null : selected.calendarName}
            onEditCalendar={() => {
              if (selected === null) return;

              openEdit(selected);
            }}
            yearMonth={yearMonth}
            onChangeMonth={setYearMonth}
            onPickDay={openDay}
            onBulkApply={openBulk}
            days={days.data?.items ?? NO_ITEMS}
            isLoading={days.isLoading}
            loadError={
              days.isError ? (
                <LoadErrorBanner
                  error={toApiError(days.error)}
                  onRetry={() => void days.refetch()}
                />
              ) : null
            }
          />

          <div className="work-calendar-support-grid">
            <ApplicationPane
              calendarName={selected === null ? null : selected.calendarName}
              items={applications.data?.items ?? NO_ITEMS}
              isLoading={applications.isLoading}
              unassignedPlants={unassignedPlants}
              onAdd={() => {
                resetIfIdle(applicationWrite);
                setTargetTypeCode(TARGET_TYPES.plant);
                setTargetId('');
                setAssigning(true);
              }}
              onRelease={(application: WorkCalendarApplication) => {
                resetIfIdle(releaseWrite);
                releaseWrite.write({
                  targetTypeCode: application.targetTypeCode,
                  targetId: application.targetId,
                });
              }}
              loadError={
                applications.isError ? (
                  <LoadErrorBanner
                    error={toApiError(applications.error)}
                    onRetry={() => void applications.refetch()}
                  />
                ) : null
              }
            />

            {selected !== null && (
              <EffectivePane
                equipmentId={effectiveEquipmentId}
                onChangeEquipment={setEffectiveEquipmentId}
                options={equipmentTargets}
                effective={effective.data ?? null}
                isLoading={effective.isLoading}
                loadError={
                  effective.isError ? (
                    <LoadErrorBanner
                      error={toApiError(effective.error)}
                      onRetry={() => void effective.refetch()}
                    />
                  ) : null
                }
              />
            )}
          </div>
        </div>
      </div>

      {dialog !== null && (
        <CalendarFormDialog
          mode={dialog.mode}
          values={values}
          onChange={changeValues}
          fieldErrors={{ ...write.fieldErrors, ...localErrors }}
          banner={
            <SaveErrorBanner error={write.error} onReload={() => void detail.refetch()} />
          }
          codeLockReason={codeLockReason}
          codeIsAuto={isCreate && autoCode !== null && values.calendarCode === autoCode}
          applicationCount={detail.data?.applicationCount ?? null}
          isSaving={write.isSaving}
          deactivate={deactivate}
          onClose={closeDialog}
          onSave={save}
          onDeactivate={() => {
            resetIfIdle(deactivateWrite);
            setRetiring(true);
          }}
        />
      )}

      {editingDate !== null && (
        <DayFormDialog
          calendarDate={editingDate}
          values={dayValues}
          onChange={changeDayValues}
          fieldErrors={{ ...dayWrite.fieldErrors, ...dayErrors }}
          banner={<SaveErrorBanner error={dayWrite.error} />}
          isSaving={dayWrite.isSaving}
          onClose={() => {
            resetIfIdle(dayWrite);
            setEditingDate(null);
          }}
          onSave={saveDay}
        />
      )}

      {assigning && selected !== null && (
        <ApplicationFormDialog
          targetTypeCode={targetTypeCode}
          targetId={targetId}
          onChangeType={(next) => {
            setTargetTypeCode(next);
            setTargetId('');
          }}
          onChangeTarget={setTargetId}
          options={targetOptions}
          fieldErrors={applicationWrite.fieldErrors}
          banner={<SaveErrorBanner error={applicationWrite.error} />}
          isSaving={applicationWrite.isSaving}
          onClose={() => {
            resetIfIdle(applicationWrite);
            setAssigning(false);
          }}
          onAssign={() => {
            if (targetId === '') return;

            applicationWrite.write({
              targetTypeCode,
              targetId: Number(targetId),
              workCalendarId: selected.workCalendarId,
            });
          }}
        />
      )}

      {bulk !== null && (
        <BulkFormDialog
          values={bulk}
          onChange={(patch) => {
            setBulk((current) => (current === null ? current : { ...current, ...patch }));

            for (const field of Object.keys(patch)) {
              setBulkErrors((current) => {
                if (!(field in current)) return current;
                const next = { ...current };
                delete next[field];
                return next;
              });
              bulkWrite.clearFieldError(field);
            }
          }}
          onChangeDay={(patch) => {
            setBulk((current) =>
              current === null ? current : { ...current, day: { ...current.day, ...patch } },
            );

            for (const field of Object.keys(patch)) {
              setBulkErrors((current) => {
                if (!(field in current)) return current;
                const next = { ...current };
                delete next[field];
                return next;
              });
              bulkWrite.clearFieldError(field);
            }
          }}
          fieldErrors={{ ...bulkWrite.fieldErrors, ...bulkErrors }}
          banner={<SaveErrorBanner error={bulkWrite.error} />}
          affectedCount={bulkDates.length}
          isSaving={bulkWrite.isSaving}
          onClose={() => {
            resetIfIdle(bulkWrite);
            setBulk(null);
          }}
          onApply={applyBulk}
        />
      )}

      {retiring && calendar !== null && (
        <RetireConfirmDialog
          target={{ name: calendar.calendarName, meta: calendar.calendarCode }}
          applicationNote={applicationNote(detail.data?.applicationCount ?? null)}
          isSaving={deactivateWrite.isSaving}
          banner={
            <SaveErrorBanner error={deactivateWrite.error} onReload={() => void detail.refetch()} />
          }
          onClose={() => setRetiring(false)}
          onConfirm={() => deactivateWrite.write(undefined)}
        />
      )}
    </div>
  );
};
