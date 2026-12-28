import type { ErrorItem, ItemProductionLineImportResult } from '@omf-mes/api-client';
import { AlertBanner, Button, Dialog, EmptyState, Icon, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useRef, useState } from 'react';

import { ListTable } from '../../patterns/list-table';
import { SaveErrorBanner } from '../../patterns/master';
import { toApiError } from '../../patterns/request';
import { MAX_IMPORT_LINES, toImportLine, type ImportRow } from './item-line-import-rows';
import { useRegisterItemLineImport, useValidateItemLineImport } from './item-line-queries';
import { downloadTemplate, readImportFile, requiredTitleText } from './item-line-xlsx';
import './item-line.css';

const t = messages.equipmentMaster.itemLines.import;

const XLSX_ACCEPT = '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

interface Outcome {
  errors: ErrorItem[];
  itemName: string | null;
  action: 'CREATE' | 'UPDATE' | null;
  registered: boolean;
}

interface Notice {
  variant: 'success' | 'warning';
  text: string;
}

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
  if (outcome.errors.length > 0) {
    return { text: outcome.errors.map((error) => error.message).join(' '), tone: 'error' };
  }
  if (outcome.registered) {
    return {
      text: outcome.action === 'UPDATE' ? t.result.updated : t.result.created,
      tone: 'done',
    };
  }
  return {
    text: outcome.action === 'UPDATE' ? t.result.passedUpdate : t.result.passedCreate,
    tone: 'ok',
  };
};

export interface ItemLineImportDialogProps {
  plantId: number | null;
  plantName: string;
  onClose: () => void;
}

