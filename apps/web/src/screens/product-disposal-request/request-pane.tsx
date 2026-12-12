import { AlertBanner, Checkbox, Icon, TextArea } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { InfoLabel } from '../../patterns/info-tip';
import { LockedValue } from '../../patterns/locked-value';
import { lookupDisplayLabel, type LookupSource } from '../../patterns/lookup-display';
import { Select } from '../../patterns/select';
import { ISSUE_TYPE_OTHER } from './codes';
import type { RouteState } from './queries';
import { reasonError, REASON_MAX, type DisposalDraft } from './request-draft';
import type { DisposalPartner } from './types';

const t = messages.productDisposalRequest;

export interface RequestPaneProps {
  draft: DisposalDraft;
  showError: boolean;
  route: RouteState;
  qtyText: string;
  partners: readonly DisposalPartner[];
  isPartnersError: boolean;
  hasNoPartner: boolean;
  issueTypes: LookupSource;
  issueReasons: LookupSource;
  fieldErrors: Record<string, string>;
  onChange: (patch: Partial<DisposalDraft>) => void;
}

export const RequestPane = ({
  draft,
  showError,
  route,
  qtyText,
  partners,
  isPartnersError,
  hasNoPartner,
  issueTypes,
  issueReasons,
  fieldErrors,
  onChange,
}: RequestPaneProps) => {
  const partnerId = useId();
  const reasonId = useId();
  const reasonSelectId = `${reasonId}-select`;
  const reasonCodeErrorId = `${reasonId}-error`;
  const requestReasonId = useId();
  const routeId = useId();
  const qtyId = useId();
  const typeId = useId();

  const partnerError = isPartnersError ? t.issue.partnerFailed : undefined;
  const routeText =
    route.kind === 'pending'
      ? t.request.routeChecking
      : route.kind === 'found'
        ? t.request.routeFound
        : '';

  return (
    <section aria-label={t.panes.request}>
      <div className="form-grid disposal-request-form">
        <LockedValue id={qtyId} label={t.request.qtyLabel} value={qtyText} />
        <LockedValue id={routeId} label={t.request.routeLabel} value={routeText} />
        <LockedValue
          id={typeId}
          label={t.issue.typeLabel}
          value={lookupDisplayLabel(issueTypes, ISSUE_TYPE_OTHER)}
        />
        <div className="field-cell">
          <span className="field-label">
            <label id={reasonId} htmlFor={reasonSelectId}>
              {t.issue.reasonLabel}
            </label>
            <span className="required-mark" aria-hidden="true">
              {' *'}
            </span>
          </span>
          <Select
            id={reasonSelectId}
            options={issueReasons.entries.map((entry) => ({
              value: entry.value,
              label: entry.label,
            }))}
            value={draft.issueReasonCode === '' ? null : draft.issueReasonCode}
            placeholder={t.issue.reasonPlaceholder}
            invalid={fieldErrors.reasonCode !== undefined}
            aria-labelledby={
              fieldErrors.reasonCode === undefined ? reasonId : `${reasonId} ${reasonCodeErrorId}`
            }
            onChange={(value) => onChange({ issueReasonCode: value })}
          />
          {fieldErrors.reasonCode !== undefined && (
            <span id={reasonCodeErrorId} className="field-error">
              {fieldErrors.reasonCode}
            </span>
          )}
        </div>
        {!hasNoPartner && (
          <div className="field-cell">
            <span className="field-label">
              <label htmlFor={partnerId}>{t.issue.partnerLabel}</label>
              {!draft.isSelfDisposal && (
                <span className="required-mark" aria-hidden="true">
                  {' *'}
                </span>
              )}
            </span>
            <Select
              id={partnerId}
              options={partners.map((partner) => ({
                value: String(partner.partnerId),
                label: partner.label,
              }))}
              value={draft.partnerId === '' ? null : draft.partnerId}
              placeholder={t.issue.partnerPlaceholder}
              disabled={draft.isSelfDisposal}
              invalid={partnerError !== undefined}
              onChange={(value) => onChange({ partnerId: value })}
            />
            {partnerError !== undefined && <span className="field-error">{partnerError}</span>}
          </div>
        )}
        <div
          className={
            hasNoPartner
              ? 'field-cell disposal-request-self form-grid-full is-locked'
              : 'field-cell disposal-request-self'
          }
        >
          <Checkbox
            aria-label={t.issue.selfDisposal}
            checked={draft.isSelfDisposal}
            disabled={hasNoPartner}
            onChange={(event) => onChange({ isSelfDisposal: event.target.checked, partnerId: '' })}
          >
            {t.issue.selfDisposal}
          </Checkbox>
          {hasNoPartner && (
            <p className="iqc-inspection-action-note" data-tone="info" role="status">
              <Icon name="info" size={16} aria-hidden />
              {t.issue.noPartnerNote}
            </p>
          )}
        </div>
        <div className="field-cell form-grid-full">
          <InfoLabel
            htmlFor={requestReasonId}
            label={t.request.reasonLabel}
            info={t.request.reasonHelp}
            required
          />
          <TextArea
            id={requestReasonId}
            value={draft.reason}
            required
            fullWidth
            rows={3}
            maxLength={REASON_MAX}
            error={(showError ? reasonError(draft.reason) : undefined) ?? fieldErrors.reason}
            onChange={(event) => onChange({ reason: event.target.value })}
          />
        </div>
      </div>
      {(route.kind === 'missing' || route.kind === 'failed') && (
        <AlertBanner variant="error">
          {route.kind === 'missing' ? t.request.routeMissing : t.request.routeFailed}
        </AlertBanner>
      )}
    </section>
  );
};
