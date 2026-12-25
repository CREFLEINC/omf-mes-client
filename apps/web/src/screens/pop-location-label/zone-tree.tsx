import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { PuIcon } from '../../patterns/pop-uniform';
import { idsOf, type PlacedLocation, type ZoneGroup } from './location-layout';

const t = messages.popLocationLabel;

export const WHOLE_WAREHOUSE = 'all';

export const zoneNameOf = (zone: ZoneGroup): string =>
  zone.name === null ? t.zone.none : t.zone.name(zone.name);

const isIn = (place: PlacedLocation, scope: string): boolean =>
  place.zone.key === scope || place.rack.key === scope;

export const scopeIn = (places: readonly PlacedLocation[], scope: string): string =>
  places.some((place) => isIn(place, scope)) ? scope : WHOLE_WAREHOUSE;

export const placesIn = (
  places: readonly PlacedLocation[],
  scope: string,
): readonly PlacedLocation[] =>
  scope === WHOLE_WAREHOUSE ? places : places.filter((place) => isIn(place, scope));

export const ZoneTree = ({
  zones,
  scope,
  onScope,
}: {
  zones: readonly ZoneGroup[];
  scope: string;
  onScope: (key: string) => void;
}) => {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const node = (key: string, name: string, code: string | null, count: number) => (
    <button
      type="button"
      aria-pressed={scope === key}
      onClick={() => {
        onScope(key);
      }}
    >
      <span className="psi-tree-name">{name}</span>
      {code === null ? null : <span className="psi-note">{code}</span>}
      <span className="psi-tree-count">{count}</span>
    </button>
  );

  return (
    <ul className="psi-tree" aria-label={t.zone.heading}>
      <li>
        {node(
          WHOLE_WAREHOUSE,
          t.zone.all,
          null,
          zones.reduce((sum, zone) => sum + idsOf(zone.racks).length, 0),
        )}
      </li>
      {zones.map((zone) => {
        const racks = zone.racks.filter((rack) => rack.kind === 'rack');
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
              <span className="psi-tree-name">{zoneNameOf(zone)}</span>
              <span className="psi-tree-count">{idsOf(zone.racks).length}</span>
            </button>
            {isOpen && racks.length > 0 ? (
              <ul>
                {racks.map((rack) => (
                  <li key={rack.key} className="is-child">
                    {node(rack.key, rack.name, rack.code, idsOf([rack]).length)}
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
