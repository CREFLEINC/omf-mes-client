import { Button, Checkbox, Chip, Icon, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useEffect, useId } from 'react';

import { ItemSelect } from '../../patterns/item-select';
import { CodeLockLabel } from '../../patterns/master';

import { INSPECTION_TYPE_OPTIONS, ensureOption } from './code-options';
import { FieldLabel } from './field-label';
import { resolveVersionStatus } from './plan-version-status';
import type { RoutingRevision } from './queries';
import { SelectField } from './select-field';
import type { InspectionPlan, PlanFormValues, SelectOption } from './types';

const t = messages.inspectionStandard;

export type PlanPaneMode = 'edit' | 'create';

export interface PlanPaneProps {
  mode: PlanPaneMode;
  plan: InspectionPlan | null;
  values: PlanFormValues;
  onChange: (patch: Partial<PlanFormValues>) => void;
  onRoutingRefresh?: (routingId: string) => void;
  fieldErrors: Record<string, string>;
  banner: ReactNode;
  optionsNotice: ReactNode;
  itemOptions: SelectOption[];
  routingRevisions: RoutingRevision[];
  autoRoutingId?: string | null | undefined;
  routingDisabledReason: string | null;
  codeLockReason: string | null;
  identityLocked?: boolean;
  isDirty: boolean;
  typeOptions?: SelectOption[];
  canSave?: boolean;
  isSaving: boolean;
  onSave: () => void;
  onCancel: () => void;
  transitionActions?: ReactNode;
  versionSlot?: ReactNode;
  embedded?: boolean;
  sheetFields?: ReactNode;
  onItemChange?: (item: { itemId: number; itemCode: string; itemName: string }) => void;
  levelField?: ReactNode;
}

