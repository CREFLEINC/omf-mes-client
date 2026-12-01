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
  /** `create`면 아직 없는 기준을 만드는 폼이다 — 승인·사용 여부가 없고 주 액션이 등록이다. */
  mode: PlanPaneMode;
  /** 저장된 기준. 등록 폼에서는 null이며, 승인 여부·사용 여부를 값 표기로 낼 근거가 된다. */
  plan: InspectionPlan | null;
  values: PlanFormValues;
  onChange: (patch: Partial<PlanFormValues>) => void;
  /** 라우팅을 자동으로 채울 때 부른다. 없으면 `onChange` 로 넣는다. */
  onRoutingRefresh?: (routingId: string) => void;
  /** 필드별 인라인 오류 — 로컬 검증 결과와 서버 필드 오류를 상위가 병합해 넘긴다. */
  fieldErrors: Record<string, string>;
  /** 저장 실패 배너 슬롯 */
  banner: ReactNode;
  /** 선택 목록이 잘렸거나 실패했다는 안내 슬롯 */
  optionsNotice: ReactNode;
  itemOptions: SelectOption[];
  /** 그 품목의 라우팅 Rev 들 — 채운 Rev 를 코드 · 버전 · 상태로 보인다. */
  routingRevisions: RoutingRevision[];
  /** 라우팅 칸에 채울 값 — 그 품목의 작성 중 최신 Rev, 없으면 확정 최신 Rev(사용자 지시 2026-11-04). 받는 중이면 undefined, 없으면 null. */
  autoRoutingId?: string | null | undefined;
  /**
   * 라우팅을 고를 수 없는 사유. null이면 고를 수 있다.
   * 계약의 라우팅 조회가 품목을 필수로 두어 「전 품목 공통 기준」에는 이을 라우팅이 없다.
   */
  routingDisabledReason: string | null;
  /** null이면 기준코드를 편집할 수 있다. */
  codeLockReason: string | null;
  /**
   * 확정한 버전이 있는 기준 — 기준코드 · 품목을 바꿀 수 없다(사용자 지시 2026-11-30). 두 칸을 입력칸이 아니라 글자로 낸다.
   */
  identityLocked?: boolean;
  isDirty: boolean;
  /** 검사 유형 선택지 — OA 공장 계정은 PQC 가 검사표 기준이라 복사 · 수정 창에서 뺀다(#255). 지금 값은 늘 남긴다. */
  typeOptions?: SelectOption[];
  /** false 면 저장을 막는다 — 기준 추가 창은 필수 칸을 다 채워야 저장이 선다(#255 사용자 지시). */
  canSave?: boolean;
  isSaving: boolean;
  onSave: () => void;
  onCancel: () => void;
  /** 승인·사용 중지 액션 슬롯. 이 구획 밖의 사실이 조건에 들어가 화면이 판정한다 */
  transitionActions?: ReactNode;
  /** 버전 고르기 줄 — 기준 상세에 합쳐 둔다(omf-all-around#196). 등록 폼에는 없다 */
  versionSlot?: ReactNode;
  /** 「기본 정보 수정」 창 안이다 — 창 제목이 머리를 맡아 제목 · 칩을 두지 않는다(#196). */
  embedded?: boolean;
  /**
   * OA 계정이 등록 창에서 PQC 를 고르면 넘기는 검사표 기준 칸(사업부 · 출력 양식 · omf-all-around#260).
   * 있으면 품목이 필수가 되고 기본 생략 · 라우팅은 두지 않는다 — 검사표 기준에는 없는 값이다.
   */
  sheetFields?: ReactNode;
  /** 고른 품목 전체 — 검사표 기준 칸이 품목 이름을 들고 간다(#260). */
  onItemChange?: (item: { itemId: number; itemCode: string; itemName: string }) => void;
  /** 「기본 정보 수정」 창의 IQC 기준에만 — 라우팅 다음 「검사 수준」 칸(omf-all-around#357). */
  levelField?: ReactNode;
}

