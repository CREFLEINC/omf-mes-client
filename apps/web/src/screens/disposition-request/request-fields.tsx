import { TextArea, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { InfoLabel, InfoTip } from '../../patterns/info-tip';
import { Select } from '../../patterns/select';
import type { CodeOptionSource } from './lookups';
import type { NonconformanceFormValue } from './nonconformance-form';
import type { RequestFormValue } from './request-form';

const t = messages.dispositionRequest;

export interface RequestFieldsProps {
  /** 부적합이 아직 없는 대상인가 — 그러면 심각도 · 담당 부서 · 내용도 함께 적는다(등록과 의뢰를 이어서 한다). */
  isNew: boolean;
  nonconformance: NonconformanceFormValue;
  request: RequestFormValue;
  /** 칸 아래에 적는 오류 — 의뢰 수량은 화면이 잡은 것, 나머지는 서버가 준 것만 */
  errors: { severityCode?: string; description?: string; requestedQty?: string };
  severity: CodeOptionSource;
  departments: CodeOptionSource;
  /** 의뢰 상한(대상 수량) 표시와 단위 이름 */
  maxQtyText: string;
  uomLabel: string;
  isLocked: boolean;
  onChangeNonconformance: (value: NonconformanceFormValue) => void;
  onChangeRequest: (value: RequestFormValue) => void;
}

/**
 * 「의뢰 내용」 — 상태에 맞는 입력만 낸다(사용자 결정 2026-12-09 안 A).
 *
 * | 상태 | 칸 |
 * | --- | --- |
 * | 부적합 없음 | 심각도 * · 담당 부서 · 의뢰 수량 * 한 줄 → 내용 * → 비고 |
 * | 의뢰 전 | 의뢰 수량 * · 비고 한 줄 |
 *
 * 칸 아래 안내문은 없다 — 칸의 규칙은 이름 옆 ⓘ, 지금 무엇이 남았는지는 바닥 점검 줄이 말한다. 원천 입력 칸은 그리지
 * 않는다(§5-1-1 ⓓ) — 서버가 입고 경로로 정한다.
 */
export const RequestFields = ({
  isNew,
  nonconformance,
  request,
  errors,
  severity,
  departments,
  maxQtyText,
  uomLabel,
  isLocked,
  onChangeNonconformance,
  onChangeRequest,
}: RequestFieldsProps) => {
  const severityId = useId();
  const departmentId = useId();
  const qtyId = useId();
  const descriptionId = useId();
  const remarksId = useId();
  const severityPending = severity.options.length === 0;

  const qty = (
    <div className="field-cell disposition-request-qty">
      <span className="info-label">
        <span className="field-label">
          <label htmlFor={qtyId}>
            {uomLabel === '' ? t.fields.requestedQty : `${t.fields.requestedQty} (${uomLabel})`}
          </label>
          <span className="required-mark" aria-hidden="true">
            {' *'}
          </span>
        </span>
        <InfoTip text={t.form.qtyHelp(maxQtyText, uomLabel)} />
      </span>
      <TextField
        id={qtyId}
        value={request.qty}
        required
        fullWidth
        inputMode="decimal"
        disabled={isLocked}
        error={errors.requestedQty}
        onChange={(event) => onChangeRequest({ ...request, qty: event.target.value })}
      />
    </div>
  );

  const remarks = (
    <div className="field-cell disposition-request-remarks">
      <label className="field-label" htmlFor={remarksId}>
        {t.fields.remarks}
      </label>
      <TextField
        id={remarksId}
        value={request.remarks}
        fullWidth
        placeholder={t.form.remarksPlaceholder}
        disabled={isLocked}
        onChange={(event) => onChangeRequest({ ...request, remarks: event.target.value })}
      />
    </div>
  );

  if (!isNew) {
    return (
      <div className="filter-bar disposition-request-fields" role="group" aria-label={t.panes.form}>
        {qty}
        {remarks}
      </div>
    );
  }

  return (
    <div className="disposition-request-form" role="group" aria-label={t.panes.form}>
      <div className="filter-bar disposition-request-fields">
        <div className="field-cell">
          <span className="field-label">
            <label htmlFor={severityId}>{t.fields.severity}</label>
            <span className="required-mark" aria-hidden="true">
              {' *'}
            </span>
          </span>
          {/* G-2 — 값 목록이 비면 선택지를 지어내지 않고 잠근다. 까닭은 바닥 점검 줄이 말한다. */}
          <Select
            id={severityId}
            options={severity.options}
            value={nonconformance.severityCode === '' ? null : nonconformance.severityCode}
            placeholder={severityPending ? t.codePlaceholder : t.form.severityPlaceholder}
            disabled={isLocked || severityPending}
            invalid={errors.severityCode !== undefined}
            aria-required
            onChange={(next) =>
              onChangeNonconformance({ ...nonconformance, severityCode: next ?? '' })
            }
          />
          {errors.severityCode !== undefined && (
            <span className="field-error" role="alert">
              {errors.severityCode}
            </span>
          )}
        </div>
        <div className="field-cell">
          <label className="field-label" htmlFor={departmentId}>
            {t.fields.department}
          </label>
          <Select
            id={departmentId}
            options={[{ value: '', label: t.form.departmentNone }, ...departments.options]}
            value={nonconformance.departmentId}
            disabled={isLocked}
            onChange={(next) =>
              onChangeNonconformance({ ...nonconformance, departmentId: next ?? '' })
            }
          />
        </div>
        {qty}
      </div>

      {/*
       * 내용 — 판정자의 유일한 입력이다. 형식은 흐린 예시와 이름 옆 ⓘ 로 유도한다(§5-3 · A-12).
       * DS `TextArea` 라벨은 글자만 받아 라벨을 비우고 같은 `id` 로 잇는다. 라벨과 칸은 한 덩어리로 묶는다.
       */}
      <div>
        <InfoLabel
          htmlFor={descriptionId}
          label={t.fields.description}
          info={t.form.descriptionHelp}
          required
        />
        <TextArea
          id={descriptionId}
          value={nonconformance.description}
          required
          fullWidth
          rows={3}
          placeholder={t.form.descriptionPlaceholder}
          disabled={isLocked}
          error={errors.description}
          onChange={(event) =>
            onChangeNonconformance({ ...nonconformance, description: event.target.value })
          }
        />
      </div>

      {remarks}
    </div>
  );
};
