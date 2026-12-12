import { Button, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useRef, useState } from 'react';

import { InfoTip } from '../../patterns/info-tip';
import { useAliasSave } from '../warehouse-location/use-alias-save';
import type { LocationView } from './types';

const t = messages.warehouseLayout;
const wl = messages.warehouseLocation;

const ALIAS_MAX_LENGTH = 200;

export interface AliasPopoverProps {
  location: LocationView;
  onClose: () => void;
  onSaved: (location: LocationView) => void;
}

export const AliasPopover = ({ location, onClose, onSaved }: AliasPopoverProps) => {
  const { load, save } = useAliasSave();
  const [text, setText] = useState(location.aliasName ?? '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const loaded = useRef<Promise<unknown> | null>(null);
  const titleId = useId();

  useEffect(() => {
    loaded.current = load(location.locationId).catch(() => undefined);
  }, [load, location.locationId]);

  const submit = async () => {
    if (saving) return;
    setSaving(true);
    setMessage(null);
    await loaded.current;
    const result = await save(location, text);
    setSaving(false);
    if (result.kind === 'saved') {
      onSaved(result.location);
      onClose();
      return;
    }
    if (result.kind === 'conflict') {
      setText(result.latestAlias);
      setMessage(wl.aliasEdit.conflict);
      return;
    }
    setMessage(result.message);
  };

  return (
    <div className="layout-alias-popover" role="dialog" aria-labelledby={titleId}>
      <div className="layout-alias-popover-head">
        <strong id={titleId}>{t.aliasPopover.title(location.locationCode)}</strong>
        <InfoTip text={t.aliasPopover.note} />
      </div>
      <TextField
        size="sm"
        fullWidth
        aria-label={wl.aliasEdit.edit(location.locationCode)}
        placeholder={t.aliasPopover.placeholder}
        value={text}
        maxLength={ALIAS_MAX_LENGTH}
        disabled={saving}
        autoFocus
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            void submit();
          }
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            onClose();
          }
        }}
      />
      {message !== null && (
        <span role="alert" className="field-error">
          {message}
        </span>
      )}
      <div className="layout-alias-popover-actions">
        <Button variant="outlined" size="sm" disabled={saving} onClick={onClose}>
          {messages.common.cancel}
        </Button>
        <Button size="sm" loading={saving} disabled={saving} onClick={() => void submit()}>
          {messages.common.save}
        </Button>
      </div>
    </div>
  );
};
