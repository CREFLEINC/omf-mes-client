import { Button, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';

import { InfoTip } from '../../patterns/info-tip';

const t = messages.returnReceipt;

export interface DirectLotEntryProps {
  isSearching: boolean;
  message: string | undefined;
  isLocked: boolean;
  lineCount: number;
  onFind: (lotNo: string) => void;
}

export const DirectLotEntry = ({
  isSearching,
  message,
  isLocked,
  lineCount,
  onFind,
}: DirectLotEntryProps) => {
  const id = useId();
  const messageId = `${id}-message`;
  const [lotNo, setLotNo] = useState('');
  const trimmed = lotNo.trim();
  const find = (): void => {
    if (trimmed === '' || isSearching || isLocked) return;
    onFind(trimmed);
  };
  useEffect(() => {
    setLotNo('');
  }, [lineCount]);
  const note = isSearching ? t.lot.searching : message;

  return (
    <div className="return-receipt-lot-entry">
      <span className="info-label">
        <label className="field-label" htmlFor={id}>
          {t.lot.label}
        </label>
        <InfoTip text={t.lot.help} />
      </span>
      <TextField
        id={id}
        size="sm"
        containerClassName="return-receipt-lot-input"
        value={lotNo}
        placeholder={t.lot.placeholder}
        fullWidth
        disabled={isLocked}
        aria-invalid={message === undefined || isSearching ? undefined : true}
        aria-describedby={note === undefined ? undefined : messageId}
        onChange={(event) => setLotNo(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') find();
        }}
      />
      <Button
        variant="outlined"
        disabled={trimmed === '' || isSearching || isLocked}
        onClick={find}
      >
        {t.actions.addLot}
      </Button>
      {note !== undefined && (
        <span
          id={messageId}
          className={isSearching ? 'field-note' : 'field-error'}
          role={isSearching ? 'status' : 'alert'}
        >
          {note}
        </span>
      )}
    </div>
  );
};
