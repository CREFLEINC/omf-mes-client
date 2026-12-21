import { Button, Chip, type Column, EmptyState, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { itemSpecColumn } from '../../patterns/item-spec';
import { ListTable } from '../../patterns/list-table';

import { DEFAULT_PLAN_FILTERS, inspectionTypeLabel } from './code-options';
import { hasAnyFilter } from './filters';
import { AutoRequestHeader } from './oqc-auto-request';
import { resolveVersionStatus } from './plan-version-status';
import { PageNav, type PageNavMeta, type PageSize } from '../../patterns/page-nav';
import type { PageView } from './pagination';
import type { ItemNameParts } from './queries';
import type { InspectionPlan, PlanFilters } from './types';
import { PaneEmptyIcon } from '../../patterns/pane-empty-icon';

const t = messages.inspectionStandard;

export interface PlanListPaneProps {
  head?: ReactNode;
  plans: InspectionPlan[];
  isLoading: boolean;
  appliedFilters: PlanFilters;
  onApplyFilters: (next: PlanFilters) => void;
  pageView: PageView;
  pageMeta: PageNavMeta;
  onChangePageSize: (size: PageSize) => void;
  onChangePage: (page: number) => void;
  selectedPlanId: number | null;
  onSelect: (inspectionPlanId: number) => void;
  loadError: ReactNode;
  itemPartsOf: (itemId: number | null | undefined) => ItemNameParts | null;
  versionStatusOf?: (inspectionPlanId: number) => string | null | undefined;
  autoRequestOf?: ((row: InspectionPlan) => ReactNode) | null;
}

export const PlanListPane = ({
  plans,
  isLoading,
  appliedFilters,
  onApplyFilters,
  pageView,
  pageMeta,
  onChangePageSize,
  onChangePage,
  selectedPlanId,
  onSelect,
  loadError,
  itemPartsOf,
  versionStatusOf,
  autoRequestOf,
  head,
}: PlanListPaneProps) => {
  const columns: Column<InspectionPlan>[] = [
    {
      key: 'inspectionTypeCode',
      align: 'center',
      header: t.fields.inspectionType,
      width: '136px',
      render: (row) => inspectionTypeLabel(row.inspectionTypeCode),
    },
    {
      key: 'itemCode',
      header: t.listColumns.itemCode,
      width: '160px',
      render: (row) => {
        const code = itemPartsOf(row.itemId)?.code ?? null;
        return code === null ? (
          t.values.empty
        ) : (
          <CutHint className="cut-hint-text" text={code}>
            {code}
          </CutHint>
        );
      },
    },
    {
      key: 'itemName',
      header: t.listColumns.itemName,
      render: (row) => {
        const parts = itemPartsOf(row.itemId);
        if (parts === null) return t.values.allItems;
        return (
          <CutHint className="cut-hint-text" text={parts.name}>
            {parts.name}
          </CutHint>
        );
      },
    },
    itemSpecColumn((row) => ({ itemId: row.itemId })),
    {
      key: 'versionStatus',
      header: t.listColumns.versionStatus,
      width: '120px',
      render: (row) => {
        const code = versionStatusOf?.(row.inspectionPlanId);
        if (code === undefined) return '';
        if (code === null) return t.values.empty;
        const status = resolveVersionStatus(code);
        return (
          <Chip variant="status" size="sm" status={status.tone}>
            {status.label}
          </Chip>
        );
      },
    },
    {
      key: 'isActive',
      header: t.listColumns.active,
      width: '96px',
      render: (row) => (
        <Chip variant="status" size="sm" status={row.isActive ? 'success' : 'idle'}>
          {row.isActive ? t.detail.chipActive : t.detail.chipInactive}
        </Chip>
      ),
    },
    ...(autoRequestOf === undefined || autoRequestOf === null
      ? []
      : [
          {
            key: 'oqcAutoRequest',
            align: 'center' as const,
            header: <AutoRequestHeader />,
            width: '120px',
            render: autoRequestOf,
          },
        ]),
  ];

  const emptySlot = ((): ReactNode => {
    if (pageView.isBeyondLast) {
      return (
        <EmptyState
          size="sm"
          live
          title={t.empty.beyondLastTitle}
          description={t.empty.beyondLastDescription}
          action={
            <Button variant="outlined" onClick={() => onChangePage(1)}>
              {t.actions.goFirstPage}
            </Button>
          }
        />
      );
    }

    if (hasAnyFilter(appliedFilters)) {
      return (
        <EmptyState
          size="sm"
          live
          icon={<PaneEmptyIcon name="assignment" />}
          title={t.empty.planNoMatchTitle}
          description={t.empty.planNoMatchDescription}
          action={
            <Button variant="outlined" onClick={() => onApplyFilters(DEFAULT_PLAN_FILTERS)}>
              {messages.common.reset}
            </Button>
          }
        />
      );
    }

    return (
      <EmptyState
        size="sm"
        live
        icon={<PaneEmptyIcon name="assignment" />}
        title={t.empty.planNoneTitle}
        description={t.empty.planNoneDescription}
      />
    );
  })();

  const listSlot = (): ReactNode => {
    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading.plans}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <ListTable
        label={t.panes.plan}
        storageKey="omf-mes:inspection-standard:columns:plans:v2"
        orderKey="omf-mes:inspection-standard:columns:plans:order"
        className="inspection-standard-plan-list"
        fitContent
        columns={columns}
        rows={plans}
        getRowId={(row) => String(row.inspectionPlanId)}
        pick={{
          currentId: selectedPlanId === null ? null : String(selectedPlanId),
          onPick: (row) => onSelect(row.inspectionPlanId),
          label: (row) =>
            t.values.planRowLabel(
              inspectionTypeLabel(row.inspectionTypeCode),
              row.inspectionPlanName,
            ),
        }}
        empty={emptySlot}
      />
    );
  };

  return (
    <section className="pane inspection-standard-list-pane" aria-label={t.panes.plan}>
      {head}
      {listSlot()}

      {(loadError === null || loadError === undefined) && !isLoading && (
        <PageNav
          meta={pageMeta}
          buttonSize="md"
          onChangePage={onChangePage}
          onChangeSize={onChangePageSize}
        />
      )}
    </section>
  );
};
