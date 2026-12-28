import {
  AlertBanner,
  Button,
  Checkbox,
  Chip,
  Dialog,
  EmptyState,
  SearchInput,
  Skeleton,
  Table,
  type Column,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';

import { TAB_PAGE_SIZES, type TabPageSize } from '../../patterns/client-page';
import { PageNav } from '../../patterns/page-nav';
import { Select } from '../../patterns/select';
import { useDepartments, useRecipientCandidates } from './queries';
import type { Candidate } from './types';

const t = messages.alarmRecipientSettings;

export interface RecipientPickerProps {
  open: boolean;
  existingIds: ReadonlySet<number>;
  onAdd: (picked: Candidate[]) => void;
  onClose: () => void;
  max?: number;
}

export const RecipientPicker = ({
  open,
  existingIds,
  onAdd,
  onClose,
  max,
}: RecipientPickerProps) => {
  const [keyword, setKeyword] = useState('');
  const [appliedKeyword, setAppliedKeyword] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<TabPageSize>(TAB_PAGE_SIZES[0]);
  const [picked, setPicked] = useState<Map<number, Candidate>>(() => new Map());
  const candidates = useRecipientCandidates(appliedKeyword, open);
  const departments = useDepartments();
  const departmentSelectId = useId();

  useEffect(() => {
    if (open) return;
    setKeyword('');
    setAppliedKeyword('');
    setDepartmentId('');
    setPage(1);
    setSize(TAB_PAGE_SIZES[0]);
    setPicked(new Map());
  }, [open]);

  const departmentName =
    departments.data?.items.find((item) => String(item.departmentId) === departmentId)
      ?.departmentName ?? null;
  const filtered = (candidates.data?.items ?? []).filter(
    (row) => departmentId === '' || row.departmentName === departmentName,
  );
  const total = filtered.length;
  const current = Math.min(page, Math.max(1, Math.ceil(total / size)));
  const rows = filtered.slice((current - 1) * size, current * size);
  const departmentOptions = [
    { value: '', label: t.picker.departmentAll },
    ...(departments.data?.items.map((item) => ({
      value: String(item.departmentId),
      label: `${item.departmentCode} · ${item.departmentName}`,
    })) ?? []),
  ];
  const slotsLeft = max === undefined ? null : Math.max(0, max - existingIds.size - picked.size);

  const applySearch = (value: string): void => {
    setAppliedKeyword(value.trim());
    setPage(1);
  };

  const toggle = (row: Candidate, checked: boolean): void => {
    setPicked((current) => {
      const next = new Map(current);
      if (checked) next.set(row.appUserId, row);
      else next.delete(row.appUserId);
      return next;
    });
  };

  const columns: Column<Candidate>[] = [
    {
      key: 'pick',
      header: '',
      align: 'center',
      render: (row) =>
        existingIds.has(row.appUserId) ? null : (
          <Checkbox
            aria-label={t.values.selectRow(row.userName)}
            checked={picked.has(row.appUserId)}
            disabled={slotsLeft === 0 && !picked.has(row.appUserId)}
            onChange={(event) => toggle(row, event.target.checked)}
          />
        ),
    },
    {
      key: 'userName',
      header: t.columns.userName,
      align: 'center',
      render: (row) =>
        existingIds.has(row.appUserId) ? (
          <span>
            {row.userName} <Chip size="sm">{t.values.alreadyAdded}</Chip>
          </span>
        ) : (
          row.userName
        ),
    },
    { key: 'loginId', header: t.columns.loginId, align: 'center', render: (row) => row.loginId },
    {
      key: 'department',
      header: t.columns.department,
      align: 'center',
      render: (row) => row.departmentName ?? t.values.noDepartment,
    },
    {
      key: 'phone',
      header: t.columns.phone,
      align: 'center',
      render: (row) =>
        row.hasPhone ? (
          t.values.hasPhone
        ) : (
          <span className="alarm-picker-muted">{t.values.phoneMissing}</span>
        ),
    },
  ];

  const body = (() => {
    if (candidates.isError) {
      return (
        <AlertBanner
          variant="error"
          action={
            <Button
              variant="outlined"
              size="sm"
              onClick={() => {
                void candidates.refetch();
              }}
            >
              {messages.common.retry}
            </Button>
          }
        >
          {t.errors.lookupFailed}
        </AlertBanner>
      );
    }

    if (candidates.isPending) return <Skeleton variant="rect" height="12rem" />;

    return (
      // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- 키보드는 줄마다 있는 체크 칸이 맡는다.
      <div
        className="alarm-picker-rows"
        onClick={(event) => {
          const target = event.target as HTMLElement;
          if (target.closest('input, button, label') !== null) return;
          const box = target
            .closest('tr')
            ?.querySelector<HTMLInputElement>('input[type="checkbox"]');
          if (box !== null && box !== undefined && !box.disabled) box.click();
        }}
      >
        <Table
          columns={columns}
          rows={rows}
          getRowId={(row) => String(row.appUserId)}
          density="compact"
          aria-label={t.picker.caption}
          empty={<EmptyState size="sm" title={t.state.candidatesEmpty} />}
        />
      </div>
    );
  })();

  return (
    <Dialog
      className="dialog-icon-search"
      open={open}
      onClose={onClose}
      title={t.picker.title}
      size="lg"
      showCloseButton={false}
      footer={
        <>
          <Button variant="outlined" onClick={onClose}>
            {t.actions.cancel}
          </Button>
          <Button
            disabled={picked.size === 0}
            onClick={() => {
              onAdd([...picked.values()]);
            }}
          >
            {picked.size === 0 ? t.actions.addPick : t.actions.addSelected(picked.size)}
          </Button>
        </>
      }
    >
      <div className="alarm-picker">
        <div className="alarm-picker-controls filter-field-surface">
          <div className="field-cell alarm-picker-department">
            <label className="field-label" htmlFor={departmentSelectId}>
              {t.fields.department}
            </label>
            <Select
              id={departmentSelectId}
              options={departmentOptions}
              value={departmentId}
              placeholder={t.picker.departmentAll}
              disabled={departments.isPending}
              onChange={(value) => {
                setDepartmentId(value);
                setPage(1);
              }}
            />
          </div>
          <SearchInput
            containerClassName="alarm-picker-search"
            label={t.picker.searchLabel}
            placeholder={t.picker.searchPlaceholder}
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            onSearch={applySearch}
            onClear={() => applySearch('')}
            clearLabel={messages.common.clear}
            fullWidth
          />
        </div>
        {body}
        <PageNav
          meta={{ page: current, size, total }}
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
