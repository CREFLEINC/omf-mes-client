import { AlertBanner, Breadcrumb, PageHeader, SkeletonText, useToast } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useMemo, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';

import { useApiClient } from '../../patterns/api-context';
import { SaveErrorBanner, codeLockMessage, useMasterWrite } from '../../patterns/master';
import { BoardFrame } from '../../patterns/board-frame';
import { useCurrentPlantFilter } from '../../patterns/master-data-plant';
import { PAGE_SIZES } from '../../patterns/page-nav';
import { ListAddButton } from '../../patterns/po-board';
import { CodeDetailEmpty, CodeDetailPane, type LinkedProcess } from './code-detail-pane';
import { CodeFilterBar } from './code-filter-bar';
import { CodeFormPane } from './code-form-pane';
import { CodeListPane } from './code-list-pane';
import { selectableCategoryOptions } from './code-options';
import { validateCode } from './code-validation';
import { DeactivateConfirmDialog } from './deactivate-confirm-dialog';
import {
  categoryOptionsFor,
  childCountOf,
  hasChildren,
  indexById,
  isCategory,
  orderForGrouping,
} from './hierarchy';
import {
  codeToFormValues,
  emptyCodeFormValues,
  isSameCodeValues,
  toFormFieldErrors,
  toServerFieldName,
} from './mappers';
import {
  mappingKeys,
  useCodeDetail,
  useCodeList,
  useCodeOptions,
  useAllProcesses,
  useCodeReferenceCounts,
  useLinkedProcesses,
  useProcessLabels,
} from './queries';
import { ProcessMappingPane } from './process-mapping-pane';
import { resolveTab } from './tabs';
import type {
  CodeDetailResult,
  Editability,
  CodeFilters,
  CodeFormValues,
  CodeKind,
  HierarchyCode,
} from './types';
import { usePageHub } from '../../patterns/page-hub';
import { LoadErrorBanner } from '../../patterns/load-error-banner';

const t = messages.defectCauseCode;
const hub = messages.common.inspectionHub;

const codeLockReasonOf = (editability: Editability): string | null => {
  const message = codeLockMessage(editability);
  if (message === null) return null;
  return editability.reason === 'REFERENCED' ? t.actionReasons.codeLockedReferenced : message;
};

interface CodeFormState {
  source: string | CodeDetailResult;
  baseline: CodeFormValues;
  values: CodeFormValues;
}

