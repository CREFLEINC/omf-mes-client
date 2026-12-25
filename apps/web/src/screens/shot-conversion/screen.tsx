import { AlertBanner, SkeletonText, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';

import { useCurrentPlantFilter, useMasterDataPlant } from '../../patterns/master-data-plant';
import { useApiClient } from '../../patterns/api-context';
import { type LookupSource, selectableLookupOptions } from '../../patterns/lookup-display';
import { SaveErrorBanner, useMasterWrite } from '../../patterns/master';
import { plantToday } from '../../patterns/plant-time';
import { toApiError } from '../../patterns/request';
import { BoardFrame } from '../../patterns/board-frame';
import { PAGE_SIZES, type PageSize } from '../../patterns/page-nav';
import { EnabledSwitch } from './enabled-switch';
import './layout.css';
import { PolicyDetailEmpty, PolicyDetailPane } from './policy-detail-pane';
import { DEFAULT_BOARD_FILTERS, PolicyFilterBar, type BoardFilters } from './policy-filter-bar';
import { PolicyListPane } from './policy-list-pane';
import { PreviewDialog } from './preview-dialog';
import { enabledState, globalPolicy } from './enabled-state';
import { EndPolicyDialog } from './end-policy-dialog';
import { validateEndDate } from './end-policy';
import { LoadErrorBanner } from './load-error-banner';
import { formValuesFrom, toRatioCreate, toRatioUpdate } from './mappers';
import { emptyRatioForm } from './options';
import {
  policyKeys,
  useBusinessUnitLookup,
  useEnabledPolicies,
  policyDetailPath,
  useEffectivePolicy,
  useItemLookup,
  useOperationPolicy,
  usePlantBusinessUnitId,
  usePlantLookup,
  useProcessLookup,
  useRatioPolicies,
  useToolLookup,
} from './queries';
import { RatioFormDialog, type ScopeOptions } from './ratio-form-dialog';
import { RATIO_FORM_FIELDS, validateRatio } from './ratio-validation';
import { matchesScopeFilter, scopeText, type ScopeLookups } from './scope';
import { POLICY_CODES, type OperationPolicy, type RatioFormValues, type ScopeAxis } from './types';
import { ListAddButton } from '../../patterns/po-board';

const t = messages.shotConversion;
const hub = messages.common.inspectionHub;

const NO_POLICIES: OperationPolicy[] = [];

const toNumberOrNull = (value: string): number | null => {
  if (value === '') return null;

  const parsed = Number(value);

  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
};

interface EndingState {
  policy: OperationPolicy;
  scopeLabel: string;
  endOn: string;
}

type DialogState =
  { mode: 'create' } | { mode: 'edit'; operationPolicyId: number; scopeLabel: string };

const todayText = (): string => {
  const now = new Date();
  const pad = (value: number): string => String(value).padStart(2, '0');

  return `${String(now.getFullYear())}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

export const ShotConversionScreen = () => {
  const [filters, setFilters] = useState<BoardFilters>(DEFAULT_BOARD_FILTERS);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSize>(100);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const openParam = searchParams.get('open') ?? '';
  const openId = /^\d+$/.test(openParam) ? Number(openParam) : null;
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [values, setValues] = useState<RatioFormValues>(emptyRatioForm);
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
  const [ending, setEnding] = useState<EndingState | null>(null);
  const [endError, setEndError] = useState<string | null>(null);
  const [preview, setPreview] = useState({ toolId: '', itemId: '', processId: '', quantity: '' });

  const { client } = useApiClient();
  const toast = useToast();

  const plant = useMasterDataPlant();
  const inCurrentPlant = useCurrentPlantFilter();
  const processInPlant = (entry: { plantId?: number }) => inCurrentPlant(entry.plantId);
  const ratios = useRatioPolicies({ effectiveOn: filters.effectiveOn });
  const enabledPolicies = useEnabledPolicies();
  const tools = useToolLookup();
  const items = useItemLookup();
  const processes = useProcessLookup();
  const plants = usePlantLookup();
  const businessUnits = useBusinessUnitLookup();

  const editingId = dialog?.mode === 'edit' ? dialog.operationPolicyId : null;
  const editingDetail = useOperationPolicy(editingId);

  const received = ratios.data?.items ?? NO_POLICIES;
  const rows = plant.isChecking
    ? NO_POLICIES
    : received.filter(
        (policy) =>
          plant.plantIds === null ||
          (policy.plantId ?? null) === null ||
          plant.plantIds.has(policy.plantId!),
      );
  const hiddenCount = received.length - rows.length;
  const total = ratios.data === undefined ? null : ratios.data.page.total - hiddenCount;
  const scoped = useMemo(
    () => rows.filter((policy) => matchesScopeFilter(policy, filters.scope)),
    [rows, filters.scope],
  );
  const pageCount = Math.max(1, Math.ceil(scoped.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageRows = scoped.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const shownCount = filters.scope === '' ? (total ?? scoped.length) : scoped.length;
  const opened =
    openId === null ? null : (rows.find((p) => p.operationPolicyId === openId) ?? null);
  const openedDetail = useOperationPolicy(openId);

  const lookups: ScopeLookups = {
    itemId: items,
    processId: processes,
    plantId: plants,
    businessUnitId: businessUnits,
  };

  const lookupResults = [items, processes, plants, businessUnits];

  const optionsNote = lookupResults.some((result) => result.isError)
    ? t.optionsLoadFailed
    : lookupResults.some((result) => result.truncated)
      ? t.optionsTruncated
      : null;

  const scopeOptions: ScopeOptions = {
    processId: selectableLookupOptions(processes, values.scope.processId, processInPlant),
    plantId: selectableLookupOptions(plants, values.scope.plantId),
    businessUnitId: selectableLookupOptions(businessUnits, values.scope.businessUnitId),
  };

  const toolSource: LookupSource = {
    entries:
      tools.data?.items.map((mold) => ({
        value: String(mold.moldId),
        label: `${mold.moldCode} · ${mold.moldName}`,
        isActive: mold.isActive,
      })) ?? [],
    isLoading: tools.isPending,
    isError: tools.isError,
  };

  const isCreate = dialog?.mode === 'create';

  const write = useMasterWrite<RatioFormValues, OperationPolicy>({
    request: (formValues, headers) =>
      isCreate
        ? client.POST('/app/operation-policies', {
            params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
            body: toRatioCreate(formValues),
          })
        : client.PUT('/app/operation-policies/{operationPolicyId}', {
            params: {
              path: { operationPolicyId: editingId ?? 0 },
              header: {
                'Idempotency-Key': headers['Idempotency-Key'],
                'If-Match': headers['If-Match'] ?? '',
              },
            },
            body: toRatioUpdate(formValues),
          }),
    etagPath: editingId === null ? null : policyDetailPath(editingId),
    invalidateKeys: [policyKeys.all],
    knownFields: RATIO_FORM_FIELDS,
    onSuccess: () => {
      setDialog(null);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const resetIfIdle = (target: { isSaving: boolean; reset: () => void }): void => {
    if (target.isSaving) return;

    target.reset();
  };

  const closeDialog = (): void => {
    resetIfIdle(write);
    setLocalErrors({});
    setDialog(null);
  };

  const openCreate = (): void => {
    setValues({ ...emptyRatioForm(), effectiveFrom: plantToday() });
    setDialog({ mode: 'create' });
  };

  const openEdit = (policy: OperationPolicy): void => {
    setValues(formValuesFrom(policy));
    setDialog({
      mode: 'edit',
      operationPolicyId: policy.operationPolicyId,
      scopeLabel: scopeText(policy, lookups),
    });
  };

  const changeScope = (axis: ScopeAxis, value: string): void => {
    setValues((prev) => ({ ...prev, scope: { ...prev.scope, [axis]: value } }));
    setLocalErrors((prev) => {
      const { [axis]: _removed, ...rest } = prev;

      return rest;
    });
    write.clearFieldError(axis);
  };

  const endWrite = useMasterWrite<string, OperationPolicy>({
    request: (endOn, headers) => {
      if (ending === null) {
        throw new Error('대상을 고르기 전에는 정책을 끝내지 않습니다.');
      }

      return client.PUT('/app/operation-policies/{operationPolicyId}', {
        params: {
          path: { operationPolicyId: ending.policy.operationPolicyId },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body: toRatioUpdate({ ...formValuesFrom(ending.policy), effectiveTo: endOn }),
      });
    },
    etagPath: ending === null ? null : policyDetailPath(ending.policy.operationPolicyId),
    invalidateKeys: [policyKeys.all],
    knownFields: [],
    onSuccess: () => {
      setEnding(null);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const openEnd = (policy: OperationPolicy): void => {
    setEndError(null);
    setEnding({ policy, scopeLabel: scopeText(policy, lookups), endOn: '' });
  };

  const closeEnd = (): void => {
    resetIfIdle(endWrite);
    setEndError(null);
    setEnding(null);
  };

  const confirmEnd = (): void => {
    if (ending === null) return;

    const reason = validateEndDate(ending.policy, ending.endOn);

    setEndError(reason);

    if (reason !== null) return;

    endWrite.write(ending.endOn);
  };

  const submit = (): void => {
    const errors = validateRatio(values);

    setLocalErrors(errors);

    if (Object.keys(errors).length > 0) return;

    write.write(values);
  };

  const fieldErrors = { ...localErrors, ...write.fieldErrors };

  const selectedTool =
    tools.data?.items.find((mold) => String(mold.moldId) === preview.toolId) ?? null;

  const toolPlantId = selectedTool?.plantId ?? null;
  const toolBusinessUnitId = usePlantBusinessUnitId(toolPlantId);
  const effective = useEffectivePolicy(
    {
      itemId: toNumberOrNull(preview.itemId),
      processId: toNumberOrNull(preview.processId),
      plantId: toolPlantId,
      businessUnitId: toolBusinessUnitId,
    },
    isPreviewOpen && (preview.toolId !== '' || preview.itemId !== '' || preview.processId !== ''),
  );

  const enabledRows = enabledPolicies.data?.items ?? NO_POLICIES;
  const enabled = enabledState(enabledRows);
  const enabledTarget = globalPolicy(enabledRows);

  const enabledDetail = useOperationPolicy(enabledTarget?.operationPolicyId ?? null);

  const endingDetail = useOperationPolicy(ending?.policy.operationPolicyId ?? null);

  const enabledWrite = useMasterWrite<boolean, OperationPolicy>({
    request: (next, headers) => {
      const current = globalPolicy(enabledRows);
      const header = { 'Idempotency-Key': headers['Idempotency-Key'] };

      if (current === null) {
        return client.POST('/app/operation-policies', {
          params: { header },
          body: {
            policyCode: POLICY_CODES.enabled,
            valueBoolean: next,
            itemId: null,
            processId: null,
            plantId: null,
            businessUnitId: null,
            effectiveFrom: todayText(),
          },
        });
      }

      return client.PUT('/app/operation-policies/{operationPolicyId}', {
        params: {
          path: { operationPolicyId: current.operationPolicyId },
          header: { ...header, 'If-Match': headers['If-Match'] ?? '' },
        },
        body: {
          valueBoolean: next,
          valueText: null,
          valueNumeric: null,
          effectiveFrom: current.effectiveFrom,
          effectiveTo: current.effectiveTo ?? null,
        },
      });
    },
    etagPath: enabledTarget === null ? null : policyDetailPath(enabledTarget.operationPolicyId),
    invalidateKeys: [policyKeys.all],
    knownFields: [],
    onSuccess: () => {
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const loadError = ratios.isError ? (
    <LoadErrorBanner error={toApiError(ratios.error)} onRetry={() => void ratios.refetch()} />
  ) : null;

  const pick = (id: number | null): void => {
    const next = new URLSearchParams(searchParams);
    if (id === null) next.delete('open');
    else next.set('open', String(id));
    setSearchParams(next);
  };

  const applyFilters = (next: BoardFilters): void => {
    setFilters(next);
    setPage(1);
  };

  const detailPane = (): ReactNode => {
    if (openId === null) return <PolicyDetailEmpty />;
    const policy = opened ?? openedDetail.data ?? null;
    if (policy === null) {
      if (openedDetail.isError) {
        return (
          <LoadErrorBanner
            error={toApiError(openedDetail.error)}
            onRetry={() => void openedDetail.refetch()}
          />
        );
      }
      return (
        <div role="status" aria-label={t.ratioList.loading}>
          <SkeletonText lines={4} />
        </div>
      );
    }
    return (
      <PolicyDetailPane
        key={policy.operationPolicyId}
        policy={policy}
        lookups={lookups}
        today={todayText()}
        actionsReady={openedDetail.data !== undefined}
        onEdit={() => openEdit(policy)}
        onEnd={() => openEnd(policy)}
      />
    );
  };

  return (
    <div className="screen shot-conversion-board">
      {enabledWrite.error !== null && (
        <div className="banner-slot">
          <SaveErrorBanner
            error={enabledWrite.error}
            onReload={enabledTarget === null ? undefined : () => void enabledDetail.refetch()}
          />
        </div>
      )}

      <BoardFrame
        splitKey="omf-mes:shot-conversion:split"
        splitter={{
          label: hub.splitter,
          collapseLabel: hub.listCollapse,
          expandLabel: hub.listExpand,
        }}
        above={{
          label: t.board.filterLabel,
          content: (
            <div className="pane po-board-filter" role="search">
              <PolicyFilterBar
                appliedFilters={filters}
                onApplyFilters={applyFilters}
                onOpenPreview={() => setIsPreviewOpen(true)}
              />
            </div>
          ),
        }}
        list={{
          label: t.board.listLabel,
          count: ratios.data === undefined || plant.isChecking ? undefined : shownCount,
          extra: (
            <EnabledSwitch
              state={enabled}
              isLoading={enabledPolicies.isPending}
              isError={enabledPolicies.isError}
              onRetry={() => void enabledPolicies.refetch()}
              isSaving={
                enabledWrite.isSaving ||
                (enabledTarget !== null && enabledDetail.data === undefined)
              }
              ratioCount={filters.effectiveOn === '' ? rows.length : null}
              onChange={(next) => enabledWrite.write(next)}
            />
          ),
          action: <ListAddButton label={t.actions.addTarget} onClick={openCreate} />,
          content: (
            <PolicyListPane
              rows={pageRows}
              isLoading={ratios.isPending || plant.isChecking}
              truncated={
                total !== null && total > rows.length ? { shown: rows.length, total } : null
              }
              filtered={filters.effectiveOn !== '' || filters.scope !== ''}
              onResetFilters={() => applyFilters(DEFAULT_BOARD_FILTERS)}
              lookups={lookups}
              today={todayText()}
              pageMeta={{ page: currentPage, size: pageSize, total: scoped.length }}
              onChangePage={setPage}
              onChangePageSize={(size) => {
                setPageSize(size);
                setPage(1);
              }}
              selectedId={openId}
              onPick={(policy) => pick(policy.operationPolicyId)}
              onUnpick={() => pick(null)}
              loadError={loadError}
            />
          ),
        }}
        detail={{
          label: t.board.detailLabel,
          content: detailPane(),
          openKey: openId === null ? null : String(openId),
        }}
      />

      {isPreviewOpen && (
        <PreviewDialog
          optionsNote={
            optionsNote === null ? null : (
              <div className="banner-slot">
                <AlertBanner variant="warning">{optionsNote}</AlertBanner>
              </div>
            )
          }
          onClose={() => setIsPreviewOpen(false)}
          toolId={preview.toolId}
          onChangeTool={(toolId) => setPreview((prev) => ({ ...prev, toolId }))}
          itemId={preview.itemId}
          onChangeItem={(itemId) => setPreview((prev) => ({ ...prev, itemId }))}
          processId={preview.processId}
          onChangeProcess={(processId) => setPreview((prev) => ({ ...prev, processId }))}
          quantity={preview.quantity}
          onChangeQuantity={(quantity) => setPreview((prev) => ({ ...prev, quantity }))}
          toolOptions={selectableLookupOptions(toolSource, preview.toolId)}
          processOptions={selectableLookupOptions(processes, preview.processId, processInPlant)}
          tool={selectedTool}
          effective={effective.data ?? null}
          isLoading={effective.isPending}
          isError={effective.isError}
        />
      )}

      {ending !== null && (
        <EndPolicyDialog
          scopeLabel={ending.scopeLabel}
          endOn={ending.endOn}
          onChangeEndOn={(endOn) => {
            setEnding((prev) => (prev === null ? prev : { ...prev, endOn }));
            setEndError(null);
          }}
          dateError={endError}
          isSaving={endWrite.isSaving}
          banner={
            <SaveErrorBanner error={endWrite.error} onReload={() => void endingDetail.refetch()} />
          }
          onClose={closeEnd}
          onConfirm={confirmEnd}
        />
      )}

      {dialog !== null && (
        <RatioFormDialog
          mode={dialog.mode}
          values={values}
          onChange={(patch) => {
            setValues((prev) => ({ ...prev, ...patch }));

            for (const field of Object.keys(patch)) {
              const key = field === 'ratio' ? 'valueNumeric' : field;

              setLocalErrors((prev) => {
                const { [key]: _removed, ...rest } = prev;

                return rest;
              });
              write.clearFieldError(key);
            }
          }}
          onChangeScope={changeScope}
          fieldErrors={fieldErrors}
          banner={
            <SaveErrorBanner
              error={write.error}
              onReload={editingId === null ? undefined : () => void editingDetail.refetch()}
            />
          }
          scopeOptions={scopeOptions}
          scopeText={dialog.mode === 'edit' ? dialog.scopeLabel : ''}
          optionsNote={optionsNote ?? undefined}
          isSaving={write.isSaving}
          onClose={closeDialog}
          onSave={submit}
        />
      )}
    </div>
  );
};
