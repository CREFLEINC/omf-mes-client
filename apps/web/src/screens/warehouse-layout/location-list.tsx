import { Chip, EmptyState, IconButton, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useMemo, type ReactNode } from 'react';

import { BoardTable, BoardTablePickButton } from '../../patterns/board-table';
import {
  buildLocationRows,
  locationShownName,
  parentLocationIds,
  type LocationTreeRow,
} from '../../patterns/location-tree';
import {
  LocationTreeCell,
  LocationTreeHeader,
  levelNameOf,
} from '../../patterns/location-tree-cell';
import { OneLine } from '../../patterns/po-board';
import { isPlaceable } from './placeable';
import type { LocationView } from './types';

const t = messages.warehouseLayout;

export interface LocationListProps {
  locations: LocationView[];
  isPlaced: (locationId: number) => boolean;
  selectedLocationId: number | null;
  onPick: (locationId: number) => void;
  onUnpick?: () => void;
  expandedIds: ReadonlySet<number>;
  onExpandedChange: (ids: ReadonlySet<number>) => void;
  empty?: ReactNode;
  compact?: boolean;
  onEditAlias?: (location: LocationView) => void;
}

const WIDTHS = {
  regular: { code: '280px', level: '88px', placed: '80px', min: '540px' },
  compact: { code: '', level: '84px', placed: '100px', min: '0px' },
} as const;

export const LocationList = ({
  locations,
  isPlaced,
  selectedLocationId,
  onPick,
  onUnpick,
  expandedIds,
  onExpandedChange,
  empty,
  compact = false,
  onEditAlias,
}: LocationListProps) => {
  const widths = compact ? WIDTHS.compact : WIDTHS.regular;
  const treeRows = useMemo(
    () => buildLocationRows(locations, expandedIds),
    [locations, expandedIds],
  );

  const toggleExpand = (locationId: number): void => {
    const next = new Set(expandedIds);
    if (next.has(locationId)) {
      next.delete(locationId);
    } else {
      next.add(locationId);
    }
    onExpandedChange(next);
  };

  const nameCell = (row: LocationTreeRow) =>
    onEditAlias === undefined ? (
      <OneLine text={locationShownName(row.location)} />
    ) : (
      <div className="layout-alias-cell">
        <OneLine text={locationShownName(row.location)} />
        <IconButton
          size="sm"
          icon="edit"
          aria-label={messages.warehouseLocation.aliasEdit.edit(row.location.locationCode)}
          onClick={() => {
            onEditAlias(row.location);
          }}
        />
      </div>
    );

  const compactLocationColumn: Column<LocationTreeRow> = {
    key: 'location',
    header: (
      <LocationTreeHeader
        rows={treeRows}
        expandedIds={expandedIds}
        onCollapseAll={() => {
          onExpandedChange(new Set());
        }}
        onExpandAll={() => {
          onExpandedChange(parentLocationIds(locations));
        }}
      >
        {t.editor.location}
      </LocationTreeHeader>
    ),
    render: (row) => (
      <LocationTreeCell
        row={row}
        expanded={expandedIds.has(row.location.locationId)}
        onToggle={toggleExpand}
      >
        <BoardTablePickButton
          id={String(row.location.locationId)}
          label={row.location.locationCode}
          current={selectedLocationId === row.location.locationId}
        >
          <span className="layout-location-name">{locationShownName(row.location)}</span>
          <span className="layout-location-code">{row.location.locationCode}</span>
        </BoardTablePickButton>
        {onEditAlias !== undefined && (
          <IconButton
            size="sm"
            icon="edit"
            aria-label={messages.warehouseLocation.aliasEdit.edit(row.location.locationCode)}
            onClick={() => {
              onEditAlias(row.location);
            }}
          />
        )}
      </LocationTreeCell>
    ),
  };

  const columns: Column<LocationTreeRow>[] = [
    ...(compact ? [compactLocationColumn] : []),
    ...(compact
      ? []
      : [
          {
            key: 'code',
            header: (
              <LocationTreeHeader
                rows={treeRows}
                expandedIds={expandedIds}
                onCollapseAll={() => {
                  onExpandedChange(new Set());
                }}
                onExpandAll={() => {
                  onExpandedChange(parentLocationIds(locations));
                }}
              >
                {t.locations.code}
              </LocationTreeHeader>
            ),
            width: widths.code,
            render: (row) => (
              <LocationTreeCell
                row={row}
                expanded={expandedIds.has(row.location.locationId)}
                onToggle={toggleExpand}
              >
                <BoardTablePickButton
                  id={String(row.location.locationId)}
                  label={row.location.locationCode}
                  current={selectedLocationId === row.location.locationId}
                >
                  {row.location.locationCode}
                </BoardTablePickButton>
              </LocationTreeCell>
            ),
          } as Column<LocationTreeRow>,
          {
            key: 'name',
            header: t.locations.name,
            render: nameCell,
          },
        ]),
    {
      key: 'level',
      header: t.locations.level,
      align: 'center',
      width: widths.level,
      render: (row) => {
        const level = levelNameOf(row.location) ?? messages.common.reference.empty;

        return compact ? <OneLine text={level} /> : level;
      },
    },
    {
      key: 'placed',
      header: t.locations.placed,
      align: 'center',
      width: widths.placed,
      render: (row) =>
        !isPlaceable(row.location) ? null : isPlaced(row.location.locationId) ? (
          <Chip size="sm" status="success">
            {t.locations.onMap}
          </Chip>
        ) : (
          <Chip size="sm">{t.locations.notOnMap}</Chip>
        ),
    },
  ];

  return (
    <BoardTable
      label={t.panes.locations}
      className="location-tree-table"
      columns={columns}
      rows={treeRows}
      getRowId={(row) => String(row.location.locationId)}
      widthKey={
        compact
          ? 'omf-mes:warehouse-layout:editor-location-tree-widths:v4'
          : 'omf-mes:warehouse-layout:location-tree-widths'
      }
      minWidth={widths.min}
      pick={{
        label: (row) => row.location.locationCode,
        currentId: selectedLocationId === null ? null : String(selectedLocationId),
        onPick: (row) => {
          onPick(row.location.locationId);
        },
        ...(onUnpick === undefined ? {} : { onUnpick }),
      }}
      empty={empty ?? <EmptyState size="sm" live title={t.locations.emptyTitle} />}
    />
  );
};