const CodeMasterWorkspace = ({ kind }: { kind: CodeKind }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();
  const { client } = useApiClient();

  const tab = resolveTab(kind);
  const adapter = tab.adapter;

  const navigate = useNavigate();
  const [isEditOpen, setIsEditOpen] = useState(false);

  const filters = useMemo<CodeFilters>(
    () => ({
      q: searchParams.get('q') ?? '',
      includeInactive: searchParams.get('inactive') === '1',
      inactiveOnly: searchParams.get('inactive') === '1' && searchParams.get('usage') === 'off',
      processId: /^\d+$/.test(searchParams.get('proc') ?? '')
        ? (searchParams.get('proc') ?? '')
        : '',
      page: Math.max(1, Number(searchParams.get('page')) || 1),
      size: PAGE_SIZES.find((size) => String(size) === searchParams.get('size')) ?? 100,
    }),
    [searchParams],
  );

  const isCreateMode = searchParams.get('mode') === 'create';
  const openParam = searchParams.get('open') ?? '';
  const openId = /^\d+$/.test(openParam) ? Number(openParam) : null;
  const selectedId = isCreateMode ? null : openId;
  const isCategoryCreate = isCreateMode && searchParams.get('as') === 'category';
  const createParentSeed =
    isCreateMode && !isCategoryCreate ? Number(searchParams.get('parent') ?? '') || null : null;

  const list = useCodeList(adapter, filters);
  const items = useMemo(() => list.data?.items ?? [], [list.data]);
  const options = useCodeOptions(adapter, true);
  const byId = useMemo(() => indexById([...options.items, ...items]), [options.items, items]);
  const rows = useMemo(() => orderForGrouping(items, byId), [items, byId]);
  const processLabelOf = useProcessLabels();

  const selected = selectedId === null ? null : (byId.get(selectedId) ?? null);

  const detail = useCodeDetail(adapter, openId);

  const formSource: string | CodeDetailResult | null = isCreateMode
    ? `create:${adapter.kind}:${String(createParentSeed ?? '')}`
    : (detail.data ?? null);

  const [formState, setFormState] = useState<CodeFormState | null>(null);

  if (formSource === null) {
    if (formState !== null) setFormState(null);
  } else if (formState?.source !== formSource) {
    const seeded =
      typeof formSource === 'string'
        ? emptyCodeFormValues(createParentSeed === null ? '' : String(createParentSeed))
        : codeToFormValues(formSource.code);
    setFormState({ source: formSource, baseline: seeded, values: seeded });
  }

  const formValues = formState?.values ?? emptyCodeFormValues();
  const isDirty = formState !== null && !isSameCodeValues(formState.values, formState.baseline);

  const [localFieldErrors, setLocalFieldErrors] = useState<
    Partial<Record<keyof CodeFormValues, string>>
  >({});

  const write = useMasterWrite<CodeFormValues, HierarchyCode>({
    request: (values, headers) =>
      isCreateMode
        ? adapter.create(client, values, headers)
        : adapter.update(client, selectedId ?? 0, values, detail.data?.processId ?? null, headers),
    etagPath: selectedId === null ? null : adapter.detailPath(selectedId),
    invalidateKeys: [adapter.keys.all, mappingKeys.all],
    knownFields: Object.values(adapter.serverFields),
    onSuccess: (saved) => {
      setLocalFieldErrors({});

      if (isCreateMode) {
        updateParams({ mode: null, as: null, parent: null, open: String(saved.id) });
        toast.show({ variant: 'success', description: messages.common.created });
        return;
      }

      const next = codeToFormValues(saved);
      setFormState((prev) => (prev === null ? prev : { ...prev, baseline: next, values: next }));
      setIsEditOpen(false);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const [isDeactivateOpen, setIsDeactivateOpen] = useState(false);
  const statusMode: 'deactivate' | 'activate' =
    detail.data?.code.isActive === false ? 'activate' : 'deactivate';

  const deactivateWrite = useMasterWrite<void, HierarchyCode>({
    request: (_variables, headers) =>
      statusMode === 'activate'
        ? adapter.activate(client, selectedId ?? 0, headers)
        : adapter.deactivate(client, selectedId ?? 0, headers),
    etagPath: selectedId === null ? null : adapter.detailPath(selectedId),
    invalidateKeys: [adapter.keys.all, mappingKeys.all],
    knownFields: [],
    onSuccess: () => {
      setIsDeactivateOpen(false);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const updateParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(patch)) {
      if (value === null) {
        next.delete(key);
      } else {
        next.set(key, value);
      }
    }
    setSearchParams(next);
  };

  const handleApplyFilters = (next: CodeFilters) => {
    updateParams({
      q: next.q === '' ? null : next.q,
      inactive: next.includeInactive ? '1' : null,
      usage: next.includeInactive && next.inactiveOnly ? 'off' : null,
      proc: next.processId === '' ? null : next.processId,
      page: null,
      size: next.size === 100 ? null : String(next.size),
    });
  };

  const openCreateForm = (patch: Record<string, string | null>) => {
    write.reset();
    setLocalFieldErrors({});
    setIsEditOpen(false);
    updateParams({ mode: 'create', as: null, parent: null, ...patch });
  };

  const closeForm = () => {
    setLocalFieldErrors({});
    write.reset();
    setFormState((prev) => (prev === null ? prev : { ...prev, values: prev.baseline }));
    setIsEditOpen(false);
    if (isCreateMode) updateParams({ mode: null, as: null, parent: null });
  };

  const changeFormValues = (patch: Partial<CodeFormValues>) => {
    setFormState((prev) =>
      prev === null ? prev : { ...prev, values: { ...prev.values, ...patch } },
    );

    for (const field of Object.keys(patch) as (keyof CodeFormValues)[]) {
      write.clearFieldError(toServerFieldName(field, adapter.serverFields));
      setLocalFieldErrors((prev) => {
        if (!(field in prev)) return prev;
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleSave = () => {
    const errors = validateCode(formValues, {
      items: options.items,
      editingId: selectedId,
      savedParentId: isCreateMode ? '' : (formState?.baseline.parentId ?? ''),
    });
    setLocalFieldErrors(errors);

    if (Object.keys(errors).length > 0) return;

    write.write(formValues);
  };

  const handleReloadDetail = () => {
    write.reset();
    setLocalFieldErrors({});
    setFormState(null);
    void detail.refetch();
  };

  const optionsNotice = (): ReactNode => {
    if (options.isError) {
      return (
        <div className="banner-slot">
          <AlertBanner variant="warning">{t.optionsLoadFailed}</AlertBanner>
        </div>
      );
    }

    if (options.truncated) {
      return (
        <div className="banner-slot">
          <AlertBanner variant="warning">{t.optionsTruncated}</AlertBanner>
        </div>
      );
    }

    return null;
  };

  const parentLockReason =
    selectedId !== null && hasChildren(options.items, selectedId)
      ? t.actionReasons.parentLockedByChildren
      : null;

  const parentOptions = selectableCategoryOptions(
    categoryOptionsFor(options.items, selectedId),
    formValues.parentId,
    options,
  );

  const selectedCode = selected ?? detail.data?.code ?? null;
  const activeChildCount =
    selectedCode !== null && isCategory(selectedCode)
      ? childCountOf(
          options.items.filter((item) => item.isActive),
          selectedCode.id,
        )
      : 0;
  const deactivateChildCount = activeChildCount > 0 ? activeChildCount : null;

  const referenceIds = useMemo(
    () => [
      ...new Set([
        ...rows.flatMap((row) => (row.parentId === null ? [row.id] : [row.id, row.parentId])),
        ...(openId === null ? [] : [openId]),
      ]),
    ],
    [rows, openId],
  );
  const referenceCounts = useCodeReferenceCounts(adapter, referenceIds);

  const openCode = openId === null ? null : (byId.get(openId) ?? detail.data?.code ?? null);
  const openChildren = useMemo(
    () =>
      openCode === null || !isCategory(openCode)
        ? []
        : options.items
            .filter((item) => item.parentId === openCode.id && item.id !== openCode.id)
            .sort((left, right) => left.code.localeCompare(right.code)),
    [openCode, options.items],
  );

  const linkedIds = useMemo(
    () => [
      ...new Set([
        ...rows.filter((row) => !isCategory(row)).map((row) => row.id),
        ...openChildren.map((child) => child.id),
        ...(openCode === null || isCategory(openCode) ? [] : [openCode.id]),
      ]),
    ],
    [rows, openChildren, openCode],
  );
  const linked = useLinkedProcesses(linkedIds);
  const allProcesses = useAllProcesses();
  const processById = useMemo(
    () => new Map((allProcesses.data?.items ?? []).map((process) => [process.processId, process])),
    [allProcesses.data],
  );
  const inCurrentPlant = useCurrentPlantFilter();
  const linkedInPlant = (id: number) =>
    linked
      .get(id)
      ?.filter((mapping) => inCurrentPlant(processById.get(mapping.processId)?.plantId));
  const linkedCountOf = (id: number): number | null => linkedInPlant(id)?.length ?? null;
  const openLinkedProcesses: LinkedProcess[] | null =
    openCode === null
      ? null
      : (linkedInPlant(openCode.id)?.map((mapping) => {
          const process = processById.get(mapping.processId);
          return {
            processId: mapping.processId,
            processName: process?.processName ?? mapping.processName ?? String(mapping.processId),
            processCode: process?.processCode ?? '',
          };
        }) ?? null);

  const pickCode = (id: number | null): void => {
    setIsEditOpen(false);
    write.reset();
    setLocalFieldErrors({});
    updateParams({ open: id === null ? null : String(id) });
  };

  const actionsReady = openId !== null && detail.data?.code.id === openId;
  const openEditForm = (): void => {
    write.reset();
    setLocalFieldErrors({});
    setIsEditOpen(true);
  };
  const openStatusConfirm = (): void => {
    deactivateWrite.reset();
    setIsDeactivateOpen(true);
  };

  const listTotal = list.data?.page.total;
  const codeListPane = (
    <CodeListPane
      adapter={adapter}
      rows={rows}
      byId={byId}
      isLoading={list.isPending}
      appliedFilters={filters}
      onApplyFilters={handleApplyFilters}
      pageMeta={list.data?.page ?? { page: filters.page, size: filters.size, total: 0 }}
      onChangePage={(page) => updateParams({ page: page === 1 ? null : String(page) })}
      onChangePageSize={(size) =>
        updateParams({ page: null, size: size === 100 ? null : String(size) })
      }
      referenceCountOf={(id) => referenceCounts.get(id) ?? null}
      linkedProcessCountOf={linkedCountOf}
      selectedId={openId}
      onPick={(id) => pickCode(id)}
      onUnpick={() => pickCode(null)}
      loadError={
        list.isError ? (
          <LoadErrorBanner error={list.error} onRetry={() => void list.refetch()} />
        ) : null
      }
    />
  );

  const detailPane = (): ReactNode => {
    if (openId === null) return <CodeDetailEmpty />;
    if (openCode === null) {
      if (detail.isError)
        return <LoadErrorBanner error={detail.error} onRetry={() => void detail.refetch()} />;
      return (
        <div role="status" aria-label={t.loading.codeDetail}>
          <SkeletonText lines={4} />
        </div>
      );
    }
    return (
      <>
        {detail.isError && (
          <div className="banner-slot">
            <LoadErrorBanner error={detail.error} onRetry={() => void detail.refetch()} />
          </div>
        )}
        <CodeDetailPane
          adapter={adapter}
          code={openCode}
          parent={openCode.parentId === null ? null : (byId.get(openCode.parentId) ?? null)}
          children={openChildren}
          referenceCountOf={(id) => referenceCounts.get(id) ?? null}
          linkedProcessCountOf={linkedCountOf}
          linkedProcesses={openLinkedProcesses}
          actionsReady={actionsReady}
          onEdit={openEditForm}
          onToggleActive={openStatusConfirm}
          onAddChild={() => openCreateForm({ parent: String(openCode.id) })}
          onPickChild={(id) => pickCode(id)}
          onGoMapping={() => void navigate(TAB_PATHS.mapping)}
        />
      </>
    );
  };

  const formTitle = (): string => {
    if (!isCreateMode) return t.dialog.editTitle(adapter.labels.tab);
    return createParentSeed === null
      ? t.dialog.createCategoryTitle(adapter.labels.tab)
      : t.dialog.createChildTitle(adapter.labels.tab);
  };

  const renderForm = (formMode: 'create' | 'edit'): ReactNode => (
    <CodeFormPane
      adapter={adapter}
      mode={formMode}
      title={formTitle()}
      values={formValues}
      onChange={changeFormValues}
      fieldErrors={{
        ...toFormFieldErrors(write.fieldErrors, adapter.serverFields),
        ...localFieldErrors,
      }}
      banner={
        <>
          {optionsNotice()}
          <SaveErrorBanner
            error={write.error}
            onReload={formMode === 'edit' ? handleReloadDetail : undefined}
          />
        </>
      }
      codeLockReason={
        formMode === 'edit' && detail.data !== undefined
          ? codeLockReasonOf(detail.data.editability)
          : null
      }
      parentOptions={parentOptions}
      parentLockReason={parentLockReason}
      parentRequired={formMode === 'create' && createParentSeed !== null}
      isDirty={isDirty}
      isSaving={write.isSaving}
      onSave={handleSave}
      onCancel={closeForm}
    />
  );

  const renderFormDialog = (): ReactNode => {
    if (isCreateMode) return formState === null ? null : renderForm('create');
    if (isEditOpen && detail.data !== undefined && formState !== null) return renderForm('edit');
    return null;
  };

  return (
    <>
      <BoardFrame
        splitKey="omf-mes:defect-cause-code:split"
        splitter={{
          label: hub.splitter,
          collapseLabel: hub.listCollapse,
          expandLabel: hub.listExpand,
        }}
        above={{
          label: t.filters.label,
          content: (
            <div
              className="pane po-board-filter inspection-standard-search defect-cause-search"
              role="search"
            >
              <CodeFilterBar
                adapter={adapter}
                appliedFilters={filters}
                onApplyFilters={handleApplyFilters}
                processLabelOf={processLabelOf}
              />
            </div>
          ),
        }}
        list={{
          label: t.panes.list(adapter.labels.tab),
          count: listTotal,
          action: (
            <ListAddButton
              label={t.actions.addCategoryTarget}
              onClick={() => openCreateForm({ as: 'category' })}
            />
          ),
          content: codeListPane,
        }}
        detail={{
          label: t.detail.title(adapter.labels.tab),
          content: detailPane(),
          openKey: openId === null ? null : String(openId),
        }}
      />

      {renderFormDialog()}

      <DeactivateConfirmDialog
        open={isDeactivateOpen}
        mode={statusMode}
        onClose={() => setIsDeactivateOpen(false)}
        onConfirm={() => deactivateWrite.write(undefined)}
        isSaving={deactivateWrite.isSaving}
        childCount={deactivateChildCount}
        target={
          detail.data === undefined
            ? undefined
            : { code: detail.data.code.code, name: detail.data.code.name }
        }
        banner={<SaveErrorBanner error={deactivateWrite.error} onReload={handleReloadDetail} />}
      />
    </>
  );
};

type ScreenTab = 'defect' | 'mapping';

const TAB_PATHS: Record<ScreenTab, string> = {
  defect: '/master-data/defect-cause-code',
  mapping: '/master-data/defect-process-mapping',
};

interface DefectCauseCodeScreenProps {
  tab?: ScreenTab;
}

export const DefectCauseCodeScreen = ({ tab }: DefectCauseCodeScreenProps) => {
  const hub = usePageHub();
  const [searchParams] = useSearchParams();

  const legacyTab = searchParams.get('tab');
  if (tab === undefined && legacyTab === 'mapping') {
    const rest = new URLSearchParams(searchParams);
    rest.delete('tab');
    const search = rest.toString();
    return (
      <Navigate
        replace
        to={{ pathname: TAB_PATHS[legacyTab], search: search === '' ? '' : `?${search}` }}
      />
    );
  }

  const activeTab: ScreenTab = tab ?? 'defect';

  return (
    <>
      {hub === null && (
        <PageHeader
          title={t.title}
          breadcrumb={
            <Breadcrumb
              items={[{ label: t.breadcrumbRoot }, { label: t.title }]}
              aria-label={messages.common.shell.breadcrumb}
            />
          }
        />
      )}
      {activeTab === 'mapping' ? (
        <ProcessMappingPane key="mapping" />
      ) : (
        <CodeMasterWorkspace key={activeTab} kind={activeTab} />
      )}
    </>
  );
};
