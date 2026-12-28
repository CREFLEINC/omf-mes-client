import {
  AlertBanner,
  Button,
  type Column,
  Dialog,
  Icon,
  IconButton,
  SkeletonText,
  Table,
  useToast,
} from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useState, type ReactNode } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { ItemNameSuffix, ItemSpecSuffix } from '../../patterns/item-spec';
import { SaveErrorBanner, useMasterWrite } from '../../patterns/master';
import { Select } from '../../patterns/select';
import {
  createDependencyDraft,
  type DependencyDraft,
  isSameDependencies,
  validateDependencies,
} from './dependency-validation';
import { routingKeys, useDependencyTypeOptions, useOperationDependencies } from './queries';
import type { SelectOption } from './types';

const t = messages.routing;
const ROW_FIELDS = ['.predecessorOperationId', '.successorOperationId', '.dependencyTypeCode'];
const td = messages.routing.dependencies;
const leave = messages.common.unsavedLeave;

type DependencyList = components['schemas']['RoutingOperationDependencyListResponse'];

export interface DependencyOperation {
  routingOperationId: number;
  label: string;
}

export interface DependencyDialogProps {
  routingId: number;
  revisionLabel: string;
  itemCode: string;
  operations: DependencyOperation[];
  isEditable: boolean;
  renderLoadError: (error: unknown, onRetry: () => void) => ReactNode;
  onClose: () => void;
}

interface DraftState {
  source: DependencyList;
  baseline: DependencyDraft[];
  drafts: DependencyDraft[];
}

const toDrafts = (list: DependencyList): DependencyDraft[] =>
  list.items.map((item) =>
    createDependencyDraft({
      predecessorId: String(item.predecessorOperationId),
      successorId: String(item.successorOperationId),
      typeCode: item.dependencyTypeCode,
    }),
  );

