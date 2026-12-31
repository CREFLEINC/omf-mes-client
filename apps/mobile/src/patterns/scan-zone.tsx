import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { useScanDock } from './scan-dock';
import type { ScanField } from './use-scan-field';
import './scan-zone.css';

const t = messages.taskFlow;

export interface ScanZoneProps {
  field: Pick<ScanField, 'ref'>;
  label: string;
  prompt: string;
  error?: string;
  tools?: ReactNode;
  inline?: boolean;
  checking?: string | null;
}

export const ScanZone = ({
  field,
  label,
  prompt,
  error,
  tools,
  inline = false,
  checking = null,
}: ScanZoneProps) => {
  const id = useId();
  const promptId = useId();
  const errorId = useId();
  const dock = useScanDock();
  const docked = !inline && dock !== undefined;
  const toolbar = tools === undefined ? null : <div className="scan-zone__tools">{tools}</div>;

  const zone = (
    <div className={error === undefined ? 'scan-zone' : 'scan-zone scan-zone--error'}>
      <div className="scan-zone__box">
        <span className="scan-zone__tile" data-checking={checking !== null} aria-hidden="true">
          <Icon name={checking === null ? 'barcode_scanner' : 'progress_activity'} size={22} />
        </span>
        {checking === null ? null : (
          <span role="status" className="scan-zone__hidden">
            {checking}
          </span>
        )}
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
      {docked ? null : toolbar}
    </div>
  );

  if (!docked) {
    return zone;
  }

  return (
    <>
      {dock === null ? null : createPortal(zone, dock)}
      {toolbar}
    </>
  );
};
