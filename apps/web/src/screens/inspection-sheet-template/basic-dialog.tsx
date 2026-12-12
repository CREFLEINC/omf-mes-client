import { Button, Dialog, TextField } from '@crefle/web-ui';
import type { InspectionSheetLayoutCode } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { InfoTip } from '../../patterns/info-tip';
import { ItemSelect } from '../../patterns/item-select';
import { Select } from '../../patterns/select';

const t = messages.inspectionSheetTemplate;

export interface TemplateBasics {
  templateCode: string;
  templateName: string;
  itemId: number | null;
  itemLabel: string;
  businessUnitId: number | null;
  formLayoutCode: InspectionSheetLayoutCode;
}

export type TemplateBasicPart = 'all' | 'code' | 'scope';

export type TemplateBasicErrors = Partial<Record<'item' | 'code' | 'name', string>>;

export const basicErrorsOf = (
  values: TemplateBasics,
  part: TemplateBasicPart,
): TemplateBasicErrors => {
  const errors: TemplateBasicErrors = {};
  if (part !== 'scope') {
    if (values.templateName.trim() === '') errors.name = t.editor.noTemplateName;
  }
  if (part === 'all' && values.itemId === null) errors.item = t.editor.noModel;
  return errors;
};

export interface TemplateBasicDialogProps {
  title?: string;
  part?: TemplateBasicPart;
  initial: TemplateBasics;
  businessUnitIds: readonly number[];
  businessUnitNames: ReadonlyMap<number, string>;
  onConfirm: (basics: TemplateBasics) => void;
  onCancel: () => void;
}

const Required = () => (
  <span className="required-mark" aria-hidden="true">
    {' '}
    *
  </span>
);

export const TemplateBasicFields = ({
  part = 'all',
  values,
  onChange,
  errors,
  businessUnitIds,
  businessUnitNames,
}: {
  part?: TemplateBasicPart;
  values: TemplateBasics;
  onChange: (patch: Partial<TemplateBasics>) => void;
  errors: TemplateBasicErrors;
  businessUnitIds: readonly number[];
  businessUnitNames: ReadonlyMap<number, string>;
}) => {
  const ids = {
    code: useId(),
    name: useId(),
    item: useId(),
    itemError: useId(),
    bu: useId(),
    layout: useId(),
  };
  const itemError = errors.item ?? '';
  const scopeOptions = businessUnitIds.map((id) => ({
    value: String(id),
    label: businessUnitNames.get(id) ?? String(id),
  }));

  return (
    <>
      <div className="form-grid inspection-sheet-template-basic-grid">
        {part !== 'scope' && (
          <>
            <div className="field-cell">
              <span className="field-label">
                <label htmlFor={ids.code}>{t.editor.templateCode}</label>
              </span>
              <TextField
                id={ids.code}
                fullWidth
                value={values.templateCode}
                placeholder={t.editor.templateCodePlaceholder}
                onChange={(event) => onChange({ templateCode: event.target.value })}
                error={errors.code}
              />
            </div>
            <div className="field-cell">
              <span className="field-label">
                <label htmlFor={ids.name}>{t.editor.templateName}</label>
                <Required />
              </span>
              <TextField
                id={ids.name}
                fullWidth
                value={values.templateName}
                placeholder={t.editor.templateNamePlaceholder}
                onChange={(event) => onChange({ templateName: event.target.value })}
                error={errors.name}
                aria-required
              />
            </div>
          </>
        )}
        {part === 'all' && (
          <div className="field-cell">
            <span className="field-label">
              <label htmlFor={ids.item}>{t.editor.model}</label>
              <Required />
            </span>
            <ItemSelect
              id={ids.item}
              placeholder={t.list.modelPlaceholder}
              value={values.itemId === null ? null : String(values.itemId)}
              selectedOption={
                values.itemId === null
                  ? null
                  : { value: String(values.itemId), label: values.itemLabel }
              }
              invalid={itemError !== ''}
              aria-describedby={itemError === '' ? undefined : ids.itemError}
              onItemChange={(item) =>
                onChange({ itemId: item.itemId, itemLabel: `${item.itemName} (${item.itemCode})` })
              }
            />
            {itemError !== '' && (
              <span id={ids.itemError} className="field-error">
                {itemError}
              </span>
            )}
          </div>
        )}
        {part !== 'code' && (
          <>
            <div className="field-cell">
              <span className="field-label">
                <label htmlFor={ids.bu}>{t.editor.businessUnit}</label>
                <Required />
              </span>
              {scopeOptions.length === 0 ? (
                <p className="field-error">{t.editor.noBusinessUnit}</p>
              ) : (
                <Select
                  id={ids.bu}
                  aria-required
                  options={scopeOptions}
                  value={String(values.businessUnitId ?? '')}
                  placeholder={t.editor.businessUnitPlaceholder}
                  onChange={(value) => onChange({ businessUnitId: Number(value) })}
                />
              )}
            </div>
            <div className="field-cell">
              <span className="field-label inspection-sheet-template-info-label">
                <label htmlFor={ids.layout}>{t.editor.layout}</label>
                <Required />
                <InfoTip text={t.editor.layoutNote} />
              </span>
              <Select
                id={ids.layout}
                aria-required
                options={(['OP', 'PP'] as const).map((code) => ({
                  value: code,
                  label: t.layouts[code] ?? code,
                }))}
                value={values.formLayoutCode}
                onChange={(value) =>
                  onChange({ formLayoutCode: value as InspectionSheetLayoutCode })
                }
              />
            </div>
          </>
        )}
      </div>
    </>
  );
};

export const TemplateBasicDialog = ({
  title = t.editor.newHeading,
  part = 'all',
  initial,
  businessUnitIds,
  businessUnitNames,
  onConfirm,
  onCancel,
}: TemplateBasicDialogProps) => {
  const [values, setValues] = useState<TemplateBasics>(initial);
  const [errors, setErrors] = useState<TemplateBasicErrors>({});

  return (
    <Dialog
      className="dialog-icon-edit"
      open
      size="md"
      closeOnBackdropClick={false}
      showCloseButton={false}
      title={title}
      onClose={onCancel}
      footer={
        <>
          <Button variant="outlined" onClick={onCancel}>
            {messages.common.cancel}
          </Button>
          <Button
            disabled={part !== 'code' && businessUnitIds.length === 0}
            onClick={() => {
              const found = basicErrorsOf(values, part);
              setErrors(found);
              if (Object.keys(found).length > 0) return;
              onConfirm({
                ...values,
                templateCode: values.templateCode.trim(),
                templateName: values.templateName.trim(),
              });
            }}
          >
            {t.editor.basicConfirm}
          </Button>
        </>
      }
    >
      <TemplateBasicFields
        part={part}
        values={values}
        onChange={(patch) => {
          setValues((prev) => ({ ...prev, ...patch }));
          setErrors((prev) => ({
            ...prev,
            ...(patch.itemId !== undefined && patch.itemId !== null ? { item: undefined } : {}),
            ...(patch.templateCode !== undefined ? { code: undefined } : {}),
            ...(patch.templateName !== undefined ? { name: undefined } : {}),
          }));
        }}
        errors={errors}
        businessUnitIds={businessUnitIds}
        businessUnitNames={businessUnitNames}
      />
    </Dialog>
  );
};