/**
 * 우 상단 — 기준 헤더.
 *
 * **승인 여부와 사용 여부는 값 표기로만 낸다.** 둘 다 전용 액션(`:approve`·`:deactivate`)으로만
 * 바뀌므로 입력칸을 두면 저장 본문에 실릴 여지가 생긴다.
 *
 * **승인자 이름을 만들지 않는다** — 계약이 주는 것은 사용자 번호이고 이름을 만들려면
 * 이 화면의 관심사가 아닌 사용자 조회가 필요하다. 승인 여부와 승인 시각만 낸다.
 */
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
  /* 라우팅이 없는 품목이면 칸을 두지 않는다(사용자 지시 2026-11-05) — 오류가 있으면 오류는 보인다. */
  const isRoutingShown =
    !isSheet &&
    routingDisabledReason === null &&
    (routingRevision !== undefined || fieldErrors.routingId !== undefined);

  /*
   * 비어 있는 필수 칸은 처음부터 테두리만 빨갛게 한다(사용자 지시 2026-11-04) — 「필수 입력 항목입니다」 글은 화면에
   * 띄우지 않고 화면 읽기로만 남긴다. 검사 항목 추가 창(item-form-dialog)과 같은 규칙이고, 다른 오류(중복 등)는 글로 낸다.
   */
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
  /*
   * 라우팅은 고르지 않고 자동으로 채운다(사용자 지시 2026-11-04) — 작성 중 최신 Rev, 없으면 확정 최신 Rev.
   * 이미 저장된 기준도 창을 열면 지금 Rev 로 다시 채운다. 품목을 비우면 라우팅도 비운다.
   */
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

  /* 바꿀 수 없는 칸에는 필수 표시를 두지 않는다 — 고칠 수 없는 칸에 「꼭 채우라」는 뜻이 없다(사용자 지시 · #196). */
  const isCodeLocked = codeLockReason !== null || identityLocked;
  /*
   * 고칠 수 없는 칸은 입력칸 모양 없이 글자로만 낸다 — 입력칸과 읽기 칸을 한눈에 가른다(사용자 지시 2026-11-30).
   * 수정 창에서만 — 등록 창에는 잠긴 칸이 없다.
   */
  const codeAsText = mode === 'edit' && isCodeLocked;
  const itemAsText = mode === 'edit' && identityLocked;

  return (
    <section
      className={`${embedded ? '' : 'pane '}inspection-standard-plan-pane`}
      aria-label={t.panes.planForm}
    >
      {/*
       * 머리 — 제목과 승인 · 사용 상태 칩(omf-all-around#196). 둘 다 전용 액션으로만 바뀌어 값 표기로만 낸다.
       * 등록 전에는 서버가 채우는 값이 없어 칩을 지어내지 않는다.
       */}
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

      {/* 기본 정보 수정 창은 왼쪽 칸(검사 유형 · 검사 수준)을 좁히고 오른쪽(품목 · 변경 사유)을 넓힌다 — 검사 유형 공통(사용자 지시 · #357). */}
      <div className={`form-grid${mode === 'edit' ? ' inspection-standard-plan-form-edit' : ''}`}>
        {/*
         * 필수 표시는 디자인 시스템 내장 라벨에 끼울 자리가 없어 라벨을 직접 붙인다(배치 규범 3).
         * 검증이 필수로 막는 칸에 표시가 없으면 저장을 눌러야 필수임을 알게 된다.
         */}
        {/* 첫 줄 — 기본 생략 | 기준코드 · 기준명(사용자 시안 2026-11-04). */}
        <div className="inspection-standard-plan-head-row">
          {/* 기본 생략(omf-all-around#212) — IQC·PQC·OQC 공통이라 검사 유형을 고르기 전부터 보인다(#255). 검사표 기준에는 없다(#260). */}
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
              {/* 잠금 사유는 문장 대신 칸 이름 오른쪽 「변경 불가」 라벨 — 문장은 라벨 위 마우스 · 화면 읽기(사용자 지시 2026-11-24). */}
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
                /* 잠긴 칸은 자물쇠 표시 + 라벨 오른쪽 짧은 안내(사용자 시안 · #208 · 2026-11-04 라벨 옆으로). */
                trailingIcon={isCodeLocked ? <Icon name="lock" size={18} aria-hidden /> : undefined}
                aria-describedby={isCodeLocked ? codeLockNoteId : undefined}
                /* 등록 · 복사는 비우면 서버가 자동 등록한다(omf-all-around#262). */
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

        {/* 둘째 줄 — 검사 유형(사용자 시안 2026-11-04). 공정 칸은 없다 — PQC 기준은 제품에 붙고, 검사할 공정은 라우팅 「검사 관리」가 정한다(사용자 결정 2026-11-04). */}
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

        {/* 셋째 줄 — 품목 · 라우팅(사용자 지시 2026-11-04). */}
        {/*
         * 품목은 필수다 — 「전 품목 공통」 기준은 없앴다(omf-all-around#366). 검사표 기준도 품목마다 선다(#260).
         * 품목은 **칸에서 바로 검색해서 고른다**(사용자 지시 2026-11-04 — 품목 선택 창을 띄우지 않는다).
         * 검색어는 서버로 가 뒤쪽 품목도 찾는다. 조회 줄의 품목 조건과 같은 부품이다.
         */}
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

        {/*
         * 라우팅은 품목에 딸려 있다 — 품목을 고르기 전에는 칸 전체를 두지 않는다(안내 문구도 두지 않는다 · 사용자 지시 2026-11-05).
         * 고르는 칸이 아니라 자동으로 채운 Rev 를 글자로만 보인다(사용자 지시 2026-11-04).
         */}
        {isRoutingShown && (
          <div className="field-cell inspection-standard-plan-routing-cell">
            <span className="field-label" id={routingId}>
              {t.fields.routing}
            </span>
            {/* 입력칸 모양도 두지 않는다 — 값 글자만(사용자 지시 2026-11-04). */}
            <p className="inspection-standard-plan-routing" aria-labelledby={routingId}>
              <RoutingSummary revision={routingRevision} />
            </p>
            {fieldErrors.routingId !== undefined && (
              <span className="field-error">{fieldErrors.routingId}</span>
            )}
          </div>
        )}

        {/* 검사 수준(IQC · 품목 있음) — 품목에 딸린 값이라 품목 · 라우팅 다음(omf-all-around#357). */}
        {levelField}

        {isSheet && <div className="inspection-standard-sheet-fields">{sheetFields}</div>}
      </div>

      {versionSlot}

      {/* 아래 단추 줄 — 구분선 아래, 왼쪽 승인 · 사용 중지, 오른쪽 취소 · 저장(#196). */}
      <div className="form-actions inspection-standard-plan-footer">
        <div className="inspection-standard-plan-footer-start">{transitionActions}</div>

        {/* 창 안에서는 「취소」가 창을 닫는 길이라 늘 누를 수 있다(고친 값은 버린다 · #196). */}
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

/** 라우팅 코드 · 버전 글자와 상태 칩(사용자 지시 2026-11-04 — 상태는 라벨 형식). 기준 상세 머리도 쓴다. */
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

/** 고칠 수 없는 값 — 입력칸 모양 없이 이름 아래 글자로만(사용자 지시 2026-11-30). 까닭은 숨긴 설명으로 붙인다. */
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
