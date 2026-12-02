import { Button, Dialog, Icon, Switch, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';
import { useId } from 'react';

import { InfoLabel } from '../../patterns/info-tip';
import type { CodeOption } from './code-options';
import { newDraftRow, selectableItems, type RowErrors } from './inspection-assignment';
import { SelectField } from './select-field';
import type { AssignmentDraftRow, EquipmentInspectionItem } from './types';

const t = messages.equipmentMaster.inspection;

export interface InspectionAssignDialogProps {
  /** 창 제목. 그룹과 설비가 다른 말을 쓴다 */
  title: string;
  /** 무엇에 부여하는지 — 창 머리의 대상 상자에 남긴다 */
  targetCode: string;
  targetName: string;
  /**
   * 이 부여가 무엇을 뜻하는지. **그룹과 설비가 다르다** — 그룹은 「지우면 풀린다」이고
   * 설비는 「지우면 소속 그룹의 것이 적용된다」다. 한 문장으로 덮으면 한쪽이 거짓이 된다.
   */
  /** 창 위 안내 줄 — 설비 창만(그룹의 것이 적용된다는 규칙). 그룹 창은 두지 않는다(사용자 지시 · #360). */
  lead?: string;
  /** 지금 무엇이 적용되고 있는지 — 서버가 판정한 근거다. 없으면 붙이지 않는다 */
  resolutionNote?: string;
  rows: AssignmentDraftRow[];
  onChangeRows: (rows: AssignmentDraftRow[]) => void;
  /** 고를 수 있는 마스터 항목. 이미 부여한 것은 빠져 있지 않다 — 이 창이 뺀다 */
  master: EquipmentInspectionItem[];
  masterLoadFailed: boolean;
  cycleOptions: CodeOption[];
  /** 줄마다의 오류. 키는 점검 항목 식별자다 */
  rowErrors: Map<number, RowErrors>;
  banner: ReactNode;
  isSaving: boolean;
  onSave: () => void;
  onClose: () => void;
}

/**
 * 점검 항목 부여 창.
 *
 * ⛔ **묶음 통째 교체다**(계약의 `PUT … /inspection-items`). 한 줄만 고치는 경로가 없어,
 * 이 창이 들고 있는 것이 곧 저장 뒤의 전부가 된다 — **지운 줄은 부여가 풀린다.** 그 사실을
 * 창 머리에 적는다: 적지 않으면 사용자는 더한 것만 반영된다고 읽는다.
 */
export const InspectionAssignDialog = ({
  title,
  targetCode,
  targetName,
  lead,
  resolutionNote,
  rows,
  onChangeRows,
  master,
  masterLoadFailed,
  cycleOptions,
  rowErrors,
  banner,
  isSaving,
  onSave,
  onClose,
}: InspectionAssignDialogProps) => {
  const baseDateId = useId();
  const selectable = selectableItems(master, rows);

  const patchRow = (
    equipmentInspectionItemId: number,
    patch: Partial<AssignmentDraftRow>,
  ): void => {
    onChangeRows(
      rows.map((row) =>
        row.equipmentInspectionItemId === equipmentInspectionItemId ? { ...row, ...patch } : row,
      ),
    );
  };

  const addRow = (value: string): void => {
    const picked = selectable.find((item) => String(item.equipmentInspectionItemId) === value);

    if (picked === undefined) return;

    onChangeRows([...rows, newDraftRow(picked)]);
  };

  /*
   * ⭐ **고를 것이 없는 것과 못 받은 것은 다르다.** 앞엣것은 「다 부여했다」이거나 「마스터가
   * 비었다」이고, 뒤엣것은 조회가 실패한 것이다 — 셋을 같은 문구로 덮으면 사용자는 무엇을
   * 해야 할지 알 수 없다(G-9).
   */
  /* 칸 아래 글은 목록을 못 불러왔을 때만 — 「마스터가 비었다 · 모두 부여했다」 안내는 걷었다(사용자 지시 · #360). */
  const addNote = (): string | undefined => (masterLoadFailed ? t.masterLoadFailed : undefined);

  return (
    <Dialog
      className="dialog-icon-edit"
      open
      onClose={onClose}
      title={title}
      size="lg"
      /* [취소] 가 닫기라 제목 줄 X 는 두지 않는다 — Esc 는 그대로 닫는다(팝업 디자인 시안 · #360). */
      showCloseButton={false}
      /* 단추 줄은 창 아래 띠에 오른쪽 정렬(팝업 디자인 시안 · #360). */
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <Button onClick={onSave} disabled={isSaving}>
            {messages.common.save}
          </Button>
        </>
      }
    >
      <div className="users-roles-worker-dialog equipment-inspection-assign">
        {/* 무엇에 부여하는지 — 단말 관리 사용 중지 창과 같은 대상 상자(팝업 디자인 시안 · #360). */}
        <div className="users-roles-worker-block">
          <span className="users-roles-worker-block-caption">{t.targetCaption}</span>
          <strong>{targetName}</strong>
          <span>{targetCode}</span>
        </div>
        {/* ⛔ 묶음 통째 교체라는 사실을 감추지 않는다 — 안내 줄 모양(팝업 디자인 시안 · #360). */}
        {lead !== undefined && (
          <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="warning">
            <Icon name="warning" size={16} aria-hidden />
            {lead}
          </p>
        )}
        {/* ⛔ 어디서 왔는지 말하지 않으면 사용자가 엉뚱한 자리를 고친다(B-17). */}
        {resolutionNote !== undefined && <p className="dialog-lead">{resolutionNote}</p>}
        {banner}

        <div className="form-grid">
          <SelectField
            label={t.addLabel}
            options={selectable.map((item) => ({
              value: String(item.equipmentInspectionItemId),
              label: `${item.itemCode} · ${item.itemName}`,
            }))}
            value=""
            onChange={addRow}
            placeholder={t.addPlaceholder}
            disabled={selectable.length === 0}
            /*
             * ⭐ **잠긴 칸에서는 사유가 안내를 대신한다**(`SelectField` 의 규율). 둘 중 하나만
             * 주면 잠긴 순간 문구가 사라져, 왜 고를 수 없는지 말하지 않는 칸이 된다.
             */
            disabledReason={addNote()}
            note={addNote()}
          />
        </div>

        <ul className="assignment-rows">
          {rows.map((row) => {
            const errors = rowErrors.get(row.equipmentInspectionItemId) ?? {};

            return (
              <li key={row.equipmentInspectionItemId} className="assignment-row">
                <p className="assignment-row-title">
                  {row.itemCode} · {row.itemName}
                </p>

                <div className="form-grid">
                  <SelectField
                    label={t.fields.cycleType}
                    placeholder={t.cycleTypePlaceholder}
                    required
                    options={cycleOptions}
                    value={row.cycleTypeCode}
                    onChange={(value) =>
                      patchRow(row.equipmentInspectionItemId, { cycleTypeCode: value })
                    }
                    error={errors.cycleTypeCode}
                  />
                  <TextField
                    label={t.fields.cycleInterval}
                    placeholder={t.cycleIntervalPlaceholder}
                    required
                    value={row.cycleInterval}
                    onChange={(event) =>
                      patchRow(row.equipmentInspectionItemId, { cycleInterval: event.target.value })
                    }
                    error={errors.cycleInterval}
                  />
                  {/* 비우면 부여일이 기준이라는 뜻은 라벨 옆 ⓘ 로(관리웹 정리 시안 A). */}
                  <div className="field-cell">
                    <InfoLabel
                      htmlFor={`${baseDateId}-${String(row.equipmentInspectionItemId)}`}
                      label={t.fields.cycleBaseDate}
                      info={t.baseDateNote}
                    />
                    <TextField
                      id={`${baseDateId}-${String(row.equipmentInspectionItemId)}`}
                      type="date"
                      value={row.cycleBaseDate}
                      onChange={(event) =>
                        patchRow(row.equipmentInspectionItemId, {
                          cycleBaseDate: event.target.value,
                        })
                      }
                    />
                  </div>
                  <div className="field-cell">
                    <Switch
                      label={t.fields.activation}
                      checked={row.isActive}
                      onChange={(event) =>
                        patchRow(row.equipmentInspectionItemId, {
                          isActive: event.target.checked,
                        })
                      }
                    />
                  </div>
                </div>

                <div className="assignment-row-actions">
                  <Button
                    variant="outlined"
                    size="sm"
                    onClick={() =>
                      onChangeRows(
                        rows.filter(
                          (other) =>
                            other.equipmentInspectionItemId !== row.equipmentInspectionItemId,
                        ),
                      )
                    }
                    aria-label={t.removeLabel(row.itemName)}
                  >
                    {t.removeAction}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </Dialog>
  );
};
