import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';

import type { ScanField } from './use-scan-field';
import './scan-zone.css';

const t = messages.taskFlow;

export interface ScanZoneProps {
  field: Pick<ScanField, 'ref'>;
  label: string;
  prompt: string;
  error?: string;
  standby?: boolean;
  tools?: ReactNode;
}

export const ScanZone = ({
  field,
  label,
  prompt,
  error,
  standby = false,
  tools,
}: ScanZoneProps) => {
  const id = useId();
  const promptId = useId();
  const errorId = useId();

  return (
    <div
      className={[
        'scan-zone',
        standby ? 'scan-zone--standby' : '',
        error === undefined ? '' : 'scan-zone--error',
      ]
        .filter((name) => name !== '')
        .join(' ')}
    >
      <div className="scan-zone__box">
        <span className="scan-zone__tile" aria-hidden="true">
          <Icon name="barcode_scanner" size={standby ? 20 : 28} />
        </span>
        <label htmlFor={id} className="scan-zone__hidden">
          {label}
        </label>
        <span id={promptId} className="scan-zone__hidden">
          {prompt}
        </span>
        <input
          id={id}
          ref={field.ref}
          className="scan-zone__input"
          placeholder={t.scanZone}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-invalid={error === undefined ? undefined : true}
          aria-describedby={error === undefined ? promptId : errorId}
        />
      </div>
      {error === undefined ? null : (
        <p id={errorId} className="scan-zone__error">
          <Icon name="error" size={20} />
          <span>{error}</span>
        </p>
      )}
      {tools === undefined ? null : <div className="scan-zone__tools">{tools}</div>}
    </div>
  );
};
