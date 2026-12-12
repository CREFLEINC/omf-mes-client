import { Chip, EmptyState, IconButton, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useMemo, type ReactNode } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { ListTable } from '../../patterns/list-table';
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
import { ROW_PICK_CLASS } from '../../patterns/row-pick';
import type { StatusWord } from '../../patterns/status-words';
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

export const PLACED_WORDS: Record<'onMap' | 'notOnMap', StatusWord> = {
  onMap: 'Placed',
  notOnMap: 'Unplaced',
};

const WIDTHS = {
  regular: { code: '280px', level: '88px', placed: '84px', min: '540px' },
  compact: { level: '84px', placed: '100px', min: '0px' },
} as const;

const ShownName = ({ text }: { text: string }) => (
  <CutHint className="cut-hint-text" text={text}>
    {text}
  </CutHint>
);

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

  const pickButton = (row: LocationTreeRow, children: ReactNode) => {
    const locationId = row.location.locationId;
    const current = selectedLocationId === locationId;

    return (
      <button
        type="button"
        className={ROW_PICK_CLASS}
        aria-current={current ? 'true' : undefined}
        aria-label={row.location.locationCode}
        onClick={() => {
          if (current && onUnpick !== undefined) onUnpick();
          else onPick(locationId);
        }}
      >
        {children}
      </button>
    );
  };

  const nameCell = (row: LocationTreeRow) =>
    onEditAlias === undefined ? (
      <ShownName text={locationShownName(row.location)} />
    ) : (
      <div className="layout-alias-cell">
        <ShownName text={locationShownName(row.location)} />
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
        {pickButton(
          row,
          <>
            <span className="layout-location-name">{locationShownName(row.location)}</span>
            <span className="layout-location-code">{row.location.locationCode}</span>
          </>,
        )}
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
            width: WIDTHS.regular.code,
            render: (row) => (
              <LocationTreeCell
                row={row}
                expanded={expandedIds.has(row.location.locationId)}
                onToggle={toggleExpand}
              >
                {pickButton(row, row.location.locationCode)}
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

        return compact ? <ShownName text={level} /> : level;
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
            {PLACED_WORDS.onMap}
          </Chip>
        ) : (
          <Chip size="sm">{PLACED_WORDS.notOnMap}</Chip>
        ),
    },
  ];

  return (
    <ListTable
      label={t.panes.locations}
      storageKey={
        compact
          ? 'omf-mes:warehouse-layout:editor-location-tree-widths:v4'
          : 'omf-mes:warehouse-layout:location-tree-widths'
      }
      className="location-tree-table"
      columns={columns}
      rows={treeRows}
      getRowId={(row) => String(row.location.locationId)}
      minWidth={widths.min}
      empty={empty ?? <EmptyState size="sm" live title={t.locations.emptyTitle} />}
    />
  );
};