export const ItemLineImportDialog = ({
  plantId,
  plantName,
  onClose,
}: ItemLineImportDialogProps) => {
  const reasonId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [fileName, setFileName] = useState('');
  const [reading, setReading] = useState(false);
  const [readFailed, setReadFailed] = useState(false);
  const [outcomes, setOutcomes] = useState<ReadonlyMap<number, Outcome>>(new Map());
  const [notice, setNotice] = useState<Notice | null>(null);
  const sentRef = useRef<readonly ImportRow[]>([]);

  const applyResult = (
    result: ItemProductionLineImportResult,
    sent: readonly ImportRow[],
    registered: boolean,
  ): void => {
    setOutcomes((current) => {
      const next = new Map(current);
      for (const line of result.lines) {
        const row = sent[line.index];
        if (row === undefined) continue;
        next.set(row.rowNo, {
          errors: line.errors,
          itemName: line.itemName,
          action: line.action,
          registered: registered && line.itemProductionLineId !== null,
        });
      }
      return next;
    });
  };

  const validate = useValidateItemLineImport();
  const register = useRegisterItemLineImport((result) => {
    applyResult(result, sentRef.current, true);
    const done = result.lines.filter((line) => line.itemProductionLineId !== null);
    const created = done.filter((line) => line.action === 'CREATE').length;
    const updated = done.length - created;
    const skipped = result.lineCount - done.length + unreadableCount;
    setNotice({
      variant: skipped === 0 ? 'success' : 'warning',
      text: t.registered(created, updated, skipped),
    });
  });
  const busy = reading || validate.isPending || register.isSaving;

  const readable = (rows ?? []).filter((row) => row.unreadable.length === 0);
  const unreadableCount = (rows ?? []).length - readable.length;
  const blockedReason =
    rows === null || rows.length === 0
      ? null
      : plantId === null
        ? t.reasons.noPlant
        : readable.length === 0
          ? t.reasons.noRows
          : readable.length > MAX_IMPORT_LINES
            ? t.reasons.tooMany(MAX_IMPORT_LINES)
            : null;
  const canSend = rows !== null && readable.length > 0 && blockedReason === null && !busy;

  const bodyOf = (targets: readonly ImportRow[]) => ({
    plantId: plantId ?? 0,
    lines: targets.map(toImportLine),
  });

  const onFile = async (file: File): Promise<void> => {
    setReading(true);
    try {
      const read = await readImportFile(file);
      setReadFailed(read === null);
      setRows(read);
      setFileName(read === null ? '' : file.name);
      setOutcomes(new Map());
      setNotice(null);
      validate.reset();
      register.reset();
    } finally {
      setReading(false);
    }
  };

  const onValidate = (): void => {
    const targets = readable;
    setNotice(null);
    register.reset();
    validate.mutate(bodyOf(targets), {
      onSuccess: (result) => {
        applyResult(result, targets, false);
        const errorCount = result.errorLineCount + unreadableCount;
        setNotice({
          variant: errorCount === 0 ? 'success' : 'warning',
          text: t.checked(errorCount),
        });
      },
    });
  };

  const onRegister = (): void => {
    setNotice(null);
    validate.reset();
    sentRef.current = readable;
    register.write(bodyOf(readable));
  };

  const columns: Column<ImportRow>[] = [
    { key: 'rowNo', header: t.columns.rowNo, width: '56px', align: 'center' },
    {
      key: 'lineCode',
      header: t.columns.lineCode,
      width: '112px',
      align: 'center',
      render: (row) => row.values.lineCode,
    },
    {
      key: 'itemCode',
      header: t.columns.itemCode,
      width: '120px',
      render: (row) => row.values.itemCode,
    },
    {
      key: 'itemName',
      header: t.columns.itemName,
      width: '160px',
      render: (row) => outcomes.get(row.rowNo)?.itemName ?? '',
    },
    {
      key: 'isDefault',
      header: t.columns.isDefault,
      width: '104px',
      align: 'center',
      render: (row) => row.values.isDefault,
    },
    {
      key: 'priorityNo',
      header: t.columns.priorityNo,
      width: '80px',
      align: 'center',
      render: (row) => row.values.priorityNo,
    },
    {
      key: 'isActive',
      header: t.columns.isActive,
      width: '64px',
      align: 'center',
      render: (row) => row.values.isActive,
    },
    {
      key: 'remarks',
      header: t.columns.remarks,
      width: '120px',
      render: (row) => row.values.remarks,
    },
    {
      key: 'result',
      header: t.columns.result,
      align: 'center',
      render: (row) => {
        const result = resultOf(row, outcomes.get(row.rowNo));
        return (
          <span className="item-line-import-result" data-tone={result.tone ?? undefined}>
            {result.text}
          </span>
        );
      },
    },
  ];

  return (
    <Dialog
      className="item-line-import-dialog dialog-icon-add"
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
            onClick={onRegister}
          >
            {t.register}
          </Button>
        </>
      }
    >
      <div className="item-line-import-body">
        <div className="item-line-import-controls">
          <div className="item-line-import-file">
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
            {fileName !== '' && <span className="item-line-import-file-name">{fileName}</span>}
            <Button
              variant="text"
              leadingIcon={<Icon name="download" size={18} aria-hidden />}
              disabled={busy}
              onClick={() => {
                void downloadTemplate();
              }}
            >
              {t.downloadTemplate}
            </Button>
          </div>
          <dl className="item-line-import-plant">
            <dt>{t.plant}</dt>
            <dd>{plantName}</dd>
          </dl>
        </div>
        {readFailed && (
          <AlertBanner variant="error">{t.readError(requiredTitleText())}</AlertBanner>
        )}
        {validate.isError && <SaveErrorBanner error={toApiError(validate.error)} />}
        <SaveErrorBanner error={register.error} />
        {notice !== null && <AlertBanner variant={notice.variant}>{notice.text}</AlertBanner>}
        {rows === null ? (
          !readFailed && <EmptyState size="sm" title={t.noFile} />
        ) : rows.length === 0 ? (
          <EmptyState size="sm" live title={t.emptySheet} />
        ) : (
          <>
            <div className="item-line-import-list-head">
              <p className="item-line-import-summary" role="status">
                {t.summary(rows.length)}
              </p>
            </div>
            <div className="item-line-import-table">
              <ListTable
                label={t.lines}
                storageKey="omf-mes:equipment-master:item-line-import:columns:v1"
                minWidth="56rem"
                columns={columns}
                rows={rows}
                getRowId={(row) => String(row.rowNo)}
                empty={<EmptyState size="sm" live title={t.emptySheet} />}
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
