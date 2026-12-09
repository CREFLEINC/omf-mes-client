import { Button, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';

import { InfoTip } from '../../patterns/info-tip';

const t = messages.returnReceipt;

export interface DirectLotEntryProps {
  isSearching: boolean;
  /** 마지막 찾기의 결과 문구 — 못 찾음 · 이미 있음 · 실패. 찾았으면 비운다 */
  message: string | undefined;
  isLocked: boolean;
  /** 지금 줄 수 — 줄이 늘면(찾아서 더했으면) 번호 칸을 비운다. 못 찾았을 때는 적은 번호를 남긴다 */
  lineCount: number;
  onFind: (lotNo: string) => void;
}

/**
 * 원 출하 없이 등록 — LOT 번호를 정확히 적어 줄을 더한다. 번호 칸과 [추가]가 한 줄이다.
 *
 * 품목·단위는 LOT 이 정하고, 원 출하 수량은 모르므로 반품 수량에 상한이 없다 — 그 사실은 칸 이름 옆 ⓘ 로 둔다.
 * 찾지 못했을 때만 칸 옆에 까닭이 나온다.
 */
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
