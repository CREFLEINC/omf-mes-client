import { AlertBanner, Button, Icon, SkeletonText } from '@crefle/web-ui';
import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';
import { Link } from 'react-router';

import { DetailHead } from '../../patterns/detail-head';
import { ListEmpty } from '../../patterns/list-empty';
import { SaveErrorBanner } from '../../patterns/master';
import { dispositionEntryPath } from '../disposition-decision/filters';
import type { Check, CheckTone } from './check';
import { DecisionTable } from './decision-table';
import { LoadErrorBanner } from './load-error';
import type { CodeOptionSource, RequestLookup } from './lookups';
import type { NonconformanceFormValue } from './nonconformance-form';
import { RequestFields, type RequestFieldsProps } from './request-fields';
import type { RequestFormValue } from './request-form';
import { nonconformanceCells, targetCells } from './target-header';
import { StageChip } from './target-list';
import type { DecisionRow, Nonconformance, TargetRow } from './types';

const t = messages.dispositionRequest;

const CHECK_ICON: Record<CheckTone, string> = {
  idle: 'edit_note',
  error: 'error',
  warning: 'warning',
  ready: 'check_circle',
  pending: 'schedule',
  done: 'check_circle',
};

const CHECK_TONE: Record<CheckTone, string | undefined> = {
  idle: undefined,
  error: 'error',
  warning: 'warning',
  ready: 'skip',
  pending: undefined,
  done: 'success',
};

export interface DetailPaneProps {
  row: TargetRow | null;
  nonconformance: {
    isPending: boolean;
    isError: boolean;
    isNotFound: boolean;
    error: unknown;
    view: Nonconformance | null;
    onRetry: () => void;
  };
  decisions: {
    rows: DecisionRow[];
    isLoading: boolean;
    isError: boolean;
    error: unknown;
    onRetry: () => void;
  };
  canReinstate: boolean;
  form: NonconformanceFormValue;
  requestForm: RequestFormValue;
  errors: RequestFieldsProps['errors'];
  severity: CodeOptionSource;
  departments: CodeOptionSource;
  uoms: RequestLookup;
  maxQtyText: string;
  uomLabel: string;
  check: Check;
  writeError: ApiError | null;
  registeredOnlyNote: string | null;
  isSaving: boolean;
  canClear: boolean;
  onChangeForm: (value: NonconformanceFormValue) => void;
  onChangeRequestForm: (value: RequestFormValue) => void;
  onSubmit: () => void;
  onClear: () => void;
  onCheckOutcome: () => void;
}

