import type { LocationStockPlace, LocationStockZoneList } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { locationMarkerLabel } from '../../patterns/location-label';
import { PuIcon } from '../../patterns/pop-uniform';

const t = messages.popLocationLabel;

export const WHOLE_WAREHOUSE = 'all';

const UNZONED = 'none';

export interface ZoneNode {
  key: string;
  name: string;
  count: number;
  racks: readonly { key: string; name: string; count: number }[];
}

const nodeOf = (at: LocationStockPlace, count: number) => ({
  key: String(at.locationId),
  name: locationMarkerLabel(at),
  count,
});

export const zoneNameOf = (zone: LocationStockPlace): string =>
  t.zone.name(locationMarkerLabel(zone));

export const zoneNodesFrom = ({ unzonedCount, items }: LocationStockZoneList): ZoneNode[] => [
  ...(unzonedCount === 0
    ? []
    : [{ key: UNZONED, name: t.zone.none, count: unzonedCount, racks: [] }]),
  ...items.map(({ zone, locationCount, racks }) => ({
    ...nodeOf(zone, locationCount),
    name: zoneNameOf(zone),
    racks: racks.map((each) => nodeOf(each.rack, each.locationCount)),
  })),
];

export const scopeQueryOf = (scope: string): { unzoned?: boolean; scopeLocationId?: number } =>
  scope === WHOLE_WAREHOUSE
    ? {}
    : scope === UNZONED
      ? { unzoned: true }
      : { scopeLocationId: Number(scope) };

export const ZoneTree = ({
  zones,
  scope,
  onScope,
}: {
  zones: readonly ZoneNode[];
  scope: string;
  onScope: (key: string) => void;
}) => {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const node = (key: string, name: string, count: number) => (
    <button
      type="button"
      aria-pressed={scope === key}
      onClick={() => {
        onScope(key);
      }}
    >
      <span className="psi-tree-name">{name}</span>
      <span className="psi-tree-count">{count}</span>
    </button>
  );

  return (
    <ul className="psi-tree" aria-label={t.zone.heading}>
      <li>
        {node(
          WHOLE_WAREHOUSE,
          t.zone.all,
          zones.reduce((sum, zone) => sum + zone.count, 0),
        )}
      </li>
      {zones.map((zone) => {
        const { racks } = zone;
        const isOpen = openKey === zone.key;

        return (
          <li key={zone.key}>
            <button
              type="button"
              aria-pressed={scope === zone.key}
              aria-expanded={racks.length === 0 ? undefined : isOpen}
              onClick={() => {
                onScope(zone.key);
                setOpenKey(isOpen && scope === zone.key ? null : zone.key);
              }}
            >
              {racks.length === 0 ? null : <PuIcon name={isOpen ? 'chevron' : 'chevr'} />}
              <span className="psi-tree-name">{zone.name}</span>
              <span className="psi-tree-count">{zone.count}</span>
            </button>
            {isOpen && racks.length > 0 ? (
              <ul>
                {racks.map((rack) => (
                  <li key={rack.key} className="is-child">
                    {node(rack.key, rack.name, rack.count)}
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
};
