import { AlertBanner, Button, Chip, SkeletonText, Tooltip, useToast } from '@crefle/web-ui';
import { messages, named } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { DateTimeField } from '../../../patterns/date-time-field';
import { locationOptionLabel } from '../../../patterns/location-label';
import { localName } from '../../../patterns/master-name';
import { plantToday } from '../../../patterns/plant-time';
import { ReferenceField, type ReferenceRow } from '../../../patterns/reference-picker';
import { PagedSelect } from '../../../patterns/select';
import { SaveErrorBanner } from '../../../patterns/master';
import { useProductionPlanDetail } from '../../production-plan/queries';
import { useRoutingOperations } from '../../routing/queries';
import {
  useWorkOrderEquipment,
  useWorkOrderEquipments,
  useWorkOrderLocations,
  useWorkOrderProductionLines,
  useWorkOrderShifts,
  useWorkOrderWarehouses,
} from '../../work-order/resource-queries';
import { warehouseText } from '../../work-order/in-process-warehouse';
import { useItemCodeNames } from '../item-lookups';
import { defaultReceiptWarehouse, goesToInProcessWarehouse } from '../receipt-warehouse';
import { useWorkOrderMold, useWorkOrderWorker } from '../../work-order/people-tool-queries';
import {
  plannedWindowLocal,
  requiredAssignmentFields,
  toWorkOrderAssignmentUpdate,
  validateWorkOrderAssignmentDraft,
  workOrderAssignmentDraftFrom,
  type WorkOrderAssignmentDraft,
} from '../../work-order/assignment-model';
import { useUpdateWorkOrder } from '../../work-order/mutations';
import {
  useWorkOrderDetail,
  useWorkOrderResourceRecommendations,
  useWorkOrderValidation,
  type WorkOrderFact,
} from '../../work-order/queries';
import {
  toRecommendationChips,
  type ResourceRecommendationChip,
} from '../../work-order/resource-recommendation';
import { workOrderDraftEquals, workOrderFieldErrorMessage } from '../../work-order/screen-model';
import { invalidateFlow } from '../release-runner';
import type { ProductionOrderFact } from '../types';
import { useWarehouseArrival } from './arrival-location';
import {
  EquipmentAssignmentPicker,
  EquipmentOccupancy,
  EquipmentStatus,
} from './equipment-occupancy';
import { allocationClearLabel, allocationStatus } from './equipment-occupancy-model';
import { useEquipmentOccupancy } from './equipment-occupancy-query';
import { readableFinding } from './finding-text';
import {
  useEquipmentSource,
  useLineSource,
  useLocationSource,
  useMoldSource,
} from './reference-sources';

const t = messages.erpWorkOrderFlow.process.assign;
const w = messages.erpWoAssign;
const te = w.editor;

type IdField = Exclude<
  keyof WorkOrderAssignmentDraft,
  'plannedStartAtLocal' | 'plannedEndAtLocal' | 'priorityNo'
>;

const idOrNull = (value: string): number | null =>
  /^[1-9]\d*$/.test(value) ? Number(value) : null;

const LOCATION_FIELDS = ['defaultFgLocationId'] as const;
const isLocationField = (field: string): field is (typeof LOCATION_FIELDS)[number] =>
  (LOCATION_FIELDS as readonly string[]).includes(field);
const PLAN_FIELDS = ['plannedStartAtLocal', 'plannedEndAtLocal', 'priorityNo'] as const;
const LOCATION_FINDING = /location/i;
const PLAN_FINDING = /planned(start|end)|priority/i;

const dateTimeText = (value: string): string => value.replace('T', ' ');

interface FoldPair {
  label: string;
  value: string;
  unset?: boolean;
}

const FoldLine = ({
  label,
  pairs,
  disabled,
  onExpand,
}: {
  label: string;
  pairs: FoldPair[];
  disabled: boolean;
  onExpand: () => void;
}) => (
  <div className="assign-fold">
    <span className="assign-fold-label">{label}</span>
    <dl className="assign-fold-pairs">
      {pairs.map((pair) => (
        <div key={pair.label} className="assign-fold-pair">
          {pair.label !== '' && <dt>{pair.label}</dt>}
          <dd className={pair.unset === true ? 'is-unset' : undefined}>{pair.value}</dd>
        </div>
      ))}
    </dl>
    <Button
      size="sm"
      variant="outlined"
      disabled={disabled}
      aria-label={t.fold.changeLabel(label)}
      onClick={onExpand}
    >
      {t.fold.change}
    </Button>
  </div>
);

const RecommendationLinks = ({
  label,
  chips,
  value,
  disabled,
  onPick,
}: {
  label: string;
  chips: ResourceRecommendationChip[];
  value: string;
  disabled: boolean;
  onPick: (chip: ResourceRecommendationChip) => void;
}) => {
  const candidates = chips.filter((chip) => chip.value !== value);
  if (candidates.length === 0) return null;
  return (
    <span className="assign-recommend" role="group" aria-label={t.recommend.group(label)}>
      {candidates.slice(0, 2).map((chip) => (
        <Button
          key={chip.value}
          size="sm"
          variant="outlined"
          disabled={disabled}
          title={chip.label}
          aria-label={t.recommend.apply(label, chip.label)}
          onClick={() => onPick(chip)}
        >
          {t.recommend.chip(chip.code)}
        </Button>
      ))}
    </span>
  );
};

export interface AssignRowInfo {
  workOrderNo: string;
  operationName: string;
  planDate: string;
  quantity: string;
  lineName?: string;
  selected: boolean;
  status?: ReactNode;
  columnCount: number;
  onFocus: () => void;
}

