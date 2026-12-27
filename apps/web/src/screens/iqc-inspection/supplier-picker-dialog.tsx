import {
  AlertBanner,
  Button,
  Checkbox,
  type Column,
  Dialog,
  Icon,
  Table,
  TextField,
} from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { type TabPageSize, TAB_PAGE_SIZES } from '../../patterns/client-page';
import { PageNav } from '../../patterns/page-nav';
import { runRequest } from '../../patterns/request';

type Partner = components['schemas']['Partner'];

const t = messages.iqcInspection.filters.supplierPicker;
const itemPicker = messages.itemPicker;

const SUPPLIER_PAGE_SIZE: TabPageSize = 20;

export interface SupplierPickerDialogProps {
  onClose: () => void;
  onConfirm: (partner: Partner) => void;
}

export const SupplierPickerDialog = ({ onClose, onConfirm }: SupplierPickerDialogProps) => {
  const keywordId = useId();
  const { client } = useApiClient();
  const [keyword, setKeyword] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<TabPageSize>(SUPPLIER_PAGE_SIZE);
  const [picked, setPicked] = useState<Partner | null>(null);

  const search = useQuery({
    queryKey: ['iqc-inspection', 'supplier-picker', submitted, page, size] as const,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/partners', {
          params: {
            query: {
              ...(submitted === '' ? {} : { q: submitted }),
              includeInactive: true,
              page,
              size,
            },
          },
          signal,
        }),
      ),
  });
  const rows = search.data?.items ?? [];
  const total = search.data?.page.total ?? 0;

  const submit = (): void => {
    setPage(1);
    setSubmitted(keyword.trim());
  };

  const toggle = (row: Partner): void => {
    setPicked((prev) => (prev?.partnerId === row.partnerId ? null : row));
  };

  const columns: Column<Partner>[] = [
    {
      key: 'select',
      header: itemPicker.columns.select,
      align: 'center',
      width: '64px',
      render: (row) => (
        <Checkbox
          aria-label={row.partnerCode}
          checked={picked?.partnerId === row.partnerId}
          onChange={() => {
            toggle(row);
          }}
        />
      ),
    },
    {
      key: 'partnerCode',
      header: t.columns.code,
      width: '160px',
      render: (row) => row.partnerCode,
    },
    {
      key: 'partnerName',
      header: t.columns.name,
      render: (row) => (
        <span>
          {row.partnerName}
          {row.isActive ? '' : ` · ${itemPicker.inactive}`}
        </span>
      ),
    },
  ];

  return (
    <Dialog
      className="dialog-icon-search"
      open
      size="lg"
      closeOnBackdropClick={false}
      showCloseButton={false}
      title={t.title}
      onClose={onClose}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {itemPicker.cancel}
          </Button>
          <Button
            variant="filled"
            disabled={picked === null}
            onClick={() => {
              if (picked !== null) onConfirm(picked);
            }}
          >
            {t.pick}
          </Button>
        </>
      }
    >
      <div className="item-picker-body">
        <div className="item-picker-controls supplier-picker-controls">
          <div className="field-cell">
            <label className="field-label" htmlFor={keywordId}>
              {itemPicker.keywordLabel}
            </label>
            <TextField
              leadingIcon={<Icon name="search" size={18} />}
              id={keywordId}
              fullWidth
              value={keyword}
              placeholder={t.keywordPlaceholder}
              onChange={(event) => {
                setKeyword(event.target.value);
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;

                event.preventDefault();
                event.stopPropagation();
                submit();
              }}
            />
          </div>

          <Button variant="outlined" onClick={submit}>
            {itemPicker.search}
          </Button>
        </div>

        {search.isError && (
          <div className="banner-slot">
            <AlertBanner variant="warning">{t.searchFailed}</AlertBanner>
          </div>
        )}

        <div
          className="item-picker-results"
          onClick={(event) => {
            const target = event.target as Element;
            if (target.closest('input, button, a, label') !== null) return;
            target
              .closest('tbody tr')
              ?.querySelector<HTMLInputElement>('input[type="checkbox"]')
              ?.click();
          }}
        >
          <Table
            columns={columns}
            rows={rows}
            getRowId={(row) => String(row.partnerId)}
            empty={search.isPending ? itemPicker.searching : search.isError ? '' : t.noResult}
          />
        </div>

        <PageNav
          meta={{ page, size, total }}
          sizes={TAB_PAGE_SIZES}
          onChangePage={setPage}
          onChangeSize={(next) => {
            setSize(next);
            setPage(1);
          }}
        />
      </div>
    </Dialog>
  );
};
