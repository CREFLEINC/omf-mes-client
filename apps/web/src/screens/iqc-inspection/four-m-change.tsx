import { Button, Checkbox, Dialog, TextArea } from '@crefle/web-ui';
import type { FourMChangeForward } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { FieldLabel } from './field-label';

const t = messages.iqcInspection.result.fourMChange;

export const FOUR_M_REMARKS_MAX = 500;

export interface FourMChangeDraft {
  checked: boolean;
  remarks: string;
}

export const EMPTY_FOUR_M_CHANGE: FourMChangeDraft = {
  checked: false,
  remarks: '',
};

export const fourMDraftOf = (stored: FourMChangeForward | null): FourMChangeDraft =>
  stored === null ? EMPTY_FOUR_M_CHANGE : { checked: true, remarks: stored.remarks ?? '' };

export const fourMBodyOf = (draft: FourMChangeDraft): FourMChangeForward | null => {
  if (!draft.checked) return null;
  return { remarks: draft.remarks.trim() };
};

export const isFourMIncomplete = (draft: FourMChangeDraft): boolean =>
  draft.checked && draft.remarks.trim() === '';

export const isSameFourM = (a: FourMChangeDraft, b: FourMChangeDraft): boolean =>
  a.checked === b.checked && (!a.checked || a.remarks.trim() === b.remarks.trim());

export interface FourMChangeProps {
  draft: FourMChangeDraft;
  onChange: (next: FourMChangeDraft) => void;
  disabled: boolean;
}

export const FourMChange = ({ draft, onChange, disabled }: FourMChangeProps) => {
  const remarksId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [opened, setOpened] = useState<FourMChangeDraft>(draft);
  const [text, setText] = useState('');
  const open = (from: FourMChangeDraft): void => {
    setOpened(from);
    setText(from.remarks);
    setIsOpen(true);
  };
  const cancel = (): void => {
    onChange(opened);
    setIsOpen(false);
  };
  const done = (): void => {
    onChange({ checked: true, remarks: text });
    setIsOpen(false);
  };
  const shownRemarks = draft.checked ? draft.remarks.trim().replace(/\n\s*\n+/g, '\n') : '';

  return (
    <div className="iqc-inspection-four-m" role="group" aria-label={t.label}>
      <span className="field-label">{t.changedLabel}</span>
      <Checkbox
        checked={draft.checked}
        disabled={disabled}
        onChange={(event) => {
          onChange({ ...draft, checked: event.target.checked });
          if (event.target.checked && draft.remarks.trim() === '') open(draft);
        }}
      >
        <span className="iqc-inspection-four-m-label">{t.label}</span>
      </Checkbox>
      {draft.checked && shownRemarks === '' && !isOpen && (
        <Button
          type="button"
          variant="outlined"
          size="md"
          className="iqc-inspection-four-m-edit"
          disabled={disabled}
          onClick={() => open(draft)}
        >
          {t.remarksOpen}
        </Button>
      )}
      {shownRemarks !== '' && (
        <div className="iqc-inspection-four-m-remarks">
          <span className="iqc-inspection-four-m-remarks-label">{t.remarks}</span>
          <Button
            type="button"
            variant="outlined"
            size="md"
            disabled={disabled}
            onClick={() => open(draft)}
          >
            {t.remarksEdit}
          </Button>
          <span className="iqc-inspection-four-m-remarks-text" tabIndex={0}>
            {shownRemarks}
          </span>
        </div>
      )}
      <Dialog
        className="dialog-icon-edit iqc-inspection-four-m-dialog"
        open={isOpen && draft.checked}
        onClose={cancel}
        size="md"
        title={t.remarksTitle}
        showCloseButton={false}
        footer={
          <>
            <Button
              type="button"
              variant="outlined"
              size="md"
              className="app-button-neutral"
              onClick={cancel}
            >
              {t.remarksCancel}
            </Button>
            <Button
              type="button"
              size="md"
              // ui-check-ignore: C-4 비고가 비면 반영할 것이 없다 — 위 칸의 필수 표시가 까닭이다
              disabled={text.trim() === ''}
              onClick={done}
            >
              {t.remarksDone}
            </Button>
          </>
        }
      >
        <div className="field-cell">
          <FieldLabel htmlFor={remarksId} label={t.remarks} required />
          <TextArea
            id={remarksId}
            aria-required="true"
            fullWidth
            rows={3}
            placeholder={t.remarksPlaceholder}
            value={text}
            maxLength={FOUR_M_REMARKS_MAX}
            containerClassName="iqc-inspection-border-only"
            disabled={disabled}
            onChange={(event) => {
              setText(event.target.value);
            }}
          />
        </div>
      </Dialog>
    </div>
  );
};
