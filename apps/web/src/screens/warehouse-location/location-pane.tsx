import {
  Button,
  type Column,
  EmptyState,
  Icon,
  IconButton,
  Radio,
  RadioGroup,
  SearchInput,
  SkeletonText,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type ReactNode, useId, useState } from 'react';
import { Link } from 'react-router';

import { ListTable } from '../../patterns/list-table';
import { PageNav } from '../../patterns/page-nav';
import { locationShownName, type LocationTreeRow } from '../../patterns/location-tree';
import {
  LocationTreeCell,
  LocationTreeHeader,
  levelNameOf,
} from '../../patterns/location-tree-cell';
import { OneLine } from '../../patterns/po-board';
import { UsageChip } from '../../patterns/usage-chip';
import { AliasInlineEdit } from './alias-inline-edit';
import type { LocationViewMode } from './leaf-rows';
import type { Location } from './types';

export interface LocationPaneProps {
  countText?: string | null;
  rows: LocationTreeRow[];
  isLoading: boolean;
  expandedIds: ReadonlySet<number>;
  onToggleExpand: (locationId: number) => void;
  onCollapseAll: () => void;
  onExpandAll: () => void;
  selectedIds: string[];
  onSelectionChange: (ids: string[]) => void;
  filterText: string;
  onFilterTextChange: (value: string) => void;
  canAddRoot: boolean;
  addRootDisabledReason: string;
  canAddChild: boolean;
  onAddChild: () => void;
  canPrintLabels: boolean;
  isPrintingLabels: boolean;
  onPrintLabels: () => void;
  onEdit: (location: Location) => void;
  actionBanner: ReactNode;
  loadError: ReactNode;
  canEditAlias?: boolean;
  canBulkCreate?: boolean;
  onBulkCreate?: () => void;
  viewMode?: LocationViewMode;
  onViewModeChange?: (mode: LocationViewMode) => void;
  layoutHrefOf?: (location: Location) => string | null;
  parentPathOf?: (location: Location) => string;
  pageResetKey?: string;
  exportCount?: number;
  isExporting?: boolean;
  onExport?: () => void;
}

export const LOCATION_PAGE_SIZES = [100, 500, 1000] as const;
type LocationPageSize = (typeof LOCATION_PAGE_SIZES)[number];

const t = messages.warehouseLocation;

export const LOCATION_TABLE_MIN_WIDTH = '736px';

const aliasOf = (location: Location): string => {
  const alias = location.aliasName?.trim() ?? '';

  return alias === location.locationCode ? '' : alias;
};

