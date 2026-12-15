import { Button, Dialog, Icon, Switch, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';
import { useId } from 'react';

import { DatePicker } from '../../patterns/date-picker';
import { InfoLabel } from '../../patterns/info-tip';
import type { CodeOption } from './code-options';
import { newDraftRow, selectableItems, type RowErrors } from './inspection-assignment';
import { SelectField } from './select-field';
import type { AssignmentDraftRow, EquipmentInspectionItem } from './types';

const t = messages.equipmentMaster.inspection;

export interface InspectionAssignDialogProps {
  title: string;
  targetCode: string;
  targetName: string;
  lead?: string;
  resolutionNote?: string;
  rows: AssignmentDraftRow[];
  onChangeRows: (rows: AssignmentDraftRow[]) => void;
  master: EquipmentInspectionItem[];
  masterLoadFailed: boolean;
  cycleOptions: CodeOption[];
  rowErrors: Map<number, RowErrors>;
  banner: ReactNode;
  isSaving: boolean;
  onSave: () => void;
  onClose: () => void;
}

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

  const addNote = (): string | undefined => (masterLoadFailed ? t.masterLoadFailed : undefined);

  return (
    <Dialog
      className="dialog-icon-edit"
      open
      onClose={onClose}
      title={title}
      size="lg"
      showCloseButton={false}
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
        <div className="users-roles-worker-block">
          <span className="users-roles-worker-block-caption">{t.targetCaption}</span>
          <strong>{targetName}</strong>
          <span>{targetCode}</span>
        </div>
        {lead !== undefined && (
          <p className="iqc-inspection-action-note users-roles-dialog-note" data-tone="warning">
            <Icon name="warning" size={16} aria-hidden />
            {lead}
          </p>
        )}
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
                  <div className="field-cell">
                    <InfoLabel
                      htmlFor={`${baseDateId}-${String(row.equipmentInspectionItemId)}`}
                      label={t.fields.cycleBaseDate}
                      info={t.baseDateNote}
                    />
                    <DatePicker
                      id={`${baseDateId}-${String(row.equipmentInspectionItemId)}`}
                      clearable
                      placeholder={messages.common.selectDate}
                      value={row.cycleBaseDate === '' ? null : row.cycleBaseDate}
                      onChange={(value) =>
                        patchRow(row.equipmentInspectionItemId, {
                          cycleBaseDate: value ?? '',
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
