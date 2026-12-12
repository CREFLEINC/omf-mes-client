import { Button, Dialog, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';

import { InfoTip } from '../../patterns/info-tip';
import { validateChannel } from './channel-validation';
import { ItemPicker, type PickerSlot } from './item-picker';
import type { CodeOption } from './options';
import { asScopeId } from './scope';
import { ItemSelectField, SelectField } from './select-field';
import type {
  ChannelFormValues,
  InspectionItemSpec,
  InspectionPlan,
  InspectionPlanVersion,
} from './types';

const t = messages.collectionChannel;

const ANY_ITEM: CodeOption[] = [{ value: '', label: t.scope.anyOption }];

interface ReadOnlyFieldProps {
  label: string;
  value: string;
  info: string;
}

const ReadOnlyField = ({ label, value, info }: ReadOnlyFieldProps) => {
  const labelId = useId();

  return (
    <div className="field-cell">
      <span className="info-label">
        <span className="field-label" id={labelId}>
          {label}
        </span>
        <InfoTip text={info} />
      </span>
      <p aria-labelledby={labelId}>{value}</p>
    </div>
  );
};

export interface ChannelFormDialogProps {
  mode: 'create' | 'edit';
  equipmentLabel: string;
  values: ChannelFormValues;
  onChange: (patch: Partial<ChannelFormValues>) => void;
  fieldErrors: Record<string, string>;
  banner: ReactNode;
  unitOptions: CodeOption[];
  processOptions: CodeOption[];
  unitOptionsNote?: string;
  processOptionsNote?: string;
  isSaving: boolean;
  inspectionPlanId: number | null;
  onChangePlan: (inspectionPlanId: number | null) => void;
  inspectionPlanVersionId: number | null;
  onChangeVersion: (inspectionPlanVersionId: number | null) => void;
  plans: PickerSlot<InspectionPlan>;
  versions: PickerSlot<InspectionPlanVersion>;
  specs: PickerSlot<InspectionItemSpec>;
  uomCodeById: ReadonlyMap<number, string>;
  onClose: () => void;
  onSave: () => void;
}

export const ChannelFormDialog = ({
  mode,
  equipmentLabel,
  values,
  onChange,
  fieldErrors,
  banner,
  unitOptions,
  processOptions,
  unitOptionsNote,
  processOptionsNote,
  isSaving,
  inspectionPlanId,
  onChangePlan,
  inspectionPlanVersionId,
  onChangeVersion,
  plans,
  versions,
  specs,
  uomCodeById,
  onClose,
  onSave,
}: ChannelFormDialogProps) => {
  const isCreate = mode === 'create';
  const canSave = Object.keys(validateChannel(values)).length === 0;

  return (
    <Dialog
      className={isCreate ? 'dialog-icon-add' : 'dialog-icon-edit'}
      open
      onClose={onClose}
      closeOnBackdropClick={false}
      size="lg"
      title={isCreate ? t.form.createTitle : t.form.editTitle}
      footer={
        <>
          <Button variant="outlined" onClick={onClose} disabled={isSaving}>
            {messages.common.cancel}
          </Button>
          <Button onClick={onSave} loading={isSaving} disabled={!canSave}>
            {messages.common.save}
          </Button>
        </>
      }
    >
      <div className="form-grid dialog-scroll">
        {banner !== null && banner !== undefined && <div className="form-grid-full">{banner}</div>}

        <ReadOnlyField
          label={t.fields.equipment}
          value={equipmentLabel}
          info={t.actionReasons.equipmentFixed}
        />

        {isCreate ? (
          <TextField
            label={t.fields.channelKey}
            placeholder={t.form.channelKeyPlaceholder}
            required
            value={values.channelKey}
            onChange={(event) => onChange({ channelKey: event.target.value })}
            error={fieldErrors.channelKey}
          />
        ) : (
          <ReadOnlyField
            label={t.fields.channelKey}
            value={values.channelKey}
            info={t.actionReasons.channelKeyFixed}
          />
        )}

        <TextField
          label={t.fields.signalName}
          placeholder={t.form.signalNamePlaceholder}
          value={values.signalName}
          onChange={(event) => onChange({ signalName: event.target.value })}
          error={fieldErrors.signalName}
        />

        <SelectField
          label={t.fields.unit}
          options={unitOptions}
          value={values.unitCode}
          onChange={(value) => onChange({ unitCode: value })}
          placeholder={t.form.unitPlaceholder}
          note={unitOptionsNote}
          error={fieldErrors.unitCode}
        />

        <div className="form-grid-full">
          <fieldset className="picker-group" aria-label={t.scope.columnHeader}>
            <legend className="field-label">
              <span className="info-label">
                {t.scope.columnHeader}
                <InfoTip text={t.scope.note} />
              </span>
            </legend>

            <div className="form-grid">
              <ItemSelectField
                label={t.scope.itemLabel}
                leadingOptions={ANY_ITEM}
                value={values.itemId === null ? '' : String(values.itemId)}
                onChange={(value) => onChange({ itemId: asScopeId(value) })}
                error={fieldErrors.itemId}
              />
              <SelectField
                label={t.scope.processLabel}
                options={[{ value: '', label: t.scope.anyOption }, ...processOptions]}
                value={values.processId === null ? '' : String(values.processId)}
                onChange={(value) => onChange({ processId: asScopeId(value) })}
                note={processOptionsNote}
                error={fieldErrors.processId}
              />
            </div>
          </fieldset>
        </div>

        <ItemPicker
          inspectionItemId={values.inspectionItemId}
          onChangeItem={(inspectionItemId) => onChange({ inspectionItemId })}
          inspectionPlanId={inspectionPlanId}
          onChangePlan={onChangePlan}
          inspectionPlanVersionId={inspectionPlanVersionId}
          onChangeVersion={onChangeVersion}
          plans={plans}
          versions={versions}
          specs={specs}
          channelUnitCode={values.unitCode}
          uomCodeById={uomCodeById}
        />
      </div>
    </Dialog>
  );
};