export interface AssignRowHandle {
  save: () => Promise<void>;
  reset: () => void;
  check: () => void;
  lineId: () => string;
  moldNeeded: () => boolean;
  applyMold: (moldId: string, label: string) => void;
}

const DateTimeCell = ({
  label,
  value,
  disabled,
  invalid,
  onChange,
}: {
  label: string;
  value: string;
  disabled: boolean;
  invalid: boolean;
  onChange: (value: string) => void;
}) => {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState({ top: 0, left: 0 });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event: PointerEvent): void => {
      if (!(event.target instanceof Element)) return;
      if (panelRef.current?.contains(event.target) || buttonRef.current?.contains(event.target))
        return;
      if (event.target.closest('.process-page, .action-bar') !== null) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    const onScroll = (event: Event): void => {
      if (event.target instanceof Node && panelRef.current?.contains(event.target)) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open]);
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="erp-wo-assign-datetime"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-invalid={invalid || undefined}
        disabled={disabled}
        onClick={() => {
          const rect = buttonRef.current?.getBoundingClientRect();
          if (rect !== undefined)
            setAt({
              top: rect.bottom + 4,
              left: Math.max(8, Math.min(rect.left, window.innerWidth - 320)),
            });
          setOpen((current) => !current);
        }}
      >
        {value === '' ? (
          <span className="erp-wo-assign-datetime-empty">{w.common.select}</span>
        ) : (
          dateTimeText(value).slice(5)
        )}
      </button>
      {open &&
        createPortal(
          <div
            ref={panelRef}
            className="erp-wo-assign-datetime-panel"
            role="dialog"
            aria-label={label}
            style={{ top: at.top, left: at.left }}
          >
            <DateTimeField
              minDate={plantToday()}
              timePicker
              size="md"
              label={label}
              value={value}
              invalid={invalid}
              onChange={onChange}
            />
            <Button size="sm" variant="outlined" onClick={() => setOpen(false)}>
              {messages.common.close}
            </Button>
          </div>,
          document.body,
        )}
    </>
  );
};

interface EditorSessionProps {
  row?: AssignRowInfo;
  onRegister?: (handle: AssignRowHandle | null) => void;
  readOnly?: boolean;
  actionTargetId?: string;
  summary?: string;
  title: string;
  workOrder: WorkOrderFact;
  plantId: number | null;
  erpStorage?: Pick<ProductionOrderFact, 'erpStorageLocationCode' | 'erpStorageWarehouse'>;
  planDate: string | null;
  onDirtyChange: (dirty: boolean) => void;
  onSaved: (ready: boolean) => void;
}

