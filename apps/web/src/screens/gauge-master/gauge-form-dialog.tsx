import { Button, Dialog, Switch, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';

import { InfoTip } from '../../patterns/info-tip';
import { CodeLockTextField } from '../../patterns/master';
import { type CodeOption, codeLabel } from './code-options';
import { FieldLabel } from './field-label';
import { SelectField } from './select-field';
import type { GaugeFormValues } from './types';

const t = messages.gaugeMaster;

/** 값이 없는 읽기 전용 칸. 빈칸으로 두지 않고 「기록 없음」을 밝힌다(공유계약 G-9). */
const readOnlyText = (value: string | null): string =>
  value === null || value.trim() === '' ? t.fields.notRecorded : value;

interface ReadOnlyFieldProps {
  label: string;
  value: string | null;
  /** 이 칸의 규칙 — 칸 아래 문장 대신 이름 옆 ⓘ 로 낸다(사용자 지시 · #360). */
  info?: string;
}

/**
 * 값을 보여 주기만 하는 칸.
 *
 * **폼 컨트롤을 잠그지 않고 값 표기로 낸다** — 잠긴 입력칸은 「언젠가 여기서 고칠 수 있다」를
 * 뜻하는데, 이 값들은 이 화면이 영영 정하지 않는다. 사유는 이름 옆 ⓘ 로 낸다(사용자 지시 · #360).
 */
const ReadOnlyField = ({ label, value, info }: ReadOnlyFieldProps) => {
  const labelId = useId();
  const labelNode = (
    <span className="field-label" id={labelId}>
      {label}
    </span>
  );

  return (
    <div className="field-cell">
      {info === undefined ? (
        labelNode
      ) : (
        <span className="info-label">
          {labelNode}
          <InfoTip text={info} />
        </span>
      )}
      <p aria-labelledby={labelId}>{readOnlyText(value)}</p>
    </div>
  );
};

export interface GaugeFormDialogProps {
  /** 고를 수 있는 계측기 유형. 서버의 코드값 목록에서 온다 */
  typeOptions: CodeOption[];
  /** 유형 목록의 한계(잘림·실패) 안내 */
  typeOptionsNote?: string;
  mode: 'create' | 'edit';
  values: GaugeFormValues;
  onChange: (patch: Partial<GaugeFormValues>) => void;
  fieldErrors: Record<string, string>;
  banner: ReactNode;
  /** null이면 계측기번호 편집 가능 */
  codeLockReason: string | null;
  plantOptions: CodeOption[];
  /** 사용자 데이터 범위로 공장이 하나로 정해졌는가 — 그러면 등록에서도 칸을 두지 않는다(#369) */
  plantFixed: boolean;
  cycleOptions: CodeOption[];
  uomOptions: CodeOption[];
  /** 선택 목록의 한계(잘림·실패) 안내. 없으면 붙이지 않는다 */
  optionsNote?: string;
  /** 읽기 전용 값들 — 이 화면이 정하지 않는다 */
  statusCode: string | null;
  statusOptions: CodeOption[];
  lastCalibrationDate: string | null;
  calibrationDueDate: string | null;
  isSaving: boolean;
  /** 필수 칸이 모두 찼는가 — 아니면 「저장」을 잠근다(#369) */
  canSave: boolean;
  onClose: () => void;
  onSave: () => void;
}

/**
 * 계측기 등록·수정 창.
 *
 * ⭐ **이 화면이 검교정 주기와 정밀도를 정한다**(공유계약 B-13). 형제 화면(W-05-12)은 같은
 * 두 값을 **읽기 전용 표기로만** 낸다 — 정하는 자리가 둘이면 어느 쪽이 맞는지 알 수 없다.
 *
 * ⭐ **스크림 클릭으로 닫히지 않게 한다** — 사용자가 친 값을 지킨다. Escape 와 X 는 남긴다:
 * 둘은 나가겠다고 «말한 것»이라 파기가 곧 그 뜻이다.
 */
export const GaugeFormDialog = ({
  mode,
  values,
  onChange,
  typeOptions,
  typeOptionsNote,
  fieldErrors,
  banner,
  codeLockReason,
  plantOptions,
  plantFixed,
  cycleOptions,
  uomOptions,
  optionsNote,
  statusCode,
  statusOptions,
  lastCalibrationDate,
  calibrationDueDate,
  isSaving,
  canSave,
  onClose,
  onSave,
}: GaugeFormDialogProps) => {
  const calibrationId = useId();

  return (
    <Dialog
      className={mode === 'create' ? 'dialog-icon-add' : 'dialog-icon-edit'}
      open
      onClose={onClose}
      closeOnBackdropClick={false}
      title={mode === 'create' ? t.form.createTitle : t.form.editTitle}
      footer={
        <>
          <Button variant="outlined" disabled={isSaving} onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <Button disabled={isSaving || !canSave} onClick={onSave}>
            {messages.common.save}
          </Button>
        </>
      }
    >
      <div className="form-grid dialog-scroll">
        {banner}

        <CodeLockTextField
          lockReason={codeLockReason}
          label={t.fields.gaugeCode}
          placeholder={t.form.codePlaceholder}
          required
          value={values.equipmentCode}
          onChange={(event) => onChange({ equipmentCode: event.target.value })}
          error={fieldErrors.equipmentCode}
        />

        <TextField
          label={t.fields.gaugeName}
          placeholder={t.form.namePlaceholder}
          required
          value={values.equipmentName}
          onChange={(event) => onChange({ equipmentName: event.target.value })}
          error={fieldErrors.equipmentName}
        />

        <SelectField
          label={t.fields.gaugeType}
          required
          options={typeOptions}
          value={values.equipmentTypeCode}
          onChange={(value) => onChange({ equipmentTypeCode: value })}
          error={fieldErrors.equipmentTypeCode}
          placeholder={t.form.typePlaceholder}
          note={typeOptionsNote}
        />

        {/*
         * ⭐ **공장은 등록에서만 고른다** — 수정 본문이 받지 않는다. 공장은 사용자 데이터 범위로 정해져
         * 보일 필요가 없다(#369 사용자 지시) — 범위 공장이 여럿이거나 범위를 모를 때만 등록에서 고른다.
         */}
        {mode === 'create' && !plantFixed && (
          <SelectField
            label={t.fields.plant}
            required
            options={plantOptions}
            value={values.plantId}
            onChange={(value) => onChange({ plantId: value })}
            error={fieldErrors.plantId}
            note={optionsNote}
            placeholder={t.form.plantPlaceholder}
          />
        )}
        {/* 공장 칸이 없으면 유형 오른쪽을 비워 둔다 — 정밀도 짝이 한 줄에 서게(#369 사용자 시안). */}
        {!(mode === 'create' && !plantFixed) && <span className="gauge-form-spacer" aria-hidden />}

        {/* 정밀도도 짝이다 — 「0.01」만으로는 mm 인지 μm 인지 알 수 없다. 다만 필수는 아니다. */}
        {/* 한쪽을 채우면 다른 쪽이 필수가 된다 — 그때만 * 를 단다. */}
        <TextField
          label={t.fields.precisionValue}
          placeholder={t.form.precisionValuePlaceholder}
          required={values.precisionUomId !== ''}
          inputMode="decimal"
          value={values.precisionValue}
          onChange={(event) => onChange({ precisionValue: event.target.value })}
          error={fieldErrors.precisionValue}
        />

        <SelectField
          label={t.fields.precisionUom}
          required={values.precisionValue.trim() !== ''}
          options={uomOptions}
          value={values.precisionUomId}
          onChange={(value) => onChange({ precisionUomId: value })}
          error={fieldErrors.precisionUomId}
          note={optionsNote}
          placeholder={t.form.uomPlaceholder}
        />

        {/*
         * 검교정 대상 상자(#369 사용자 시안) — 머리에 이름과 켜기 단추, 아래에 주기 간격 · 주기 단위.
         * ⭐ **켜고 끄는 것을 언제나 열어 둔다.** 켜는 즉시 주기 두 칸이 열리므로 잠글 이유가 없다.
         * 주기 두 칸은 **짝**이다. 대상이 아니면 잠근다 — 감추지 않는다(G-2). 값은 지우지 않고 남겨 두고,
         * **비우는 자리는 보낼 때 하나다**(`toGaugeUpdate`).
         */}
        <section className="gauge-form-calibration" aria-labelledby={`${calibrationId}-title`}>
          <div className="gauge-form-calibration-head">
            <label id={`${calibrationId}-title`} htmlFor={calibrationId}>
              {t.fields.calibrationRequired}
            </label>
            <Switch
              id={calibrationId}
              checked={values.calibrationRequired}
              onChange={(event) => onChange({ calibrationRequired: event.target.checked })}
            />
          </div>
          <div className="gauge-form-calibration-fields">
            <TextField
              label={t.fields.calibrationCycleInterval}
              placeholder={t.form.cycleIntervalPlaceholder}
              required={values.calibrationRequired}
              inputMode="numeric"
              value={values.calibrationCycleInterval}
              onChange={(event) => onChange({ calibrationCycleInterval: event.target.value })}
              disabled={!values.calibrationRequired}
              error={fieldErrors.calibrationCycleInterval}
            />
            <SelectField
              label={t.fields.calibrationCycleType}
              required={values.calibrationRequired}
              options={cycleOptions}
              value={values.calibrationCycleTypeCode}
              onChange={(value) => onChange({ calibrationCycleTypeCode: value })}
              disabled={!values.calibrationRequired}
              error={fieldErrors.calibrationCycleTypeCode}
              placeholder={t.form.cyclePlaceholder}
            />
          </div>
        </section>

        {mode === 'edit' && (
          <ReadOnlyField
            label={t.fields.status}
            value={statusCode === null ? null : codeLabel(statusCode, statusOptions)}
            info={t.actionReasons.statusOwnedElsewhere}
          />
        )}

        {/*
         * ⭐ **검교정 «일자»는 이 화면이 정하지 않는다** — 검교정 이력 등록이 정한다(스펙 §6).
         * 주기는 여기서 정하고 일자는 저기서 정하는 것이 헷갈리기 쉬워 사유를 붙여 둔다.
         */}
        {mode === 'edit' && (
          <ReadOnlyField
            label={t.fields.lastCalibrationDate}
            value={lastCalibrationDate}
            info={t.actionReasons.calibrationDateOwnedElsewhere}
          />
        )}

        {mode === 'edit' && (
          <ReadOnlyField label={t.fields.calibrationDueDate} value={calibrationDueDate} />
        )}
      </div>
    </Dialog>
  );
};
