import {
  Button,
  Checkbox,
  type Column,
  EmptyState,
  SearchInput,
  SkeletonText,
  useToast,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { BoardFrame } from '../../patterns/board-frame';
import { CutHint } from '../../patterns/cut-hint';
import { ListTable } from '../../patterns/list-table';
import { LoadErrorBanner } from '../../patterns/load-error-banner';
import { SaveErrorBanner, useMasterWrite } from '../../patterns/master';
import { ListAddButton } from '../../patterns/po-board';
import { toApiError } from '../../patterns/request';
import { UsageName } from '../../patterns/usage-chip';
import { DeactivateDialog } from './deactivate-dialog';
import { MaterialDetailEmpty, MaterialDetailPane } from './material-detail-pane';
import {
  type XrfMaterial,
  type XrfMaterialFormValues,
  XRF_MATERIAL_FIELDS,
  emptyFormValues,
  formValuesFrom,
  toXrfMaterialWrite,
  validateXrfMaterial,
  withoutLimitErrors,
} from './material-form';
import { MaterialFormDialog } from './material-form-dialog';
import {
  type XrfMaterialFilters,
  defaultXrfMaterialFilters,
  useXrfElements,
  useXrfMaterialDetail,
  useXrfMaterialList,
  xrfMaterialDetailPath,
  xrfMaterialKeys,
} from './queries';
import './layout.css';

const t = messages.xrfMaterial;
const hub = messages.common.inspectionHub;

const WRITE_KEYS = [xrfMaterialKeys.all] as const;
const NO_ITEMS: never[] = [];

type DialogState = { mode: 'create' } | { mode: 'edit'; xrfMaterialId: number };

const COLUMNS: Column<XrfMaterial>[] = [
  {
    key: 'materialCode',
    header: t.fields.materialCode,
    width: '180px',
    align: 'center',
    render: (row) => (
      <CutHint className="cut-hint-text" text={row.materialCode}>
        {row.materialCode}
      </CutHint>
    ),
  },
  {
    key: 'materialName',
    header: t.fields.materialName,
    width: '200px',
    render: (row) => (
      <UsageName isActive={row.isActive}>
        <CutHint className="cut-hint-text" text={row.materialName}>
          {row.materialName}
        </CutHint>
      </UsageName>
    ),
  },
  {
    key: 'elementCount',
    header: t.fields.elementCount,
    align: 'center',
    width: '100px',
    render: (row) => String(row.limits.length),
  },
];

const useUsageWrite = (
  action: 'deactivate' | 'activate',
  xrfMaterialId: number | null,
  onDone: () => void,
) => {
  const { client } = useApiClient();

  return useMasterWrite<void, XrfMaterial>({
    request: (_variables, headers) => {
      const params = {
        path: { xrfMaterialId: xrfMaterialId ?? 0 },
        header: {
          'Idempotency-Key': headers['Idempotency-Key'],
          'If-Match': headers['If-Match'] ?? '',
        },
      };

      return action === 'deactivate'
        ? client.POST('/quality/xrf-materials/{xrfMaterialId}:deactivate', { params })
        : client.POST('/quality/xrf-materials/{xrfMaterialId}:activate', { params });
    },
    etagPath: xrfMaterialId === null ? null : xrfMaterialDetailPath(xrfMaterialId),
    invalidateKeys: WRITE_KEYS,
    knownFields: [],
    onSuccess: onDone,
  });
};

export const XrfMaterialScreen = () => {
  const { client } = useApiClient();
  const toast = useToast();
  const [filters, setFilters] = useState<XrfMaterialFilters>(defaultXrfMaterialFilters);
  const [draftQ, setDraftQ] = useState('');
  const [pickedId, setPickedId] = useState<number | null>(null);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [values, setValues] = useState<XrfMaterialFormValues>(emptyFormValues);
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
  const [deactivating, setDeactivating] = useState(false);

  const list = useXrfMaterialList(filters);
  const detail = useXrfMaterialDetail(pickedId);
  const elements = useXrfElements();

  const items = list.data?.items ?? NO_ITEMS;
  const material = detail.data ?? null;
  const isCreate = dialog?.mode === 'create';
  const editingId = dialog?.mode === 'edit' ? dialog.xrfMaterialId : null;
  const elementOptions = (elements.data ?? NO_ITEMS)
    .filter((code) => code.isActive)
    .map((code) => ({ value: code.code, label: code.code }));

  const done = (): void => {
    toast.show({ variant: 'success', description: messages.common.saved });
  };

  const write = useMasterWrite<XrfMaterialFormValues, XrfMaterial>({
    request: (formValues, headers) =>
      isCreate
        ? client.POST('/quality/xrf-materials', {
            params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
            body: toXrfMaterialWrite(formValues),
          })
        : client.PUT('/quality/xrf-materials/{xrfMaterialId}', {
            params: {
              path: { xrfMaterialId: editingId ?? 0 },
              header: {
                'Idempotency-Key': headers['Idempotency-Key'],
                'If-Match': headers['If-Match'] ?? '',
              },
            },
            body: toXrfMaterialWrite(formValues),
          }),
    etagPath: editingId === null ? null : xrfMaterialDetailPath(editingId),
    invalidateKeys: WRITE_KEYS,
    knownFields: XRF_MATERIAL_FIELDS,
    onSuccess: (saved) => {
      if (isCreate) setPickedId(saved.xrfMaterialId);
      setDialog(null);
      done();
    },
  });

  const deactivateWrite = useUsageWrite('deactivate', pickedId, () => {
    setDeactivating(false);
    done();
  });
  const activateWrite = useUsageWrite('activate', pickedId, done);

  const resetIfIdle = (target: { isSaving: boolean; reset: () => void }): void => {
    if (!target.isSaving) target.reset();
  };

  const openDialog = (next: DialogState, formValues: XrfMaterialFormValues): void => {
    resetIfIdle(write);
    setLocalErrors({});
    setValues(formValues);
    setDialog(next);
  };

  const changeValues = (patch: Partial<XrfMaterialFormValues>): void => {
    setValues((current) => ({ ...current, ...patch }));
    setLocalErrors((current) => {
      const next = 'limits' in patch ? withoutLimitErrors(current) : { ...current };
      for (const field of Object.keys(patch)) delete next[field];
      return next;
    });
    for (const field of Object.keys(patch)) {
      if (field === 'limits') {
        for (const key of Object.keys(write.fieldErrors)) {
          if (key.startsWith('limits')) write.clearFieldError(key);
        }
      } else {
        write.clearFieldError(field);
      }
    }
  };

  const save = (): void => {
    const errors = validateXrfMaterial(values);
    setLocalErrors(errors);
    if (Object.keys(errors).length > 0) return;

    write.write(values);
  };

  const applySearch = (q: string): void => {
    setFilters((current) => ({ ...current, q }));
  };

  const isChanged =
    filters.q !== '' ||
    draftQ !== '' ||
    filters.includeInactive !== defaultXrfMaterialFilters.includeInactive;

  const resetFilters = (): void => {
    setDraftQ('');
    setFilters(defaultXrfMaterialFilters);
  };

  const filterBar = (
    <div className="filter-bar xrf-material-filter">
      <SearchInput
        label={t.filters.searchLabel}
        placeholder={t.filters.searchPlaceholder}
        value={draftQ}
        onChange={(event) => setDraftQ(event.target.value)}
        onSearch={applySearch}
        clearLabel={messages.common.clear}
      />
      <Checkbox
        checked={filters.includeInactive}
        onChange={(event) =>
          setFilters((current) => ({ ...current, includeInactive: event.target.checked }))
        }
      >
        {messages.common.includeInactive}
      </Checkbox>
      <div className="filter-actions">
        <Button onClick={() => applySearch(draftQ)}>{messages.common.search}</Button>
        {isChanged && (
          <Button variant="outlined" onClick={resetFilters}>
            {messages.common.reset}
          </Button>
        )}
      </div>
    </div>
  );

  const emptySlot =
    filters.q !== '' ? (
      <EmptyState
        size="sm"
        live
        title={t.empty.noMatchTitle}
        description={t.empty.noMatchDescription}
        action={
          <Button variant="outlined" onClick={resetFilters}>
            {messages.common.reset}
          </Button>
        }
      />
    ) : (
      <EmptyState size="sm" live title={t.empty.noneTitle} description={t.empty.noneDescription} />
    );

  const listSlot = (): ReactNode => {
    if (list.isError) {
      return <LoadErrorBanner error={toApiError(list.error)} onRetry={() => void list.refetch()} />;
    }
    if (list.isPending) {
      return (
        <div role="status" aria-label={t.loading.list}>
          <SkeletonText lines={3} />
        </div>
      );
    }
    if (items.length === 0) return emptySlot;

    return (
      <ListTable
        label={t.tableLabel}
        storageKey="omf-mes:xrf-material:columns:v1"
        className="xrf-material-list"
        scrollX={false}
        columns={COLUMNS}
        rows={items}
        getRowId={(row) => String(row.xrfMaterialId)}
        pick={{
          columnKey: 'materialCode',
          label: (row) => row.materialCode,
          currentId: pickedId === null ? null : String(pickedId),
          onPick: (row) => setPickedId(row.xrfMaterialId),
          onUnpick: () => setPickedId(null),
        }}
        empty={emptySlot}
      />
    );
  };

  const detailSlot = (): ReactNode => {
    if (pickedId === null) return <MaterialDetailEmpty />;
    if (material === null) {
      if (detail.isError) {
        return (
          <LoadErrorBanner error={toApiError(detail.error)} onRetry={() => void detail.refetch()} />
        );
      }
      return (
        <div role="status" aria-label={t.loading.detail}>
          <SkeletonText lines={4} />
        </div>
      );
    }
    return (
      <>
        {activateWrite.error !== null && (
          <SaveErrorBanner error={activateWrite.error} onReload={() => void detail.refetch()} />
        )}
        <MaterialDetailPane
          material={material}
          isSaving={activateWrite.isSaving || deactivateWrite.isSaving}
          onEdit={() =>
            openDialog(
              { mode: 'edit', xrfMaterialId: material.xrfMaterialId },
              formValuesFrom(material),
            )
          }
          onDeactivate={() => {
            resetIfIdle(deactivateWrite);
            setDeactivating(true);
          }}
          onActivate={() => {
            resetIfIdle(activateWrite);
            activateWrite.write(undefined);
          }}
        />
      </>
    );
  };

  return (
    <>
      <BoardFrame
        splitKey="omf-mes:xrf-material:split"
        splitter={{
          label: hub.splitter,
          collapseLabel: hub.listCollapse,
          expandLabel: hub.listExpand,
        }}
        above={{
          label: messages.common.paneList.filter,
          content: <div className="pane po-board-filter">{filterBar}</div>,
        }}
        list={{
          label: t.paneTitle,
          count: list.data !== undefined && !list.isError ? list.data.page.total : undefined,
          action: (
            <ListAddButton
              label={t.addTarget}
              onClick={() => openDialog({ mode: 'create' }, emptyFormValues())}
            />
          ),
          content: listSlot(),
        }}
        detail={{
          label: t.detail.title,
          content: detailSlot(),
          openKey: pickedId === null ? null : String(pickedId),
        }}
      />

      {dialog !== null && (
        <MaterialFormDialog
          mode={dialog.mode}
          values={values}
          onChange={changeValues}
          fieldErrors={{ ...write.fieldErrors, ...localErrors }}
          elementOptions={elementOptions}
          elementsFailed={elements.isError}
          banner={<SaveErrorBanner error={write.error} onReload={() => void detail.refetch()} />}
          isSaving={write.isSaving}
          onClose={() => {
            resetIfIdle(write);
            setDialog(null);
          }}
          onSave={save}
        />
      )}

      {deactivating && material !== null && (
        <DeactivateDialog
          material={material}
          isSaving={deactivateWrite.isSaving}
          banner={
            <SaveErrorBanner error={deactivateWrite.error} onReload={() => void detail.refetch()} />
          }
          onClose={() => setDeactivating(false)}
          onConfirm={() => deactivateWrite.write(undefined)}
        />
      )}
    </>
  );
};