const EditorSession = ({
  row,
  onRegister,
  readOnly = false,
  actionTargetId,
  summary,
  title,
  workOrder,
  plantId,
  erpStorage: orderStorage,
  planDate,
  onDirtyChange,
  onSaved,
}: EditorSessionProps) => {
  const inProcess = workOrder.inProcessWarehouse;
  const erpStorage = inProcess ? undefined : orderStorage;
  const requiredFields = requiredAssignmentFields(workOrder);
  const [actionTarget, setActionTarget] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setActionTarget(actionTargetId === undefined ? null : document.getElementById(actionTargetId));
  }, [actionTargetId]);
  const toast = useToast();
  const seeded = workOrderAssignmentDraftFrom(workOrder);
  const [baseline, setBaseline] = useState(seeded);
  const [draft, setDraft] = useState(seeded);
  const occupancy = useEquipmentOccupancy(
    idOrNull(draft.plannedEquipmentId),
    workOrder.workOrderId,
  );
  const [checkingOccupancy, setCheckingOccupancy] = useState(false);
  const [occupancyError, setOccupancyError] = useState('');
  const [labels, setLabels] = useState<Record<string, string>>({});
  const [revealErrors, setRevealErrors] = useState(false);
  const [locationOpen, setLocationOpen] = useState(true);
  const [prefillSettled, setPrefillSettled] = useState(false);
  const [planOpen, setPlanOpen] = useState(true);
  const errorIdPrefix = useId();
  const headingId = useId();
  const lines = useWorkOrderProductionLines(plantId, 1);
  const shifts = useWorkOrderShifts(plantId, 1);
  const locations = useWorkOrderLocations(plantId);
  const equipment = useWorkOrderEquipment(idOrNull(draft.plannedEquipmentId));
  const mold = useWorkOrderMold(idOrNull(draft.plannedMoldId));
  const worker = useWorkOrderWorker(idOrNull(draft.responsibleWorkerId));
  const recommendations = useWorkOrderResourceRecommendations(workOrder.workOrderId);
  const validation = useWorkOrderValidation(workOrder.workOrderId);
  const lineSource = useLineSource(plantId);
  const equipmentSource = useEquipmentSource(plantId, idOrNull(draft.productionLineId));
  const moldSource = useMoldSource(plantId);
  const appliedLocation = locations.items.find(
    (item) => item.locationId === workOrder.defaultFgLocationId,
  );
  const fgSource = useLocationSource(plantId, '', {
    erpCode: workOrder.fgWarehouseDiffersFromErp
      ? workOrder.fgWarehouseCode
      : erpStorage?.erpStorageLocationCode,
    warehouseId: workOrder.fgWarehouseDiffersFromErp
      ? appliedLocation?.warehouseId
      : erpStorage?.erpStorageWarehouse?.id,
  });
  const plantWarehouses = useWorkOrderWarehouses(plantId);
  const itemType = useItemCodeNames([workOrder.itemId]).get(workOrder.itemId)?.itemTypeCode;
  const lineHasReceiptLocation =
    lines.data?.items.find((item) => String(item.productionLineId) === draft.productionLineId)
      ?.defaultFgLocationId != null;
  const defaultWarehouse =
    inProcess !== undefined ||
    erpStorage?.erpStorageLocationCode ||
    lines.data === undefined ||
    lineHasReceiptLocation ||
    itemType === undefined ||
    goesToInProcessWarehouse(itemType)
      ? undefined
      : defaultReceiptWarehouse(
          (plantWarehouses.data?.items ?? []).filter((item) => item.isActive),
          (item) => item.warehouseCode,
        );
  const arrival = useWarehouseArrival(
    erpStorage?.erpStorageLocationCode
      ? erpStorage.erpStorageWarehouse?.id
      : defaultWarehouse?.warehouseId,
  );
  useEffect(() => {
    if (readOnly) return;
    const location = arrival.data?.location;
    if (!location || baseline.defaultFgLocationId !== '') return;
    setDraft((current) =>
      current.defaultFgLocationId === ''
        ? { ...current, defaultFgLocationId: String(location.locationId) }
        : current,
    );
  }, [readOnly, arrival.data, baseline.defaultFgLocationId, draft.defaultFgLocationId]);
  const dirty = !readOnly && !workOrderDraftEquals(baseline, draft);
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

  const queryClient = useQueryClient();
  const update = useUpdateWorkOrder({
    workOrderId: workOrder.workOrderId,
    onSuccess: (saved) => {
      void invalidateFlow(queryClient);
      const next = workOrderAssignmentDraftFrom(saved);
      setBaseline(next);
      setDraft(next);
      setRevealErrors(false);
      toast.show({ variant: 'success', description: messages.common.saved });
      void validation.refetch().then((result) => {
        const report = result.data;
        onSaved(
          requiredFields.every((field) => saved[field] !== null) &&
            report !== undefined &&
            report.passed &&
            !report.findings.some((finding) => finding.severity === 'BLOCK'),
        );
      });
    },
  });

  const lineOf = (id: string) =>
    lines.data?.items.find((item) => String(item.productionLineId) === id);
  const linesLoaded = lines.data !== undefined || lines.isError;
  useEffect(() => {
    if (readOnly || prefillSettled || !linesLoaded) return;
    setPrefillSettled(true);
    if (baseline.productionLineId === '') {
      return;
    }
    const line = lines.data?.items.find(
      (item) => String(item.productionLineId) === baseline.productionLineId,
    );
    if (line === undefined) return;
    const filled: Partial<WorkOrderAssignmentDraft> = {
      ...(!inProcess && !erpStorage?.erpStorageLocationCode
        ? {
            defaultFgLocationId:
              line.defaultFgLocationId == null ? '' : String(line.defaultFgLocationId),
          }
        : {}),
    };
    if (Object.values(filled).every((value) => value === '')) return;
    setDraft((current) => ({
      ...current,
      ...Object.fromEntries(
        Object.entries(filled).filter(
          ([field]) => current[field as keyof WorkOrderAssignmentDraft] === '',
        ),
      ),
    }));
  }, [
    readOnly,
    baseline,
    lines.data,
    linesLoaded,
    prefillSettled,
    erpStorage?.erpStorageLocationCode,
  ]);
  const patch = (next: Partial<WorkOrderAssignmentDraft>) => {
    if (readOnly) return;
    update.reset();
    setDraft((current) => {
      const merged = { ...current, ...next };
      if (
        next.productionLineId !== undefined &&
        next.productionLineId !== current.productionLineId
      ) {
        merged.plannedEquipmentId = next.plannedEquipmentId ?? '';
      }
      if (
        next.plannedShiftId !== undefined &&
        next.plannedShiftId !== current.plannedShiftId &&
        planDate !== null
      ) {
        Object.assign(
          merged,
          plannedWindowLocal(planDate, next.plannedShiftId, shifts.data?.items ?? []),
        );
      }
      return merged;
    });
  };
  const pick = (
    field: IdField,
    picked: ReferenceRow,
    extra: Partial<WorkOrderAssignmentDraft> = {},
  ) => {
    setLabels((current) => ({
      ...current,
      [`${field}:${String(picked.id)}`]: isLocationField(field)
        ? locationOptionLabel({ locationCode: picked.code, locationName: picked.name })
        : field === 'productionLineId' && row !== undefined
          ? picked.name
          : named(picked.name, picked.code),
    }));
    patch({ ...extra, [field]: String(picked.id) });
  };

  const validationResult = validateWorkOrderAssignmentDraft(draft, requiredFields);
  const errorOf = (field: keyof WorkOrderAssignmentDraft): string | undefined => {
    const error = validationResult.fieldErrors[field] ?? undefined;
    const server = update.fieldErrors[field];
    if (server !== undefined) return server;
    if (error === undefined) return undefined;
    if (error === 'REQUIRED' && !revealErrors) return undefined;
    return workOrderFieldErrorMessage(error);
  };
  const locationLabel = (id: string) => {
    const item = locations.items.find((entry) => String(entry.locationId) === id);
    return item === undefined ? '' : locationOptionLabel(item);
  };
  const labelOf = (field: IdField): string => {
    const value = draft[field];
    if (value === '') return '';
    const known = labels[`${field}:${value}`];
    if (known !== undefined) return known;
    switch (field) {
      case 'productionLineId': {
        const line = lineOf(value);
        return line === undefined
          ? ''
          : row !== undefined
            ? localName(line.lineName, line.nameVi)
            : named(localName(line.lineName, line.nameVi), line.lineCode);
      }
      case 'plannedEquipmentId':
        return equipment.data === undefined
          ? ''
          : named(equipment.data.equipmentName, equipment.data.equipmentCode);
      case 'plannedMoldId':
        return mold.data === undefined ? '' : named(mold.data.moldName, mold.data.moldCode);
      case 'responsibleWorkerId':
        return worker.data === undefined ? '' : named(worker.data.workerName, worker.data.workerNo);
      default:
        return locationLabel(value);
    }
  };
  const chips = toRecommendationChips(recommendations.data, {
    slotChanged:
      draft.plannedEquipmentId !== baseline.plannedEquipmentId ||
      draft.plannedShiftId !== baseline.plannedShiftId ||
      draft.plannedStartAtLocal !== baseline.plannedStartAtLocal,
  });
  const plan = useProductionPlanDetail(workOrder.productionPlanId);
  const operations = useRoutingOperations(plan.data?.routingId ?? null);
  const operation = operations.data?.items.find(
    (item) => item.routingOperationId === workOrder.routingOperationId,
  );
  const resourceRequired = (field: string) =>
    field === 'plannedEquipmentId'
      ? operation?.equipmentRequired === true
      : field === 'plannedMoldId'
        ? operation?.moldRequired === true
        : field !== 'responsibleWorkerId' && field !== 'plannedShiftId';
  const lineEquipments = useWorkOrderEquipments(plantId, idOrNull(draft.productionLineId), 1);
  const equipmentFilledFor = useRef<string | null>(null);
  const equipmentNeeded = resourceRequired('plannedEquipmentId');
  useEffect(() => {
    const lineId = draft.productionLineId;
    if (readOnly || !equipmentNeeded || lineId === '' || equipmentFilledFor.current === lineId)
      return;
    if (draft.plannedEquipmentId !== '') {
      equipmentFilledFor.current = lineId;
      return;
    }
    const items = lineEquipments.data?.items;
    if (items === undefined) return;
    equipmentFilledFor.current = lineId;
    const first = items
      .filter((item) => String(item.productionLineId) === lineId)
      .sort((a, b) => a.equipmentCode.localeCompare(b.equipmentCode))[0];
    if (first === undefined) return;
    setLabels((current) => ({
      ...current,
      [`plannedEquipmentId:${String(first.equipmentId)}`]: named(
        first.equipmentName,
        first.equipmentCode,
      ),
    }));
    setDraft((current) =>
      current.productionLineId === lineId && current.plannedEquipmentId === ''
        ? { ...current, plannedEquipmentId: String(first.equipmentId) }
        : current,
    );
  }, [
    readOnly,
    equipmentNeeded,
    draft.productionLineId,
    draft.plannedEquipmentId,
    lineEquipments.data,
  ]);
  const saving = update.isSaving || checkingOccupancy;
  const required = (field: string) =>
    (requiredFields as readonly string[]).includes(field) ||
    ((field === 'plannedEquipmentId' || field === 'plannedMoldId') && resourceRequired(field));
  const errorLine = (field: keyof WorkOrderAssignmentDraft): ReactNode => {
    const error = errorOf(field);
    return error === undefined ? null : (
      <span id={`${errorIdPrefix}-${field}`} className="field-error">
        {error}
      </span>
    );
  };
  const reference = (
    field: IdField,
    label: string,
    source: ReturnType<typeof useLineSource>,
    options: {
      chips?: ResourceRecommendationChip[];
      onPick?: (row: ReferenceRow) => void;
      addon?: ReactNode;
    } = {},
  ) =>
    !resourceRequired(field) ? null : (
      <ReferenceField
        wrapValue
        hideLabel={row !== undefined}
        renderPicker={
          field === 'plannedEquipmentId'
            ? (props) => (
                <EquipmentAssignmentPicker
                  {...props}
                  selfId={workOrder.workOrderId}
                  start={draft.plannedStartAtLocal}
                  end={draft.plannedEndAtLocal}
                />
              )
            : undefined
        }
        size="sm"
        label={label}
        valueLabel={labelOf(field)}
        source={source}
        required={required(field)}
        disabled={saving || readOnly}
        invalid={errorOf(field) !== undefined}
        aria-describedby={errorOf(field) === undefined ? undefined : `${errorIdPrefix}-${field}`}
        labelAddon={
          <>
            {options.addon}
            {options.chips !== undefined && (
              <RecommendationLinks
                label={label}
                chips={options.chips}
                value={draft[field]}
                disabled={saving || readOnly}
                onPick={(chip) => {
                  setLabels((current) => ({ ...current, [`${field}:${chip.value}`]: chip.label }));
                  patch(
                    chip.productionLineId === null
                      ? { [field]: chip.value }
                      : { productionLineId: chip.productionLineId, [field]: chip.value },
                  );
                }}
              />
            )}
          </>
        }
        onPick={options.onPick ?? ((row) => pick(field, row))}
        onClear={() => patch({ [field]: '' })}
      >
        {errorLine(field)}
      </ReferenceField>
    );

  const fetchedRows = useRef(new Map<string, ReferenceRow>());
  const optionLabel = (field: IdField, found: ReferenceRow): string =>
    isLocationField(field)
      ? locationOptionLabel({ locationCode: found.code, locationName: found.name })
      : field === 'productionLineId'
        ? found.name
        : named(found.name, found.code);
  const selectCell = (
    field: IdField,
    label: string,
    source: ReturnType<typeof useLineSource>,
    onPickRow?: (found: ReferenceRow) => void,
  ) =>
    !resourceRequired(field) ? null : (
      <PagedSelect
        size="sm"
        aria-label={label}
        aria-required={required(field) || undefined}
        aria-describedby={errorOf(field) === undefined ? undefined : `${errorIdPrefix}-${field}`}
        placeholder={w.common.select}
        queryKey={['production-order', 'assign-row-select', field, ...(source?.key ?? [])]}
        fetchPage={async (query, page) => {
          if (source === null) return { options: [], total: 0 };
          const found = await source.search(query, page, '');
          found.items.forEach((item) =>
            fetchedRows.current.set(`${field}:${String(item.id)}`, item),
          );
          return {
            options: found.items.map((item) => ({
              value: String(item.id),
              label: optionLabel(field, item),
            })),
            total: found.total,
          };
        }}
        leadingOptions={required(field) ? undefined : [{ value: '', label: t.fold.unset }]}
        value={draft[field] === '' ? null : draft[field]}
        selectedOption={draft[field] === '' ? null : { value: draft[field], label: labelOf(field) }}
        disabled={saving || readOnly || source === null}
        invalid={errorOf(field) !== undefined}
        onChange={(value) => {
          if (value === '') {
            patch({ [field]: '' });
            return;
          }
          const found = fetchedRows.current.get(`${field}:${value}`);
          if (found === undefined) patch({ [field]: value });
          else (onPickRow ?? ((picked: ReferenceRow) => pick(field, picked)))(found);
        }}
      />
    );

  const report = validation.data;
  const blocking = report?.findings.find((finding) => finding.severity === 'BLOCK');
  const warning = report?.findings.find((finding) => finding.severity === 'WARN');
  const checkTone =
    report === undefined
      ? 'idle'
      : blocking !== undefined || !report.passed
        ? 'error'
        : warning !== undefined
          ? 'warning'
          : 'success';
  const checkLabel =
    report === undefined
      ? t.check.loading
      : blocking !== undefined || !report.passed
        ? t.check.blocked
        : warning !== undefined
          ? t.check.warning
          : t.check.passed;

  const finding = blocking ?? warning;
  const findingText =
    finding === undefined
      ? null
      : readableFinding(finding.message, {
          equipment:
            equipment.data === undefined
              ? null
              : named(equipment.data.equipmentName, equipment.data.equipmentCode),
          mold: mold.data === undefined ? null : named(mold.data.moldName, mold.data.moldCode),
          worker:
            worker.data === undefined ? null : named(worker.data.workerName, worker.data.workerNo),
        });

  const blockingFields = (report?.findings ?? [])
    .filter((item) => item.severity === 'BLOCK')
    .map((item) => item.field ?? '');
  const locationNeedsInput =
    !inProcess &&
    (draft.productionLineId !== '' || LOCATION_FIELDS.some((field) => draft[field] !== '')) &&
    draft.defaultFgLocationId === '';
  const planNeedsInput =
    draft.plannedShiftId !== '' &&
    (draft.plannedStartAtLocal === '' || draft.plannedEndAtLocal === '');
  const locationNeedsOpen =
    (prefillSettled && locationNeedsInput) ||
    LOCATION_FIELDS.some((field) => errorOf(field) !== undefined) ||
    blockingFields.some((field) => LOCATION_FINDING.test(field));
  const planNeedsOpen =
    planNeedsInput ||
    PLAN_FIELDS.some((field) => errorOf(field) !== undefined) ||
    blockingFields.some((field) => PLAN_FINDING.test(field));
  if (locationNeedsOpen && !locationOpen) setLocationOpen(true);
  if (planNeedsOpen && !planOpen) setPlanOpen(true);
  const line = lineOf(draft.productionLineId);
  const fromLine =
    line !== undefined &&
    LOCATION_FIELDS.every(
      (field) => draft[field] === (line[field] == null ? '' : String(line[field])),
    );
  const locationNames = {
    defaultFgLocationId: te.fgWarehouse,
  };
  const locationPairs: FoldPair[] =
    draft.productionLineId === '' && LOCATION_FIELDS.every((field) => draft[field] === '')
      ? [{ label: '', value: t.fold.afterLine }]
      : (['defaultFgLocationId'] as const).map((field) =>
          inProcess
            ? { label: locationNames[field], value: warehouseText(inProcess) }
            : draft[field] === ''
              ? { label: locationNames[field], value: t.fold.unset, unset: true }
              : {
                  label: locationNames[field],
                  value:
                    field === 'defaultFgLocationId'
                      ? erpStorage?.erpStorageWarehouse
                        ? `${erpStorage.erpStorageWarehouse.name} (${erpStorage.erpStorageWarehouse.code})`
                        : (locations.items.find(
                            (item) => String(item.locationId) === draft.defaultFgLocationId,
                          )?.warehouseName ?? t.fold.unset)
                      : labelOf(field),
                },
        );
  const shiftWindow =
    draft.plannedShiftId === '' || planDate === null
      ? null
      : plannedWindowLocal(planDate, draft.plannedShiftId, shifts.data?.items ?? []);
  const fromShift =
    shiftWindow !== null &&
    shiftWindow.plannedStartAtLocal === draft.plannedStartAtLocal &&
    shiftWindow.plannedEndAtLocal === draft.plannedEndAtLocal;
  const timePair = (label: string, value: string): FoldPair =>
    value === ''
      ? { label, value: t.fold.unset, unset: true }
      : { label, value: dateTimeText(value) };
  const planPairs: FoldPair[] = [
    timePair(t.fold.start, draft.plannedStartAtLocal),
    timePair(t.fold.end, draft.plannedEndAtLocal),
    { label: t.fold.priority, value: draft.priorityNo },
  ];

  const save = async (): Promise<void> => {
    setRevealErrors(true);
    setOccupancyError('');
    const body = toWorkOrderAssignmentUpdate(draft, requiredFields);
    if (readOnly || body === null) return;
    if (draft.plannedEquipmentId !== '') {
      setCheckingOccupancy(true);
      const latest = await occupancy.refetch();
      setCheckingOccupancy(false);
      if (latest.isError || !latest.data) {
        setOccupancyError(te.occupancyFailed);
        return;
      }
      const status = allocationStatus(
        latest.data,
        draft.plannedStartAtLocal,
        draft.plannedEndAtLocal,
      );
      if (status !== allocationClearLabel()) {
        setOccupancyError(status);
        return;
      }
    }
    update.write(body);
  };
  const reset = (): void => {
    setDraft(baseline);
    setRevealErrors(false);
    setOccupancyError('');
    update.reset();
  };
  const applyMold = (moldId: string, label: string) => {
    setLabels((current) => ({ ...current, [`plannedMoldId:${moldId}`]: label }));
    patch({ plannedMoldId: moldId });
  };
  const handle = useRef<AssignRowHandle>({
    save,
    reset,
    check: () => undefined,
    lineId: () => '',
    moldNeeded: () => false,
    applyMold,
  });
  handle.current = {
    save,
    reset,
    check: () => void validation.refetch(),
    lineId: () => draft.productionLineId,
    moldNeeded: () => !readOnly && resourceRequired('plannedMoldId'),
    applyMold,
  };
  useEffect(() => {
    if (onRegister === undefined) return;
    onRegister({
      save: () => handle.current.save(),
      reset: () => handle.current.reset(),
      check: () => handle.current.check(),
      lineId: () => handle.current.lineId(),
      moldNeeded: () => handle.current.moldNeeded(),
      applyMold: (moldId, label) => handle.current.applyMold(moldId, label),
    });
    return () => onRegister(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveAction = (
    <Button
      size="sm"
      variant={actionTargetId === undefined ? 'outlined' : undefined}
      loading={saving}
      disabled={
        readOnly ||
        !dirty ||
        (draft.plannedEquipmentId !== '' &&
          (occupancy.isPending ||
            occupancy.isError ||
            allocationStatus(
              occupancy.data ?? [],
              draft.plannedStartAtLocal,
              draft.plannedEndAtLocal,
            ) !== allocationClearLabel()))
      }
      aria-describedby={!dirty ? `${headingId}-save-note` : undefined}
      onClick={() => void save()}
    >
      {t.actions.save}
    </Button>
  );

  if (row !== undefined) {
    const receiptText = inProcess
      ? warehouseText(inProcess)
      : workOrder.fgWarehouseDiffersFromErp
        ? `${appliedLocation?.warehouseName ?? workOrder.fgWarehouseCode} (${workOrder.fgWarehouseCode})`
        : erpStorage?.erpStorageLocationCode
          ? erpStorage.erpStorageWarehouse
            ? `${erpStorage.erpStorageWarehouse.name} (${erpStorage.erpStorageWarehouse.code})`
            : te.warehouseUnlinked(erpStorage.erpStorageLocationCode)
          : (locations.items.find((item) => String(item.locationId) === draft.defaultFgLocationId)
              ?.warehouseName ?? t.fold.unset);
    const arrivalMissing =
      erpStorage?.erpStorageWarehouse !== undefined &&
      erpStorage.erpStorageWarehouse !== null &&
      (arrival.isError || (arrival.isSuccess && !arrival.data.location));
    const equipmentCell = selectCell(
      'plannedEquipmentId',
      t.fields.plannedEquipmentId,
      equipmentSource,
      (picked) =>
        pick(
          'plannedEquipmentId',
          picked,
          picked.parentId === null ||
            picked.parentId === undefined ||
            String(picked.parentId) === draft.productionLineId
            ? {}
            : { productionLineId: String(picked.parentId) },
        ),
    );
    const moldCell = selectCell('plannedMoldId', t.fields.plannedMoldId, moldSource);
    const recommend = (field: 'plannedMoldId', label: string) => (
      <RecommendationLinks
        label={label}
        chips={chips[field]}
        value={draft[field]}
        disabled={saving || readOnly}
        onPick={(chip) => {
          setLabels((current) => ({ ...current, [`${field}:${chip.value}`]: chip.label }));
          patch(
            chip.productionLineId === null
              ? { [field]: chip.value }
              : { productionLineId: chip.productionLineId, [field]: chip.value },
          );
        }}
      />
    );
    const rowOnlyErrors = new Set(
      Object.entries(update.fieldErrors)
        .filter(([field]) => field !== 'productionLineId' && field !== 'defaultFgLocationId')
        .map(([, message]) => message),
    );
    const notes =
      (update.error !== null && update.error !== undefined) || rowOnlyErrors.size > 0
        ? true
        : occupancyError !== '' || plan.isError || operations.isError || findingText !== null;
    return (
      <>
        <tr
          className="erp-wo-assign-row"
          data-selected={row.selected || undefined}
          data-dirty={dirty || undefined}
          aria-label={`${row.workOrderNo} ${row.operationName}`}
          onFocusCapture={row.onFocus}
          onClick={row.onFocus}
        >
          <th scope="row" className="nowrap-cell">
            {row.workOrderNo}
          </th>
          <td className="erp-wo-assign-operation">{row.operationName}</td>
          <td className="nowrap-cell erp-wo-assign-qty" data-align="end">
            {row.quantity}
          </td>
          <td title={labelOf('productionLineId') || undefined}>
            {selectCell('productionLineId', t.fields.productionLineId, lineSource)}
            {errorLine('productionLineId')}
          </td>
          <td title={labelOf('plannedEquipmentId') || undefined}>
            {equipmentCell === null ? (
              <span className="erp-wo-assign-none">—</span>
            ) : (
              <div className="erp-wo-assign-cell">{equipmentCell}</div>
            )}
          </td>
          <td title={labelOf('plannedMoldId') || undefined}>
            {moldCell === null ? (
              <span className="erp-wo-assign-none">—</span>
            ) : (
              <div className="erp-wo-assign-cell">
                {moldCell}
                {recommend('plannedMoldId', t.fields.plannedMoldId)}
              </div>
            )}
          </td>
          <td
            className="nowrap-cell"
            title={
              inProcess || draft.defaultFgLocationId === ''
                ? undefined
                : labelOf('defaultFgLocationId')
            }
          >
            {inProcess || draft.defaultFgLocationId !== '' || workOrder.fgWarehouseDiffersFromErp
              ? receiptText
              : selectCell('defaultFgLocationId', te.arrivalLocation, fgSource)}
            {errorLine('defaultFgLocationId')}
          </td>
          <td data-align="center">
            <DateTimeCell
              label={t.fields.plannedStartAtLocal}
              value={draft.plannedStartAtLocal}
              disabled={saving || readOnly}
              invalid={errorOf('plannedStartAtLocal') !== undefined}
              onChange={(value) => patch({ plannedStartAtLocal: value })}
            />
          </td>
          <td data-align="center">
            <DateTimeCell
              label={t.fields.plannedEndAtLocal}
              value={draft.plannedEndAtLocal}
              disabled={saving || readOnly}
              invalid={errorOf('plannedEndAtLocal') !== undefined}
              onChange={(value) => patch({ plannedEndAtLocal: value })}
            />
            {errorLine('plannedEndAtLocal')}
          </td>
          <td className="nowrap-cell">
            {row.status ?? (
              <Chip variant="status" size="sm" status={checkTone}>
                {checkLabel}
              </Chip>
            )}
          </td>
        </tr>
        {(notes || arrivalMissing || workOrder.fgWarehouseDiffersFromErp) && (
          <tr className="erp-wo-assign-row-notes" data-selected={row.selected || undefined}>
            <td colSpan={row.columnCount}>
              <div className="erp-wo-assign-notes">
                {findingText !== null && (
                  <p className="assign-check">
                    <span className="assign-check-text">{findingText}</span>
                  </p>
                )}
                {workOrder.fgWarehouseDiffersFromErp && (
                  <p>{te.erpWarehouseDiffers(String(workOrder.erpStorageLocationCode ?? ''))}</p>
                )}
                {arrivalMissing && <p role="alert">{te.arrivalMissing}</p>}
                <SaveErrorBanner error={update.error} />
                {[...rowOnlyErrors].map((message) => (
                  <AlertBanner key={message} variant="error" title={message} />
                ))}
                {occupancyError && <AlertBanner variant="error" title={occupancyError} />}
                {(plan.isError || operations.isError) && (
                  <AlertBanner variant="error">{te.operationSettingsFailed}</AlertBanner>
                )}
              </div>
            </td>
          </tr>
        )}
      </>
    );
  }

  return (
    <section className="assign-editor" aria-labelledby={headingId}>
      <div className="assign-editor-head">
        <h2 id={headingId} className="section-title">
          {t.editorHeading}
        </h2>
        <div className="assign-editor-actions">
          <Button
            size="sm"
            variant="outlined"
            disabled={saving || readOnly}
            onClick={() => void validation.refetch()}
          >
            {t.actions.check}
          </Button>
          <Button
            size="sm"
            variant="outlined"
            disabled={readOnly || !dirty || saving}
            onClick={reset}
          >
            {t.actions.reset}
          </Button>
          {actionTarget === null ? saveAction : createPortal(saveAction, actionTarget)}
        </div>
      </div>
      <span id={`${headingId}-save-note`} className="visually-hidden">
        {t.actions.noChanges}
      </span>
      <div className="erp-wo-assign-selected-target" role="group" aria-label={te.workOrderInfo}>
        <h3 className="field-label">{te.workOrderInfo}</h3>
        <p>{title}</p>
        {summary && <p className="erp-wo-assign-summary">{summary}</p>}
      </div>
      <p className="assign-check">
        <Chip variant="status" size="sm" status={checkTone}>
          {checkLabel}
        </Chip>
        {findingText !== null && <span className="assign-check-text">{findingText}</span>}
      </p>
      <SaveErrorBanner error={update.error} />
      {occupancyError && <AlertBanner variant="error" title={occupancyError} />}
      <h3 className="section-title erp-wo-assignment-input-title">{te.assignInput}</h3>
      {(plan.isError || operations.isError) && (
        <AlertBanner variant="error">{te.operationSettingsFailed}</AlertBanner>
      )}

      <div className="assign-form">
        <h3 className="assign-group-title">{t.groups.equipmentAndMold}</h3>
        <div className="erp-wo-assign-line-control">
          {reference('productionLineId', t.fields.productionLineId, lineSource, {
            addon: (
              <Tooltip content={t.lineHint}>
                <button type="button" className="info-mark" aria-label={t.lineHintLabel}>
                  ⓘ
                </button>
              </Tooltip>
            ),
          })}
        </div>
        {reference('plannedEquipmentId', t.fields.plannedEquipmentId, equipmentSource, {
          chips: chips.plannedEquipmentId,
          addon:
            idOrNull(draft.plannedEquipmentId) !== null ? (
              <EquipmentStatus
                id={Number(draft.plannedEquipmentId)}
                selfId={workOrder.workOrderId}
                start={draft.plannedStartAtLocal}
                end={draft.plannedEndAtLocal}
              />
            ) : undefined,
          onPick: (row) =>
            pick(
              'plannedEquipmentId',
              row,
              row.parentId === null ||
                row.parentId === undefined ||
                String(row.parentId) === draft.productionLineId
                ? {}
                : { productionLineId: String(row.parentId) },
            ),
        })}
        {reference('plannedMoldId', t.fields.plannedMoldId, moldSource, {
          chips: chips.plannedMoldId,
        })}
        <span className="assign-empty" aria-hidden="true" />
        {locationOpen ? (
          <>
            <h3 className="assign-group-title">{t.groups.location}</h3>
            <div className="field-cell">
              <span className="field-label">{te.fgWarehouse}</span>
              <span>
                {inProcess
                  ? warehouseText(inProcess)
                  : workOrder.fgWarehouseDiffersFromErp
                    ? `${appliedLocation?.warehouseName ?? workOrder.fgWarehouseCode} (${workOrder.fgWarehouseCode})`
                    : erpStorage?.erpStorageLocationCode
                      ? erpStorage.erpStorageWarehouse
                        ? `${erpStorage.erpStorageWarehouse.name} (${erpStorage.erpStorageWarehouse.code})`
                        : te.warehouseUnlinked(erpStorage.erpStorageLocationCode)
                      : (locations.items.find(
                          (item) => String(item.locationId) === draft.defaultFgLocationId,
                        )?.warehouseName ?? w.common.unset)}
              </span>
              {workOrder.fgWarehouseDiffersFromErp && (
                <span>
                  {te.erpWarehouseDiffers(String(workOrder.erpStorageLocationCode ?? ''))}
                </span>
              )}
              {erpStorage?.erpStorageWarehouse && arrival.isPending ? (
                <span className="field-note">{te.arrivalChecking}</span>
              ) : null}
              {erpStorage?.erpStorageWarehouse &&
              (arrival.isError || (arrival.isSuccess && !arrival.data.location)) ? (
                <span role="alert">{te.arrivalMissing}</span>
              ) : null}
            </div>
            {inProcess ? (
              <span className="assign-empty" aria-hidden="true" />
            ) : (
              reference(
                'defaultFgLocationId',
                te.arrivalLocation,
                workOrder.fgWarehouseDiffersFromErp ? null : fgSource,
              )
            )}
            <span className="assign-empty" aria-hidden="true" />
          </>
        ) : (
          <FoldLine
            label={fromLine ? t.fold.lineLocations : t.fold.locations}
            pairs={locationPairs}
            disabled={saving || readOnly}
            onExpand={() => setLocationOpen(true)}
          />
        )}
        {planOpen ? (
          <>
            <h3 className="assign-group-title">{t.groups.plan}</h3>
            <div className="assign-plan-row">
              <DateTimeField
                minDate={plantToday()}
                timePicker
                size="md"
                label={t.fields.plannedStartAtLocal}
                value={draft.plannedStartAtLocal}
                disabled={saving || readOnly}
                invalid={errorOf('plannedStartAtLocal') !== undefined}
                onChange={(value) => patch({ plannedStartAtLocal: value })}
              />
              <DateTimeField
                minDate={plantToday()}
                timePicker
                size="md"
                label={t.fields.plannedEndAtLocal}
                value={draft.plannedEndAtLocal}
                disabled={saving || readOnly}
                invalid={errorOf('plannedEndAtLocal') !== undefined}
                onChange={(value) => patch({ plannedEndAtLocal: value })}
              />
              {errorLine('plannedEndAtLocal')}
            </div>
          </>
        ) : (
          <FoldLine
            label={fromShift ? t.fold.shiftPlan : t.fold.plan}
            pairs={planPairs}
            disabled={saving || readOnly}
            onExpand={() => setPlanOpen(true)}
          />
        )}
      </div>
      {resourceRequired('plannedEquipmentId') && (
        <EquipmentOccupancy
          equipmentId={idOrNull(draft.plannedEquipmentId)}
          selfId={workOrder.workOrderId}
          start={draft.plannedStartAtLocal}
          end={draft.plannedEndAtLocal}
          label={labelOf('plannedEquipmentId')}
        />
      )}
    </section>
  );
};

export interface AssignEditorProps {
  row?: AssignRowInfo;
  onRegister?: (handle: AssignRowHandle | null) => void;
  readOnly?: boolean;
  actionTargetId?: string;
  summary?: string;
  title: string;
  workOrderId: number;
  plantId: number | null;
  erpStorage?: Pick<ProductionOrderFact, 'erpStorageLocationCode' | 'erpStorageWarehouse'>;
  planDate: string | null;
  onDirtyChange: (dirty: boolean) => void;
  onSaved: (ready: boolean) => void;
}

export const AssignEditor = ({
  row,
  onRegister,
  readOnly = false,
  actionTargetId,
  summary,
  title,
  workOrderId,
  plantId,
  erpStorage,
  planDate,
  onDirtyChange,
  onSaved,
}: AssignEditorProps) => {
  const detail = useWorkOrderDetail(workOrderId);
  if (row !== undefined && (detail.isPending || detail.data === undefined)) {
    return (
      <tr className="erp-wo-assign-row" aria-label={`${row.workOrderNo} ${row.operationName}`}>
        <th scope="row" className="nowrap-cell">
          {row.workOrderNo}
        </th>
        <td colSpan={row.columnCount - 1}>
          {detail.isPending ? (
            <SkeletonText lines={1} />
          ) : (
            <span className="erp-wo-assign-load-failed">
              {t.loadFailed}{' '}
              <Button size="sm" variant="outlined" onClick={() => void detail.refetch()}>
                {messages.common.retry}
              </Button>
            </span>
          )}
        </td>
      </tr>
    );
  }
  if (detail.isPending) return <SkeletonText lines={6} />;
  if (detail.data === undefined) {
    return (
      <AlertBanner
        variant="error"
        title={t.loadFailed}
        action={
          <Button size="sm" variant="outlined" onClick={() => void detail.refetch()}>
            {messages.common.retry}
          </Button>
        }
      />
    );
  }
  return (
    <EditorSession
      row={row}
      onRegister={onRegister}
      readOnly={readOnly}
      actionTargetId={actionTargetId}
      summary={summary}
      title={title}
      key={JSON.stringify(detail.data)}
      workOrder={detail.data}
      plantId={plantId}
      erpStorage={erpStorage}
      planDate={planDate}
      onDirtyChange={onDirtyChange}
      onSaved={onSaved}
    />
  );
};
