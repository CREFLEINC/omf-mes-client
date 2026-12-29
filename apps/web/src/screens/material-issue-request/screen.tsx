import { AlertBanner, Button, EmptyState } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useMemo, useRef, useState } from 'react';

import { selectableLookupOptions } from '../../patterns/lookup-display';
import { SaveErrorBanner } from '../../patterns/master';
import { useCurrentPlantFilter } from '../../patterns/master-data-plant';
import { formatBaseQty } from '../../patterns/package-qty';
import { splitCodeName } from '../../patterns/split-code-name';
import { isWarehouseChoice } from '../../patterns/warehouse-choice';
import { resolveLineOrigins } from './bom-origin';
import { ExistingRequestBanner } from './existing-request-banner';
import { addLineDraft, patchLineDraft, removeLineDraft, replaceShortageDrafts } from './line-draft';
import { LinePane } from './line-pane';
import type { LineSource } from './line-table';
import { LoadErrorBanner } from './load-error-banner';
import {
  lookupNote,
  useItemNameSources,
  useItemOptions,
  useLocationOptions,
  useUomOptions,
  useWarehouseOptions,
  type LookupResult,
} from './lookups';
import {
  toMaterialIssueRequestBody,
  type MaterialIssueRequestInput,
} from './material-issue-request-body';
import { useMaterialIssueRequestMutation, type PlannedStockConflict } from './mutations';
import { PlannedStockDialog } from './planned-stock-dialog';
import { PublishConfirmDialog, type PublishSummary } from './publish-confirm-dialog';
import { usePublishSubmission } from './publish-submission';
import {
  useExistingRequests,
  useItemBaseUom,
  useFreeStock,
  useShortage,
  useWorkOrderDetail,
} from './queries';
import { ReasonPane } from './reason-pane';
import { useReasonOptions } from './reason-options';
import { ResultPane } from './result-pane';
import { TargetPane, WorkOrderHead } from './target-pane';
import { WorkOrderSelect } from './work-order-select';
import {
  toWorkOrderView,
  type CreatedRequestView,
  type ExistingRequestView,
  type MaterialIssueLineDraft,
  type SelectOption,
  type ShortageLineView,
  type WorkOrderView,
} from './types';
import {
  publishBlockReason,
  validateHeader,
  validateLines,
  visibleHeaderErrors,
  type HeaderDraft,
} from './validation';

const t = messages.materialIssueRequest;

const EMPTY_SHORTAGE: ShortageLineView[] = [];
const EMPTY_EXISTING: ExistingRequestView[] = [];

const toSelectOptions = (
  lookup: LookupResult,
  keep: (entry: LookupResult['entries'][number]) => boolean = () => true,
): SelectOption[] =>
  lookup.entries.filter(keep).map((entry) => ({ value: entry.value, label: entry.label }));

interface FormDraft {
  sourceWarehouseId: string;
  warehouseId: string;
  destinationLocationId: string;
  requiredDate: string;
  requiredTime: string;
  reasonCode: string;
  remarks: string;
}

const EMPTY_FORM: FormDraft = {
  sourceWarehouseId: '',
  warehouseId: '',
  destinationLocationId: '',
  requiredDate: '',
  requiredTime: '',
  reasonCode: '',
  remarks: '',
};

type TargetSignature = `wo:${string}`;

interface CreatedBinding {
  targetSignature: TargetSignature;
  result: CreatedRequestView;
}

export interface Prefill {
  workOrderId: number;
  itemId: number | null;
  qty: string;
  reasonCode: string;
  sourceWarehouseId: string;
}

const ID = /^[1-9]\d*$/;

const AUTO_SOURCE = 'auto';

export const readPrefill = (params: URLSearchParams): Prefill | null => {
  const wo = params.get('wo') ?? '';
  if (!ID.test(wo)) return null;
  const item = params.get('item') ?? '';
  const src = params.get('src') ?? '';
  return {
    workOrderId: Number(wo),
    itemId: ID.test(item) ? Number(item) : null,
    qty: params.get('qty') ?? '',
    reasonCode: params.get('reason') ?? '',
    sourceWarehouseId: ID.test(src) ? src : '',
  };
};

export interface MaterialIssueRequestFormProps {
  prefill: Prefill | null;
  onClose: () => void;
  onCreated?: (result: CreatedRequestView) => void;
  onShowExisting?: (workOrderNo: string) => void;
}

