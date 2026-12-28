import {
  Button,
  Dialog,
  EmptyState,
  Icon,
  IconButton,
  SearchInput,
  TextField,
  type Column,
} from '@crefle/web-ui';
import { messages, named } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';
import { useId, useState, type ReactNode } from 'react';

import { CutHint } from '../cut-hint';
import { ListTable } from '../list-table';
import { PageNav } from '../page-nav';
import { pageSizesWith } from '../page-nav/page-size-param';
import { Select } from '../select';

const t = messages.screenPatterns.referencePicker;

export interface ReferenceRow {
  id: number;
  code: string;
  name: string;
  group?: string;
  parentId?: number | null;
}

export interface ReferenceSearchPage {
  items: ReferenceRow[];
  total: number;
}

export interface ReferenceFilter {
  label: string;
  value: string;
  options: { value: string; label: string }[];
}

export interface ReferenceSource {
  title: string;
  key: readonly unknown[];
  columns: { code: string; name: string; group?: string };
  filter?: ReferenceFilter;
  search: (
    term: string,
    page: number,
    filterValue: string,
    size?: number,
  ) => Promise<ReferenceSearchPage>;
  pageSize?: number;
  wide?: boolean;
}

export const REFERENCE_PAGE_SIZE = 20;

export interface PickerDialogProps {
  source: ReferenceSource;
  onClose: () => void;
  onPick: (row: ReferenceRow) => void;
}

const oneLine = (text: string) => (
  <CutHint className="cut-hint-text" text={text}>
    {text}
  </CutHint>
);

export const PickerDialog = ({ source, onClose, onPick }: PickerDialogProps) => {
  const keywordId = useId();
  const reasonId = useId();
  const [keyword, setKeyword] = useState('');
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(1);
  const defaultSize = source.pageSize ?? REFERENCE_PAGE_SIZE;
  const [size, setSize] = useState(defaultSize);
  const [filterValue, setFilterValue] = useState(source.filter?.value ?? '');
  const [picked, setPicked] = useState<ReferenceRow | null>(null);
  const result = useQuery({
    queryKey: [...source.key, 'reference-picker', term, page, filterValue, size],
    queryFn: () => source.search(term, page, filterValue, size),
  });
  const rows = result.data?.items ?? [];
  const columns: Column<ReferenceRow>[] = [
    {
      key: 'code',
      header: source.columns.code,
      width: '160px',
      align: 'center',
      render: (row) => oneLine(row.code),
    },
    {
      key: 'name',
      header: source.columns.name,
      render: (row) => oneLine(row.name),
    },
    ...(source.columns.group === undefined
      ? []
      : [
          {
            key: 'group',
            header: source.columns.group,
            width: '160px',
            align: 'center' as const,
            render: (row: ReferenceRow) => oneLine(row.group ?? ''),
          },
        ]),
  ];
  const submit = () => {
    setPage(1);
    setTerm(keyword.trim());
    setPicked(null);
  };
  const changePage = (next: number) => {
    setPage(next);
    setPicked(null);
  };

  return (
    <Dialog
      open
      size="lg"
      className={
        source.wide === true ? 'dialog-icon-search reference-picker-wide' : 'dialog-icon-search'
      }
      title={source.title}
      closeOnBackdropClick={false}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="outlined" onClick={onClose}>
            {messages.common.cancel}
          </Button>
          <Button
            type="button"
            disabled={picked === null}
            aria-describedby={picked === null ? reasonId : undefined}
            onClick={() => picked !== null && onPick(picked)}
          >
            {t.pick}
          </Button>
          <span id={reasonId} className="visually-hidden">
            {t.pickReason}
          </span>
        </>
      }
    >
      <div className="reference-picker-body">
        <div
          className="reference-picker-search"
          role="search"
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            event.stopPropagation();
            submit();
          }}
        >
          {source.filter !== undefined && (
            <div className="field-cell filter-field-sm">
              <label className="field-label" htmlFor={`${keywordId}-filter`}>
                {source.filter.label}
              </label>
              <Select
                id={`${keywordId}-filter`}
                value={filterValue}
                options={source.filter.options}
                onChange={(value) => {
                  setFilterValue(value);
                  setPage(1);
                  setPicked(null);
                }}
              />
            </div>
          )}
          <div className="field-cell reference-picker-keyword">
            <label className="field-label" htmlFor={keywordId}>
              {t.keyword}
            </label>
            <TextField
              leadingIcon={<Icon name="search" size={18} />}
              id={keywordId}
              fullWidth
              value={keyword}
              placeholder={t.keywordPlaceholder}
              onChange={(event) => setKeyword(event.target.value)}
            />
          </div>
          <div className="field-cell field-cell-unlabeled">
            <Button type="button" variant="outlined" onClick={submit}>
              {t.search}
            </Button>
          </div>
        </div>
        <ListTable
          label={source.title}
          storageKey="omf-mes:reference-picker:columns:results"
          scrollX={false}
          columns={columns}
          rows={rows}
          getRowId={(row) => String(row.id)}
          pick={{
            currentId: picked === null ? null : String(picked.id),
            onPick: setPicked,
            label: (row) => named(row.name, row.code),
          }}
          empty={
            <EmptyState
              size="sm"
              title={result.isError ? t.failed : result.isPending ? t.searching : t.empty(term)}
            />
          }
        />
        <PageNav
          meta={{ page, size, total: result.data?.total ?? 0 }}
          sizes={pageSizesWith(defaultSize)}
          onChangePage={changePage}
          onChangeSize={(next) => {
            setSize(next);
            changePage(1);
          }}
        />
      </div>
    </Dialog>
  );
};

