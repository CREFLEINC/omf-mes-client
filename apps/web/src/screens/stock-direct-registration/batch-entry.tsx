import { AlertBanner, Button, Dialog, Icon, TextField, useToast } from '@crefle/web-ui';
import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';

import { SaveErrorBanner } from '../../patterns/master';
import { InfoTip } from '../../patterns/info-tip';
import { formatQty } from '../../patterns/package-qty';
import { toApiError } from '../../patterns/request';
import { Select } from '../../patterns/select';
import { PaneHeightSplitter, useSplitOrientation } from '../../patterns/split-orientation';
import type { StockScope } from '../../patterns/stock-scope';
import { loadDraft, saveDraft, emptyDraft, type BatchDraft } from './batch-draft';
import {
  BatchGrid,
  fieldLabel,
  focusCell,
  type RowIssue,
  type RowLookup,
  type RowResult,
} from './batch-grid';
import {
  splitLineErrors,
  useAssignedLocationFetcher,
  useCreateBatch,
  useItemByCode,
  useSaveItemDefaults,
  useValidateBatch,
  type Batch,
  type BatchCreate,
  type ItemBrief,
} from './batch-queries';
import {
  BATCH_FIELDS,
  MAX_BATCH_LINES,
  appendRows,
  checkRow,
  filledRows,
  pasteInto,
  toBatchLine,
  splitByDefaultLot,
  withMasterLotType,
  withTrailingBlank,
  type BatchField,
  type BatchRow,
  type CellPoint,
} from './batch-rows';
import { locationCellText } from './batch-suggest';
import { downloadTemplate, readBatchFile } from './batch-xlsx';
import {
  clearPackageFilledWithout,
  missingDefaultItems,
  type DefaultsPatch,
} from './item-defaults';
import { ItemDefaultsPanel, type DefaultsUom } from './item-defaults-panel';
import type { Lookups } from './queries';
import type { Warehouse } from './types';

const t = messages.stockDirectRegistration;
const b = t.batch;

const NO_WAREHOUSES: readonly Warehouse[] = [];

const NO_UOMS: readonly DefaultsUom[] = [];

const STACK_KEY = 'omf-mes:stock-direct-registration:batch-stack';

const ITEM_FETCH_PARALLEL = 8;

const PRODUCTION_WAREHOUSE = 'PRODUCTION';

const HTTP_FORBIDDEN = 403;

interface SummaryCountProps {
  label: string;
  value: number;
  tone?: 'success' | 'error' | 'warning' | undefined;
}

const SummaryCount = ({ label, value, tone }: SummaryCountProps) => (
  <span className="sdr-batch-count" data-tone={tone}>
    <span className="sdr-batch-count-label">{label}</span>{' '}
    <strong className="sdr-batch-count-value">{formatQty(value)}</strong>
  </span>
);

const defaultsFailureText = (error: ApiError): string => {
  switch (error.kind) {
    case 'validation':
    case 'stateLocked':
      return error.errors[0]?.message ?? b.defaults.saveFailed;
    case 'conflict':
      return error.message;
    case 'http':
      return error.status === HTTP_FORBIDDEN ? b.defaults.forbidden : b.defaults.saveFailed;
    default:
      return b.defaults.saveFailed;
  }
};

const itemKey = (code: string): string => code.trim().toLowerCase();

const fieldOf = (name: string): BatchField | null =>
  BATCH_FIELDS.find((field) => field === name) ?? null;

const localIssues = (row: BatchRow): RowIssue[] =>
  checkRow(row).map((issue) => ({ field: issue.field, message: b.issues[issue.code] }));

export interface BatchEntryProps {
  scope: StockScope;
  scopeItemTypes: readonly string[];
  plantId: number | null;
  lookups: Lookups | undefined;
  onBack: () => void;
  onSubmitted: (batch: Batch) => void;
}

