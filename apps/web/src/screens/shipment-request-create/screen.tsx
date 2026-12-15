import { Button, Dialog, SkeletonText, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { useDeselectConfirm } from '../../patterns/deselect-confirm';
import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import { SaveErrorBanner } from '../../patterns/master';
import { PAGE_SIZES } from '../../patterns/page-nav';
import { usePageSizeSearchParams } from '../../patterns/page-nav/page-size-param';
import { useSession } from '../../patterns/session';
import { splitCodeName } from '../../patterns/split-code-name';
import { ErpRefreshButton } from '../erp-inbound/erp-refresh-button';
import { AssignmentFormPane } from './assignment-form-pane';
import { EmptyFormPlaceholder } from './empty-form-placeholder';
import { InspectionOffDialog } from './inspection-off-dialog';
import { InspectionSkipDialog, type SkippedItemRow } from './inspection-skip-dialog';
import { skippedItemRowsOf } from './inspection-skip';
import {
  EMPTY_FILTERS,
  readFilters,
  readPage,
  readTarget,
  targetModeOf,
  toSearchParams,
  toSourceFilterQuery,
  type FilterChip,
  type SourceFilters,
} from './filters';
import {
  addLineDraft,
  clearWarehousesOutside,
  emptyLineDraft,
  fillWarehousesFromErp,
  lineDraftsFromSalesOrder,
  patchLineDraft,
  resolveInspection,
  removeLineDraft,
  setAllInspection,
  setAllWarehouses,
  setLineWarehouse,
  splitLineDraft,
} from './line-draft';
import { LoadErrorBanner } from './load-error-banner';
import {
  describeReference,
  lookupNote,
  toReference,
  useAvailableQty,
  useBusinessUnitOptions,
  useCustomerOptions,
  useItemNames,
  useShipToPartnerOptions,
  useUomOptions,
  useWarehouseOptions,
  type DataScope,
  type LookupResult,
} from './lookups';
import { inspectionDefaultOf, missingItemIdsOf, useOqcReadiness } from './oqc-readiness';
import { PageNav } from './page-nav';
import { toPageView } from './pagination';
import { sourceQueryKeys, useSalesOrderDetail, useSalesOrderList } from './source-queries';
import { SourceFilterBar } from './source-filter-bar';
import { SourceListTable } from './source-list-table';
import { StandaloneCreateDialog } from './standalone-create-dialog';
import { toShipmentRequestCreateBody } from './shipment-request-create-body';
import { useShipmentRequestCreateMutation } from './mutations';
import {
  isCancelledSalesOrder,
  type CreatedShipmentRequestView,
  type SalesOrderView,
  type SelectOption,
  type ShipmentRequestLineDraft,
} from './types';
import {
  hasAllocatableLine,
  linesMissingWarehouse,
  splitGroupsOf,
  validateHeader,
  validateLines,
} from './validation';
import './layout.css';

const LIST_PAGE_SIZE = 50;

const t = messages.shipmentRequestCreate;

const localTodayIso = (): string => {
  const now = new Date();
  return `${String(now.getFullYear())}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

const EMPTY_ROWS: SalesOrderView[] = [];
const NO_SCOPES: readonly DataScope[] = [];

const toSelectOptions = (lookup: LookupResult): SelectOption[] =>
  lookup.entries.map((entry) => ({ value: entry.value, label: entry.label }));

interface HeaderDraft {
  businessUnitId: string;
  customerId: string;
  shipToPartnerId: string;
  requestedShipDate: string;
}

const EMPTY_HEADER_DRAFT: HeaderDraft = {
  businessUnitId: '',
  customerId: '',
  shipToPartnerId: '',
  requestedShipDate: '',
};

type TargetSignature = `order:${string}` | 'standalone' | 'none';

interface CreatedBinding {
  targetSignature: TargetSignature;
  result: CreatedShipmentRequestView;
}

type CreateBody = NonNullable<ReturnType<typeof toShipmentRequestCreateBody>>;

export const ShipmentRequestCreateScreen = () => {
  const { searchParams, setSearchParams, pageSize, changePageSize } =
    usePageSizeSearchParams(LIST_PAGE_SIZE);

  const filters = readFilters(searchParams);
  const page = readPage(searchParams);
  const target = readTarget(searchParams);
  const mode = targetModeOf(target);

  const targetSignature: TargetSignature =
    target.kind === 'order' ? `order:${String(target.salesOrderId)}` : target.kind;

  const listQuery = {
    ...toSourceFilterQuery(filters),
    ...(page > 1 ? { page } : {}),
    ...(pageSize === LIST_PAGE_SIZE ? {} : { size: pageSize }),
  };
  const list = useSalesOrderList(listQuery);
  const rows = list.data?.items ?? EMPTY_ROWS;
  const pageView = toPageView(list.data?.page ?? { page, size: 0, total: 0 }, rows.length);

  const targetSalesOrderId = target.kind === 'order' ? target.salesOrderId : null;
  const detail = useSalesOrderDetail(targetSalesOrderId);

  const customers = useCustomerOptions();
  const { session } = useSession();
  const scopes = session?.scopes ?? NO_SCOPES;
  const businessUnits = useBusinessUnitOptions(scopes);
  const warehouses = useWarehouseOptions(scopes);
  const shipToPartners = useShipToPartnerOptions();
  const uoms = useUomOptions();

  const [header, setHeader] = useState<HeaderDraft>(EMPTY_HEADER_DRAFT);
  const [lines, setLines] = useState<ShipmentRequestLineDraft[]>([]);

  const items = useItemNames(
    lines.map((line) => (line.itemId === '' ? null : Number(line.itemId))),
  );

  const oqcReadiness = useOqcReadiness(
    lines.map((line) => line.itemId),
    header.requestedShipDate === '' ? localTodayIso() : header.requestedShipDate,
  );
  const shownLines = resolveInspection(lines, oqcReadiness.defaultOf);
  const [inspectionOffConfirm, setInspectionOffConfirm] = useState<(() => void) | null>(null);

  const availableQty = useAvailableQty(
    lines.map((line) => ({
      itemId: line.itemId === '' ? null : Number(line.itemId),
      warehouseId: line.warehouseId === '' ? null : Number(line.warehouseId),
    })),
  );

  const resetIfIdle = (write: { isSaving: boolean; reset: () => void }): void => {
    if (write.isSaving) return;

    write.reset();
  };

  const [createdBinding, setCreatedBinding] = useState<CreatedBinding | null>(null);
  const submittingTargetRef = useRef<TargetSignature | null>(null);

  const toast = useToast();
  const queryClient = useQueryClient();
  const [standaloneDone, setStandaloneDone] = useState(false);

  const create = useShipmentRequestCreateMutation({
    onSuccess: (result) => {
      const boundSignature = submittingTargetRef.current;

      if (boundSignature === 'standalone') {
        toast.show({
          variant: 'success',
          title: t.dialog.resultTitle,
          description: `${t.result.shipmentRequestNo(result.shipmentRequestNo)} · ${t.result.lineCount(result.lineCount)}`,
        });
        setStandaloneDone(true);

        return;
      }

      setCreatedBinding(
        boundSignature === null ? null : { targetSignature: boundSignature, result },
      );

      if (boundSignature?.startsWith('order:') === true) {
        void queryClient.invalidateQueries({
          queryKey: sourceQueryKeys.detail(Number(boundSignature.slice('order:'.length))),
          refetchType: 'none',
        });
      }
    },
  });

  useEffect(() => {
    if (targetSalesOrderId === null) return;
    if (detail.data === undefined) return;

    setHeader({
      businessUnitId: '',
      customerId: String(detail.data.customerId),
      shipToPartnerId: String(detail.data.shipToPartnerId),
      requestedShipDate: '',
    });
    setLines(lineDraftsFromSalesOrder(detail.data.lines));
    resetIfIdle(create);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetSalesOrderId, detail.data]);

  const onlyBusinessUnit =
    businessUnits.entries.length === 1 ? (businessUnits.entries[0]?.value ?? '') : '';

  useEffect(() => {
    if (onlyBusinessUnit === '' || header.businessUnitId !== '') return;

    setHeader((prev) =>
      prev.businessUnitId === '' ? { ...prev, businessUnitId: onlyBusinessUnit } : prev,
    );
  }, [onlyBusinessUnit, header.businessUnitId, targetSignature]);

  const erpWarehouseKey = warehouses
    .selectable(header.businessUnitId)
    .map((entry) => `${entry.warehouseCode}=${entry.value}`)
    .join('|');

  useEffect(() => {
    if (targetSalesOrderId === null || erpWarehouseKey === '') return;

    const byCode = new Map(
      erpWarehouseKey.split('|').map((pair) => {
        const at = pair.lastIndexOf('=');

        return [pair.slice(0, at), pair.slice(at + 1)] as const;
      }),
    );

    setLines((prev) => fillWarehousesFromErp(prev, byCode));
  }, [targetSalesOrderId, detail.data, erpWarehouseKey]);

  const isStandalone = target.kind === 'standalone';

  useEffect(() => {
    if (!isStandalone) return;

    setHeader({ ...EMPTY_HEADER_DRAFT, requestedShipDate: localTodayIso() });
    setLines([emptyLineDraft()]);
    resetIfIdle(create);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isStandalone]);

  const boundCreated =
    createdBinding !== null && createdBinding.targetSignature === targetSignature
      ? createdBinding.result
      : null;

  useEffect(() => {
    setCreatedBinding((prev) =>
      prev !== null && prev.targetSignature !== targetSignature ? null : prev,
    );
  }, [targetSignature]);

  const isSaving = create.isSaving;
  const isLocked = isSaving || boundCreated !== null || standaloneDone;

  const headerLocalErrors = mode === null ? {} : validateHeader(mode, header);
  const lineValidation = validateLines(lines);

  const salesOrderNo = target.kind === 'order' ? (detail.data?.salesOrderNo ?? null) : null;
  const splitGroups = splitGroupsOf(lines);
  const missingWarehouse = linesMissingWarehouse(lines);

  const submitBlockReason = (): string | null => {
    if (boundCreated !== null) return t.actionReasons.alreadySubmitted;
    if (isSaving) return t.actionReasons.saving;
    if (target.kind === 'none') return t.actionReasons.noTarget;
    if (target.kind === 'order' && (detail.data === undefined || detail.isError)) {
      return t.actionReasons.noTarget;
    }
    if (target.kind === 'order' && detail.isFetching) return t.loading.sourceDetail;
    if (
      target.kind === 'order' &&
      detail.data !== undefined &&
      isCancelledSalesOrder(detail.data)
    ) {
      return t.blocked.cancelled;
    }
    if (header.businessUnitId === '') return t.actionReasons.businessUnitMissing;
    if (!hasAllocatableLine(lines)) return t.actionReasons.noAllocatedLine;
    if (Object.keys(lineValidation.errors).some((key) => !key.endsWith('.warehouseId'))) {
      return t.actionReasons.lineInvalid;
    }
    const overGroups = splitGroups.filter((group) => group.isOver);
    if (overGroups.length > 0) {
      return t.actionReasons.splitOverRemaining(
        overGroups
          .map((group) =>
            salesOrderNo === null || group.salesOrderLineNo === null
              ? t.values.empty
              : t.lineTable.salesOrderLineRef(salesOrderNo, group.salesOrderLineNo),
          )
          .join(', '),
      );
    }
    if (missingWarehouse.length > 0) {
      return t.actionReasons.warehouseMissing(missingWarehouse.length);
    }
    if (lineValidation.isIncomplete) return t.actionReasons.lineIncomplete;
    if (header.requestedShipDate === '') return t.actionReasons.requestedShipDateMissing;
    if (Object.keys(headerLocalErrors).length > 0) return t.actionReasons.headerIncomplete;

    return null;
  };

  const changeHeader = (patch: Partial<HeaderDraft>): void => {
    setHeader((prev) => ({ ...prev, ...patch }));

    if (patch.businessUnitId !== undefined && patch.businessUnitId !== header.businessUnitId) {
      const allowed = new Set(
        warehouses.selectable(patch.businessUnitId).map((entry) => entry.value),
      );

      setLines((prev) => clearWarehousesOutside(prev, allowed));
    }

    for (const field of Object.keys(patch)) create.clearFieldError(field);
  };

  const changeWarehouse = (key: string, warehouseId: string): void => {
    setLines((prev) => setLineWarehouse(prev, key, warehouseId));
  };

  const changeAllWarehouses = (warehouseId: string): void => {
    setLines((prev) => setAllWarehouses(prev, warehouseId));
  };

  const turnsOffPlannedInspection = (line: ShipmentRequestLineDraft): boolean =>
    line.shippingInspectionRequired && oqcReadiness.hasPlan(line.itemId);

  const changeAllInspection = (required: boolean): void => {
    const apply = (): void => {
      setLines((prev) => setAllInspection(prev, required));
    };

    if (!required && shownLines.some(turnsOffPlannedInspection)) {
      setInspectionOffConfirm(() => apply);
    } else {
      apply();
    }
  };

  const splitLine = (key: string): void => {
    setLines((prev) => splitLineDraft(prev, key));
  };

  const patchLine = (key: string, patch: Partial<Omit<ShipmentRequestLineDraft, 'key'>>): void => {
    if (patch.shippingInspectionRequired === undefined) {
      setLines((prev) => patchLineDraft(prev, key, patch));

      return;
    }

    const apply = (): void => {
      setLines((prev) => patchLineDraft(prev, key, { ...patch, inspectionTouched: true }));
    };
    const shown = shownLines.find((line) => line.key === key);

    if (
      !patch.shippingInspectionRequired &&
      shown !== undefined &&
      turnsOffPlannedInspection(shown)
    ) {
      setInspectionOffConfirm(() => apply);
    } else {
      apply();
    }
  };

  const removeLine = (key: string): void => {
    setLines((prev) => removeLineDraft(prev, key));
  };

  const addLine = (): void => {
    setLines((prev) => addLineDraft(prev));
  };

  const selectItem = (key: string, item: { itemId: number; baseUomId: number }): void => {
    setLines((prev) =>
      prev.map((line) => {
        if (line.key !== key) return line;
        const { inspectionTouched: _touched, ...rest } = line;

        return { ...rest, itemId: String(item.itemId), uomId: String(item.baseUomId) };
      }),
    );
  };

  const [skipRows, setSkipRows] = useState<SkippedItemRow[] | null>(null);
  const checkingSkipRef = useRef(false);

  const buildBody = (draftLines: readonly ShipmentRequestLineDraft[]) =>
    mode === null
      ? null
      : toShipmentRequestCreateBody({
          mode,
          salesOrderId: target.kind === 'order' ? target.salesOrderId : null,
          businessUnitId: header.businessUnitId,
          customerId: header.customerId,
          shipToPartnerId: header.shipToPartnerId,
          requestedShipDate: header.requestedShipDate,
          lines: [...draftLines],
        });
  const skipBodyRef = useRef<CreateBody | null>(null);

  const send = (body: CreateBody): void => {
    submittingTargetRef.current = targetSignature;
    create.write(body);
  };

  const itemLabelOf = (itemId: number): { code: string; name: string } => {
    const state = items.of(itemId);

    return state.kind === 'named'
      ? splitCodeName(state.label, '')
      : { code: String(itemId), name: describeReference(state) };
  };

  const uomCodeOf = (uomId: number): string =>
    splitCodeName(uoms.entries.find((entry) => entry.value === String(uomId))?.label ?? '', '')
      .code;

  const submit = (): void => {
    if (buildBody(lines) === null || checkingSkipRef.current) return;

    checkingSkipRef.current = true;
    void oqcReadiness.ensure().then((readiness) => {
      checkingSkipRef.current = false;

      // 판정을 못 받으면 손대지 않은 줄은 켜서 보낸다 — 서버가 기준대로 의뢰하거나 생략한다.
      const body = buildBody(
        resolveInspection(lines, (itemId) =>
          readiness === null ? true : inspectionDefaultOf(readiness.get(Number(itemId))),
        ),
      );

      if (body === null) return;

      const rows =
        readiness === null
          ? []
          : skippedItemRowsOf(body.lines, missingItemIdsOf(readiness), itemLabelOf, uomCodeOf);

      if (rows.length === 0) {
        send(body);
      } else {
        skipBodyRef.current = body;
        setSkipRows(rows);
      }
    });
  };

  const applyFilters = (nextFilters: SourceFilters): void => {
    setSearchParams(toSearchParams(nextFilters, 1, target));
  };

  const changePage = (nextPage: number): void => {
    setSearchParams(toSearchParams(filters, nextPage, target));
  };

  const removeFilter = (key: FilterChip['key']): void => {
    const next: SourceFilters =
      key === 'customer'
        ? { ...filters, customer: '' }
        : key === 'period'
          ? { ...filters, orderDateFrom: '', orderDateTo: '' }
          : { ...filters, unassignedOnly: false };

    setSearchParams(toSearchParams(next, 1, target));
  };

  const deselectConfirm = useDeselectConfirm();

  const hasEditedOrderDraft = (): boolean => {
    if (detail.data === undefined || boundCreated !== null) return false;

    const withoutKey = (drafts: readonly ShipmentRequestLineDraft[]): string =>
      JSON.stringify(drafts.map(({ key: _key, ...rest }) => rest));

    return (
      header.requestedShipDate !== '' ||
      header.customerId !== String(detail.data.customerId) ||
      header.shipToPartnerId !== String(detail.data.shipToPartnerId) ||
      (header.businessUnitId !== '' && header.businessUnitId !== onlyBusinessUnit) ||
      withoutKey(lines) !== withoutKey(lineDraftsFromSalesOrder(detail.data.lines))
    );
  };

  const selectSalesOrder = (salesOrderId: number): void => {
    if (salesOrderId === targetSalesOrderId) {
      deselectConfirm.request(hasEditedOrderDraft(), () => {
        setSearchParams(toSearchParams(filters, page, { kind: 'none' }));
      });

      return;
    }

    setSearchParams(
      toSearchParams(filters, page, { kind: 'order', salesOrderId, mode: 'fromOrder' }),
    );
  };

  const startStandalone = (): void => {
    setSearchParams(toSearchParams(filters, page, { kind: 'standalone', mode: 'standalone' }));
  };

  const closeStandalone = (): void => {
    setSearchParams(toSearchParams(filters, page, { kind: 'none' }));
  };

  useEffect(() => {
    if (!standaloneDone) return;

    setStandaloneDone(false);
    if (isStandalone) closeStandalone();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [standaloneDone]);

  const hasStandaloneInput = (): boolean => {
    const withoutKey = (drafts: readonly ShipmentRequestLineDraft[]): string =>
      JSON.stringify(drafts.map(({ key: _key, ...rest }) => rest));

    return (
      header.customerId !== '' ||
      header.shipToPartnerId !== '' ||
      (header.requestedShipDate !== '' && header.requestedShipDate !== localTodayIso()) ||
      (header.businessUnitId !== '' && header.businessUnitId !== onlyBusinessUnit) ||
      withoutKey(lines) !== withoutKey([emptyLineDraft()])
    );
  };

  const [confirmingDiscard, setConfirmingDiscard] = useState(false);

  const cancelStandalone = (): void => {
    if (hasStandaloneInput()) setConfirmingDiscard(true);
    else closeStandalone();
  };

  const businessUnitName = describeReference(
    toReference(businessUnits, header.businessUnitId === '' ? null : Number(header.businessUnitId)),
  );
  const selectableWarehouses = warehouses.selectable(header.businessUnitId);
  const warehouseOptions =
    selectableWarehouses.length === 0
      ? []
      : [
          {
            label: t.lineTable.warehouseGroup(businessUnitName),
            options: selectableWarehouses.map((entry) => ({
              value: entry.value,
              label: entry.label,
            })),
          },
        ];

  const rightColumn = (): ReactNode => {
    if (target.kind === 'none' || target.kind === 'standalone') {
      return (
        <section className="pane">
          <EmptyFormPlaceholder />
        </section>
      );
    }

    if (detail.isError) {
      return (
        <section className="pane" aria-label={t.panes.header}>
          <LoadErrorBanner
            error={detail.error}
            onRetry={() => {
              void detail.refetch();
            }}
          />
        </section>
      );
    }

    if (detail.data === undefined) {
      return (
        <section className="pane" aria-label={t.panes.header}>
          <div role="status" aria-label={t.loading.sourceDetail}>
            <SkeletonText lines={4} />
          </div>
        </section>
      );
    }

    return (
      <AssignmentFormPane
        order={detail.data}
        customerLabel={describeReference(toReference(customers, detail.data.customerId))}
        shipToPartnerLabel={describeReference(
          toReference(shipToPartners, detail.data.shipToPartnerId),
        )}
        businessUnitId={header.businessUnitId}
        requestedShipDate={header.requestedShipDate}
        businessUnitOptions={toSelectOptions(businessUnits)}
        businessUnitNote={lookupNote(businessUnits)}
        headerErrors={create.fieldErrors}
        onChangeHeader={changeHeader}
        lines={shownLines}
        lineErrors={lineValidation.errors}
        itemNames={items}
        uomLookup={uoms}
        availableQty={availableQty}
        onPatchLine={patchLine}
        onRemoveLine={removeLine}
        warehouseOptions={warehouseOptions}
        onChangeWarehouse={changeWarehouse}
        onChangeAllWarehouses={changeAllWarehouses}
        onSetAllInspection={changeAllInspection}
        isInspectionPlanMissing={oqcReadiness.isMissing}
        onSplit={splitLine}
        splitGroups={splitGroups}
        warehouseNameOf={warehouses.nameOf}
        clearedWarehouseCount={lines.filter((line) => line.warehouseCleared).length}
        businessUnitName={businessUnitName}
        isLocked={isLocked}
        submitBlockReason={submitBlockReason()}
        banner={<SaveErrorBanner error={create.error} />}
        created={boundCreated}
        onSubmit={submit}
      />
    );
  };

  return (
    <>
      <ListDetailWorkspace
        storageKey="omf-mes:shipment-request-create"
        filter={{
          label: messages.common.paneList.filter,
          content: (
            <SourceFilterBar
              appliedFilters={filters}
              customerOptions={toSelectOptions(customers)}
              customerName={describeReference(
                toReference(customers, filters.customer === '' ? null : Number(filters.customer)),
              )}
              onSearch={applyFilters}
              onRemoveFilter={removeFilter}
              onReset={() => {
                applyFilters(EMPTY_FILTERS);
              }}
              onStartStandalone={startStandalone}
            />
          ),
        }}
        list={{
          label: t.panes.source,
          title: t.panes.source,
          count: list.data?.page.total,
          className: 'sr-create-source-list',
          actions: <ErpRefreshButton target="salesOrder" reloadKey={sourceQueryKeys.listAll} />,
          content: list.isError ? (
            <LoadErrorBanner
              error={list.error}
              onRetry={() => {
                void list.refetch();
              }}
            />
          ) : (
            <>
              <SourceListTable
                rows={rows}
                isLoading={list.isPending}
                isBeyondLast={pageView.isBeyondLast}
                selectedSalesOrderId={targetSalesOrderId}
                customerLookup={customers}
                onSelect={selectSalesOrder}
                onFirstPage={() => {
                  changePage(1);
                }}
              />
              {!list.isPending && (
                <PageNav
                  view={pageView}
                  onChange={changePage}
                  sizes={PAGE_SIZES}
                  onChangeSize={(size) => {
                    changePageSize(size);
                  }}
                />
              )}
            </>
          ),
        }}
        detail={{
          label: t.title,
          bare: true,
          className: 'sr-create-detail',
          content: rightColumn(),
        }}
      />

      {isStandalone && (
        <StandaloneCreateDialog
          businessUnitId={header.businessUnitId}
          customerId={header.customerId}
          shipToPartnerId={header.shipToPartnerId}
          requestedShipDate={header.requestedShipDate}
          businessUnitOptions={toSelectOptions(businessUnits)}
          customerOptions={toSelectOptions(customers)}
          shipToPartnerOptions={toSelectOptions(shipToPartners)}
          businessUnitNote={lookupNote(businessUnits)}
          customerNote={lookupNote(customers)}
          shipToPartnerNote={lookupNote(shipToPartners)}
          headerErrors={create.fieldErrors}
          onChangeHeader={changeHeader}
          lines={shownLines}
          lineErrors={lineValidation.errors}
          itemNames={items}
          onSelectItem={selectItem}
          uomLookup={uoms}
          uomOptions={toSelectOptions(uoms)}
          availableQty={availableQty}
          onPatchLine={patchLine}
          onRemoveLine={removeLine}
          onAddLine={addLine}
          warehouseOptions={warehouseOptions}
          onChangeWarehouse={changeWarehouse}
          clearedWarehouseCount={lines.filter((line) => line.warehouseCleared).length}
          businessUnitName={businessUnitName}
          isInspectionPlanMissing={oqcReadiness.isMissing}
          isLocked={isLocked}
          isSubmitBlocked={submitBlockReason() !== null}
          isSaving={isSaving}
          banner={<SaveErrorBanner error={create.error} />}
          onSubmit={submit}
          onCancel={cancelStandalone}
        />
      )}
      {confirmingDiscard && (
        <Dialog
          className="dialog-icon-undo"
          open
          size="sm"
          title={messages.common.unsavedLeave.title}
          showCloseButton={false}
          onClose={() => {
            setConfirmingDiscard(false);
          }}
          footer={
            <>
              <Button
                variant="outlined"
                onClick={() => {
                  setConfirmingDiscard(false);
                }}
              >
                {messages.common.unsavedLeave.keep}
              </Button>
              <Button
                onClick={() => {
                  setConfirmingDiscard(false);
                  closeStandalone();
                }}
              >
                {messages.common.unsavedLeave.confirm}
              </Button>
            </>
          }
        >
          <p>{messages.common.unsavedLeave.body}</p>
        </Dialog>
      )}
      {skipRows !== null && (
        <InspectionSkipDialog
          rows={skipRows}
          confirmLabel={
            isStandalone ? t.inspectionSkip.confirmStandalone : t.inspectionSkip.confirm
          }
          onCancel={() => {
            setSkipRows(null);
          }}
          onConfirm={() => {
            setSkipRows(null);
            if (skipBodyRef.current !== null) send(skipBodyRef.current);
            skipBodyRef.current = null;
          }}
        />
      )}
      {inspectionOffConfirm !== null && (
        <InspectionOffDialog
          onCancel={() => {
            setInspectionOffConfirm(null);
          }}
          onConfirm={() => {
            inspectionOffConfirm();
            setInspectionOffConfirm(null);
          }}
        />
      )}
      {deselectConfirm.dialog}
    </>
  );
};
