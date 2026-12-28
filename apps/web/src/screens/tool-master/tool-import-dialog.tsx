import { AlertBanner, Button, type Column, Dialog, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { InfoTip } from '../../patterns/info-tip';
import { FileField } from './file-field';
import type { CodeOption } from './code-options';
import {
  dataRowNumber,
  failureKey,
  failureReason,
  resultSummary,
  type BatchFailure,
  type BatchResult,
} from './import-result';
import { SelectField } from './select-field';

const t = messages.toolMaster.import;

const ACCEPT = '.xlsx,.xls';

export interface ToolImportDialogProps {
  plantId: string;
  plantOptions: CodeOption[];
  onSelectPlant: (plantId: string) => void;
  file: File | null;
  onSelectFile: (file: File | null) => void;
  result: BatchResult | null;
  banner: ReactNode;
  isSaving: boolean;
  onClose: () => void;
  onSubmit: () => void;
}

export const ToolImportDialog = ({
  file,
  plantId,
  plantOptions,
  onSelectPlant,
  onSelectFile,
  result,
  banner,
  isSaving,
  onClose,
  onSubmit,
}: ToolImportDialogProps) => {
  const columns: Column<BatchFailure>[] = [
    {
      key: 'index',
      header: t.fields.row,
      align: 'center',
      width: '140px',
      render: (row) => t.rowLabel(dataRowNumber(row.index)),
    },
    { key: 'key', header: t.fields.key, width: '180px', align: 'center', render: failureKey },
    { key: 'reason', header: t.fields.reason, render: failureReason },
  ];

  return (
    <Dialog
      className="dialog-icon-upload"
      open
      onClose={onClose}
      closeOnBackdropClick={false}
      showCloseButton={false}
      title={t.title}
      footer={
        <>
          <Button variant="outlined" disabled={isSaving} onClick={onClose}>
            {messages.common.close}
          </Button>
          <Button
            loading={isSaving}
            disabled={isSaving || file === null || plantId === ''}
            onClick={onSubmit}
          >
            {t.submit}
          </Button>
        </>
      }
    >
      <div className="form-grid dialog-scroll">
        {banner}

        <div className="form-grid-full">
          <AlertBanner variant="warning" title={t.partialWarningTitle}>
            {t.partialWarning}
          </AlertBanner>
        </div>

        <SelectField
          label={t.plantLabel}
          options={plantOptions}
          value={plantId}
          required
          disabled={isSaving}
          error={plantId === '' ? t.plantRequired : undefined}
          placeholder={t.plantPlaceholder}
          onChange={onSelectPlant}
        />

        <FileField
          label={t.fileLabel}
          buttonLabel={t.filePlaceholder}
          fileName={file === null ? null : file.name}
          accept={ACCEPT}
          disabled={isSaving}
          required
          info={t.noLabelNote}
          onSelect={onSelectFile}
        />

        {result !== null && (
          <div className="form-grid-full">
            <div className="info-label">
              <h3 className="field-label">{t.resultTitle}</h3>
              {result.failed.length > 0 && <InfoTip text={t.rowNote} />}
            </div>
            {resultSummary(result).map((line) => (
              <p key={line}>{line}</p>
            ))}

            {result.failed.length > 0 && (
              <>
                <div className="wide-table">
                  <Table
                    density="compact"
                    columns={columns}
                    rows={result.failed}
                    getRowId={(row) => String(row.index)}
                  />
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
};
