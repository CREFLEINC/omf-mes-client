import { Icon, SearchInput } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useRef } from 'react';

import { Button } from './button';
import { isMaterialLotNo } from './material-lot-no';
import './item-filter.css';

const t = messages.common.itemFilter;

const SCAN_RUN_GAP_MS = 100;

export const ItemFilterButton = ({
  term,
  onTerm,
}: {
  term: string | null;
  onTerm: (term: string | null) => void;
}) => (
  <Button
    variant="outlined"
    size="sm"
    leadingIcon={<Icon name="filter_list" size={18} />}
    aria-expanded={term !== null}
    onClick={() => {
      onTerm(term === null ? '' : null);
    }}
  >
    {t.toggle}
  </Button>
);

export const ItemSearch = ({
  term,
  onTerm,
  onScan,
  label = t.label,
  placeholder = t.placeholder,
  autoFocus = true,
}: {
  term: string;
  onTerm: (term: string) => void;
  onScan: (lotNo: string) => void;
  label?: string;
  placeholder?: string;
  autoFocus?: boolean;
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
      aria-label={label}
      placeholder={placeholder}
      clearLabel={t.clear}
      size="lg"
      containerClassName="item-filter__search"
      fullWidth
      autoFocus={autoFocus}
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
