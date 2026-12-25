import { AlertBanner, SearchInput } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState } from 'react';

import { Button } from './button';
import { Card } from './card';
import { useItemSearch, type ItemOption } from './masters';
import './list-box.css';

const t = messages.inboundReceipt.itemPicker;

const SETTLE_MS = 250;

interface ItemPickerProps {
  onPick: (item: ItemOption) => void;
  onCancel: () => void;
}

const useSettled = (term: string): string => {
  const [settled, setSettled] = useState(term);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSettled(term);
    }, SETTLE_MS);

    return () => {
      clearTimeout(timer);
    };
  }, [term]);

  return settled;
};

export const ItemPicker = ({ onPick, onCancel }: ItemPickerProps) => {
  const [term, setTerm] = useState('');
  const settled = useSettled(term);
  const search = useItemSearch(settled);
  const found = search.data?.items ?? [];
  const remaining = Math.max((search.data?.total ?? 0) - found.length, 0);
  const top = useRef<HTMLHeadingElement | null>(null);
  const field = useRef<HTMLInputElement | null>(null);

  return (
    <div className="receipt-picker">
      <h2 ref={top}>{t.title}</h2>

      <SearchInput
        ref={field}
        label={t.searchLabel}
        placeholder={t.searchPlaceholder}
        size="xl"
        fullWidth
        autoFocus
        value={term}
        onChange={(event) => {
          setTerm(event.target.value);
        }}
        onClear={() => {
          field.current?.blur();
        }}
      />

      {search.isError ? <AlertBanner variant="error" title={t.failed} /> : null}
      {search.isFetching && !search.isFetchingNextPage ? (
        <p className="receipt-picker__note" role="status">
          {t.loading}
        </p>
      ) : null}
      {search.isSuccess && found.length === 0 ? (
        <p className="receipt-picker__note">{t.empty}</p>
      ) : null}

      <ul className="list-box list-box--rows">
        {found.map((each) => (
          <li key={each.itemId}>
            <Card
              bordered
              interactive
              onClick={() => {
                onPick(each);
              }}
            >
              <Card.Body className="card-body receipt-picker__item">
                <strong>{each.itemCode}</strong>
                <p>{each.itemName}</p>
              </Card.Body>
            </Card>
          </li>
        ))}
      </ul>

      {search.hasNextPage ? (
        <Button
          variant="outlined"
          size="xl"
          className="receipt-picker__more"
          disabled={search.isFetchingNextPage}
          onClick={() => {
            void search.fetchNextPage();
          }}
        >
          {search.isFetchingNextPage ? t.loading : t.more(String(remaining))}
        </Button>
      ) : null}

      <Button variant="outlined" size="xl" className="receipt-picker__back" onClick={onCancel}>
        {t.cancel}
      </Button>

      <button
        type="button"
        className="receipt-picker__to-top"
        aria-label={t.toTop}
        onClick={() => {
          top.current?.scrollIntoView({ block: 'start' });
        }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path
            d="M12 5.5 19 12.5 17.6 13.9 13 9.3V19h-2V9.3L6.4 13.9 5 12.5z"
            fill="currentColor"
          />
        </svg>
      </button>
    </div>
  );
};
