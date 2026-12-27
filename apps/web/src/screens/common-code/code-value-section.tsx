import { Button, Icon, useToast } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useEffect, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { CODE_VALUE_LIST_KEY } from '../../patterns/code-value-list';
import { SaveErrorBanner, codeLockMessage, useMasterWrite } from '../../patterns/master';
import { CodeValueFormPane } from './code-value-form-pane';
import { CodeValueListPane } from './code-value-list-pane';
import {
  codeValueToFormValues,
  emptyCodeValueFormValues,
  isSameCodeValueValues,
  toCodeValueCreate,
  toCodeValueUpdate,
} from './code-value-mappers';
import {
  codeValueDetailPath,
  codeValueKeys,
  useCodeValueDetail,
  useCodeValueList,
} from './code-value-queries';
import type { CodeValue, CodeValueFormValues } from './code-value-types';
import { CODE_VALUE_FORM_FIELDS, validateCodeValueForm } from './code-value-validation';
import { DeactivateDialog } from './deactivate-dialog';
import { DisabledAction } from './disabled-action';
import { LoadErrorBanner } from '../../patterns/load-error-banner';
import { traceTreeKeys } from '../../patterns/trace-tree/queries';
import { toPageView } from './pagination';

type CodeValueDetailResponse = components['schemas']['CodeValueDetailResponse'];

const t = messages.commonCode.codeValue;

const OA_PLANTS_AND_CODES_KEY = ['oa-access', 'plants-and-codes'] as const;
const REINSPECTION_REASONS_KEY = ['iqc-inbound-lot', 'reinspection-reasons'] as const;
const STOCK_CODE_NAMES_KEY = ['stock-status', 'code-names'] as const;
const TRACE_CODE_NAMES_KEY = [...traceTreeKeys.all, 'codes'] as const;

const CODE_VALUE_WRITE_KEYS = [
  codeValueKeys.all,
  CODE_VALUE_LIST_KEY,
  OA_PLANTS_AND_CODES_KEY,
  REINSPECTION_REASONS_KEY,
  STOCK_CODE_NAMES_KEY,
  TRACE_CODE_NAMES_KEY,
] as const;

type CodeValueFormSource = string | CodeValueDetailResponse;

interface CodeValueFormState {
  source: CodeValueFormSource;
  baseline: CodeValueFormValues;
  values: CodeValueFormValues;
}

export interface CodeValueSectionProps {
  codeGroupId: number | null;
  selectedCodeValueId: number | null;
  onSelectCodeValue: (codeValueId: number) => void;
  isCreating: boolean;
  onOpenCreate: () => void;
  onCloseCreate: () => void;
  includeInactive: boolean;
  onIncludeInactiveChange: (includeInactive: boolean) => void;
  page: number;
  onPageChange: (page: number) => void;
  onDirtyChange?: (isDirty: boolean) => void;
  confirmSwitch?: (action: () => void) => void;
}

