import { Button, Checkbox, Chip, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useId } from 'react';

import { InfoTip } from '../../patterns/info-tip';
import { UsageChip } from '../../patterns/usage-chip';
import { ErpDetailFields } from '../erp-item/erp-data-parts';
import type { PartnerRoleChoice } from './partner-role-draft';
import { type PartnerRoleKey, partnerRoleKeyOf } from './partner-role-vocab';
import type { Partner } from './types';

const t = messages.commonCode;

export interface PartnerRolePaneProps {
  partner: Partner;
  choices: PartnerRoleChoice[];
  hasSavedRole: boolean;
  isRolesLoading: boolean;
  rolesLoadError: ReactNode;
  banner: ReactNode;
  isDirty: boolean;
  isLocked: boolean;
  isSaving: boolean;
  onToggleRole: (roleTypeCode: string) => void;
  onSave: () => void;
  onCancel: () => void;
}

const orEmptyMark = (value: string | null | undefined): string =>
  value === null || value === undefined || value === '' ? t.values.empty : value;

export const PartnerRolePane = ({
  partner,
  choices,
  hasSavedRole,
  isRolesLoading,
  rolesLoadError,
  banner,
  isDirty,
  isLocked,
  isSaving,
  onToggleRole,
  onSave,
  onCancel,
}: PartnerRolePaneProps) => {
  const unknownNoteId = useId();
  const roleDescriptions: Partial<Record<PartnerRoleKey, string>> = t.partnerRole.descriptions;
  const descriptionOf = (code: string): string | undefined => {
    const key = partnerRoleKeyOf(code);
    return key === undefined ? undefined : roleDescriptions[key];
  };
  const hasUnknown = choices.some((choice) => !choice.isKnown);

  const saveAction = (): ReactNode => {
    if (isSaving) {
      return (
        <Button disabled loading>
          {messages.common.save}
        </Button>
      );
    }

    return (
      <Button disabled={isLocked || !isDirty} onClick={onSave}>
        {messages.common.save}
      </Button>
    );
  };

  const roleSlot = (): ReactNode => {
    if (rolesLoadError !== null && rolesLoadError !== undefined) return rolesLoadError;

    if (isRolesLoading) {
      return (
        <div role="status" aria-label={t.loading.partnerRoles}>
          <SkeletonText lines={2} />
        </div>
      );
    }

    return (
      <>
        {!hasSavedRole && (
          <p role="status" className="field-note">
            {t.partnerRole.empty.noneTitle}
          </p>
        )}

        <div className="check-group common-code-partner-roles">
          {choices.map((choice) => {
            const description = descriptionOf(choice.roleTypeCode);

            return (
              <div key={choice.roleTypeCode} className="common-code-partner-role">
                <Checkbox
                  checked={choice.isSelected}
                  disabled={isLocked}
                  aria-describedby={choice.isKnown ? undefined : unknownNoteId}
                  onChange={() => {
                    onToggleRole(choice.roleTypeCode);
                  }}
                >
                  {choice.label}
                  {!choice.isKnown && (
                    <>
                      {' '}
                      <Chip variant="status" status="warning" size="sm">
                        {t.partnerRole.unknownBadge}
                      </Chip>
                    </>
                  )}
                </Checkbox>
                {description !== undefined && <InfoTip text={description} />}
              </div>
            );
          })}
        </div>

        {hasUnknown && (
          <p id={unknownNoteId} className="field-note">
            {t.partnerRole.unknownNote}
          </p>
        )}

        <div className="form-actions">
          <Button variant="outlined" disabled={!isDirty || isLocked} onClick={onCancel}>
            {messages.common.cancel}
          </Button>

          {saveAction()}
        </div>
      </>
    );
  };

  return (
    <>
      <section className="pane" aria-label={t.panes.partnerDetail}>
        <div className="pane-heading-row users-roles-heading">
          <h3 className="pane-title">{t.panes.partnerDetail}</h3>
        </div>

        <div className="erp-data-detail erp-data-detail-fill">
          <ErpDetailFields
            fields={[
              {
                key: 'partnerCode',
                label: t.partner.fields.partnerCode,
                value: orEmptyMark(partner.partnerCode),
              },
              {
                key: 'partnerName',
                label: t.partner.fields.partnerName,
                value: orEmptyMark(partner.partnerName),
              },
              {
                key: 'country',
                label: t.partner.fields.country,
                value: orEmptyMark(partner.countryCode),
              },
              {
                key: 'erpPartnerCode',
                label: t.partner.fields.erpPartnerCode,
                value: orEmptyMark(partner.erpPartnerCode),
              },
              {
                key: 'isActive',
                label: t.partner.fields.isActive,
                value: <UsageChip isActive={partner.isActive} />,
              },
            ]}
          />
        </div>
      </section>

      <section className="pane" aria-label={t.panes.partnerRoles}>
        <div className="section-heading-row">
          <h3 className="subsection-title">{t.panes.partnerRoles}</h3>
        </div>
        {banner}
        {roleSlot()}
      </section>
    </>
  );
};
