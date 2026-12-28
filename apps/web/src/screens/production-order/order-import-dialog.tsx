import type { ErrorItem, ProductionOrderImportResult } from '@omf-mes/api-client';
import {
  AlertBanner,
  Button,
  Checkbox,
  Dialog,
  EmptyState,
  Icon,
  SearchInput,
  type Column,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useRef, useState } from 'react';

import { itemSpecColumn } from '../../patterns/item-spec';
import { ListTable } from '../../patterns/list-table';
import { SaveErrorBanner } from '../../patterns/master';
import { toApiError } from '../../patterns/request';
import { Select } from '../../patterns/select';
import { useImportWarehouses, useRegisterImport, useValidateImport } from './order-import-queries';
import { defaultReceiptWarehouse } from './receipt-warehouse';
import {
  MAX_IMPORT_LINES,
  matchesImportSearch,
  toImportLine,
  type ImportRow,
  type ImportSheet,
} from './order-import-rows';
import { REQUIRED_TITLE_TEXT, readImportFile } from './order-import-xlsx';
import './order-import.css';

const t = messages.erpWorkOrderFlow.orderImport;

const XLSX_ACCEPT = '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

interface Outcome {
  errors: ErrorItem[];
  itemName: string | null;
  registered: boolean;
}

interface Notice {
  variant: 'success' | 'warning';
  text: string;
}

const quantity = (text: string): string => {
  const value = Number(text);
  return text === '' || Number.isNaN(value)
    ? text
    : new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 }).format(value);
};

const resultOf = (
  row: ImportRow,
  outcome: Outcome | undefined,
): { text: string; tone: 'error' | 'done' | 'ok' | null } => {
  if (row.unreadable.length > 0) {
    return {
      text: t.result.unreadable(row.unreadable.map((field) => t.columns[field]).join(', ')),
      tone: 'error',
    };
  }
  if (outcome === undefined) return { text: '', tone: null };
  if (outcome.registered) return { text: t.result.registered, tone: 'done' };
  if (outcome.errors.length === 0) return { text: t.result.passed, tone: 'ok' };
  return { text: outcome.errors.map((error) => error.message).join(' '), tone: 'error' };
};

export interface OrderImportDialogProps {
  plants: readonly { value: string; label: string }[];
  plantUnavailableMessage: string;
  onClose: () => void;
}

