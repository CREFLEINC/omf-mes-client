import { Button, Icon } from '@crefle/web-ui';
import { useId, useRef } from 'react';

import { FieldLabel } from './field-label';

export interface FileFieldProps {
  label: string;
  buttonLabel: string;
  fileName: string | null;
  accept?: string;
  disabled?: boolean;
  info?: string;
  required?: boolean;
  onSelect: (file: File | null) => void;
}

export const FileField = ({
  label,
  buttonLabel,
  fileName,
  accept,
  disabled = false,
  info,
  required = false,
  onSelect,
}: FileFieldProps) => {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="field-cell tool-master-file-field">
      <FieldLabel htmlFor={id} label={label} info={info} required={required} />
      <input
        ref={inputRef}
        id={id}
        type="file"
        aria-required={required || undefined}
        accept={accept}
        disabled={disabled}
        className="file-input"
        onChange={(event) => onSelect(event.target.files?.[0] ?? null)}
      />
      <div className="inspection-standard-import-box">
        <div className="inspection-standard-import-box-head">
          <Icon name="file_copy" size={20} aria-hidden />
          {fileName !== null && <strong title={fileName}>{fileName}</strong>}
          <Button
            type="button"
            variant="outlined"
            size="sm"
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
          >
            {buttonLabel}
          </Button>
        </div>
      </div>
    </div>
  );
};