export const CodeValueSection = ({
  codeGroupId,
  selectedCodeValueId,
  onSelectCodeValue,
  isCreating,
  onOpenCreate,
  onCloseCreate,
  includeInactive,
  onIncludeInactiveChange,
  page,
  onPageChange,
  onDirtyChange,
  confirmSwitch = (action) => action(),
}: CodeValueSectionProps) => {
  const toast = useToast();
  const { client } = useApiClient();

  const list = useCodeValueList(codeGroupId, includeInactive, page);
  const codeValues = list.data?.items ?? [];

  const pageView = toPageView(list.data?.page ?? { page, size: 0, total: 0 }, codeValues.length);

  const detailId = isCreating ? null : selectedCodeValueId;
  const detail = useCodeValueDetail(detailId);

  const [formState, setFormState] = useState<CodeValueFormState | null>(null);

  const formSource: CodeValueFormSource | null = isCreating
    ? `create:${String(codeGroupId ?? '')}`
    : (detail.data ?? null);

  if (formSource === null) {
    if (formState !== null) setFormState(null);
  } else if (formState?.source !== formSource) {
    const seeded =
      typeof formSource === 'string'
        ? emptyCodeValueFormValues()
        : codeValueToFormValues(formSource.codeValue);
    setFormState({ source: formSource, baseline: seeded, values: seeded });
  }

  const isDirty =
    formState !== null && !isSameCodeValueValues(formState.values, formState.baseline);

  useEffect(() => {
    onDirtyChange?.(isDirty);
    return () => onDirtyChange?.(false);
  }, [isDirty, onDirtyChange]);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const [isDeactivateOpen, setIsDeactivateOpen] = useState(false);

  const [editingId, setEditingId] = useState<number | null>(null);
  const isEditing = editingId !== null && editingId === selectedCodeValueId;

  const updateWrite = useMasterWrite<CodeValueFormValues, CodeValue>({
    request: (values, headers) =>
      client.PUT('/mdm/code-values/{codeValueId}', {
        params: {
          path: { codeValueId: selectedCodeValueId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body: toCodeValueUpdate(values),
      }),
    etagPath: selectedCodeValueId === null ? null : codeValueDetailPath(selectedCodeValueId),
    invalidateKeys: CODE_VALUE_WRITE_KEYS,
    knownFields: CODE_VALUE_FORM_FIELDS,
    onSuccess: (saved) => {
      setFieldErrors({});
      const next = codeValueToFormValues(saved);
      setFormState((prev) => (prev === null ? prev : { ...prev, baseline: next, values: next }));
      setEditingId(null);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const createWrite = useMasterWrite<CodeValueFormValues, CodeValue>({
    request: (values, headers) =>
      client.POST('/mdm/code-values', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body: toCodeValueCreate(codeGroupId ?? 0, values),
      }),
    etagPath: null,
    invalidateKeys: CODE_VALUE_WRITE_KEYS,
    knownFields: CODE_VALUE_FORM_FIELDS,
    onSuccess: (saved) => {
      setFieldErrors({});
      onSelectCodeValue(saved.codeValueId);
      toast.show({ variant: 'success', description: messages.common.created });
    },
  });

  const deactivateWrite = useMasterWrite<void, CodeValue>({
    request: (_variables, headers) =>
      client.POST('/mdm/code-values/{codeValueId}:deactivate', {
        params: {
          path: { codeValueId: selectedCodeValueId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
      }),
    etagPath: selectedCodeValueId === null ? null : codeValueDetailPath(selectedCodeValueId),
    invalidateKeys: CODE_VALUE_WRITE_KEYS,
    knownFields: [],
    onSuccess: () => {
      setIsDeactivateOpen(false);
      toast.show({ variant: 'success', description: messages.common.saved });
    },
  });

  const activeWrite = isCreating ? createWrite : updateWrite;

  const resetEditing = () => {
    updateWrite.reset();
    createWrite.reset();
    deactivateWrite.reset();
    setIsDeactivateOpen(false);
    setFormState(null);
    setFieldErrors({});
    setEditingId(null);
  };

  const handleSelect = (codeValueId: number) => {
    confirmSwitch(() => {
      resetEditing();
      onSelectCodeValue(codeValueId);
    });
  };

  const handleEdit = (codeValueId: number) => {
    confirmSwitch(() => {
      resetEditing();
      if (codeValueId !== selectedCodeValueId) onSelectCodeValue(codeValueId);
      setEditingId(codeValueId);
    });
  };

  const handleDeactivate = (codeValueId: number) => {
    confirmSwitch(() => {
      resetEditing();
      if (codeValueId !== selectedCodeValueId) onSelectCodeValue(codeValueId);
      setIsDeactivateOpen(true);
    });
  };

  const handleIncludeInactiveChange = (next: boolean) => {
    confirmSwitch(() => {
      resetEditing();
      onIncludeInactiveChange(next);
    });
  };

  const handlePageChange = (next: number) => {
    confirmSwitch(() => {
      resetEditing();
      onPageChange(next);
    });
  };

  const handleAdd = () => {
    confirmSwitch(() => {
      resetEditing();
      onOpenCreate();
    });
  };

  const closeCreateForm = () => {
    createWrite.reset();
    setFieldErrors({});
    onCloseCreate();
  };

  const changeValues = (patch: Partial<CodeValueFormValues>) => {
    setFormState((prev) =>
      prev === null ? prev : { ...prev, values: { ...prev.values, ...patch } },
    );

    for (const field of Object.keys(patch)) {
      activeWrite.clearFieldError(field);
      setFieldErrors((prev) => {
        if (!(field in prev)) return prev;
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleSave = () => {
    if (formState === null) return;

    const errors = validateCodeValueForm(formState.values);
    setFieldErrors(errors);

    if (Object.keys(errors).length > 0) return;

    activeWrite.write(formState.values);
  };

  const reloadDetail = () => {
    updateWrite.reset();
    deactivateWrite.reset();
    setFieldErrors({});
    setFormState(null);
    void detail.refetch();
  };

  const addAction: ReactNode =
    codeGroupId === null ? (
      <DisabledAction label={t.actions.add} reason={t.actionReasons.addNeedsGroup} />
    ) : (
      <div className="field-cell common-code-value-add">
        <Button
          leadingIcon={<Icon name="add" size={18} />}
          disabled={isCreating}
          onClick={handleAdd}
        >
          {t.actions.add}
        </Button>
      </div>
    );

  const renderFormPane = (): ReactNode => {
    if (isCreating) {
      if (formState === null) return null;
      return (
        <CodeValueFormPane
          mode="create"
          values={formState.values}
          onChange={changeValues}
          fieldErrors={{ ...createWrite.fieldErrors, ...fieldErrors }}
          banner={<SaveErrorBanner error={createWrite.error} />}
          codeLockReason={null}
          isDirty={isDirty}
          isSaving={createWrite.isSaving}
          onSave={handleSave}
          onCancel={closeCreateForm}
        />
      );
    }

    if (!isEditing) return null;

    if (detail.isError) {
      return (
        <section className="pane" aria-label={t.formPaneTitle}>
          <LoadErrorBanner error={detail.error} onRetry={() => void detail.refetch()} />
        </section>
      );
    }

    if (detail.data === undefined || formState === null) return null;

    return (
      <CodeValueFormPane
        mode="edit"
        values={formState.values}
        onChange={changeValues}
        fieldErrors={{ ...updateWrite.fieldErrors, ...fieldErrors }}
        banner={<SaveErrorBanner error={updateWrite.error} onReload={reloadDetail} />}
        codeLockReason={codeLockMessage(detail.data.editability)}
        isDirty={isDirty}
        isSaving={updateWrite.isSaving}
        onSave={handleSave}
        onCancel={() => {
          setFieldErrors({});
          updateWrite.reset();
          setFormState((prev) => (prev === null ? prev : { ...prev, values: prev.baseline }));
          setEditingId(null);
        }}
      />
    );
  };

  return (
    <>
      <CodeValueListPane
        codeValues={codeValues}
        isLoading={codeGroupId !== null && list.isPending}
        isGroupSelected={codeGroupId !== null}
        includeInactive={includeInactive}
        onIncludeInactiveChange={handleIncludeInactiveChange}
        pageView={pageView}
        pageMeta={list.data?.page ?? null}
        onChangePage={handlePageChange}
        selectedCodeValueId={selectedCodeValueId}
        onSelect={handleSelect}
        onEdit={handleEdit}
        onDeactivate={handleDeactivate}
        addAction={addAction}
        loadError={
          list.isError ? (
            <LoadErrorBanner error={list.error} onRetry={() => void list.refetch()} />
          ) : null
        }
      />

      {renderFormPane()}

      {isDeactivateOpen && (
        <DeactivateDialog
          open
          title={t.dialog.deactivateTitle}
          question={t.dialog.deactivateQuestion}
          description={t.dialog.deactivateDescription}
          onClose={() => {
            setIsDeactivateOpen(false);
            deactivateWrite.reset();
          }}
          onConfirm={() => {
            if (detail.data === undefined) return;
            deactivateWrite.write(undefined);
          }}
          isSaving={deactivateWrite.isSaving}
          confirmDisabled={detail.data === undefined}
          banner={<SaveErrorBanner error={deactivateWrite.error} onReload={reloadDetail} />}
        />
      )}
    </>
  );
};
