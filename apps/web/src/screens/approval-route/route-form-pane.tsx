import { Button, Dialog, Icon, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useId } from 'react';

import { InfoTip } from '../../patterns/info-tip';
import { requiredEmptyClass } from '../users-roles/required-empty';

import { approvalTypeLabelOf, codeNote, codePlaceholder } from './code-options';
import { DisabledAction } from './disabled-action';
import { ActiveChip } from './route-list-pane';
import type { RouteFormMode } from './route-validation';
import { SelectField } from './select-field';
import type { RouteFormValues, RouteView, SelectOption } from './types';

const t = messages.approvalRoute;

export interface RouteFormPaneProps {
  mode: RouteFormMode;
  route: RouteView | null;
  values: RouteFormValues;
  onChange: (patch: Partial<RouteFormValues>) => void;
  fieldErrors: Record<string, string>;
  banner: ReactNode;
  approvalTypeOptions: SelectOption[];
  hiddenApprovalTypeCodes?: ReadonlySet<string>;
  businessUnitOptions: SelectOption[];
  businessUnitNote?: string;
  duplicateUnknownNote: string | null;
  onOpenExisting: (() => void) | null;
  saveDisabledReason: string | null;
  activateDisabledReason: string | null;
  isDirty: boolean;
  isLocked: boolean;
  onSave: () => void;
  onCancel: () => void;
  onDeactivate: () => void;
  onActivate: () => void;
}

