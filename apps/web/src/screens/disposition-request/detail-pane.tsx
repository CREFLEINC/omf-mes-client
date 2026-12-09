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

/** 점검 줄의 색 — 띠의 색 이름으로 옮긴다. 의뢰할 수 있음은 파랑(`skip`), 초록은 판정이 끝난 줄의 것이다. */
const CHECK_TONE: Record<CheckTone, string | undefined> = {
  idle: undefined,
  error: 'error',
  warning: 'warning',
  ready: 'skip',
  pending: undefined,
  done: 'success',
};

export interface DetailPaneProps {
  /** 고른 대상. 없으면 「고르세요」 안내. */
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
  /** 정상 처분이 있는가 — [재고 재등록]은 그때만 보인다. */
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
  /** 부적합은 등록됐는데 의뢰가 실패했다 — 남은 일을 알리는 한 줄. 없으면 `null`. */
  registeredOnlyNote: string | null;
  isSaving: boolean;
  canClear: boolean;
  onChangeForm: (value: NonconformanceFormValue) => void;
  onChangeRequestForm: (value: RequestFormValue) => void;
  onSubmit: () => void;
  onClear: () => void;
  onCheckOutcome: () => void;
}

/**
 * 「판정 의뢰」 한 장(사용자 결정 2026-12-09 안 A) — 대상 머리 표 → 부적합 머리 표 → 상태에 맞는 구획 하나 → 바닥 점검 줄.
 *
 * | 상태 | 가운데 구획 | 바닥 줄 |
 * | --- | --- | --- |
 * | 부적합 없음 | 의뢰 내용(심각도 · 담당 부서 · 의뢰 수량 · 내용 · 비고) | [입력 지우기] [판정 의뢰] |
 * | 의뢰 전 | 의뢰 내용(의뢰 수량 · 비고) | [입력 지우기] [판정 의뢰] |
 * | 판정 대기 | — | [판정 화면으로] |
 * | 판정 완료 | 처분 목록 | [판정 결과 보기] (정상 처분이 있으면 [재고 재등록]) |
 *
 * 판정은 이 화면이 하지 않는다 — 품질 화면의 진입 주소로 연다. 세로 진행 단계는 두지 않는다 — 제목 옆 상태 칩이 같은 말을 한다.
 */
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
            {/* 결과를 모르는 저장은 바닥 점검 줄이 말한다 — 같은 일을 두 자리에서 알리지 않는다. */}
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
        {/* 글은 좁으면 이 안에서 줄을 바꾼다 — 단추는 늘 줄 오른쪽 끝 같은 자리다. */}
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
                {/* 판정은 품질 화면에서 한다 — 그 부적합을 연 채로 들어간다(주소를 손으로 적지 않는다). */}
                <Link className="action-link-button" to={decisionPath}>
                  {row.stage === 'DECIDED' ? t.actions.openDecision : t.actions.goDecision}
                  <Icon name="arrow_forward" size={16} aria-hidden />
                </Link>
                {/* 재등록은 제품 재고 관리 › 제품 현황 관리에서 한다 — 처리 대기 LOT 을 거른 채 연다(omf-all-around#375). */}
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