export const BatchEntry = ({
  scope,
  scopeItemTypes,
  plantId,
  lookups,
  onBack,
  onSubmitted,
}: BatchEntryProps) => {
  const gridId = useId();
  const reasonId = useId();
  const statusId = useId();
  const stack = useSplitOrientation(STACK_KEY);
  const fileRef = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const [draft, setDraft] = useState<BatchDraft>(() => loadDraft(scope, plantId));
  const [results, setResults] = useState<ReadonlyMap<string, RowResult>>(new Map());
  const [itemLookups, setItemLookups] = useState<ReadonlyMap<string, RowLookup>>(new Map());
  const [checkError, setCheckError] = useState<ReturnType<typeof toApiError> | null>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [reading, setReading] = useState(false);
  const [defaultsFailures, setDefaultsFailures] = useState<ReadonlyMap<number, string>>(new Map());
  const validate = useValidateBatch();
  const saveDefaults = useSaveItemDefaults();
  const fetchItem = useItemByCode();
  const fetchAssigned = useAssignedLocationFetcher();
  const rowsRef = useRef(draft.rows);
  rowsRef.current = draft.rows;
  const itemsRef = useRef(new Map<string, ItemBrief | null>());

  const create = useCreateBatch((batch) => {
    saveDraft(scope, plantId, emptyDraft());
    onSubmitted(batch);
  });

  useEffect(() => {
    saveDraft(scope, plantId, draft);
  }, [draft, plantId, scope]);

  const forget = useCallback((keys: Iterable<string>) => {
    const dropped = new Set(keys);
    setResults((current) => {
      if (![...dropped].some((key) => current.has(key))) return current;
      const next = new Map(current);
      for (const key of dropped) next.delete(key);
      return next;
    });
  }, []);

  const setRows = useCallback((update: (rows: BatchRow[]) => BatchRow[]) => {
    setDraft((current) => ({ ...current, rows: withTrailingBlank(update(current.rows)) }));
  }, []);

  const onEdit = useCallback(
    (key: string, field: BatchField, value: string) => {
      create.reset();
      setRows((rows) => rows.map((row) => (row.key === key ? { ...row, [field]: value } : row)));
      forget([key]);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- create.reset 는 렌더마다 새로 만들어진다
    [forget, setRows],
  );

  const onRemove = useCallback(
    (key: string) => {
      setRows((rows) => rows.filter((row) => row.key !== key));
      forget([key]);
    },
    [forget, setRows],
  );

  const showDropped = useCallback(
    (dropped: number) => {
      if (dropped > 0) {
        toast.show({ variant: 'warning', description: b.toast.dropped(dropped, MAX_BATCH_LINES) });
      }
    },
    [toast],
  );

  const uomCodeOf = useCallback(
    (uomId: number): string | null =>
      lookups?.uoms.find((uom) => uom.uomId === uomId)?.uomCode ?? null,
    [lookups],
  );

  const uomIdOf = useCallback(
    (uomCode: string): number | null => {
      const code = uomCode.trim().toUpperCase();
      return lookups?.uoms.find((uom) => uom.uomCode.toUpperCase() === code)?.uomId ?? null;
    },
    [lookups],
  );

  const loadItems = useCallback(
    async (codes: readonly string[]): Promise<void> => {
      const missing = [
        ...new Map(
          codes
            .map((code) => [itemKey(code), code.trim()] as const)
            .filter(([key]) => key !== '' && !itemsRef.current.has(key)),
        ).values(),
      ];
      for (let start = 0; start < missing.length; start += ITEM_FETCH_PARALLEL) {
        await Promise.all(
          missing.slice(start, start + ITEM_FETCH_PARALLEL).map(async (code) => {
            try {
              itemsRef.current.set(itemKey(code), await fetchItem(code, scopeItemTypes));
            } catch {
              return;
            }
          }),
        );
      }
      setItemLookups(
        new Map(
          [...itemsRef.current].flatMap(([key, item]) =>
            item === null
              ? []
              : [[key, { itemName: item.itemName, uomCode: uomCodeOf(item.baseUomId) }] as const],
          ),
        ),
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fetchItem 은 렌더마다 새로 만들어진다
    [scopeItemTypes, uomCodeOf],
  );

  useEffect(() => {
    void loadItems(filledRows(rowsRef.current).map((row) => row.itemCode));
  }, [loadItems]);

  const splitByLot = useCallback(
    (rows: readonly BatchRow[]): BatchRow[] => {
      const typed = rows.map((row) => {
        const item = itemsRef.current.get(itemKey(row.itemCode));
        return item === undefined || item === null
          ? row
          : withMasterLotType(row, item.itemTypeCode);
      });
      const split = typed.flatMap((row) => {
        const item = itemsRef.current.get(itemKey(row.itemCode));
        if (item === undefined || item === null) return [row];
        const warehouse = lookups?.warehouses.find(
          (candidate) => candidate.warehouseCode === row.warehouseCode.trim(),
        );
        return splitByDefaultLot(
          row,
          {
            itemTypeCode: item.itemTypeCode,
            packageUomCode:
              item.defaultPackageUomId === null ? null : uomCodeOf(item.defaultPackageUomId),
            packageCount: item.defaultPackageCount,
            lotSize: item.defaultLotSize,
          },
          warehouse?.warehouseTypeCode === PRODUCTION_WAREHOUSE,
        );
      });
      return split.length > MAX_BATCH_LINES ? typed : split;
    },
    [lookups, uomCodeOf],
  );

  const onCommitItem = useCallback(
    (key: string, value: string) => {
      if (value === '') return;
      void (async () => {
        await loadItems([value]);
        const item = itemsRef.current.get(itemKey(value));
        if (item === undefined || item === null) return;
        const row = rowsRef.current.find((candidate) => candidate.key === key);
        if (
          row === undefined ||
          row.warehouseCode.trim() !== '' ||
          row.locationCode.trim() !== ''
        ) {
          return;
        }
        const assigned = await fetchAssigned(item.itemId).catch(() => []);
        const inPlant = assigned.flatMap((location) => {
          const warehouse = lookups?.warehouses.find(
            (candidate) => candidate.warehouseId === location.warehouseId,
          );
          return warehouse === undefined ? [] : [{ location, warehouse }];
        });
        const only = inPlant.length === 1 ? inPlant[0] : undefined;
        if (only === undefined) return;
        setRows((rows) =>
          rows.map((candidate) =>
            candidate.key === key &&
            candidate.warehouseCode.trim() === '' &&
            candidate.locationCode.trim() === ''
              ? {
                  ...candidate,
                  warehouseCode: only.warehouse.warehouseCode,
                  locationCode: locationCellText(only.location),
                }
              : candidate,
          ),
        );
        forget([key]);
      })();
    },
    [fetchAssigned, forget, loadItems, lookups, setRows],
  );

  const onWriteCells = useCallback(
    (at: CellPoint, cells: readonly (readonly string[])[]) => {
      const result = pasteInto(rowsRef.current, at, cells);
      const touched = result.rows.slice(at.row, at.row + cells.length).map((row) => row.key);
      setRows(() => result.rows);
      forget(touched);
      showDropped(result.dropped);
      if (at.field === 0) void loadItems(cells.map((values) => values[0] ?? ''));
    },
    [forget, loadItems, setRows, showDropped],
  );

  const filled = useMemo(() => filledRows(draft.rows), [draft.rows]);

  const missingDefaults = useMemo(
    () => missingDefaultItems(filled, (code) => itemsRef.current.get(itemKey(code))),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- itemLookups 가 바뀔 때 품목 정보가 새로 들어온다
    [filled, itemLookups],
  );

  const bodyOf = (rows: readonly BatchRow[]): BatchCreate | null =>
    plantId === null
      ? null
      : {
          plantId,
          itemTypeCodes: [...scopeItemTypes],
          reasonCode: draft.reasonCode,
          ...(draft.remarks.trim() === '' ? {} : { remarks: draft.remarks.trim() }),
          lines: rows.map(toBatchLine),
        };

  const runCheck = async (
    source: readonly BatchRow[] = filled,
    done: string = b.toast.checked,
  ): Promise<void> => {
    setCheckError(null);
    create.reset();
    if (plantId === null) return;
    await loadItems(source.map((row) => row.itemCode));
    const rows = splitByLot(source);
    if (rows.length !== source.length || rows.some((row, index) => row !== source[index])) {
      setRows(() => rows);
    }
    const body = bodyOf(rows);
    if (body === null) return;
    let checked: Awaited<ReturnType<typeof validate.mutateAsync>>;
    try {
      checked = await validate.mutateAsync(body);
    } catch (error) {
      setCheckError(toApiError(error));
      return;
    }
    const next = new Map<string, RowResult>();
    rows.forEach((row, index) => {
      const local = localIssues(row);
      const localFields = new Set(local.map((issue) => issue.field));
      const line = checked.lines.find((candidate) => candidate.index === index);
      const server = (line?.errors ?? [])
        .map((error) => ({ field: fieldOf(error.field ?? ''), message: error.message }))
        .filter((issue) => !localFields.has(issue.field));
      next.set(row.key, {
        issues: [...local, ...server],
        itemName: line?.itemName ?? null,
        uomCode: line?.uomCode ?? null,
        lotCount: line?.lotCount ?? null,
      });
    });
    setResults(next);
    toast.show({ variant: 'success', description: done });
  };

  const applyDefaults = async (patches: readonly DefaultsPatch[]): Promise<void> => {
    const before = new Map(missingDefaults.map((item) => [item.itemId, item]));
    const result = await saveDefaults.mutateAsync(patches);
    setDefaultsFailures(
      new Map(result.failed.map((failure) => [failure.itemId, defaultsFailureText(failure.error)])),
    );
    if (result.saved.length === 0) return;
    const saved = result.saved.flatMap((itemId) => {
      const item = before.get(itemId);
      return item === undefined ? [] : [item];
    });
    for (const item of saved) itemsRef.current.delete(itemKey(item.itemCode));
    const rows = filledRows(rowsRef.current).map((row) => {
      const item = saved.find((candidate) => itemKey(candidate.itemCode) === itemKey(row.itemCode));
      return item === undefined
        ? row
        : clearPackageFilledWithout(
            row,
            item,
            item.defaultPackageUomId === null ? null : uomCodeOf(item.defaultPackageUomId),
          );
    });
    setRows(() => rows);
    await runCheck(rows, b.defaults.saved(result.saved.length));
  };

  const submit = (): void => {
    const body = bodyOf(filled);
    if (body !== null) create.write(body);
  };

  const submitErrors = splitLineErrors(create.error);
  const submitKey = submitErrors.lines
    .map((line) => `${String(line.index)}:${line.message}`)
    .join('|');
  useEffect(() => {
    if (submitErrors.lines.length === 0) return;
    const rows = filledRows(rowsRef.current);
    setResults((current) => {
      const next = new Map(current);
      for (const line of submitErrors.lines) {
        const row = rows[line.index];
        if (row === undefined) continue;
        const previous = next.get(row.key);
        next.set(row.key, {
          issues: [...(previous?.issues ?? []), { field: line.field, message: line.message }],
          itemName: previous?.itemName ?? null,
          uomCode: previous?.uomCode ?? null,
          lotCount: previous?.lotCount ?? null,
        });
      }
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- submitKey 가 줄 오류 전부다
  }, [submitKey]);

  const counts = filled.reduce(
    (sum, row) => {
      const result = results.get(row.key);
      if (result === undefined) sum.pending += 1;
      else if (result.issues.length === 0) sum.ok += 1;
      else sum.errors += 1;
      sum.lots += result?.lotCount ?? 0;
      return sum;
    },
    { ok: 0, errors: 0, pending: 0, lots: 0 },
  );

  const errorList = filled.flatMap((row) => {
    const index = draft.rows.indexOf(row);
    return (results.get(row.key)?.issues ?? []).map((issue, order) => ({
      id: `${row.key}-${String(order)}`,
      index,
      issue,
    }));
  });

  const isBusy = validate.isPending || create.isSaving || reading || saveDefaults.isPending;
  const canSubmit = plantId !== null && filled.length > 0 && counts.ok === filled.length && !isBusy;

  const onFile = async (file: File): Promise<void> => {
    setReading(true);
    try {
      const values = await readBatchFile(file);
      if (values === null) {
        toast.show({ variant: 'error', description: b.toast.excelReadError });
        return;
      }
      if (values.length === 0) {
        toast.show({ variant: 'warning', description: b.toast.excelEmpty });
        return;
      }
      const result = appendRows(rowsRef.current, values);
      setRows(() => result.rows);
      toast.show({
        variant: 'success',
        description: b.toast.excelLoaded(values.length - result.dropped),
      });
      showDropped(result.dropped);
      await loadItems(values.map((value) => value.itemCode));
    } finally {
      setReading(false);
    }
  };

  const hasDefaults = missingDefaults.length > 0;
  const hasErrors = errorList.length > 0;
  const hasLower = hasDefaults || hasErrors;

  return (
    <div className={hasLower ? 'sdr-batch-stack has-lower' : 'sdr-batch-stack'} style={stack.style}>
      <section className="pane list-detail-list sdr-batch-pane" aria-label={b.title}>
        <div className="po-board-list-head">
          <div className="sdr-batch-title">
            <h2 className="pane-title">{b.title}</h2>
            <InfoTip text={b.hint} />
          </div>
          <div className="po-board-list-action">
            <Button
              variant="text"
              size="sm"
              leadingIcon={<Icon name="chevron_left" size={18} aria-hidden />}
              onClick={onBack}
            >
              {b.backToHistory}
            </Button>
          </div>
        </div>
        <div className="sdr-batch-head">
          <div className="sdr-batch-reason">
            <label className="field-label" htmlFor={reasonId}>
              {b.reason}
            </label>
            <Select
              id={reasonId}
              value={draft.reasonCode}
              options={lookups?.reasonOptions ?? []}
              onChange={(value) => {
                create.reset();
                setDraft((current) => ({ ...current, reasonCode: value }));
              }}
            />
          </div>
          <div className="sdr-batch-remarks">
            <TextField
              label={b.remarks}
              value={draft.remarks}
              onChange={(event) => {
                create.reset();
                setDraft((current) => ({ ...current, remarks: event.target.value }));
              }}
            />
          </div>
          <div className="sdr-batch-actions">
            <Button
              variant="outlined"
              size="sm"
              leadingIcon={<Icon name="download" size={18} aria-hidden />}
              onClick={() => {
                void downloadTemplate();
              }}
            >
              {b.downloadTemplate}
            </Button>
            <Button
              variant="outlined"
              size="sm"
              leadingIcon={<Icon name="upload" size={18} aria-hidden />}
              disabled={isBusy}
              onClick={() => fileRef.current?.click()}
            >
              {b.uploadExcel}
            </Button>
            <input
              ref={fileRef}
              hidden
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file !== undefined) void onFile(file);
              }}
            />
            <Button
              variant="outlined"
              size="sm"
              leadingIcon={<Icon name="add" size={18} aria-hidden />}
              disabled={draft.rows.length >= MAX_BATCH_LINES}
              onClick={() => {
                const last = draft.rows.length - 1;
                focusCell(gridId, last, 'itemCode');
              }}
            >
              {b.addRow}
            </Button>
            <Button
              variant="outlined"
              size="sm"
              disabled={filled.length === 0 || isBusy}
              onClick={() => setConfirmingClear(true)}
            >
              {b.clearAll}
            </Button>
            <span className="inspection-standard-filter-divider" aria-hidden />
            <Button
              variant="outlined"
              size="sm"
              disabled={filled.length === 0 || plantId === null || isBusy}
              onClick={() => {
                void runCheck();
              }}
            >
              {b.validate}
            </Button>
            <Button size="sm" disabled={!canSubmit} aria-describedby={statusId} onClick={submit}>
              {t.actions.submit}
            </Button>
          </div>
        </div>
        {plantId === null && <AlertBanner variant="warning">{t.errors.plant}</AlertBanner>}
        <SaveErrorBanner error={checkError ?? submitErrors.rest} />
        <BatchGrid
          gridId={gridId}
          rows={draft.rows}
          results={results}
          lookups={itemLookups}
          itemTypes={scopeItemTypes}
          warehouses={lookups?.warehouses ?? NO_WAREHOUSES}
          onEdit={onEdit}
          onCommitItem={onCommitItem}
          onWriteCells={onWriteCells}
          onRemove={onRemove}
        />
        <div className="sdr-batch-status" id={statusId}>
          <div className="sdr-batch-counts">
            <SummaryCount label={b.summary.rows} value={filled.length} />
            <SummaryCount
              label={b.summary.ok}
              value={counts.ok}
              tone={counts.ok > 0 ? 'success' : undefined}
            />
            <SummaryCount
              label={b.summary.errors}
              value={counts.errors}
              tone={counts.errors > 0 ? 'error' : undefined}
            />
            <SummaryCount label={b.summary.pending} value={counts.pending} />
            <SummaryCount
              label={b.summary.missingDefaults}
              value={missingDefaults.length}
              tone={missingDefaults.length > 0 ? 'warning' : undefined}
            />
            {counts.lots > 0 && <SummaryCount label={b.summary.lots} value={counts.lots} />}
            <span className="sdr-batch-max">{b.summary.max(MAX_BATCH_LINES)}</span>
          </div>
        </div>
        {confirmingClear && (
          <Dialog
            open
            size="sm"
            title={b.clearConfirm.title}
            showCloseButton={false}
            onClose={() => setConfirmingClear(false)}
            footer={
              <>
                <Button variant="outlined" onClick={() => setConfirmingClear(false)}>
                  {b.clearConfirm.cancel}
                </Button>
                <Button
                  onClick={() => {
                    setDraft((current) => ({ ...current, rows: withTrailingBlank([]) }));
                    setResults(new Map());
                    create.reset();
                    setConfirmingClear(false);
                  }}
                >
                  {b.clearConfirm.confirm}
                </Button>
              </>
            }
          >
            <p>{b.clearConfirm.body}</p>
          </Dialog>
        )}
      </section>
      {hasLower && (
        <>
          <PaneHeightSplitter
            label={b.heightSplitter}
            height={stack.listHeight}
            onChange={stack.changeListHeight}
            onReset={stack.resetListHeight}
          />
          <div className="sdr-batch-lower">
            {hasErrors && (
              <section
                className="pane sdr-batch-errors-pane"
                role="region"
                aria-label={b.errorsTitle(errorList.length)}
              >
                <div className="po-board-list-head">
                  <h2 className="pane-title">{b.errorsTitle(errorList.length)}</h2>
                </div>
                <div className="sdr-batch-card-scroll">
                  <table className="sdr-batch-grid">
                    <colgroup>
                      <col style={{ width: '64px' }} />
                      <col style={{ width: '110px' }} />
                      <col />
                    </colgroup>
                    <thead>
                      <tr>
                        <th scope="col">{b.errorColumns.row}</th>
                        <th scope="col">{b.errorColumns.field}</th>
                        <th scope="col">{b.errorColumns.message}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {errorList.map(({ id, index, issue }) => (
                        <tr key={id}>
                          <td className="sdr-batch-ro" data-align="end">
                            <button
                              type="button"
                              className="sdr-batch-error-link"
                              onClick={() => focusCell(gridId, index, issue.field ?? 'itemCode')}
                            >
                              {index + 1}
                            </button>
                          </td>
                          <td className="sdr-batch-ro">{fieldLabel(issue.field)}</td>
                          <td data-align="start" className="sdr-batch-ro">
                            {issue.message}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
            {hasDefaults && (
              <ItemDefaultsPanel
                items={missingDefaults}
                uoms={lookups?.uoms ?? NO_UOMS}
                uomIdOf={uomIdOf}
                uomCodeOf={uomCodeOf}
                failures={defaultsFailures}
                saving={isBusy}
                onApply={(patches) => {
                  void applyDefaults(patches);
                }}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
};
