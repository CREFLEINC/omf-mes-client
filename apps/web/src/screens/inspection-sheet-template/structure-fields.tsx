import { TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { composeStructure, parseStructure, type StructureParts } from './draft';

const t = messages.inspectionSheetTemplate;

const DIMENSIONS = [
  ['w', 'structureW', 'mm'],
  ['d', 'structureD', 'mm'],
  ['h', 'structureH', 'mm'],
  ['weight', 'structureWeight', 'kg'],
] as const;

const NUMBER = /^\d*\.?\d*$/;

export const StructureFields = ({
  text,
  disabled,
  onChange,
}: {
  text: string;
  disabled: boolean;
  onChange: (text: string) => void;
}) => {
  const parsed = parseStructure(text);
  const [parts, setParts] = useState<StructureParts>(parsed ?? { w: '', d: '', h: '', weight: '' });
  const legacy = parsed === null && text.trim() !== '' ? text : null;
  return (
    <fieldset className="inspection-sheet-template-structure">
      <legend className="field-label">{t.editor.structureText}</legend>
      <div className="inspection-sheet-template-structure-fields">
        {DIMENSIONS.map(([key, label, unit]) => (
          <TextField
            key={key}
            label={`${t.editor[label]} (${unit})`}
            inputMode="decimal"
            value={parts[key]}
            disabled={disabled}
            onChange={(event) => {
              const value = event.target.value.trim();
              if (!NUMBER.test(value)) return;
              const next = { ...parts, [key]: value };
              setParts(next);
              onChange(composeStructure(next));
            }}
          />
        ))}
      </div>
      {legacy !== null && <p className="field-note">{t.editor.structureLegacy(legacy)}</p>}
    </fieldset>
  );
};