export const LocationPane = ({
  countText = null,
  rows,
  isLoading,
  expandedIds,
  onToggleExpand,
  onCollapseAll,
  onExpandAll,
  selectedIds,
  onSelectionChange,
  filterText,
  onFilterTextChange,
  canAddRoot,
  addRootDisabledReason,
  canAddChild,
  onAddChild,
  canPrintLabels,
  isPrintingLabels,
  onPrintLabels,
  onEdit,
  actionBanner,
  loadError,
  canEditAlias = false,
  canBulkCreate = false,
  onBulkCreate,
  viewMode = 'tree',
  onViewModeChange,
  parentPathOf,
  layoutHrefOf,
  pageResetKey = '',
  exportCount = 0,
  isExporting = false,
  onExport,
}: LocationPaneProps) => {
  const addRootNoteId = useId();
  const exportNoteId = useId();
  const viewLabelId = useId();
  const viewName = useId();
  const isLeafView = viewMode === 'leaf';
  const [aliasEditingId, setAliasEditingId] = useState<number | null>(null);
  const [pageSize, setPageSize] = useState<LocationPageSize>(LOCATION_PAGE_SIZES[0]);
  const [paging, setPaging] = useState({ key: pageResetKey, page: 1 });

  if (paging.key !== pageResetKey) setPaging({ key: pageResetKey, page: 1 });

  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = Math.min(paging.key === pageResetKey ? paging.page : 1, totalPages);
  const pageRows =
    rows.length <= pageSize ? rows : rows.slice((page - 1) * pageSize, page * pageSize);
  const handleSelectionChange = (next: string[]): void => {
    if (pageRows === rows) {
      onSelectionChange(next);
      return;
    }
    const pageIds = new Set(pageRows.map((row) => String(row.location.locationId)));
    onSelectionChange([
      ...selectedIds.filter((id) => !pageIds.has(id)),
      ...next.filter((id) => pageIds.has(id)),
    ]);
  };

  const columns: Column<LocationTreeRow>[] = [
    {
      key: 'locationCode',
      header: (
        <LocationTreeHeader
          rows={rows}
          expandedIds={expandedIds}
          onCollapseAll={onCollapseAll}
          onExpandAll={onExpandAll}
        >
          {t.fields.locationCode}
        </LocationTreeHeader>
      ),
      width: '212px',
      render: (row) => (
        <LocationTreeCell
          row={row}
          expanded={expandedIds.has(row.location.locationId)}
          onToggle={onToggleExpand}
        >
          <button type="button" className="link-cell" onClick={() => onEdit(row.location)}>
            {aliasOf(row.location) === '' ? row.location.locationCode : aliasOf(row.location)}
          </button>
          {row.location.itemRestricted && (
            <span
              className="location-restricted-icon"
              role="img"
              aria-label={t.itemsSection.restricted}
              title={t.itemsSection.restricted}
            >
              <Icon name="lock" size={16} aria-hidden="true" />
            </span>
          )}
        </LocationTreeCell>
      ),
    },
    ...(isLeafView && parentPathOf !== undefined
      ? [
          {
            key: 'parentPath',
            header: t.view.parentPath,
            width: '200px',
            render: (row: LocationTreeRow) => <OneLine text={parentPathOf(row.location)} />,
          },
        ]
      : []),
    {
      key: 'locationName',
      header: t.fields.aliasName,
      align: 'center',
      render: (row) =>
        aliasEditingId === row.location.locationId ? (
          <AliasInlineEdit location={row.location} onClose={() => setAliasEditingId(null)} />
        ) : (
          <div className="location-alias-cell">
            <OneLine text={locationShownName(row.location)} />
            {canEditAlias && (
              <IconButton
                size="sm"
                icon="edit"
                aria-label={t.aliasEdit.edit(row.location.locationCode)}
                onClick={() => setAliasEditingId(row.location.locationId)}
              />
            )}
          </div>
        ),
    },
    {
      key: 'locationLevel',
      header: t.fields.locationLevel,
      align: 'center',
      width: '84px',
      render: (row) => levelNameOf(row.location) ?? messages.common.reference.empty,
    },
    ...(layoutHrefOf === undefined
      ? []
      : [
          {
            key: 'layout',
            header: t.layoutLink.header,
            align: 'center' as const,
            width: '64px',
            render: (row: LocationTreeRow) => {
              const href = layoutHrefOf(row.location);
              return href === null ? (
                <span className="location-layout-none">{messages.common.reference.empty}</span>
              ) : (
                <Link
                  to={href}
                  className="location-layout-link"
                  aria-label={t.layoutLink.label(row.location.locationCode)}
                  title={t.layoutLink.label(row.location.locationCode)}
                >
                  <Icon name="open_in_new" size={18} aria-hidden="true" />
                </Link>
              );
            },
          },
        ]),
    {
      key: 'isActive',
      header: t.fields.isActive,
      width: '88px',
      align: 'center',
      render: (row) => <UsageChip isActive={row.location.isActive} />,
    },
  ];

  const emptySlot = isLeafView ? (
    <EmptyState size="sm" live title={t.view.emptyLeaf} />
  ) : filterText === '' ? (
    <EmptyState
      size="sm"
      live
      title={t.empty.locationNoneTitle}
      description={canAddRoot ? t.empty.locationNoneDescription : addRootDisabledReason}
    />
  ) : (
    <EmptyState
      size="sm"
      live
      title={t.empty.locationNoMatchTitle}
      description={t.empty.locationNoMatchDescription}
    />
  );

  const listSlot = (): ReactNode => {
    if (loadError !== null && loadError !== undefined) return loadError;

    if (isLoading) {
      return (
        <div role="status" aria-label={t.loading.locations}>
          <SkeletonText lines={3} />
        </div>
      );
    }

    return (
      <ListTable
        label={t.sections.location}
        className="location-tree-table warehouse-location-location-table"
        columns={columns}
        rows={pageRows}
        getRowId={(row) => String(row.location.locationId)}
        storageKey="omf-mes:warehouse-location:location-widths:v2"
        minWidth={LOCATION_TABLE_MIN_WIDTH}
        check={{ ids: selectedIds, onChange: handleSelectionChange }}
        empty={emptySlot}
      />
    );
  };

  return (
    <section aria-label={t.sections.location}>
      {actionBanner}
      <div className="filter-bar warehouse-location-location-toolbar">
        <div className="filter-field-surface warehouse-location-search">
          <SearchInput
            aria-label={t.filters.locationSearchLabel}
            placeholder={t.filters.locationSearchPlaceholder}
            value={filterText}
            onChange={(event) => onFilterTextChange(event.target.value)}
            onClear={() => onFilterTextChange('')}
            clearLabel={messages.common.clear}
          />
        </div>
        {onViewModeChange !== undefined && (
          <div className="warehouse-location-view" role="group" aria-labelledby={viewLabelId}>
            <span className="field-label" id={viewLabelId}>
              {t.view.label}
            </span>
            <RadioGroup
              name={viewName}
              orientation="horizontal"
              value={viewMode}
              aria-labelledby={viewLabelId}
              onChange={(value) => onViewModeChange(value === 'leaf' ? 'leaf' : 'tree')}
            >
              <Radio value="tree">{t.view.tree}</Radio>
              <Radio value="leaf">{t.view.leaf}</Radio>
            </RadioGroup>
          </div>
        )}
      </div>

      <div className="warehouse-location-list-head">
        {selectedIds.length > 0 ? (
          <div className="location-selection-bar" role="toolbar" aria-label={t.selection.label}>
            <span className="location-selection-count">
              {t.selection.count(selectedIds.length)}
            </span>
            {canAddChild && (
              <Button size="sm" leadingIcon={<Icon name="add" size={18} />} onClick={onAddChild}>
                {t.actions.addRack}
              </Button>
            )}
            {(canPrintLabels || isPrintingLabels) && (
              <Button
                size="sm"
                variant="outlined"
                leadingIcon={<Icon name="print" size={18} />}
                disabled={isPrintingLabels}
                loading={isPrintingLabels}
                onClick={onPrintLabels}
              >
                {t.actions.printLabels}
              </Button>
            )}
            <Button size="sm" variant="text" onClick={() => onSelectionChange([])}>
              {t.selection.clear}
            </Button>
          </div>
        ) : (
          countText !== null && (
            <p className="warehouse-location-count" aria-label={t.warehouseInfo.countLabel}>
              {countText}
            </p>
          )
        )}
        <div className="warehouse-location-list-actions">
          {onExport !== undefined && (
            <div className="warehouse-location-export">
              <Button
                size="sm"
                variant="outlined"
                leadingIcon={<Icon name="download" size={18} />}
                disabled={isLoading || exportCount === 0 || isExporting}
                loading={isExporting}
                aria-describedby={!isLoading && exportCount === 0 ? exportNoteId : undefined}
                onClick={onExport}
              >
                {t.excel.button}
              </Button>
              {!isLoading && exportCount === 0 && (
                <span id={exportNoteId} className="visually-hidden">
                  {t.excel.emptyReason}
                </span>
              )}
            </div>
          )}
          {canBulkCreate && (
            <div className="warehouse-location-location-create">
              <Button
                size="sm"
                leadingIcon={<Icon name="library_add" size={18} />}
                disabled={!canAddRoot}
                aria-describedby={canAddRoot ? undefined : addRootNoteId}
                onClick={onBulkCreate}
              >
                {t.bulkCreate.open}
              </Button>
              {!canAddRoot && (
                <span id={addRootNoteId} className="field-note warehouse-location-inline-note">
                  {addRootDisabledReason}
                </span>
              )}
            </div>
          )}
        </div>
      </div>
      {listSlot()}
      {!isLoading &&
        (loadError === null || loadError === undefined) &&
        rows.length > LOCATION_PAGE_SIZES[0] && (
          <PageNav<LocationPageSize>
            meta={{ page, size: pageSize, total: rows.length }}
            sizes={LOCATION_PAGE_SIZES}
            onChangePage={(next) => {
              setPaging({ key: pageResetKey, page: next });
            }}
            onChangeSize={(size) => {
              setPageSize(size);
              setPaging({ key: pageResetKey, page: 1 });
            }}
          />
        )}
    </section>
  );
};
