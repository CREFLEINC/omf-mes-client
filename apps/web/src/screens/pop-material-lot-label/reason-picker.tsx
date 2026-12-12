import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { PuField, PuNote, PuTiles } from '../../patterns/pop-uniform';
import type { ReissueReasonOption } from './queries';

const t = messages.popMaterialLotLabel.reprint;

export interface ReasonPickerProps {
  reasons: readonly ReissueReasonOption[];
  isLoading: boolean;
  isError: boolean;
  selected: string | null;
  isLocked: boolean;
  onSelect: (code: string) => void;
  label?: string;
  hint?: ReactNode;
}

export const ReasonPicker = ({
  reasons,
  isLoading,
  isError,
  selected,
  isLocked,
  onSelect,
  label = t.reasonLabel,
  hint,
}: ReasonPickerProps) => (
  <PuField label={label} required aside={hint}>
    {isError ? <PuNote tone="bad">{t.reasonsFailed}</PuNote> : null}
    {!isError && !isLoading && reasons.length === 0 ? (
      <PuNote tone="warn">{t.reasonsEmpty}</PuNote>
    ) : null}
    {reasons.length === 0 ? null : (
      <PuTiles
        label={label}
        cols={Math.min(4, reasons.length)}
        options={reasons.map((reason) => ({ value: reason.code, label: reason.name }))}
        value={selected}
        disabled={isLocked}
        onChange={onSelect}
      />
    )}
  </PuField>
);
