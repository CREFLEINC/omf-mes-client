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
import { DEFAULT_PLAN_FILTERS } from './code-options';
import { useInspectionPlanList } from './queries';
import type { InspectionPlan } from './types';

const t = messages.inspectionStandard;

export interface PlanPickerDialogProps {
  includeInactive: boolean;
  onClose: () => void;
  onConfirm: (plan: InspectionPlan) => void;
}

export const PlanPickerDialog = ({
  includeInactive,
  onClose,
  onConfirm,
}: PlanPickerDialogProps) => {
  const keywordId = useId();
  const [keyword, setKeyword] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [page, setPage] = useState(1);
  const [size, setSize] = useState<PageSize>(20);
  const [picked, setPicked] = useState<InspectionPlan | null>(null);

  const search = useInspectionPlanList(
    { ...DEFAULT_PLAN_FILTERS, q: submitted, includeInactive },
    page,
    size,
  );
  const rows = search.data?.items ?? [];

  const submit = (): void => {
    setPage(1);
    setSubmitted(keyword.trim());
  };

  const columns: Column<InspectionPlan>[] = [
    {
      key: 'select',
      header: t.picker.columns.select,
      align: 'center',
      width: '64px',
      render: (row) => (
        <Checkbox
          aria-label={row.inspectionPlanCode}
          checked={picked?.inspectionPlanId === row.inspectionPlanId}
          onChange={() => {
            setPicked((prev) => (prev?.inspectionPlanId === row.inspectionPlanId ? null : row));
          }}
        />
      ),
    },
    {
      key: 'inspectionPlanCode',
      header: t.picker.columns.code,
      width: '240px',
      render: (row) => row.inspectionPlanCode,
    },
    { key: 'inspectionPlanName', header: t.picker.columns.name },
  ];

  return (
    <Dialog
      className="dialog-icon-search"
      open
      size="lg"
      closeOnBackdropClick={false}
      showCloseButton={false}
      title={t.picker.title}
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
              placeholder={t.picker.keywordPlaceholder}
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
            getRowId={(row) => String(row.inspectionPlanId)}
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
