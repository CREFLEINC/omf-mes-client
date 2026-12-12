import { Icon, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { FieldLabel } from './field-label';

const t = messages.oqcInspection.serials;

export interface SerialScanFieldProps {
  label: string;
  labelHint?: string;
  search?: boolean;
  placeholder?: string;
  helperText?: ReactNode;
  error?: string | null;
  disabled?: boolean;
  onScan: (serialNo: string) => Promise<boolean | void>;
}

export const SerialScanField = ({
  label,
  labelHint,
  search = labelHint !== undefined,
  placeholder = t.scanPlaceholder,
  helperText,
  error,
  disabled = false,
  onScan,
}: SerialScanFieldProps) => {
  const [value, setValue] = useState('');
  const [isScanning, setIsScanning] = useState(false);
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const keptRef = useRef(false);

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const serialNo = value.trim();
    if (serialNo === '' || isScanning) return;
    setIsScanning(true);
    void onScan(serialNo)
      .then(
        (ok) => {
          if (ok === false) {
            keptRef.current = true;
            return inputRef.current?.select();
          }
          setValue('');
        },
        () => setValue(''),
      )
      .finally(() => setIsScanning(false));
  };

  const field = (
    <TextField
      ref={inputRef}
      id={labelHint === undefined ? undefined : inputId}
      label={labelHint === undefined ? label : undefined}
      fullWidth
      size={search ? 'md' : 'sm'}
      leadingIcon={
        !search ? undefined : <Icon name="qr_code_scanner" size={20} aria-hidden="true" />
      }
      placeholder={placeholder}
      value={value}
      disabled={disabled}
      helperText={isScanning ? t.scanning : helperText}
      error={error ?? undefined}
      onChange={(event) => {
        const typed = keptRef.current ? (event.nativeEvent as InputEvent).data : null;
        keptRef.current = false;
        setValue(typed ?? event.target.value);
      }}
      onKeyDown={handleKeyDown}
    />
  );

  if (labelHint === undefined)
    return search ? <div className="oqc-inspection-scan-search">{field}</div> : field;

  return (
    <div className="field-cell oqc-inspection-serial-scan">
      <FieldLabel htmlFor={inputId} label={label} hint={labelHint} />
      {field}
    </div>
  );
};