export interface ReferenceFieldProps {
  renderPicker?: (props: PickerDialogProps) => ReactNode;
  label: string;
  hideLabel?: boolean;
  size?: 'sm' | 'md';
  valueLabel: string;
  wrapValue?: boolean;
  clearable?: boolean;
  placeholder?: string;
  source: ReferenceSource | null;
  required?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  labelAddon?: ReactNode;
  children?: ReactNode;
  'aria-describedby'?: string;
  onPick: (row: ReferenceRow) => void;
  onClear: () => void;
}

export const ReferenceField = ({
  renderPicker,
  placeholder,
  label,
  hideLabel = false,
  size = 'md',
  valueLabel,
  wrapValue = false,
  clearable = true,
  source,
  required = false,
  disabled = false,
  invalid = false,
  labelAddon,
  children,
  'aria-describedby': describedBy,
  onPick,
  onClear,
}: ReferenceFieldProps) => {
  const id = useId();
  const [open, setOpen] = useState(false);
  const locked = disabled || source === null;
  return (
    <div className="field-cell reference-field">
      <span className={hideLabel ? 'visually-hidden' : 'field-label reference-field-label'}>
        <label htmlFor={id}>{label}</label>
        {required && (
          <span className="required-mark" aria-hidden="true">
            {' '}
            *
          </span>
        )}
        {labelAddon}
      </span>
      {wrapValue ? (
        <div
          className="reference-field-full-value"
          data-disabled={locked || undefined}
          data-invalid={invalid || undefined}
          data-size={size}
        >
          <button
            type="button"
            id={id}
            aria-label={label}
            aria-haspopup="dialog"
            aria-required={required || undefined}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
            disabled={locked}
            onClick={() => setOpen(true)}
          >
            <Icon name="search" size={20} />
            <span className={valueLabel ? 'reference-field-value' : 'reference-field-placeholder'}>
              {valueLabel || placeholder || t.select(label)}
            </span>
          </button>
          {clearable && valueLabel !== '' && (
            <IconButton
              icon="close"
              size="sm"
              variant="standard"
              aria-label={t.clear(label)}
              disabled={locked}
              onClick={onClear}
            />
          )}
        </div>
      ) : (
        <SearchInput
          id={id}
          fullWidth
          size={size}
          value={valueLabel}
          readOnly
          title={valueLabel === '' ? undefined : valueLabel}
          placeholder={placeholder ?? t.open}
          aria-haspopup="dialog"
          aria-required={required || undefined}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          clearLabel={t.clear(label)}
          disabled={locked}
          onClick={() => !locked && setOpen(true)}
          onSearch={() => !locked && setOpen(true)}
          onChange={() => undefined}
          onClear={clearable ? onClear : undefined}
        />
      )}
      {children}
      {open &&
        source !== null &&
        (renderPicker ?? ((props: PickerDialogProps) => <PickerDialog {...props} />))({
          source,
          onClose: () => setOpen(false),
          onPick: (row) => {
            onPick(row);
            setOpen(false);
          },
        })}
    </div>
  );
};
