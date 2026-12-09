import { AlertBanner, Button, Dialog, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';
import { useId } from 'react';

import { DISPOSED_STATUS_CODE, type CodeOption, codeNote, statusLabel } from './code-options';
import { InfoTip } from '../../patterns/info-tip';
import { CodeLockTextField } from '../../patterns/master';
import { FieldLabel } from './field-label';
import { groupAssignmentNote, hierarchyText, type EquipmentHierarchy } from './hierarchy-text';
import { SelectField } from './select-field';
import { NAME_VI_MAX } from './mappers';
import type { EquipmentFormValues } from './types';

export interface EquipmentFormDialogProps {
  mode: 'create' | 'edit';
  values: EquipmentFormValues;
  onChange: (patch: Partial<EquipmentFormValues>) => void;
  fieldErrors: Record<string, string>;
  banner: ReactNode;
  /** null이면 설비코드 편집 가능 */
  codeLockReason: string | null;
  groupOptions: CodeOption[];
  /** 고를 수 있는 설비 유형. 서버의 코드값 그룹에서 온다 */
  typeOptions: CodeOption[];
  processOptions: CodeOption[];
  /**
   * 설비 위치. 상세 응답이 준 재료를 그대로 그린다 — 등록 중에는 아직 없다.
   */
  hierarchy: EquipmentHierarchy | null;
  /** 읽기 전용 값들. 이 화면이 정하지 않는다 */
  statusCode: string | null;
  /** 사용 중인 설비인가. 이미 중지된 것에는 중지할 대상이 없다 */
  isActive: boolean;
  /** 자산 상태 선택지. **비어 있으면 폐기를 열 수 없다** — 이미 폐기됐는지 판정할 수 없다 */
  statusOptions: CodeOption[];
  isSaving: boolean;
  onClose: () => void;
  onSave: () => void;
  onDeactivate: () => void;
  onDispose: () => void;
}

const t = messages.equipmentMaster;

/** 값이 없는 읽기 전용 칸. 빈칸으로 두지 않고 「지정 없음」을 밝힌다(G-9). */
const readOnlyText = (value: string | null): string =>
  value === null || value.trim() === '' ? t.fields.notRecorded : value;

interface ReadOnlyFieldProps {
  label: string;
  value: string | null;
  /** 어디서 정해지는 값인지 — 라벨 옆 ⓘ 로 둔다(관리웹 정리 시안 A). */
  info?: string;
}

/**
 * 값을 보여 주기만 하는 칸.
 *
 * **폼 컨트롤을 잠그지 않고 값 표기로 낸다** — 잠긴 입력칸은 「언젠가 여기서 고칠 수 있다」를
 * 뜻하는데, 이 값들은 이 화면이 영영 정하지 않는다. 어디서 정하는지는 라벨 옆 ⓘ 로 낸다.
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

/**
 * 설비 등록·수정 창.
 *
 * **창 안에 선택칸이 있다** — 설비유형·소속그룹·소속공정 셋이 필요하고, 창 없이 이 폼을 둘
 * 자리가 우측 페인에 없다(그 자리는 그룹 폼이 쓴다).
 *
 * ⭐ **스크림 클릭으로 닫히지 않게 한다.** 확인 창과 이유가 다르다 — 저쪽은 되돌릴 수 없는
 * 조작을 지키고, 이쪽은 **사용자가 친 값**을 지킨다. 폼을 채우는 동안 창 밖을 한 번 누르면
 * 입력이 통째로 사라지는 것은 「말없는 유실」이고, 그것을 막는 것이 이 화면의 다른 자리
 * (다른 그룹으로 옮겨 갈 때의 파기 확인)와 같은 규율이다.
 *
 * ⚠ **Escape 와 X 손잡이는 남긴다.** 둘은 사용자가 **나가겠다고 말한 것**이라 파기가 곧
 * 그 뜻이며, 그것까지 막으면 나갈 길이 「취소」 하나로 좁아진다.
 */
export const EquipmentFormDialog = ({
  mode,
  values,
  onChange,
  fieldErrors,
  banner,
  codeLockReason,
  groupOptions,
  typeOptions,
  processOptions,
  hierarchy,
  statusCode,
  isActive,
  statusOptions,
  isSaving,
  onClose,
  onSave,
  onDeactivate,
  onDispose,
}: EquipmentFormDialogProps) => {
  const hierarchyLabelId = useId();
  const lockedNoteId = useId();
  const isDisposed = statusCode === DISPOSED_STATUS_CODE;

  return (
    <Dialog
      className={mode === 'create' ? 'dialog-icon-add' : 'dialog-icon-edit'}
      open
      onClose={onClose}
      closeOnBackdropClick={false}
      title={mode === 'create' ? t.equipmentForm.createTitle : t.equipmentForm.editTitle}
      footer={
        <>
          <Button variant="outlined" disabled={isSaving} onClick={onClose}>
            {messages.common.cancel}
          </Button>
          {/* 폐기한 설비는 서버가 수정을 거절한다(STATE_LOCKED) — 저장을 잠그고 이유는 마우스를 올리면 보인다(#360 점검). */}
          <span title={isDisposed ? t.dispose.lockedReason : undefined}>
            <Button
              loading={isSaving}
              disabled={isSaving || isDisposed}
              aria-describedby={isDisposed ? lockedNoteId : undefined}
              onClick={onSave}
            >
              {messages.common.save}
            </Button>
            {isDisposed && (
              <span id={lockedNoteId} className="visually-hidden">
                {t.dispose.lockedReason}
              </span>
            )}
          </span>
        </>
      }
    >
      {banner}

      {/*
       * ⭐ 계층 텍스트는 상세 응답의 재료를 그대로 그린다 — 화면이 그룹을 거슬러 올라가며
       * 이름을 조회하지 않는다. 소속 그룹이 없으면 빈칸이 아니라 「소속 그룹 없음」이다(G-9).
       */}
      {hierarchy !== null && (
        <div className="field-cell">
          <span className="field-label" id={hierarchyLabelId}>
            {t.fields.hierarchy}
          </span>
          <p aria-labelledby={hierarchyLabelId}>{hierarchyText(hierarchy)}</p>
          {groupAssignmentNote(hierarchy) !== null && (
            <AlertBanner variant="warning">{groupAssignmentNote(hierarchy)}</AlertBanner>
          )}
        </div>
      )}

      <div className="form-grid">
        <CodeLockTextField
          lockReason={codeLockReason}
          label={t.fields.equipmentCode}
          /* 등록에서는 비워 두면 서버가 매긴다(서버 #1178) — 필수 표시를 두지 않는다. */
          placeholder={
            mode === 'create'
              ? messages.common.codeAutoPlaceholder
              : t.equipmentForm.codePlaceholder
          }
          required={mode === 'edit'}
          value={values.equipmentCode}
          onChange={(event) => onChange({ equipmentCode: event.target.value })}
          error={fieldErrors.equipmentCode}
        />

        <TextField
          label={t.fields.equipmentName}
          placeholder={t.equipmentForm.namePlaceholder}
          required
          value={values.equipmentName}
          onChange={(event) => onChange({ equipmentName: event.target.value })}
          error={fieldErrors.equipmentName}
        />

        {/* 베트남어 화면(POP)이 설비명 대신 보이는 이름 — 비워 두면 설비명이 보인다. */}
        <TextField
          label={t.fields.nameVi}
          placeholder={t.equipmentForm.nameViPlaceholder}
          lang="vi"
          maxLength={NAME_VI_MAX}
          value={values.nameVi}
          onChange={(event) => onChange({ nameVi: event.target.value })}
          error={fieldErrors.nameVi}
        />

        <SelectField
          label={t.fields.equipmentType}
          placeholder={t.equipmentForm.typePlaceholder}
          required
          options={typeOptions}
          value={values.equipmentTypeCode}
          onChange={(value) => onChange({ equipmentTypeCode: value })}
          note={codeNote(typeOptions)}
          error={fieldErrors.equipmentTypeCode}
        />

        <SelectField
          label={t.equipmentForm.lineLabel}
          options={groupOptions}
          value={values.productionLineId}
          onChange={(value) => onChange({ productionLineId: value })}
          error={fieldErrors.productionLineId}
        />

        <SelectField
          label={t.fields.process}
          options={processOptions}
          value={values.processId}
          onChange={(value) => onChange({ processId: value })}
          error={fieldErrors.processId}
        />

        {/*
         * 검교정 칸(대상 여부 · 주기 · 최근 검교정일 · 다음 예정일)은 감췄다 — 주기를 정하는
         * 계측기 메뉴가 감춰져 있어 켤 수도 볼 것도 없다(사용자 결정 2026-11-30).
         * 값은 저장 때 받은 그대로 되돌려 보낸다(`mappers.ts`).
         */}
        {mode === 'edit' && (
          <>
            <ReadOnlyField
              label={t.fields.status}
              value={statusCode === null ? null : statusLabel(statusCode, statusOptions)}
              info={t.actionReasons.statusNotEditableHere}
            />

            {/*
             * ⭐ **수명주기 액션을 한자리에 모은다.** 사용 중지와 폐기는 같은 축의 두 단계인데
             * 서로 다른 자리에 두면 한쪽을 찾은 사용자가 다른 쪽이 없다고 읽는다.
             * 줄에 두는 것이 빠르지도 않다 — 어느 쪽이든 잠금 토큰을 받아야 눌린다.
             */}
            {isActive && (
              <div className="field-cell">
                <Button variant="outlined" disabled={isSaving} onClick={onDeactivate}>
                  {messages.common.deactivate}
                </Button>
              </div>
            )}

            {/*
             * ⭐ **이미 폐기된 자산에는 폐기할 대상이 없다.** 판정의 근거는 서버가 준
             * `statusCode` 이고, 그 값의 뜻은 설계가 확정해 알려 준 것이다(omf-mes#185).
             *
             * ⚠ **값 목록을 못 받으면 잠근다.** 시드가 아직 들어가지 않아 빌 수 있고
             * (설계 omf-mes#182), 그때 열어 두면 이미 끝난 자산에도 눌리는 컨트롤이 된다.
             * 잠긴 까닭 문장은 걷었다 — 꺼진 단추로만(사용자 지시 · #360). 목록이 들어오면 잠금은 저절로 풀린다.
             */}
            {statusCode !== DISPOSED_STATUS_CODE && (
              <div className="field-cell">
                <Button
                  variant="outlined"
                  disabled={isSaving || statusOptions.length === 0}
                  onClick={onDispose}
                >
                  {t.actions.disposeEquipment}
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
};
