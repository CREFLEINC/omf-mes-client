import { Icon, IconButton } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import type { LocationLevelCode } from './location-level';
import type { LocationTreeRow } from './location-tree';
import { isPutawayStaging, isSystemLocation, SYSTEM_LOCATION_ROLE } from './system-location';

type Location = components['schemas']['Location'];

const t = messages.warehouseLocation;

const INDENT_PX = 20;

const LEVEL_ICONS: Record<LocationLevelCode, string> = {
  ZONE: 'grid_view',
  RACK: 'shelves',
  LEVEL: 'layers',
  CELL: 'crop_square',
};

type LevelSubject = Pick<Location, 'locationLevelCode' | 'systemRoleCode'>;

export const levelIconOf = (location: LevelSubject): { name: string; tone: string } => {
  if (isPutawayStaging(location)) return { name: 'move_to_inbox', tone: 'system' };
  if (isSystemLocation(location)) return { name: 'warehouse', tone: 'system' };
  const level = location.locationLevelCode;
  return level === null || level === undefined
    ? { name: 'place', tone: 'none' }
    : { name: LEVEL_ICONS[level], tone: level.toLowerCase() };
};

export const levelNameOf = (location: LevelSubject): string | null => {
  if (location.systemRoleCode === SYSTEM_LOCATION_ROLE.putawayStaging) {
    return t.values.systemRoles.PUTAWAY_STAGING;
  }
  if (location.systemRoleCode === SYSTEM_LOCATION_ROLE.warehouseWhole) {
    return t.values.systemRoles.WAREHOUSE_WHOLE;
  }
  const level = location.locationLevelCode;
  return level === null || level === undefined ? null : t.values.locationLevels[level];
};

export interface LocationTreeHeaderProps {
  rows: readonly LocationTreeRow[];
  expandedIds: ReadonlySet<number>;
  onCollapseAll: () => void;
  onExpandAll: () => void;
  children: ReactNode;
}

export const LocationTreeHeader = ({
  rows,
  expandedIds,
  onCollapseAll,
  onExpandAll,
  children,
}: LocationTreeHeaderProps) => {
  const anyExpanded = rows.some(
    (row) => row.hasChildren && expandedIds.has(row.location.locationId),
  );
  const label = anyExpanded ? t.locationTable.collapseAll : t.locationTable.expandAll;

  return (
    <span className="tree-toggle-header">
      <IconButton
        size="sm"
        icon={anyExpanded ? 'unfold_less' : 'unfold_more'}
        aria-label={label}
        title={label}
        disabled={!rows.some((row) => row.hasChildren)}
        onClick={anyExpanded ? onCollapseAll : onExpandAll}
      />
      {children}
    </span>
  );
};

export interface LocationTreeCellProps {
  row: LocationTreeRow;
  expanded: boolean;
  onToggle: (locationId: number) => void;
  children: ReactNode;
}

export const LocationTreeCell = ({ row, expanded, onToggle, children }: LocationTreeCellProps) => {
  const icon = levelIconOf(row.location);

  return (
    <div
      className="tree-toggle"
      data-depth={row.depth}
      style={{ paddingLeft: `${String(row.depth * INDENT_PX)}px` }}
    >
      {row.hasChildren ? (
        <IconButton
          size="sm"
          icon={expanded ? 'expand_more' : 'chevron_right'}
          aria-label={expanded ? t.locationTable.collapse : t.locationTable.expand}
          aria-expanded={expanded}
          onClick={() => {
            onToggle(row.location.locationId);
          }}
        />
      ) : (
        <span aria-hidden="true" className="location-tree-spacer" />
      )}
      <Icon
        name={icon.name}
        size={18}
        className={`location-level-icon is-${icon.tone}`}
        aria-hidden="true"
      />
      {children}
    </div>
  );
};