export const OrderImportDialog = ({
  plants,
  plantUnavailableMessage,
  onClose,
}: OrderImportDialogProps) => {
  const fieldId = useId();
  const reasonId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [chosenPlant, setChosenPlant] = useState('');
  const plant =
    plants.length === 1 ? plants[0] : plants.find((entry) => entry.value === chosenPlant);
  const plantId = plant === undefined ? undefined : Number(plant.value);
  const warehouses = useImportWarehouses(plantId);
  const [chosenWarehouse, setChosenWarehouse] = useState('');
  const storageLocationCode =
    chosenWarehouse ||
    (defaultReceiptWarehouse(warehouses.data ?? [], (option) => option.value)?.value ?? '');
  const [sheet, setSheet] = useState<ImportSheet | null>(null);
  const [fileName, setFileName] = useState('');
  const [reading, setReading] = useState(false);
  const [readFailed, setReadFailed] = useState(false);
  const [term, setTerm] = useState('');
  const [checked, setChecked] = useState<readonly number[]>([]);
  const [outcomes, setOutcomes] = useState<ReadonlyMap<number, Outcome>>(new Map());
  const [notice, setNotice] = useState<Notice | null>(null);
  const [confirming, setConfirming] = useState(false);
  const sentRef = useRef<readonly ImportRow[]>([]);

  const applyResult = (result: ProductionOrderImportResult, rows: readonly ImportRow[]): void => {
    setOutcomes((current) => {
      const next = new Map(current);
      for (const line of result.lines) {
        const row = rows[line.index];
        if (row === undefined) continue;
        next.set(row.rowNo, {
          errors: line.errors,
          itemName: line.itemName,
          registered: line.productionOrderId !== null,
        });
      }
      return next;
    });
  };

  const validate = useValidateImport();
  const register = useRegisterImport((result) => {
    const sent = sentRef.current;
    applyResult(result, sent);
    const done = new Set(
      result.lines
        .filter((line) => line.productionOrderId !== null)
        .map((line) => sent[line.index]?.rowNo),
    );
    setChecked((current) => current.filter((rowNo) => !done.has(rowNo)));
    const skipped = result.lineCount - done.size;
    setNotice({
      variant: skipped === 0 ? 'success' : 'warning',
      text: t.registered(done.size, skipped),
    });
  });
  const busy = reading || validate.isPending || register.isSaving;

  const rows = sheet?.rows ?? [];
  const canChoose = (row: ImportRow): boolean =>
    row.unreadable.length === 0 && outcomes.get(row.rowNo)?.registered !== true;
  const chosen = rows.filter((row) => checked.includes(row.rowNo) && canChoose(row));
  const shown = rows.filter((row) => matchesImportSearch(row, term));
  const shownChoosable = shown.filter(canChoose).map((row) => row.rowNo);
  const allShownChecked =
    shownChoosable.length > 0 && shownChoosable.every((rowNo) => checked.includes(rowNo));

  const blockedReason =
    sheet === null || rows.length === 0
      ? null
      : plantId === undefined
        ? t.reasons.noPlant
        : chosen.length === 0
          ? t.reasons.noRows
          : chosen.length > MAX_IMPORT_LINES
            ? t.reasons.tooMany(MAX_IMPORT_LINES)
            : storageLocationCode === ''
              ? t.reasons.noWarehouse
              : null;
  const canSend = sheet !== null && rows.length > 0 && blockedReason === null && !busy;

  const clearChecks = (): void => {
    setOutcomes((current) => new Map([...current].filter(([, outcome]) => outcome.registered)));
    setNotice(null);
    validate.reset();
    register.reset();
  };

  const bodyOf = (targets: readonly ImportRow[]) => ({
    plantId: plantId ?? 0,
    lines: targets.map((row) => toImportLine(row, storageLocationCode)),
  });

  const onFile = async (file: File): Promise<void> => {
    setReading(true);
    try {
      const read = await readImportFile(file);
      setReadFailed(read === null);
      setSheet(read);
      setFileName(read === null ? '' : file.name);
      setChecked([]);
      setOutcomes(new Map());
      setNotice(null);
      setTerm('');
      validate.reset();
      register.reset();
    } finally {
      setReading(false);
    }
  };

  const onValidate = (): void => {
    const targets = chosen;
    setNotice(null);
    register.reset();
    validate.mutate(bodyOf(targets), {
      onSuccess: (result) => {
        applyResult(result, targets);
        setNotice({
          variant: result.errorLineCount === 0 ? 'success' : 'warning',
          text: t.checked(result.errorLineCount),
        });
      },
    });
  };

  const onRegister = (): void => {
    setConfirming(false);
    setNotice(null);
    validate.reset();
    sentRef.current = chosen;
    register.write(bodyOf(chosen));
  };

  if (plants.length === 0) {
    return (
      <Dialog
        className="dialog-icon-add"
        open
        title={t.title}
        showCloseButton={false}
        onClose={onClose}
        footer={
          <Button variant="outlined" onClick={onClose}>
            {t.close}
          </Button>
        }
      >
        <AlertBanner variant="warning" title={plantUnavailableMessage} />
      </Dialog>
    );
  }

  if (confirming) {
    return (
      <Dialog
        className="dialog-icon-add"
        open
        size="sm"
        title={t.confirmTitle}
        closeOnBackdropClick={false}
        showCloseButton={false}
        onClose={() => {
          setConfirming(false);
        }}
        footer={
          <>
            <Button
              variant="outlined"
              onClick={() => {
                setConfirming(false);
              }}
            >
              {t.cancel}
            </Button>
            <Button onClick={onRegister}>{t.register}</Button>
          </>
        }
      >
        <div className="order-import-confirm">
          <p className="dialog-text">{t.confirmLead(chosen.length)}</p>
          <AlertBanner variant="info">{t.autoReleaseNote}</AlertBanner>
        </div>
      </Dialog>
    );
  }

  const checkColumn: Column<ImportRow> = {
    key: 'check',
    header: (
      <Checkbox
        aria-label={t.checkAll}
        checked={allShownChecked}
        indeterminate={!allShownChecked && shownChoosable.some((rowNo) => checked.includes(rowNo))}
        disabled={busy || shownChoosable.length === 0}
        onChange={() => {
          setChecked(
            allShownChecked
              ? checked.filter((rowNo) => !shownChoosable.includes(rowNo))
              : [...new Set([...checked, ...shownChoosable])],
          );
        }}
      />
    ),
    width: '48px',
    align: 'center',
    render: (row) => (
      <Checkbox
        aria-label={t.checkRow(row.values.productionOrderNo || String(row.rowNo))}
        checked={checked.includes(row.rowNo) && canChoose(row)}
        disabled={busy || !canChoose(row)}
        onChange={() => {
          setChecked(
            checked.includes(row.rowNo)
              ? checked.filter((rowNo) => rowNo !== row.rowNo)
              : [...checked, row.rowNo],
          );
        }}
      />
    ),
  };
  const columns: Column<ImportRow>[] = [
    { key: 'rowNo', header: t.columns.rowNo, width: '48px', align: 'end' },
    {
      key: 'productionOrderNo',
      header: t.columns.productionOrderNo,
      width: '136px',
      render: (row) => row.values.productionOrderNo,
    },
    {
      key: 'itemCode',
      header: t.columns.itemCode,
      width: '104px',
      render: (row) => row.values.itemCode,
    },
    {
      key: 'itemName',
      header: t.columns.itemName,
      width: '120px',
      render: (row) => row.itemName || (outcomes.get(row.rowNo)?.itemName ?? ''),
    },
    itemSpecColumn((row) => ({ itemCode: row.values.itemCode })),
    {
      key: 'orderQty',
      header: t.columns.orderQty,
      width: '80px',
      align: 'end',
      render: (row) => quantity(row.values.orderQty),
    },
    {
      key: 'uomCode',
      header: t.columns.uomCode,
      width: '76px',
      align: 'center',
      render: (row) => row.values.uomCode,
    },
    {
      key: 'plannedStartDate',
      header: t.columns.plannedStartDate,
      width: '108px',
      align: 'center',
      render: (row) => row.values.plannedStartDate,
    },
    {
      key: 'dueDate',
      header: t.columns.dueDate,
      width: '108px',
      align: 'center',
      render: (row) => row.values.dueDate,
    },
    {
      key: 'operationNo',
      header: t.columns.operationNo,
      width: '56px',
      align: 'center',
      render: (row) => row.values.operationNo,
    },
    {
      key: 'orderStatus',
      header: t.columns.orderStatus,
      width: '80px',
      render: (row) => row.values.orderStatus,
    },
    {
      key: 'producedQty',
      header: t.columns.producedQty,
      width: '80px',
      align: 'end',
      render: (row) => quantity(row.values.producedQty),
    },
    {
      key: 'result',
      header: t.columns.result,
      render: (row) => {
        const result = resultOf(row, outcomes.get(row.rowNo));
        return (
          <span className="order-import-result" data-tone={result.tone ?? undefined}>
            {result.text}
          </span>
        );
      },
    },
  ];

  return (
    <Dialog
      className="order-import-dialog dialog-icon-add"
      open
      size="lg"
      title={t.title}
      closeOnBackdropClick={false}
      showCloseButton={false}
      onClose={() => {
        if (!busy) onClose();
      }}
      footer={
        <>
          <Button variant="outlined" disabled={busy} onClick={onClose}>
            {t.close}
          </Button>
          <Button
            variant="outlined"
            disabled={!canSend}
            loading={validate.isPending}
            aria-describedby={blockedReason === null ? undefined : reasonId}
            onClick={onValidate}
          >
            {t.validate}
          </Button>
          <Button
            disabled={!canSend}
            loading={register.isSaving}
            aria-describedby={blockedReason === null ? undefined : reasonId}
            onClick={() => {
              setConfirming(true);
            }}
          >
            {t.register}
          </Button>
        </>
      }
    >
      <div className="order-import-body">
        <div className="order-import-controls">
          <div className="order-import-file">
            <Button
              variant="outlined"
              leadingIcon={<Icon name="upload" size={18} aria-hidden />}
              disabled={busy}
              loading={reading}
              onClick={() => fileRef.current?.click()}
            >
              {t.chooseFile}
            </Button>
            <input
              ref={fileRef}
              hidden
              type="file"
              aria-label={t.chooseFile}
              accept={XLSX_ACCEPT}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file !== undefined) void onFile(file);
              }}
            />
            {fileName !== '' && <span className="order-import-file-name">{fileName}</span>}
          </div>
          {plants.length > 1 && (
            <div className="field-cell">
              <span className="field-label">
                <label htmlFor={`${fieldId}-plant`}>{t.plant}</label>
                <span className="required-mark" aria-hidden="true">
                  {' *'}
                </span>
              </span>
              <Select
                id={`${fieldId}-plant`}
                value={chosenPlant}
                options={[{ value: '', label: t.choosePlant }, ...plants]}
                disabled={busy}
                onChange={(value) => {
                  setChosenPlant(value);
                  setChosenWarehouse('');
                  clearChecks();
                }}
              />
            </div>
          )}
          <div className="field-cell">
            <span className="field-label">
              <label htmlFor={`${fieldId}-warehouse`}>{t.warehouse}</label>
              <span className="required-mark" aria-hidden="true">
                {' *'}
              </span>
            </span>
            <Select
              id={`${fieldId}-warehouse`}
              value={storageLocationCode}
              options={[
                ...(storageLocationCode === '' ? [{ value: '', label: t.chooseWarehouse }] : []),
                ...(warehouses.data ?? []),
              ]}
              disabled={plantId === undefined || warehouses.isPending || busy}
              onChange={(value) => {
                setChosenWarehouse(value);
                clearChecks();
              }}
            />
          </div>
        </div>
        {readFailed && (
          <AlertBanner variant="error">{t.readError(REQUIRED_TITLE_TEXT)}</AlertBanner>
        )}
        {warehouses.isError && <SaveErrorBanner error={toApiError(warehouses.error)} />}
        {validate.isError && <SaveErrorBanner error={toApiError(validate.error)} />}
        <SaveErrorBanner error={register.error} />
        {notice !== null && <AlertBanner variant={notice.variant}>{notice.text}</AlertBanner>}
        {sheet === null ? (
          !readFailed && <EmptyState size="sm" title={t.noFile} />
        ) : rows.length === 0 ? (
          <EmptyState size="sm" live title={t.emptySheet} />
        ) : (
          <>
            <div className="order-import-list-head">
              <p className="order-import-summary" role="status">
                {t.summary(rows.length, chosen.length)}
              </p>
              <SearchInput
                containerClassName="order-import-search"
                label={t.search}
                value={term}
                placeholder={t.searchPlaceholder}
                onChange={(event) => {
                  setTerm(event.target.value);
                }}
                onSearch={setTerm}
                clearLabel={messages.common.clear}
              />
            </div>
            <div className="order-import-table">
              <ListTable
                label={t.lines}
                storageKey="omf-mes:production-order:import-lines:columns:v1"
                minWidth="64rem"
                columns={columns}
                rows={shown}
                getRowId={(row) => String(row.rowNo)}
                lead={{ column: checkColumn, toggleOnRowClick: true }}
                empty={<EmptyState size="sm" live title={t.noMatch} />}
              />
            </div>
          </>
        )}
        {blockedReason !== null && (
          <p id={reasonId} className="dialog-text dialog-reason">
            {blockedReason}
          </p>
        )}
      </div>
    </Dialog>
  );
};