export const RouteFormPane = ({
  mode,
  route,
  values,
  onChange,
  fieldErrors,
  banner,
  approvalTypeOptions,
  hiddenApprovalTypeCodes,
  businessUnitOptions,
  businessUnitNote,
  duplicateUnknownNote,
  onOpenExisting,
  saveDisabledReason,
  activateDisabledReason,
  isDirty,
  isLocked,
  onSave,
  onCancel,
  onDeactivate,
  onActivate,
}: RouteFormPaneProps) => {
  const minValueId = useId();
  const maxValueId = useId();

  const isCreate = mode === 'create';
  const saveLabel = isCreate ? t.actions.submitCreate : t.actions.saveRoute;

  const businessUnitChoices: SelectOption[] = [
    { value: '', label: t.values.allBusinessUnitsOption },
    ...businessUnitOptions,
  ];

  const formGrid = (
    <div className="form-grid">
      {isCreate && (
        <SelectField
          required
          label={t.fields.approvalTypeCode}
          options={
            hiddenApprovalTypeCodes === undefined
              ? approvalTypeOptions
              : approvalTypeOptions.filter((option) => !hiddenApprovalTypeCodes.has(option.value))
          }
          value={values.approvalTypeCode}
          note={codeNote(approvalTypeOptions)}
          error={fieldErrors.approvalTypeCode}
          placeholder={
            approvalTypeOptions.length === 0 ? codePlaceholder() : t.fields.approvalTypePlaceholder
          }
          className={requiredEmptyClass(values.approvalTypeCode)}
          disabled={isLocked}
          onChange={(value) => {
            onChange({ approvalTypeCode: value });
          }}
        />
      )}

      <SelectField
        wide
        label={t.fields.businessUnit}
        options={businessUnitChoices}
        value={values.businessUnitId}
        note={businessUnitNote}
        error={fieldErrors.businessUnitId}
        disabled={isLocked}
        onChange={(value) => {
          onChange({ businessUnitId: value });
        }}
      />

      <fieldset
        className={isCreate ? 'approval-route-range form-grid-full' : 'approval-route-range'}
      >
        <legend className="field-label info-label">
          {t.fields.valueRange}
          <InfoTip
            text={`${t.notes.valueRangeUnused}\n${t.notes.valueRangeEmpty}`}
            placement="right"
          />
        </legend>
        <div className="approval-route-range-row">
          <div className="field-cell">
            <TextField
              id={minValueId}
              aria-label={t.fields.minValue}
              placeholder={t.fields.minValuePlaceholder}
              value={values.minValue}
              inputMode="decimal"
              error={fieldErrors.minValue}
              disabled={isLocked}
              onChange={(event) => {
                onChange({ minValue: event.target.value });
              }}
            />
          </div>
          <span className="approval-route-range-sep" aria-hidden>
            ~
          </span>
          <div className="field-cell">
            <TextField
              id={maxValueId}
              aria-label={t.fields.maxValue}
              placeholder={t.fields.maxValuePlaceholder}
              value={values.maxValue}
              inputMode="decimal"
              error={fieldErrors.maxValue}
              disabled={isLocked}
              onChange={(event) => {
                onChange({ maxValue: event.target.value });
              }}
            />
          </div>
        </div>
      </fieldset>
    </div>
  );

  const saveAction =
    saveDisabledReason === null ? (
      <Button variant="filled" loading={isLocked} disabled={isLocked} onClick={onSave}>
        {saveLabel}
      </Button>
    ) : saveDisabledReason === t.actionReasons.saveNoChanges ||
      saveDisabledReason === t.actionReasons.createNoType ||
      (isCreate && saveDisabledReason === t.actionReasons.duplicateActive) ? (
      <Button variant="filled" disabled>
        {saveLabel}
      </Button>
    ) : (
      <DisabledAction variant="filled" label={saveLabel} reason={saveDisabledReason} />
    );

  if (isCreate) {
    return (
      <Dialog
        className="dialog-icon-add"
        open
        onClose={onCancel}
        size="lg"
        title={t.panes.create}
        closeOnBackdropClick={false}
        showCloseButton={false}
        footer={
          <>
            {onOpenExisting !== null && (
              <Button variant="outlined" disabled={isLocked} onClick={onOpenExisting}>
                {t.actions.openExisting}
              </Button>
            )}
            <Button variant="outlined" disabled={isLocked} onClick={onCancel}>
              {messages.common.cancel}
            </Button>
            {saveAction}
          </>
        }
      >
        {banner}
        {formGrid}
        {duplicateUnknownNote !== null && <p className="field-note">{duplicateUnknownNote}</p>}
      </Dialog>
    );
  }

  return (
    <section className="pane" aria-label={isCreate ? t.panes.create : undefined}>
      {banner}

      {route !== null && (
        <div className="approval-route-head">
          <div className="approval-route-head-title-row">
            <h2 className="pane-title">{t.panes.basicInfo}</h2>
            <InfoTip
              text={
                route.inProgressCount === 0
                  ? t.notes.inProgressNone
                  : t.notes.inProgressSome(route.inProgressCount)
              }
              placement="right"
            />
            {route.isActive ? (
              <Button
                className="approval-route-head-action"
                variant="outlined"
                size="sm"
                leadingIcon={<Icon name="block" size={18} />}
                disabled={isLocked}
                onClick={onDeactivate}
              >
                {messages.common.deactivate}
              </Button>
            ) : activateDisabledReason === null ? (
              <Button
                className="approval-route-head-action"
                variant="outlined"
                size="sm"
                disabled={isLocked}
                onClick={onActivate}
              >
                {t.actions.activate}
              </Button>
            ) : (
              <DisabledAction
                label={t.actions.activate}
                reason={activateDisabledReason}
                className="approval-route-head-action"
                size="sm"
              />
            )}
          </div>
          <p className="approval-route-head-line">
            <span className="info-label">
              {approvalTypeLabelOf(route.approvalTypeCode)}
              <InfoTip text={t.notes.approvalTypeFixed} />
            </span>
            <ActiveChip isActive={route.isActive} />
          </p>
        </div>
      )}

      {formGrid}

      {duplicateUnknownNote !== null && <p className="field-note">{duplicateUnknownNote}</p>}

      <div className="form-actions">
        {onOpenExisting !== null && (
          <div className="field-cell">
            <Button variant="outlined" size="sm" disabled={isLocked} onClick={onOpenExisting}>
              {t.actions.openExisting}
            </Button>
          </div>
        )}

        <Button
          variant="outlined"
          disabled={isLocked || (!isCreate && !isDirty)}
          onClick={onCancel}
        >
          {isCreate ? messages.common.cancel : t.actions.discardChanges}
        </Button>

        {saveAction}
      </div>
    </section>
  );
};