export const DetailPane = (props: DetailPaneProps) => {
  const { row, nonconformance, decisions, check } = props;
  const checkTextId = useId();

  const title = (
    <div className="detail-section-head">
      <h3>{t.panes.detail}</h3>
      {row !== null && <StageChip row={row} />}
    </div>
  );

  if (row === null) {
    return (
      <div className="disposition-request-detail">
        {title}
        <ListEmpty
          icon="fact_check"
          title={t.target.noneTitle}
          description={t.target.noneDescription}
        />
      </div>
    );
  }

  const isNew = row.nonconformanceId === null;
  const isEditable = row.stage === 'NONE' || row.stage === 'NOT_REQUESTED';
  const fieldsLocked = props.isSaving || check.isUncertain;

  let nonconformanceHead: ReactNode = null;
  if (!isNew) {
    if (nonconformance.isNotFound) {
      nonconformanceHead = (
        <ListEmpty live title={t.target.notFound} description={t.target.notFoundDescription} />
      );
    } else if (nonconformance.isError) {
      nonconformanceHead = (
        <LoadErrorBanner error={nonconformance.error} isDetail onRetry={nonconformance.onRetry} />
      );
    } else if (nonconformance.view === null) {
      nonconformanceHead = (
        <div role="status" aria-label={t.target.loading}>
          <SkeletonText lines={2} />
        </div>
      );
    } else {
      nonconformanceHead = (
        <DetailHead
          label={t.panes.nonconformance}
          cells={nonconformanceCells(nonconformance.view, props.severity, props.departments)}
        />
      );
    }
  }

  let decisionSection: ReactNode = null;
  if (!isNew && !isEditable) {
    if (decisions.isError) {
      decisionSection = (
        <LoadErrorBanner error={decisions.error} isDetail onRetry={decisions.onRetry} />
      );
    } else if (decisions.isLoading) {
      decisionSection = (
        <div role="status" aria-label={t.result.loading}>
          <SkeletonText lines={2} />
        </div>
      );
    } else if (decisions.rows.length > 0) {
      decisionSection = <DecisionTable rows={decisions.rows} uoms={props.uoms} />;
    } else if (row.stage === 'DECIDED') {
      decisionSection = <p className="field-note">{t.result.empty}</p>;
    }
  }

  const decisionPath =
    row.nonconformanceId === null ? null : dispositionEntryPath(row.nonconformanceId);

  return (
    <div className="disposition-request-detail">
      {title}
      <div className="disposition-request-body">
        <DetailHead label={t.panes.target} cells={targetCells(row, props.uoms)} />

        {nonconformanceHead !== null && (
          <section className="detail-section" aria-label={t.panes.nonconformance}>
            <div className="detail-section-head">
              <h3>{t.panes.nonconformance}</h3>
            </div>
            {nonconformanceHead}
          </section>
        )}

        {isEditable && (
          <section className="detail-section" aria-label={t.panes.form}>
            <div className="detail-section-head">
              <h3>{t.panes.form}</h3>
            </div>
            {!check.isUncertain && (
              <SaveErrorBanner error={props.writeError} onReload={props.onCheckOutcome} />
            )}
            {props.registeredOnlyNote !== null && (
              <div className="banner-slot">
                <AlertBanner variant="warning">{props.registeredOnlyNote}</AlertBanner>
              </div>
            )}
            <RequestFields
              isNew={isNew}
              nonconformance={props.form}
              request={props.requestForm}
              errors={props.errors}
              severity={props.severity}
              departments={props.departments}
              maxQtyText={props.maxQtyText}
              uomLabel={props.uomLabel}
              isLocked={fieldsLocked}
              onChangeNonconformance={props.onChangeForm}
              onChangeRequest={props.onChangeRequestForm}
            />
          </section>
        )}

        {decisionSection !== null && (
          <section className="detail-section" aria-label={t.panes.decisions}>
            <div className="detail-section-head">
              <h3>{t.panes.decisions}</h3>
              {decisions.rows.length > 0 && (
                <span className="detail-section-count">{decisions.rows.length}</span>
              )}
            </div>
            {decisionSection}
          </section>
        )}
      </div>

      <div
        className="iqc-verdict-band disposition-request-check"
        data-tone={CHECK_TONE[check.tone]}
        role="status"
        aria-label={t.check.label}
      >
        <span id={checkTextId} className="disposition-request-check-text">
          <span
            className={
              check.items.length === 0
                ? 'iqc-verdict-band-state is-alone'
                : 'iqc-verdict-band-state'
            }
          >
            <Icon name={CHECK_ICON[check.tone]} size={20} aria-hidden />
            {check.text}
          </span>
          {check.items.map((item) => (
            <span key={item} className="iqc-verdict-band-item">
              {item}
            </span>
          ))}
        </span>
        <span className="iqc-verdict-band-end">
          {check.isUncertain && (
            <Button variant="outlined" onClick={props.onCheckOutcome}>
              {t.actions.checkOutcome}
            </Button>
          )}
          {isEditable ? (
            <>
              <Button
                variant="outlined"
                disabled={!props.canClear || fieldsLocked}
                onClick={props.onClear}
              >
                {t.actions.clear}
              </Button>
              <Button
                disabled={!check.canSubmit}
                aria-describedby={check.canSubmit ? undefined : checkTextId}
                onClick={props.onSubmit}
              >
                {t.actions.request}
              </Button>
            </>
          ) : (
            decisionPath !== null && (
              <>
                <Link className="action-link-button" to={decisionPath}>
                  {row.stage === 'DECIDED' ? t.actions.openDecision : t.actions.goDecision}
                  <Icon name="arrow_forward" size={16} aria-hidden />
                </Link>
                {props.canReinstate && (
                  <Link
                    className="action-link-button"
                    to="/shipment/product-stock-status?pending=true"
                  >
                    {t.actions.reinstate}
                    <Icon name="arrow_forward" size={16} aria-hidden />
                  </Link>
                )}
              </>
            )
          )}
        </span>
      </div>
    </div>
  );
};