export const DependencyDialog = ({
  routingId,
  revisionLabel,
  itemCode,
  operations,
  isEditable,
  renderLoadError,
  onClose,
}: DependencyDialogProps) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const toast = useToast();

  const dependencies = useOperationDependencies(routingId);
  const types = useDependencyTypeOptions();

  const [state, setState] = useState<DraftState | null>(null);
  const [isDiscardOpen, setIsDiscardOpen] = useState(false);

  const source = dependencies.data ?? null;
  if (source !== null && state?.source !== source) {
    const seeded = toDrafts(source);
    setState({ source, baseline: seeded, drafts: seeded });
  }

  const drafts = state?.drafts ?? [];
  const isDirty = state !== null && !isSameDependencies(state.drafts, state.baseline);

  const labelById = new Map(
    operations.map((operation) => [String(operation.routingOperationId), operation.label]),
  );
  const operationLabel = (operationId: string): string =>
    labelById.get(operationId) ?? td.unknownOperation;
  const operationOptions: SelectOption[] = operations.map((operation) => ({
    value: String(operation.routingOperationId),
    label: operation.label,
  }));

  const typeLabel = (code: string): string =>
    types.data?.find((option) => option.code === code)?.codeName ?? code;
  const typeOptions: SelectOption[] = (types.data ?? []).map((option) => ({
    value: option.code,
    label: typeLabel(option.code),
  }));

  const localErrors = isEditable ? validateDependencies(drafts, operationLabel) : {};
  const hasErrors = Object.keys(localErrors).length > 0;

  const write = useMasterWrite<DependencyDraft[], DependencyList>({
    request: (rows, headers) =>
      client.PUT('/planning/routings/{routingId}/operation-dependencies', {
        params: {
          path: { routingId },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
        body: {
          dependencies: rows.map((row) => ({
            predecessorOperationId: Number(row.predecessorId),
            successorOperationId: Number(row.successorId),
            dependencyTypeCode: row.typeCode,
          })),
        },
      }),
    etagPath: null,
    invalidateKeys: [routingKeys.dependencies(routingId)],
    knownFields: drafts.flatMap((_row, index) =>
      ['', ...ROW_FIELDS].map((field) => `dependencies[${String(index)}]${field}`),
    ),
    onSuccess: () => {
      toast.show({ variant: 'success', description: messages.common.saved });
      onClose();
    },
  });

  const isStateLocked = write.error?.kind === 'stateLocked';
  useEffect(() => {
    if (isStateLocked) void queryClient.invalidateQueries({ queryKey: routingKeys.all });
  }, [isStateLocked, queryClient]);

  const errors: Record<string, string> = { ...localErrors };
  drafts.forEach((row, index) => {
    if (row.draftId in errors) return;
    const serverError = ['', ...ROW_FIELDS]
      .map((field) => write.fieldErrors[`dependencies[${String(index)}]${field}`])
      .find((message) => message !== undefined);
    if (serverError !== undefined) errors[row.draftId] = serverError;
  });

  const changeDrafts = (next: (rows: DependencyDraft[]) => DependencyDraft[]) => {
    write.reset();
    setState((prev) => (prev === null ? prev : { ...prev, drafts: next(prev.drafts) }));
  };

  const changeRow = (draftId: string, patch: Partial<DependencyDraft>) => {
    changeDrafts((rows) =>
      rows.map((row) => (row.draftId === draftId ? { ...row, ...patch } : row)),
    );
  };

  const requestClose = () => {
    if (isEditable && isDirty) {
      setIsDiscardOpen(true);
      return;
    }

    onClose();
  };

  const readOnlyColumns: Column<DependencyDraft>[] = [
    {
      key: 'predecessor',
      header: td.predecessor,
      align: 'center',
      render: (row) => operationLabel(row.predecessorId),
    },
    {
      key: 'successor',
      header: td.successor,
      align: 'center',
      render: (row) => operationLabel(row.successorId),
    },
    {
      key: 'type',
      header: td.type,
      align: 'center',
      render: (row) => typeLabel(row.typeCode),
    },
  ];

  const fieldError = (
    row: DependencyDraft,
    field: 'predecessor' | 'successor',
  ): string | undefined => {
    const error = errors[row.draftId];
    if (error === undefined) return undefined;
    const missing = { predecessor: row.predecessorId === '', successor: row.successorId === '' };
    if (missing.predecessor || missing.successor) return missing[field] ? error : undefined;
    return error;
  };
  const noteField = (row: DependencyDraft): 'predecessor' | 'successor' =>
    row.predecessorId !== '' && row.successorId === '' ? 'successor' : 'predecessor';
  const errorIdOf = (row: DependencyDraft, field: 'predecessor' | 'successor') =>
    fieldError(row, field) === undefined ? undefined : `${row.draftId}-error`;
  const errorNote = (row: DependencyDraft, field: 'predecessor' | 'successor'): ReactNode =>
    errors[row.draftId] === undefined || noteField(row) !== field ? null : (
      <span id={`${row.draftId}-error`} className="field-error">
        {errors[row.draftId]}
      </span>
    );

  const requiredHeader = (label: string) => (
    <>
      {label}
      <span className="required-mark" aria-hidden="true">
        {' *'}
      </span>
    </>
  );

  const editColumns: Column<DependencyDraft>[] = [
    {
      key: 'predecessor',
      header: requiredHeader(td.predecessor),
      align: 'center',
      render: (row, rowIndex) => (
        <div className="routing-dependency-cell">
          <Select
            aria-label={td.rowField(rowIndex + 1, td.predecessor)}
            placeholder={td.predecessorPlaceholder}
            options={operationOptions}
            value={row.predecessorId === '' ? null : row.predecessorId}
            onChange={(predecessorId) => changeRow(row.draftId, { predecessorId })}
            invalid={fieldError(row, 'predecessor') !== undefined}
            aria-describedby={errorIdOf(row, 'predecessor')}
          />
          {errorNote(row, 'predecessor')}
        </div>
      ),
    },
    {
      key: 'successor',
      header: requiredHeader(td.successor),
      align: 'center',
      render: (row, rowIndex) => (
        <div className="routing-dependency-cell">
          <Select
            aria-label={td.rowField(rowIndex + 1, td.successor)}
            placeholder={td.successorPlaceholder}
            options={operationOptions}
            value={row.successorId === '' ? null : row.successorId}
            onChange={(successorId) => changeRow(row.draftId, { successorId })}
            invalid={fieldError(row, 'successor') !== undefined}
            aria-describedby={errorIdOf(row, 'successor')}
          />
          {errorNote(row, 'successor')}
        </div>
      ),
    },
    {
      key: 'type',
      header: td.type,
      align: 'center',
      width: '13rem',
      render: (row, rowIndex) => (
        <div className="routing-dependency-cell">
          <Select
            aria-label={td.rowField(rowIndex + 1, td.type)}
            options={typeOptions}
            value={row.typeCode}
            onChange={(typeCode) => changeRow(row.draftId, { typeCode })}
          />
        </div>
      ),
    },
    {
      key: 'remove',
      header: td.removeColumn,
      align: 'center',
      width: '56px',
      render: (row, rowIndex) => (
        <IconButton
          icon="delete"
          size="sm"
          aria-label={td.remove(rowIndex + 1)}
          onClick={() =>
            changeDrafts((rows) => rows.filter((item) => item.draftId !== row.draftId))
          }
        />
      ),
    },
  ];

  const addButton = (
    <Button
      variant="outlined"
      leadingIcon={<Icon name="add" size={18} aria-hidden="true" />}
      onClick={() => changeDrafts((rows) => [...rows, createDependencyDraft()])}
    >
      {td.add}
    </Button>
  );

  const body = (): ReactNode => {
    if (dependencies.isError) {
      return renderLoadError(dependencies.error, () => void dependencies.refetch());
    }

    if (state === null) {
      return (
        <div role="status" aria-label={td.loading}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    const rows = isEditable ? drafts : state.baseline;
    if (rows.length === 0) {
      return (
        <div className="routing-dependency-empty">
          <p>{td.noneTitle}</p>
          {isEditable && addButton}
        </div>
      );
    }

    return (
      <div className="routing-dependency-rows">
        <Table
          density="compact"
          columns={isEditable ? editColumns : readOnlyColumns}
          rows={rows}
          getRowId={(row) => row.draftId}
        />
      </div>
    );
  };

  const canSave = isDirty && !hasErrors && types.data !== undefined && !write.isSaving;

  return (
    <>
      <Dialog
        open
        size={isEditable ? 'lg' : 'md'}
        onClose={requestClose}
        title={td.title(revisionLabel)}
        showCloseButton={false}
        footer={
          isEditable ? (
            <>
              <Button variant="outlined" onClick={requestClose}>
                {messages.common.cancel}
              </Button>
              <Button
                disabled={!canSave}
                loading={write.isSaving}
                onClick={() => write.write(drafts)}
              >
                {messages.common.save}
              </Button>
            </>
          ) : (
            <Button variant="outlined" onClick={onClose}>
              {messages.common.close}
            </Button>
          )
        }
      >
        <p className="routing-dependency-subtitle">
          {td.itemCode(itemCode)}
          <ItemNameSuffix of={{ itemCode }} />
          <ItemSpecSuffix of={{ itemCode }} />
        </p>

        {isStateLocked ? (
          <div className="banner-slot">
            <AlertBanner variant="warning">{td.stateLocked}</AlertBanner>
          </div>
        ) : (
          <SaveErrorBanner error={write.error} />
        )}

        {types.isError && (
          <div className="banner-slot">
            <AlertBanner
              variant="error"
              action={
                <Button variant="outlined" size="sm" onClick={() => void types.refetch()}>
                  {messages.common.retry}
                </Button>
              }
            >
              {td.typesLoadFailed}
            </AlertBanner>
          </div>
        )}

        {isEditable && state !== null && drafts.length > 0 && (
          <div className="routing-dependency-tools">{addButton}</div>
        )}

        {body()}
      </Dialog>

      {isDiscardOpen && (
        <Dialog
          className="dialog-icon-undo"
          open
          size="sm"
          closeOnBackdropClick={false}
          showCloseButton={false}
          onClose={() => setIsDiscardOpen(false)}
          title={leave.title}
          footer={
            <>
              <Button variant="outlined" onClick={() => setIsDiscardOpen(false)}>
                {leave.keep}
              </Button>
              <Button onClick={onClose}>{leave.confirm}</Button>
            </>
          }
        >
          <p>{leave.body}</p>
        </Dialog>
      )}
    </>
  );
};
