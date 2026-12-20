import { Button, Dialog, TextField } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useId, useState } from 'react';

import type { ItemRow } from '../../patterns/item-picker';
import { ItemSpec } from '../../patterns/item-spec';
import { Select } from '../../patterns/select';

type InspectionLevelCode = components['schemas']['ItemInspectionLevel']['inspectionLevelCode'];

const t = messages.inspectionLevel;

export const LEVEL_CODES: readonly InspectionLevelCode[] = [
  'NONE',
  'REDUCED',
  'NORMAL',
  'TIGHTENED',
];

export interface LevelDialogValues {
  itemId: number;
  level: InspectionLevelCode;
  reason: string;
}

export interface LevelDialogProps {
  item: Pick<ItemRow, 'itemId' | 'itemCode' | 'itemName'>;
  fieldErrors: Record<string, string>;
  banner: ReactNode;
  isSaving: boolean;
  onClose: () => void;
  onSave: (values: LevelDialogValues) => void;
}

const RequiredMark = () => (
  <span className="required-mark" aria-hidden="true">
    {' '}
    *
  </span>
);

export const LevelDialog = ({
  item,
  fieldErrors,
  banner,
  isSaving,
  onClose,
  onSave,
}: LevelDialogProps) => {
  const levelId = useId();
  const reasonId = useId();
  const [level, setLevel] = useState<InspectionLevelCode>('NORMAL');
  const [reason, setReason] = useState('');

  const save = () => onSave({ itemId: item.itemId, level, reason: reason.trim() });

  return (
    <Dialog
      className="dialog-icon-add"
      open
      onClose={onClose}
      showCloseButton={false}
      title={t.dialog.addTitle}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <Button disabled={isSaving} loading={isSaving} onClick={save}>
            {messages.common.save}
          </Button>
        </>
      }
    >
      {banner}

      <div className="form-grid inspection-level-form">
        <div className="field-cell">
          <span className="field-label">{t.dialog.itemCode}</span>
          <p className="inspection-level-form-item">{item.itemCode}</p>
          {fieldErrors.itemId && <span className="field-error">{fieldErrors.itemId}</span>}
        </div>
        <div className="field-cell">
          <span className="field-label">{t.dialog.itemName}</span>
          <p className="inspection-level-form-item">{item.itemName}</p>
        </div>
        <div className="field-cell">
          <span className="field-label">{messages.common.itemSpec}</span>
          <div className="inspection-level-form-item">
            <ItemSpec of={{ itemId: item.itemId }} />
          </div>
        </div>

        <div className="field-cell">
          <span className="field-label">
            <label htmlFor={levelId}>{t.dialog.level}</label>
            <RequiredMark />
          </span>
          <Select
            id={levelId}
            options={LEVEL_CODES.map((code) => ({ value: code, label: t.levels[code] ?? code }))}
            value={level}
            onChange={(value) => setLevel(value as InspectionLevelCode)}
          />
          {fieldErrors.inspectionLevelCode && (
            <span className="field-error">{fieldErrors.inspectionLevelCode}</span>
          )}
        </div>

        <div className="field-cell">
          <label className="field-label" htmlFor={reasonId}>
            {t.dialog.reason}
          </label>
          <TextField
            id={reasonId}
            fullWidth
            placeholder={t.dialog.reasonPlaceholder}
            value={reason}
            maxLength={500}
            onChange={(event) => setReason(event.target.value)}
            error={fieldErrors.reason || undefined}
          />
        </div>
      </div>
    </Dialog>
  );
};
