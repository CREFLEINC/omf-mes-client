import { AlertBanner, Button, Dialog, Icon, IconButton, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';

import { Select } from '../../patterns/select';
import {
  type LimitDraft,
  type XrfMaterialFormValues,
  limitFieldKey,
  newLimitDraft,
} from './material-form';

const t = messages.xrfMaterial;
const tf = t.form;

export interface ElementOption {
  value: string;
  label: string;
}

export interface MaterialFormDialogProps {
  mode: 'create' | 'edit';
  values: XrfMaterialFormValues;
  onChange: (patch: Partial<XrfMaterialFormValues>) => void;
  fieldErrors: Readonly<Record<string, string | undefined>>;
  elementOptions: readonly ElementOption[];
  elementsFailed: boolean;
  banner: ReactNode;
  isSaving: boolean;
  onClose: () => void;
  onSave: () => void;
}

const rowOptions = (
  options: readonly ElementOption[],
  rows: readonly LimitDraft[],
  row: LimitDraft,
): ElementOption[] => {
  const taken = new Set(
    rows.filter((other) => other.key !== row.key).map((other) => other.elementCode),
  );
  const available = options.filter((option) => !taken.has(option.value));

  return row.elementCode === '' || available.some((option) => option.value === row.elementCode)
    ? available
    : [{ value: row.elementCode, label: row.elementCode }, ...available];
};

export const MaterialFormDialog = ({
  mode,
  values,
  onChange,
  fieldErrors,
  elementOptions,
  elementsFailed,
  banner,
  isSaving,
  onClose,
  onSave,
}: MaterialFormDialogProps) => {
  const sectionId = useId();
  const rows = values.limits;
  const canAdd = rows.length < elementOptions.length;

  const changeRow = (key: string, patch: Partial<LimitDraft>): void => {
    onChange({ limits: rows.map((row) => (row.key === key ? { ...row, ...patch } : row)) });
  };

  return (
    <Dialog
      className={mode === 'create' ? 'dialog-icon-add' : 'dialog-icon-edit'}
      open
      onClose={onClose}
      closeOnBackdropClick={false}
      showCloseButton={false}
      size="md"
      title={mode === 'create' ? tf.createTitle : tf.editTitle}
      footer={
        <>
          <Button variant="outlined" disabled={isSaving} onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <Button loading={isSaving} disabled={isSaving} onClick={onSave}>
            {messages.common.save}
          </Button>
        </>
      }
    >
      <div className="dialog-scroll xrf-material-form">
        {banner}
        {elementsFailed && <AlertBanner variant="warning">{tf.elementsLoadFailed}</AlertBanner>}

        <section className="xrf-material-form-section" aria-labelledby={`${sectionId}-basic`}>
          <h3 id={`${sectionId}-basic`} className="xrf-material-form-title">
            {tf.basic}
          </h3>
          <div className="form-grid xrf-material-form-grid">
            <TextField
              label={t.fields.materialCode}
              placeholder={tf.codePlaceholder}
              required
              maxLength={50}
              value={values.materialCode}
              onChange={(event) => onChange({ materialCode: event.target.value })}
              error={fieldErrors.materialCode}
            />
            <TextField
              label={t.fields.materialName}
              placeholder={tf.namePlaceholder}
              required
              maxLength={200}
              value={values.materialName}
              onChange={(event) => onChange({ materialName: event.target.value })}
              error={fieldErrors.materialName}
            />
            <TextField
              label={t.fields.nameVi}
              placeholder={tf.nameViPlaceholder}
              maxLength={200}
              value={values.nameVi}
              onChange={(event) => onChange({ nameVi: event.target.value })}
              error={fieldErrors.nameVi}
            />
          </div>
        </section>

        <section className="xrf-material-form-section" aria-labelledby={`${sectionId}-limits`}>
          <div className="xrf-material-form-head">
            <h3 id={`${sectionId}-limits`} className="xrf-material-form-title">
              {tf.limits}
            </h3>
            <Button
              variant="outlined"
              size="sm"
              leadingIcon={<Icon name="add" size={18} />}
              disabled={!canAdd}
              onClick={() => onChange({ limits: [...rows, newLimitDraft()] })}
            >
              {tf.limitAdd}
            </Button>
          </div>
          <p className="field-note">{tf.limitsNote}</p>
          {fieldErrors.limits !== undefined && (
            <p className="field-error" role="alert">
              {fieldErrors.limits}
            </p>
          )}
          <ol className="xrf-material-limit-list">
            {rows.map((row, index) => {
              const n = index + 1;
              const elementError = fieldErrors[limitFieldKey(index, 'elementCode')];
              const ppmError = fieldErrors[limitFieldKey(index, 'upperLimitPpm')];
              const error = elementError ?? ppmError;

              return (
                <li key={row.key} className="xrf-material-limit-row">
                  <div className="xrf-material-limit-fields">
                    <Select
                      aria-label={tf.elementLabel(n)}
                      options={rowOptions(elementOptions, rows, row)}
                      value={row.elementCode === '' ? null : row.elementCode}
                      placeholder={tf.elementPlaceholder}
                      invalid={elementError !== undefined}
                      onChange={(value) => changeRow(row.key, { elementCode: value })}
                    />
                    <TextField
                      aria-label={tf.ppmLabel(n)}
                      placeholder={tf.ppmPlaceholder}
                      inputMode="decimal"
                      value={row.upperLimitPpm}
                      aria-invalid={ppmError === undefined ? undefined : true}
                      onChange={(event) =>
                        changeRow(row.key, { upperLimitPpm: event.target.value })
                      }
                    />
                    <IconButton
                      icon="delete"
                      size="md"
                      aria-label={tf.limitRemove(n)}
                      disabled={rows.length <= 1}
                      onClick={() =>
                        onChange({ limits: rows.filter((other) => other.key !== row.key) })
                      }
                    />
                  </div>
                  {error !== undefined && (
                    <p className="field-error" role="alert">
                      {error}
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
          {mode === 'edit' && <p className="field-note">{tf.editNote}</p>}
        </section>
      </div>
    </Dialog>
  );
};
