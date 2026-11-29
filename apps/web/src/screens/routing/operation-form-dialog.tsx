import { Button, Checkbox, Chip, Dialog, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { Select } from '../../patterns/select';
import { FieldLabel } from './field-label';
import { SHOWN_OPERATION_FLAG_KEYS } from './operation-order';
import type { OperationDraft, SelectOption } from './types';

const t = messages.routing;

export interface OperationFormDialogProps {
  open: boolean;
  mode: 'create' | 'edit';
  values: OperationDraft;
  onChange: (patch: Partial<OperationDraft>) => void;
  fieldErrors: Record<string, string>;
  /** 「사용 중인 것 + 지금 고른 값」만 온다. 목록을 고르는 규칙은 화면이 갖는다. */
  processOptions: SelectOption[];
  isSubmitting: boolean;
  onClose: () => void;
  onSubmit: () => void;
}

/**
 * 디자인 시스템 `Select`에는 `label` prop이 없다(배치 규범 3).
 * 라벨을 직접 만들되 내장 라벨과 같은 토큰을 써 라벨 층 높이를 맞춘다.
 *
 * 이 화면이 소유한다 — 다른 화면 슬라이스의 같은 이름 부품을 참조하지 않는다.
 */
interface ProcessSelectFieldProps {
  label: string;
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  error?: string;
}

const ProcessSelectField = ({
  label,
  options,
  value,
  onChange,
  error,
}: ProcessSelectFieldProps) => {
  const id = useId();
  const errorId = `${id}-error`;

  return (
    <div className="field-cell">
      <FieldLabel htmlFor={id} label={label} required />
      <Select
        id={id}
        options={options}
        value={value === '' ? null : value}
        onChange={onChange}
        placeholder={t.dialog.processPlaceholder}
        /* 필수인데 비어 있으면 빨간 테두리(사용자 지시 · #231). */
        invalid={error !== undefined || value === ''}
        aria-required
        aria-describedby={error === undefined ? undefined : errorId}
      />
      {error !== undefined && (
        <span id={errorId} className="field-error">
          {error}
        </span>
      )}
    </div>
  );
};

/**
 * 공정 라인 한 행의 전체 편집.
 *
 * **표에는 아이콘·요약만 두고 전체 편집을 이 창에서 한다** — 관리 플래그가 7개라
 * 열로 펼치면 보조기술에서 의미가 잡히지 않고 열이 화면 폭을 먹는다.
 *
 * **이 창의 확인은 서버 저장이 아니다.** 순서 컬럼에 유일 제약이 있어 행 단위 저장이 성립하지 않으므로,
 * 확인은 표(로컬 초안)에만 반영하고 서버 반영은 「저장」 한 번뿐이다(공유계약 A-5).
 * 그 안내 문장은 창에서 뺐다(사용자 시안 · #231) — 설정 탭 아래 「저장」이 켜지는 것으로 드러난다.
 */
export const OperationFormDialog = ({
  open,
  mode,
  values,
  onChange,
  fieldErrors,
  processOptions,
  isSubmitting,
  onClose,
  onSubmit,
}: OperationFormDialogProps) => {
  const operationNameId = useId();
  const flagTitleId = useId();
  const selectedFlagCount = SHOWN_OPERATION_FLAG_KEYS.filter((key) => values[key]).length;

  return (
    <Dialog
      className={mode === 'create' ? 'dialog-icon-add' : 'dialog-icon-edit'}
      open={open}
      onClose={onClose}
      size="lg"
      title={mode === 'create' ? t.dialog.operationCreateTitle : t.dialog.operationEditTitle}
      /* 취소 단추가 이미 닫기라 우상단 X 는 두지 않는다(사용자 지시 · #231). */
      showCloseButton={false}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <Button loading={isSubmitting} disabled={isSubmitting} onClick={onSubmit}>
            {messages.common.confirm}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <ProcessSelectField
          label={t.fields.process}
          options={processOptions}
          value={values.processId}
          onChange={(processId) => onChange({ processId })}
          error={fieldErrors.processId}
        />

        {/*
         * 공정명도 필수다 — 표시를 빼면 같은 창 안에서 공정(필수 표시 있음)과 규칙이 어긋난다.
         * 디자인 시스템 내장 라벨에는 표시를 끼울 자리가 없어 라벨을 직접 붙인다(배치 규범 3).
         */}
        <div className="field-cell">
          <FieldLabel htmlFor={operationNameId} label={t.fields.operationName} required />
          <TextField
            id={operationNameId}
            placeholder={t.dialog.operationNamePlaceholder}
            value={values.operationName}
            onChange={(event) => onChange({ operationName: event.target.value })}
            error={fieldErrors.operationName}
            aria-required
            /* 필수인데 비어 있으면 빨간 테두리(사용자 지시 · #231) — 채우면 사라진다. */
            containerClassName={
              values.operationName.trim() === '' ? 'routing-required-empty' : undefined
            }
          />
        </div>

        {/* 단위는 초이며 0은 불가다(계약 CHECK > 0). 라벨이 그 사실을 담는다. */}
        <TextField
          type="number"
          min={1}
          label={t.fields.standardCycleTimeSec}
          placeholder={t.dialog.cycleTimePlaceholder}
          value={values.standardCycleTimeSec}
          onChange={(event) => onChange({ standardCycleTimeSec: event.target.value })}
          error={fieldErrors.standardCycleTimeSec}
        />

        {/* 퍼센트(0~100)로 받는다 — 서버에는 ÷100 해 0~1 비율로 보낸다(operation-order.ts · #231). */}
        <TextField
          type="number"
          min={0}
          max={100}
          step={0.01}
          label={t.fields.standardYieldRate}
          placeholder={t.dialog.yieldRatePlaceholder}
          value={values.standardYieldRate}
          onChange={(event) => onChange({ standardYieldRate: event.target.value })}
          error={fieldErrors.standardYieldRate}
        />
      </div>

      {/* 관리 항목 — 구분선 아래 제목 · 고른 개수, 두 줄 칸에 확인칸(사용자 시안 · #231). */}
      <section className="routing-flag-section" aria-labelledby={flagTitleId}>
        <div className="routing-flag-head">
          <h3 className="pane-title" id={flagTitleId}>
            {t.dialog.flagsTitle}
          </h3>
          {/* 켠 개수는 라벨로 — Rev 비교의 「총 N건」과 같은 칩(사용자 지시 · #231). */}
          <Chip variant="status" size="sm" status="idle">
            {t.dialog.flagsSelected(selectedFlagCount)}
          </Chip>
        </div>
        <div className="routing-flag-grid">
          {SHOWN_OPERATION_FLAG_KEYS.map((key) => (
            <Checkbox
              key={key}
              checked={values[key]}
              onChange={(event) => onChange({ [key]: event.target.checked })}
            >
              {t.operationFlags[key]}
            </Checkbox>
          ))}
        </div>
        <p className="field-note routing-input-scan-help">{t.dialog.inputScanHelp}</p>
      </section>
    </Dialog>
  );
};
