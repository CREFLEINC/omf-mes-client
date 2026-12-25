import { SearchInput } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useRef } from 'react';

import { isMaterialLotNo } from '../../patterns/material-lot-no';

const t = messages.inboundReceipt.expected;

const SCAN_RUN_GAP_MS = 100;

export const ItemSearch = ({
  term,
  onTerm,
  onScan,
}: {
  term: string;
  onTerm: (term: string) => void;
  onScan: (lotNo: string) => void;
}) => {
  const run = useRef({ before: '', at: Number.NEGATIVE_INFINITY });

  const change = (next: string, at: number): void => {
    if (at - run.current.at > SCAN_RUN_GAP_MS) run.current.before = term;
    run.current.at = at;

    const { before } = run.current;
    const typed = next.startsWith(before) ? next.slice(before.length) : next;
    const lotNo = [typed.trim(), next.trim()].find(isMaterialLotNo);

    if (lotNo === undefined) {
      onTerm(next);
      return;
    }

    onTerm(before);
    onScan(lotNo);
  };

  return (
    <SearchInput
      aria-label={t.searchLabel}
      placeholder={t.searchPlaceholder}
      clearLabel={t.searchClear}
      size="lg"
      containerClassName="receive-expected__search"
      fullWidth
      autoFocus
      enterKeyHint="search"
      value={term}
      onChange={(event) => {
        change(event.target.value, event.timeStamp);
      }}
      onSearch={() => {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      }}
    />
  );
};
