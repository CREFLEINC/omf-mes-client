import { AlertBanner, Button, Chip, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useId } from 'react';
import { ItemSpecEntry } from '../../patterns/item-spec';

import { FieldLabel } from './field-label';
import { RoutingActions } from './routing-actions';
import type { RoutingStatusView } from './routing-status';
import type { RoutingHeaderFormValues } from './types';

const t = messages.routing;

export type HeaderPaneMode = 'edit' | 'create';

export interface HeaderPaneProps {
  mode: HeaderPaneMode;
  itemLabel: string;
  routingVersion: number | null;
  pqcPlanLabel: string | null;
  pqcPlanAction: { label: string; onClick: () => void } | null;
  status: RoutingStatusView | null;
  values: RoutingHeaderFormValues;
  onChange: (patch: Partial<RoutingHeaderFormValues>) => void;
  fieldErrors: Record<string, string>;
  banner: ReactNode;
  codeLockReason: string | null;
  isDirty: boolean;
  isSaving: boolean;
  onSave: () => void;
  onCancel: () => void;
  confirmDisabledReason: string | null;
  obsoleteDisabledReason: string | null;
  isTransitioning: boolean;
  onConfirm: () => void;
  onObsolete: () => void;
  showSubject?: boolean;
  showActions?: boolean;
}

export const HeaderPane = ({
  mode,
  itemLabel,
  routingVersion,
  pqcPlanLabel,
  pqcPlanAction,
  status,
  values,
  onChange,
  fieldErrors,
  banner,
  codeLockReason,
  isDirty,
  isSaving,
  onSave,
  onCancel,
  confirmDisabledReason,
  obsoleteDisabledReason,
  isTransitioning,
  onConfirm,
  onObsolete,
  showSubject = true,
  showActions = true,
}: HeaderPaneProps) => {
  const itemLabelId = useId();
  const itemNameLabelId = useId();
  const revisionLabelId = useId();
  const pqcPlanLabelId = useId();
  const statusLabelId = useId();
  const routingCodeId = useId();
  const routingCodeLabelId = useId();
  const codeLockNoteId = useId();

  const separatorAt = itemLabel.indexOf(' · ');
  const itemParts =
    separatorAt < 0
      ? null
      : { code: itemLabel.slice(0, separatorAt), name: itemLabel.slice(separatorAt + 3) };

  const isLockedByState = status !== null && !status.isEditable;
  const isCodeReadOnly = isLockedByState || codeLockReason !== null;

  return (
    <section className="pane routing-header-pane" aria-label={t.panes.header}>
      {banner}

      {(mode === 'create' || status?.status === 'draft') && (
        <AlertBanner variant="info">{t.card.draftNotice}</AlertBanner>
      )}

      <div className="form-grid">
        {showSubject && (
          <div>
            <span className="field-label" id={itemLabelId}>
              {t.fields.itemCode}
            </span>
            <p aria-labelledby={itemLabelId}>{itemParts?.code ?? itemLabel}</p>
          </div>
        )}
        {showSubject && (
          <div>
            <span className="field-label" id={itemNameLabelId}>
              {t.fields.itemName}
            </span>
            <p aria-labelledby={itemNameLabelId}>{itemParts?.name ?? t.values.empty}</p>
          </div>
        )}

        {showSubject && routingVersion !== null && (
          <div>
            <span className="field-label" id={revisionLabelId}>
              {t.fields.revision}
            </span>
            <p aria-labelledby={revisionLabelId}>{t.values.revision(routingVersion)}</p>
          </div>
        )}

        <div className="bom-parent-box routing-fact-box">
          <dl className="bom-parent-grid routing-fact-grid">
            {!showSubject && (
              <>
                <div>
                  <dt>{t.fields.itemCode}</dt>
                  <dd>{itemParts?.code ?? itemLabel}</dd>
                </div>
                <div data-wide="">
                  <dt>{t.fields.itemName}</dt>
                  <dd>
                    <span className="routing-fact-item-name" title={itemParts?.name}>
                      {itemParts?.name ?? t.values.empty}
                    </span>
                  </dd>
                </div>
                <ItemSpecEntry of={{ itemCode: itemParts?.code }} data-wide="" />
              </>
            )}
            <div className="routing-fact-full">
              <dt>
                {isCodeReadOnly ? (
                  <span id={routingCodeLabelId}>{t.fields.routingCode}</span>
                ) : (
                  <FieldLabel
                    htmlFor={routingCodeId}
                    label={t.fields.routingCode}
                    required={mode === 'edit'}
                  />
                )}
              </dt>
              <dd className={isCodeReadOnly ? undefined : 'routing-fact-input'}>
                {isCodeReadOnly ? (
                  <span
                    className="routing-code-value"
                    role="textbox"
                    aria-readonly="true"
                    aria-labelledby={routingCodeLabelId}
                    {...(codeLockReason === null ? {} : { 'aria-describedby': codeLockNoteId })}
                  >
                    {values.routingCode}
                  </span>
                ) : (
                  <TextField
                    id={routingCodeId}
                    size="sm"
                    value={values.routingCode}
                    onChange={(event) => onChange({ routingCode: event.target.value })}
                    error={fieldErrors.routingCode}
                    aria-required={mode === 'edit'}
                    placeholder={
                      mode === 'create' ? messages.common.codeAutoPlaceholder : undefined
                    }
                    containerClassName={
                      mode === 'edit' && values.routingCode.trim() === ''
                        ? 'routing-required-empty'
                        : undefined
                    }
                  />
                )}
                {codeLockReason !== null && (
                  <span id={codeLockNoteId} className="visually-hidden">
                    {codeLockReason}
                  </span>
                )}
              </dd>
            </div>
            {pqcPlanLabel !== null && (
              <div className="routing-fact-full">
                <dt id={pqcPlanLabelId}>{t.fields.pqcPlan}</dt>
                <dd className="routing-pqc-plan-value">
                  <span
                    className="routing-fact-item-name"
                    aria-labelledby={pqcPlanLabelId}
                    title={pqcPlanLabel}
                  >
                    {pqcPlanLabel}
                  </span>
                  {pqcPlanAction !== null && (
                    <Button variant="text" size="sm" onClick={pqcPlanAction.onClick}>
                      {pqcPlanAction.label}
                    </Button>
                  )}
                </dd>
              </div>
            )}
          </dl>
        </div>

        {showSubject && status !== null && (
          <div>
            <span className="field-label" id={statusLabelId}>
              {t.fields.status}
            </span>
            <p aria-labelledby={statusLabelId}>
              <Chip variant="status" status={status.tone}>
                {status.label}
              </Chip>
            </p>
          </div>
        )}
      </div>

      {showActions && (
        <RoutingActions
          mode={mode}
          routingVersion={routingVersion}
          status={status}
          isDirty={isDirty}
          isSaving={isSaving}
          onSave={onSave}
          onCancel={onCancel}
          confirmDisabledReason={confirmDisabledReason}
          obsoleteDisabledReason={obsoleteDisabledReason}
          isTransitioning={isTransitioning}
          onConfirm={onConfirm}
          onObsolete={onObsolete}
        />
      )}
    </section>
  );
};