export const PlanPane = ({
  mode,
  plan,
  values,
  onChange,
  onRoutingRefresh,
  fieldErrors,
  banner,
  optionsNotice,
  itemOptions,
  routingRevisions,
  autoRoutingId,
  routingDisabledReason,
  codeLockReason,
  identityLocked = false,
  isDirty,
  typeOptions = INSPECTION_TYPE_OPTIONS,
  canSave = true,
  isSaving,
  onSave,
  onCancel,
  transitionActions,
  versionSlot,
  embedded = false,
  sheetFields,
  onItemChange,
  levelField,
}: PlanPaneProps) => {
  const isSheet = sheetFields !== undefined;
  const codeId = useId();
  const codeLockNoteId = useId();
  const nameId = useId();
  const itemId = useId();
  const itemErrorId = useId();
  const itemOption = itemOptions.find((option) => option.value === values.itemId) ?? null;
  const routingId = useId();
  const routingRevision = routingRevisions.find(
    (revision) => revision.routingId === values.routingId,
  );
  const isRoutingShown =
    !isSheet &&
    routingDisabledReason === null &&
    (routingRevision !== undefined || fieldErrors.routingId !== undefined);

  const requiredMessage = t.validation.required;
  const isBlank = (value: string): boolean => value.trim() === '';
  const shownError = (key: string): string | undefined =>
    fieldErrors[key] === requiredMessage ? undefined : fieldErrors[key];
  const requiredText = (key: string, value: string) => {
    const error = shownError(key);
    if (error !== undefined) return { error };
    return isBlank(value)
      ? { error: requiredMessage, containerClassName: 'inspection-standard-border-only' }
      : {};
  };
  useEffect(() => {
    const refresh = onRoutingRefresh ?? ((routingId: string) => onChange({ routingId }));
    if (values.itemId === '') {
      if (values.routingId !== '') refresh('');
      return;
    }
    if (autoRoutingId === undefined) return;
    const next = autoRoutingId ?? '';
    if (values.routingId !== next) refresh(next);
  }, [values.itemId, values.routingId, autoRoutingId, onChange, onRoutingRefresh]);

  const isCodeLocked = codeLockReason !== null || identityLocked;
  const codeAsText = mode === 'edit' && isCodeLocked;
  const itemAsText = mode === 'edit' && identityLocked;

  return (
    <section
      className={`${embedded ? '' : 'pane '}inspection-standard-plan-pane`}
      aria-label={t.panes.planForm}
    >
      {!embedded && (
        <div className="inspection-standard-plan-head">
          <h2 className="pane-title">
            {mode === 'create' ? t.detail.createTitle : t.detail.title}
          </h2>
          {mode === 'edit' && plan !== null && (
            <div className="inspection-standard-plan-chips">
              <Chip variant="status" status={plan.isActive ? 'success' : 'idle'}>
                {plan.isActive ? t.detail.chipActive : t.detail.chipInactive}
              </Chip>
            </div>
          )}
        </div>
      )}

      {optionsNotice}
      {banner}

      <div className={`form-grid${mode === 'edit' ? ' inspection-standard-plan-form-edit' : ''}`}>
        <div className="inspection-standard-plan-head-row">
          {!isSheet && (
            <div className="inspection-standard-plan-skip">
              <Checkbox
                checked={values.defaultSkip}
                onChange={(event) => onChange({ defaultSkip: event.target.checked })}
              >
                {t.fields.defaultSkip}
              </Checkbox>
            </div>
          )}

          {codeAsText ? (
            <ReadOnlyValue
              label={t.fields.inspectionPlanCode}
              value={values.inspectionPlanCode}
              description={codeLockReason ?? undefined}
            />
          ) : (
            <div className="field-cell">
              <CodeLockLabel reason={codeLockReason} reasonId={codeLockNoteId}>
                <FieldLabel
                  htmlFor={codeId}
                  label={t.fields.inspectionPlanCode}
                  required={!isCodeLocked && mode !== 'create'}
                />
              </CodeLockLabel>
              <TextField
                id={codeId}
                value={values.inspectionPlanCode}
                onChange={(event) => onChange({ inspectionPlanCode: event.target.value })}
                disabled={isCodeLocked}
                trailingIcon={isCodeLocked ? <Icon name="lock" size={18} aria-hidden /> : undefined}
                aria-describedby={isCodeLocked ? codeLockNoteId : undefined}
                {...(mode === 'create' ? { placeholder: t.dialog.planCodePlaceholder } : {})}
                {...(isCodeLocked || mode === 'create'
                  ? { error: fieldErrors.inspectionPlanCode }
                  : requiredText('inspectionPlanCode', values.inspectionPlanCode))}
                aria-required={!isCodeLocked && mode !== 'create'}
              />
            </div>
          )}

          <div className="field-cell">
            <FieldLabel htmlFor={nameId} label={t.fields.inspectionPlanName} required />
            <TextField
              id={nameId}
              value={values.inspectionPlanName}
              placeholder={t.dialog.planPlaceholders.inspectionPlanName}
              onChange={(event) => onChange({ inspectionPlanName: event.target.value })}
              {...requiredText('inspectionPlanName', values.inspectionPlanName)}
              aria-required
            />
          </div>
        </div>

        <SelectField
          label={t.fields.inspectionType}
          required
          options={ensureOption(typeOptions, values.inspectionTypeCode)}
          value={values.inspectionTypeCode}
          placeholder={t.dialog.planPlaceholders.inspectionType}
          onChange={(inspectionTypeCode) => onChange({ inspectionTypeCode })}
          error={shownError('inspectionTypeCode')}
          invalid={isBlank(values.inspectionTypeCode)}
        />

        {itemAsText ? (
          <ReadOnlyValue label={t.fields.item} value={itemOption?.label ?? t.values.empty} />
        ) : (
          <div className="field-cell search-select-cell">
            <FieldLabel htmlFor={itemId} label={t.fields.item} required />
            <ItemSelect
              id={itemId}
              selectedOption={itemOption}
              leadingOptions={[]}
              value={values.itemId}
              placeholder={t.values.pickItem}
              onChange={(value) => onChange({ itemId: value })}
              {...(onItemChange !== undefined ? { onItemChange } : {})}
              invalid={fieldErrors.itemId !== undefined || isBlank(values.itemId)}
              aria-describedby={fieldErrors.itemId === undefined ? undefined : itemErrorId}
            />
            {fieldErrors.itemId !== undefined && (
              <span id={itemErrorId} className="field-error">
                {fieldErrors.itemId}
              </span>
            )}
          </div>
        )}

        {isRoutingShown && (
          <div className="field-cell inspection-standard-plan-routing-cell">
            <span className="field-label" id={routingId}>
              {t.fields.routing}
            </span>
            <p className="inspection-standard-plan-routing" aria-labelledby={routingId}>
              <RoutingSummary revision={routingRevision} />
            </p>
            {fieldErrors.routingId !== undefined && (
              <span className="field-error">{fieldErrors.routingId}</span>
            )}
          </div>
        )}

        {levelField}

        {isSheet && <div className="inspection-standard-sheet-fields">{sheetFields}</div>}
      </div>

      {versionSlot}

      <div className="form-actions inspection-standard-plan-footer">
        <div className="inspection-standard-plan-footer-start">{transitionActions}</div>

        <Button variant="outlined" disabled={!embedded && !isDirty} onClick={onCancel}>
          {messages.common.cancel}
        </Button>

        <Button disabled={!isDirty || !canSave || isSaving} loading={isSaving} onClick={onSave}>
          {mode === 'create' ? t.actions.addPlan : messages.common.save}
        </Button>
      </div>
    </section>
  );
};

export const RoutingSummary = ({ revision }: { revision: RoutingRevision | undefined }) => {
  if (revision === undefined) return <>-</>;
  const status = resolveVersionStatus(revision.statusCode);
  return (
    <>
      <span>{t.values.routingSummary(revision.routingCode, revision.routingVersion)}</span>
      <Chip variant="status" size="sm" status={status.tone}>
        {status.label}
      </Chip>
    </>
  );
};

const ReadOnlyValue = ({
  label,
  value,
  description,
}: {
  label: string;
  value: string;
  description?: string | undefined;
}) => {
  const labelId = useId();
  const descriptionId = useId();
  return (
    <div className="field-cell inspection-standard-readonly-field">
      <span className="field-label" id={labelId}>
        {label}
      </span>
      <p
        className="inspection-standard-readonly-value"
        aria-labelledby={labelId}
        aria-describedby={description === undefined ? undefined : descriptionId}
      >
        {value}
      </p>
      {description !== undefined && (
        <span id={descriptionId} className="visually-hidden">
          {description}
        </span>
      )}
    </div>
  );
};
