import {
  AlertBanner,
  Button,
  Checkbox,
  type Column,
  EmptyState,
  Icon,
  SkeletonText,
  Table,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { useFitColumns } from '../../patterns/column-fit';
import { useColumnOrder } from '../../patterns/column-grip-order';
import { useColumnWidths } from '../../patterns/column-resize';
import { PageNav, type PageNavMeta } from '../../patterns/page-nav';
import { UsageName } from '../../patterns/usage-chip';
import { hasDuplicateDisplayOrder, sortForDisplay } from './code-value-order';
import type { CodeValue } from './code-value-types';
import type { PageView } from './pagination';

const t = messages.commonCode.codeValue;

export interface CodeValueListPaneProps {
  codeValues: CodeValue[];
  isLoading: boolean;
  isGroupSelected: boolean;
  includeInactive: boolean;
  onIncludeInactiveChange: (includeInactive: boolean) => void;
  pageView: PageView;
  pageMeta: PageNavMeta | null;
  onChangePage: (page: number) => void;
  selectedCodeValueId: number | null;
  onSelect: (codeValueId: number) => void;
  onEdit: (codeValueId: number) => void;
  onDeactivate: (codeValueId: number) => void;
  addAction: ReactNode;
  loadError: ReactNode;
}

const formatPeriod = (from: string | null | undefined, to: string | null | undefined): string => {
  const empty = t.values.empty;

  if ((from ?? '') === '' && (to ?? '') === '') return empty;

  return t.values.period(from ?? empty, to ?? empty);
};

export const CodeValueListPane = ({
  codeValues,
  isLoading,
  isGroupSelected,
  includeInactive,
  onIncludeInactiveChange,
  pageView,
  pageMeta,
  onChangePage,
  selectedCodeValueId,
  onSelect,
  onEdit,
  onDeactivate,
  addAction,
  loadError,
}: CodeValueListPaneProps) => {
  const rows = sortForDisplay(codeValues);

  const baseColumns: Column<CodeValue>[] = [
    {
      key: 'code',
      header: t.fields.code,
      width: '140px',
      render: (row) => (
        <button
          type="button"
          className="users-roles-row-pick"
          aria-current={row.codeValueId === selectedCodeValueId ? 'true' : undefined}
          onClick={() => onSelect(row.codeValueId)}
        >
          {row.code}
        </button>
      ),
    },
    {
      key: 'codeName',
      header: t.fields.codeName,
      render: (row) => <UsageName isActive={row.isActive}>{row.codeName}</UsageName>,
    },
    {
      key: 'displayOrder',
      header: t.fields.displayOrder,
      width: '104px',
      align: 'end',
      render: (row) => String(row.displayOrder),
    },
    {
      key: 'effectivePeriod',
      header: t.fields.effectivePeriod,
      align: 'center',
      width: '180px',
      render: (row) => formatPeriod(row.effectiveFrom, row.effectiveTo),
    },
    {
      key: 'manage',
      header: t.fields.manage,
      align: 'center',
      width: '190px',
      render: (row) => (
        <span className="common-code-value-actions">
          <Button
            variant="outlined"
            size="sm"
            leadingIcon={<Icon name="block" size={16} aria-hidden />}
            disabled={!row.isActive}
            title={row.isActive ? undefined : t.actionReasons.deactivateAlreadyDone}
            aria-label={`${row.code} ${messages.common.deactivate}`}
            onClick={(event) => {
              event.stopPropagation();
              onDeactivate(row.codeValueId);
            }}
          >
            {messages.common.deactivate}
          </Button>
          <Button
            variant="outlined"
            size="sm"
            leadingIcon={<Icon name="edit" size={16} aria-hidden />}
            aria-label={`${row.code} ${t.actions.edit}`}
            onClick={(event) => {
              event.stopPropagation();
              onEdit(row.codeValueId);
            }}
          >
            {t.actions.edit}
          </Button>
        </span>
      ),
    },
  ];
  const ordered = useColumnOrder('omf-mes:common-code:columns:code-values:order', baseColumns);
  const resizable = useColumnWidths('omf-mes:common-code:columns:code-values:v3', ordered);
  const fit = useFitColumns(resizable.columns);

  const emptySlot = ((): ReactNode => {
    if (pageView.isBeyondLast) {
      return (
        <EmptyState
          size="sm"
          live
          title={t.empty.beyondLastTitle}
          description={t.empty.beyondLastDescription}
        />
      );
    }

    if (!includeInactive) {
      return (
        <EmptyState
          size="sm"
          live
          title={t.empty.noMatchTitle}
          description={t.empty.noMatchDescription}
        />
      );
    }

    return (
      <EmptyState size="sm" live title={t.empty.noneTitle} description={t.empty.noneDescription} />
    );
  })();

  const listSlot = (): ReactNode => {
    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading.list}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <>
        <div
          ref={fit.ref}
          className="users-roles-list inspection-queue-table"
          style={resizable.style}
          onClick={(event) => {
            const target = event.target;
            if (!(target instanceof Element)) return;
            if (target.closest('button, a, input, select, textarea') !== null) return;
            target
              .closest('tbody tr')
              ?.querySelector<HTMLButtonElement>('.users-roles-row-pick')
              ?.click();
          }}
        >
          <Table
            density="compact"
            columns={fit.columns}
            rows={rows}
            getRowId={(row) => String(row.codeValueId)}
            empty={emptySlot}
          />
        </div>
        {pageMeta !== null && (
          <div role="group" aria-label={t.pageNavLabel}>
            <PageNav meta={pageMeta} buttonSize="md" onChangePage={onChangePage} />
          </div>
        )}
      </>
    );
  };

  if (!isGroupSelected) {
    return (
      <section className="pane" aria-label={t.paneTitle}>
        <EmptyState size="sm" title={t.empty.groupNotSelected} />
        <div className="filter-bar">{addAction}</div>
      </section>
    );
  }

  return (
    <section className="pane" aria-label={t.paneTitle}>
      {pageView.totalPages > 1 && (
        <div className="banner-slot">
          <AlertBanner variant="info">{t.notices.sortWithinPage}</AlertBanner>
        </div>
      )}

      {hasDuplicateDisplayOrder(rows) && (
        <div className="banner-slot">
          <AlertBanner variant="warning">{t.notices.duplicateDisplayOrder}</AlertBanner>
        </div>
      )}

      <h3 className="pane-title">{t.listTitle}</h3>

      <div className="filter-bar common-code-detail-filter">
        <div className="field-cell">
          <Checkbox
            checked={includeInactive}
            onChange={(event) => onIncludeInactiveChange(event.target.checked)}
          >
            {messages.common.includeInactive}
          </Checkbox>
        </div>
        {addAction}
      </div>

      {listSlot()}
    </section>
  );
};
