import { IconButton, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState } from 'react';

import type { Location } from './types';
import { useAliasSave } from './use-alias-save';

const t = messages.warehouseLocation;

const ALIAS_MAX_LENGTH = 200;

export interface AliasInlineEditProps {
  location: Location;
  onClose: () => void;
}

export const AliasInlineEdit = ({ location, onClose }: AliasInlineEditProps) => {
  const { load, save } = useAliasSave();
  const [text, setText] = useState(location.aliasName ?? '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const loaded = useRef<Promise<unknown> | null>(null);

  useEffect(() => {
    loaded.current = load(location.locationId).catch(() => undefined);
  }, [load, location.locationId]);

  const label = t.aliasEdit.edit(location.locationCode);

  const submit = async () => {
    if (saving) return;
    setSaving(true);
    setMessage(null);
    await loaded.current;
    const result = await save(location, text);
    setSaving(false);
    if (result.kind === 'saved') {
      onClose();
      return;
    }
    if (result.kind === 'conflict') {
      setText(result.latestAlias);
      setMessage(t.aliasEdit.conflict);
      return;
    }
    setMessage(result.message);
  };

  return (
    <div className="location-alias-edit">
      <div className="location-alias-edit-row">
        <TextField
          size="sm"
          containerClassName="location-alias-input"
          aria-label={label}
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
        <IconButton
          size="sm"
          icon="check"
          aria-label={messages.common.save}
          disabled={saving}
          onClick={() => void submit()}
        />
        <IconButton
          size="sm"
          icon="close"
          aria-label={messages.common.cancel}
          disabled={saving}
          onClick={onClose}
        />
      </div>
      {message !== null && (
        <span role="alert" className="field-error">
          {message}
        </span>
      )}
    </div>
  );
};