export const MaterialIssueRequestForm = ({
  prefill,
  onClose,
  onCreated,
  onShowExisting,
}: MaterialIssueRequestFormProps) => {
  const [isPrefillApplied, setIsPrefillApplied] = useState(prefill === null);
  const [conflict, setConflict] = useState<PlannedStockConflict | null>(null);
  const [selectedWorkOrder, setSelectedWorkOrder] = useState<WorkOrderView | null>(null);
  const [form, setForm] = useState<FormDraft>(EMPTY_FORM);
  const [lines, setLines] = useState<MaterialIssueLineDraft[]>([]);
  const [isShortageRequested, setIsShortageRequested] = useState(false);
  const [isLoadPending, setIsLoadPending] = useState(false);
  const [isBomEmpty, setIsBomEmpty] = useState(false);
  const [createdBinding, setCreatedBinding] = useState<CreatedBinding | null>(null);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [hasAttemptedPublish, setHasAttemptedPublish] = useState(false);
  const [confirmSummary, setConfirmSummary] = useState<PublishSummary | null>(null);

  const workOrderId = selectedWorkOrder === null ? '' : String(selectedWorkOrder.workOrderId);
  const targetSignature: TargetSignature = `wo:${workOrderId}`;

  const warehouses = useWarehouseOptions();
  const inCurrentPlant = useCurrentPlantFilter();
  const warehouseId = form.warehouseId === '' ? null : Number(form.warehouseId);
  const locations = useLocationOptions(warehouseId);
  const items = useItemOptions();
  const uoms = useUomOptions();
  const reasons = useReasonOptions();

  const numericWorkOrderId = selectedWorkOrder?.workOrderId ?? null;
  const shortage = useShortage(numericWorkOrderId, isShortageRequested);
  const shortageLines = shortage.data ?? EMPTY_SHORTAGE;
  const existing = useExistingRequests(numericWorkOrderId);

  const submittingTargetRef = useRef<TargetSignature | null>(null);
  const loadTargetRef = useRef<TargetSignature | null>(null);
  const submission = usePublishSubmission();

  const workOrderDetail = useWorkOrderDetail(
    selectedWorkOrder?.workOrderId ?? (isPrefillApplied ? null : (prefill?.workOrderId ?? null)),
  );
  const productionWarehouses = workOrderDetail.data?.productionWarehouses ?? [];
  const usesProductionWarehouses =
    selectedWorkOrder !== null &&
    workOrderDetail.data?.workOrderId === selectedWorkOrder.workOrderId &&
    workOrderDetail.data.productionWarehouseMode === true;
  const lacksProductionWarehouse = usesProductionWarehouses && productionWarehouses.length === 0;
  const lineItemIds = [
    ...new Set(
      lines.map((row) => Number(row.itemId)).filter((id) => Number.isInteger(id) && id > 0),
    ),
  ].sort((a, b) => a - b);
  const freeStock = useFreeStock(
    usesProductionWarehouses ? productionWarehouses.map((warehouse) => warehouse.warehouseId) : [],
    usesProductionWarehouses ? lineItemIds : [],
  );
  const sourceOf = (row: MaterialIssueLineDraft): LineSource | null => {
    const itemId = Number(row.itemId);
    if (!Number.isInteger(itemId) || itemId <= 0 || freeStock.data === undefined) return null;
    const candidates =
      form.sourceWarehouseId === ''
        ? productionWarehouses
        : productionWarehouses.filter(
            (warehouse) => String(warehouse.warehouseId) === form.sourceWarehouseId,
          );
    let best: { name: string; free: number } | null = null;
    for (const warehouse of candidates) {
      const free = freeStock.data.free.get(`${String(warehouse.warehouseId)}:${String(itemId)}`);
      if (free !== undefined && (best === null || free > best.free)) {
        best = { name: warehouse.warehouseName, free };
      }
    }
    if (best !== null) return { warehouse: best.name, remaining: best.free };
    return form.sourceWarehouseId === ''
      ? { warehouse: null, remaining: null }
      : { warehouse: candidates[0]?.warehouseName ?? null, remaining: 0 };
  };
  const returnPendingItems = lineItemIds.flatMap((itemId) => {
    const qty = (freeStock.data?.returnPending ?? [])
      .filter(
        (row) =>
          row.itemId === itemId &&
          (form.sourceWarehouseId === '' || String(row.warehouseId) === form.sourceWarehouseId),
      )
      .reduce((sum, row) => sum + row.returnPendingQty, 0);
    const uomId = lines.find((row) => row.itemId === String(itemId))?.uomId;
    const uom = uoms.entries.find((entry) => entry.value === uomId)?.label ?? '';
    return qty > 0 ? [{ itemId, qty: formatBaseQty(qty, splitCodeName(uom, '').code) }] : [];
  });
  const prefillUom = useItemBaseUom(isPrefillApplied ? null : (prefill?.itemId ?? null));

  useEffect(() => {
    if (isPrefillApplied || prefill === null || selectedWorkOrder !== null) return;
    if (workOrderDetail.data?.workOrderId === prefill.workOrderId) {
      setSelectedWorkOrder(toWorkOrderView(workOrderDetail.data));
    } else if (workOrderDetail.isError) {
      setIsPrefillApplied(true);
    }
  }, [isPrefillApplied, prefill, selectedWorkOrder, workOrderDetail.data, workOrderDetail.isError]);

  const create = useMaterialIssueRequestMutation({
    onPlannedStockConflict: setConflict,
    onSuccess: (result) => {
      const boundSignature = submittingTargetRef.current;

      setCreatedBinding(
        boundSignature === null ? null : { targetSignature: boundSignature, result },
      );
      onCreated?.(result);
    },
  });

  const resetCreateIfIdle = (): void => {
    if (create.isSaving) return;

    create.reset();
  };

  useEffect(() => {
    setForm((prev) => ({
      ...prev,
      sourceWarehouseId: '',
      warehouseId: '',
      destinationLocationId: '',
    }));
    setConflict(null);
    setLines([]);
    setIsShortageRequested(false);
    setIsLoadPending(false);
    setIsBomEmpty(false);
    loadTargetRef.current = null;
    setTouched({});
    setHasAttemptedPublish(false);
    resetCreateIfIdle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workOrderId]);

  useEffect(() => {
    if (isPrefillApplied || prefill === null) return;
    if (selectedWorkOrder?.workOrderId !== prefill.workOrderId) return;
    if (prefill.itemId !== null && prefillUom.isPending) return;
    setForm((prev) => ({
      ...prev,
      reasonCode: prefill.reasonCode,
      sourceWarehouseId: prefill.sourceWarehouseId,
    }));
    if (prefill.itemId !== null) {
      const line = {
        ...addLineDraft([])[0],
        itemId: String(prefill.itemId),
        uomId:
          prefillUom.data === null || prefillUom.data === undefined ? '' : String(prefillUom.data),
        requestedQty: prefill.qty,
      } as MaterialIssueLineDraft;
      setLines([line]);
    }
    setIsShortageRequested(true);
    setIsPrefillApplied(true);
  }, [isPrefillApplied, prefill, selectedWorkOrder, prefillUom.isPending, prefillUom.data]);

  const resolvedLines = useMemo(
    () => resolveLineOrigins(lines, shortageLines),
    [lines, shortageLines],
  );

  const itemNameSources = useItemNameSources(
    resolvedLines.filter((line) => line.origin === 'shortage').map((line) => line.itemId),
  );

  const boundCreated =
    createdBinding !== null && createdBinding.targetSignature === targetSignature
      ? createdBinding.result
      : null;

  const isLocked = create.isSaving || boundCreated !== null;

  const header: HeaderDraft = { workOrderId, ...form };
  const headerLocalErrors = validateHeader(header, {
    destinationOptional: usesProductionWarehouses,
  });

  const headerErrors = {
    ...create.fieldErrors,
    ...visibleHeaderErrors(headerLocalErrors, touched, hasAttemptedPublish),
  };
  const lineErrors = validateLines(resolvedLines).errors;

  const markTouched = (fields: readonly string[], cascaded: readonly string[]): void => {
    setTouched((prev) => {
      const next = { ...prev };

      for (const field of fields) {
        next[field] = !cascaded.includes(field);
        if (field === 'requiredDate' || field === 'requiredTime') next.requiredAt = true;
      }

      return next;
    });
  };

  const changeForm = (
    patch: Partial<FormDraft>,
    cascaded: readonly (keyof FormDraft)[] = [],
  ): void => {
    setForm((prev) => ({ ...prev, ...patch }));
    markTouched(Object.keys(patch), cascaded);

    for (const field of Object.keys(patch)) create.clearFieldError(field);
  };

  const selectWorkOrder = (workOrder: WorkOrderView): void => {
    setSelectedWorkOrder(workOrder);
    create.clearFieldError('workOrderId');
  };

  const patchLine = (key: string, patch: Partial<Omit<MaterialIssueLineDraft, 'key'>>): void => {
    setLines((prev) => patchLineDraft(prev, key, patch));
  };

  const removeLine = (key: string): void => {
    setLines((prev) => removeLineDraft(prev, key));
  };

  const addLine = (): void => {
    setLines((prev) => addLineDraft(prev));
  };

  const loadShortage = (): void => {
    const pressedTarget = targetSignature;

    loadTargetRef.current = pressedTarget;
    setIsShortageRequested(true);
    setIsLoadPending(true);

    void (async () => {
      try {
        const result = await shortage.refetch();

        if (loadTargetRef.current !== pressedTarget) return;

        if (result.isSuccess && result.data !== undefined) {
          setLines((prev) => replaceShortageDrafts(prev, result.data));
          setIsBomEmpty(result.data.length === 0);
        }
      } catch {
      } finally {
        setIsLoadPending(false);
      }
    })();
  };

  const publishInput = (acceptPlannedOverride: boolean): MaterialIssueRequestInput => ({
    workOrderId,
    destinationLocationId: form.destinationLocationId,
    requiredDate: form.requiredDate,
    requiredTime: form.requiredTime,
    reasonCode: form.reasonCode,
    remarks: form.remarks,
    lines: resolvedLines,
    shortage: shortageLines,
    ...(usesProductionWarehouses
      ? {
          destinationLocationId: '',
          sourceWarehouseId: form.sourceWarehouseId,
          destinationOptional: true,
          acceptPlannedOverride,
        }
      : {}),
  });

  const publish = (acceptPlannedOverride = false): void => {
    setHasAttemptedPublish(true);
    setConflict(null);

    const body = submission.build(publishInput(acceptPlannedOverride));

    if (body === null) return;

    submittingTargetRef.current = targetSignature;
    create.write(body);
  };

  const openPublishConfirm = (): void => {
    if (selectedWorkOrder === null) return;
    if (usesProductionWarehouses && lineItemIds.length > 0) void freeStock.refetch();

    const labelOf = (lookup: LookupResult, value: string): string | null =>
      value === ''
        ? null
        : (toSelectOptions(lookup).find((option) => option.value === value)?.label ?? value);
    const requiredAt = [form.requiredDate, form.requiredTime]
      .filter((part) => part !== '')
      .join(' ');

    const requestLines = toMaterialIssueRequestBody(publishInput(false), new Date())?.lines ?? [];

    setConfirmSummary({
      workOrderNo: selectedWorkOrder.workOrderNo,
      warehouse: labelOf(warehouses, form.warehouseId),
      sourceWarehouse: !usesProductionWarehouses
        ? null
        : form.sourceWarehouseId === ''
          ? t.sourceWarehouse.auto
          : (productionWarehouses.find(
              (warehouse) => String(warehouse.warehouseId) === form.sourceWarehouseId,
            )?.warehouseName ?? form.sourceWarehouseId),
      destination: labelOf(locations, form.destinationLocationId),
      requiredAt: requiredAt === '' ? null : requiredAt,
      lineCount: requestLines.length,
      itemIds: requestLines.map((line) => line.itemId),
    });
  };

  const failureNote = (lookup: LookupResult): string | undefined =>
    lookup.isError ? lookupNote(lookup) : undefined;
  const warehouseNote = (): string | undefined => failureNote(warehouses);

  return (
    <div className="material-issue-request-form">
      <div className="material-issue-request-form-head">
        <h2 className="pane-title">{t.form.title}</h2>
        <Button variant="outlined" size="sm" disabled={create.isSaving} onClick={onClose}>
          {t.form.close}
        </Button>
      </div>
      {prefill !== null && (
        <div className="banner-slot">
          <AlertBanner variant="info">{t.prefilled}</AlertBanner>
        </div>
      )}

      <div className="filter-bar material-issue-request-wo-row">
        <WorkOrderSelect
          value={selectedWorkOrder}
          onChange={selectWorkOrder}
          disabled={isLocked}
          error={headerErrors.workOrderId}
        />
      </div>

      {selectedWorkOrder === null ? (
        <EmptyState
          size="sm"
          title={t.empty.noWorkOrderTitle}
          description={t.empty.noWorkOrderDescription}
        />
      ) : (
        <>
          <WorkOrderHead workOrder={selectedWorkOrder} uomLookup={uoms} />
          <ExistingRequestBanner
            requests={existing.data?.items ?? EMPTY_EXISTING}
            total={existing.data?.total ?? 0}
            {...(onShowExisting === undefined
              ? {}
              : { onShow: () => onShowExisting(selectedWorkOrder.workOrderNo) })}
          />

          <TargetPane
            warehouseOptions={toSelectOptions(
              warehouses,
              (entry) =>
                inCurrentPlant(entry.plantId) && isWarehouseChoice(entry, form.warehouseId),
            )}
            warehouseNote={warehouseNote()}
            warehouseId={form.warehouseId}
            onChangeWarehouse={(value) => {
              changeForm({ warehouseId: value, destinationLocationId: '' }, [
                'destinationLocationId',
              ]);
            }}
            locationOptions={selectableLookupOptions(locations, form.destinationLocationId)}
            locationNote={failureNote(locations)}
            destinationLocationId={form.destinationLocationId}
            onChangeDestination={(value) => {
              changeForm({ destinationLocationId: value });
            }}
            requiredDate={form.requiredDate}
            requiredTime={form.requiredTime}
            onChangeRequiredDate={(value) => {
              changeForm({ requiredDate: value });
            }}
            onChangeRequiredTime={(value) => {
              changeForm({ requiredTime: value });
            }}
            headerErrors={headerErrors}
            isLocked={isLocked}
            sourceWarehouse={
              usesProductionWarehouses
                ? {
                    options: [
                      { value: AUTO_SOURCE, label: t.sourceWarehouse.auto },
                      ...productionWarehouses.map((warehouse) => ({
                        value: String(warehouse.warehouseId),
                        label: `${warehouse.warehouseCode} ${warehouse.warehouseName}`,
                      })),
                    ],
                    value: form.sourceWarehouseId === '' ? AUTO_SOURCE : form.sourceWarehouseId,
                    note: lacksProductionWarehouse ? t.sourceWarehouse.none : undefined,
                    info: lacksProductionWarehouse
                      ? undefined
                      : form.sourceWarehouseId === ''
                        ? t.sourceWarehouse.autoHelp(productionWarehouses.length)
                        : t.sourceWarehouse.fixedHelp(
                            productionWarehouses.find(
                              (warehouse) =>
                                String(warehouse.warehouseId) === form.sourceWarehouseId,
                            )?.warehouseName ?? form.sourceWarehouseId,
                          ),
                    onChange: (value) => {
                      changeForm({ sourceWarehouseId: value === AUTO_SOURCE ? '' : value });
                    },
                  }
                : undefined
            }
          />

          <LinePane
            rows={resolvedLines}
            errors={lineErrors}
            itemLookup={items}
            itemNameSources={itemNameSources}
            uomLookup={uoms}
            uomOptions={toSelectOptions(uoms)}
            isLocked={isLocked}
            isLoadingShortage={isLoadPending && shortage.isFetching}
            linesError={headerErrors.lines}
            shortageErrorBanner={
              shortage.isError ? (
                <LoadErrorBanner error={shortage.error} onRetry={loadShortage} />
              ) : null
            }
            onLoadShortage={loadShortage}
            onAddLine={addLine}
            onPatchLine={patchLine}
            onRemoveLine={removeLine}
            isBomEmpty={isBomEmpty}
            {...(usesProductionWarehouses ? { sourceOf } : {})}
          />

          <div className="material-issue-request-footer">
            <ReasonPane
              reasons={reasons}
              info={usesProductionWarehouses ? t.reasonHelp : undefined}
              reasonCode={form.reasonCode}
              onChangeReason={(value) => {
                changeForm({ reasonCode: value });
              }}
              remarks={form.remarks}
              onChangeRemarks={(value) => {
                changeForm({ remarks: value });
              }}
              reasonError={headerErrors.reasonCode}
              remarksError={headerErrors.remarks}
              isLocked={isLocked}
            />

            <ResultPane
              publishBlockReason={
                lacksProductionWarehouse
                  ? t.sourceWarehouse.none
                  : publishBlockReason({
                      header,
                      lines: resolvedLines,
                      isSaving: create.isSaving,
                      hasPublished: boundCreated !== null,
                      destinationOptional: usesProductionWarehouses,
                    })
              }
              banner={conflict === null ? <SaveErrorBanner error={create.error} /> : null}
              created={boundCreated}
              onPublish={openPublishConfirm}
            />
            {confirmSummary !== null && (
              <PublishConfirmDialog
                summary={confirmSummary}
                returnPendingItems={returnPendingItems.filter((row) =>
                  confirmSummary.itemIds.includes(row.itemId),
                )}
                itemLabel={(itemId) =>
                  items.entries.find((entry) => entry.value === String(itemId))?.label
                }
                onClose={() => setConfirmSummary(null)}
                onConfirm={() => {
                  setConfirmSummary(null);
                  publish();
                }}
              />
            )}
            {conflict !== null && (
              <PlannedStockDialog
                conflict={conflict}
                itemLabel={(itemId) =>
                  items.entries.find((entry) => entry.value === String(itemId))?.label
                }
                warehouseLabel={(warehouseId) =>
                  productionWarehouses.find((warehouse) => warehouse.warehouseId === warehouseId)
                    ?.warehouseName ?? String(warehouseId)
                }
                isSaving={create.isSaving}
                onFix={() => setConflict(null)}
                onOverride={() => publish(true)}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
};
