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
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { PageNav, type PageSize } from '../../patterns/page-nav';
import type { CodeAdapter } from './adapters';
import { isCategory } from './hierarchy';
import { useCodeList } from './queries';
import type { HierarchyCode } from './types';

const t = messages.defectCauseCode;

export interface CodePickerDialogProps {
  adapter: CodeAdapter;
  includeInactive: boolean;
  onClose: () => void;
  onConfirm: (code: HierarchyCode) => void;
}

export const CodePickerDialog = ({
  adapter,
  includeInactive,
  onClose,
  onConfirm,
}: CodePickerDialogProps) => {
  const keywordId = useId();
  const [keyword, setKeyword] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<PageSize>(20);
  const [picked, setPicked] = useState<HierarchyCode | null>(null);

  const search = useCodeList(adapter, {
    q: submitted,
    includeInactive,
    inactiveOnly: false,
    processId: '',
    page,
    size,
  });
  const rows = search.data?.items ?? [];

  const submit = (): void => {
    setPage(1);
    setSubmitted(keyword.trim());
  };

  const columns: Column<HierarchyCode>[] = [
    {
      key: 'select',
      header: t.picker.select,
      align: 'center',
      width: '64px',
      render: (row) => (
        <Checkbox
          aria-label={row.code}
          checked={picked?.id === row.id}
          onChange={() => {
            setPicked((prev) => (prev?.id === row.id ? null : row));
          }}
        />
      ),
    },
    { key: 'code', header: adapter.labels.listCode, width: '200px', render: (row) => row.code },
    { key: 'name', header: adapter.labels.listName, render: (row) => row.name },
    {
      key: 'kind',
      header: t.listColumns.kind,
      align: 'center',
      width: '96px',
      render: (row) => (isCategory(row) ? t.detail.kindCategory : t.detail.kindChild),
    },
  ];

  return (
    <Dialog
      className="dialog-icon-search"
      open
      size="lg"
      closeOnBackdropClick={false}
      showCloseButton={false}
      title={t.picker.title(adapter.labels.tab)}
      onClose={onClose}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {t.picker.cancel}
          </Button>
          <Button
            variant="filled"
            disabled={picked === null}
            onClick={() => {
              if (picked !== null) onConfirm(picked);
            }}
          >
            {t.picker.pick}
          </Button>
        </>
      }
    >
      <div className="item-picker-body">
        <div className="item-picker-controls">
          <div className="field-cell inspection-standard-picker-keyword">
            <label className="field-label" htmlFor={keywordId}>
              {t.picker.keywordLabel}
            </label>
            <TextField
              leadingIcon={<Icon name="search" size={18} />}
              id={keywordId}
              fullWidth
              value={keyword}
              placeholder={adapter.labels.searchPlaceholder}
              onChange={(event) => {
                setKeyword(event.target.value);
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                submit();
              }}
            />
          </div>
          <Button variant="outlined" onClick={submit}>
            {t.picker.search}
          </Button>
        </div>

        {search.isError && (
          <div className="banner-slot">
            <AlertBanner variant="warning">{t.picker.searchFailed}</AlertBanner>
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
            getRowId={(row) => String(row.id)}
            empty={search.isPending ? t.picker.searching : search.isError ? '' : t.picker.noResult}
          />
        </div>

        <PageNav
          meta={search.data?.page ?? { page, size, total: 0 }}
          buttonSize="md"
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
