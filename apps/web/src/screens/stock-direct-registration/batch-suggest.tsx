import { locationShownName } from '@omf-mes/domain';
import { messages } from '@omf-mes/i18n';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { isSystemLocation, locationLabelWithRole } from '../../patterns/system-location';
import type { BatchField } from './batch-rows';
import type { Location, Warehouse } from './types';

const s = messages.stockDirectRegistration.batch.suggest;
const lotTypeValues = messages.stockDirectRegistration.batch.lotTypeValues;

export type SuggestField = Extract<
  BatchField,
  'itemCode' | 'lotTypeCode' | 'warehouseCode' | 'locationCode'
>;

export const isSuggestField = (field: BatchField): field is SuggestField =>
  field === 'itemCode' ||
  field === 'lotTypeCode' ||
  field === 'warehouseCode' ||
  field === 'locationCode';

const LOT_TYPE_OPTIONS: readonly SuggestOption[] = [
  { code: lotTypeValues.MATERIAL, name: '' },
  { code: lotTypeValues.PRODUCTION, name: '' },
];

export interface SuggestOption {
  code: string;
  name: string;
}

export interface SuggestQuery {
  field: SuggestField;
  text: string;
  warehouseCode: string;
}

export interface SuggestResult {
  options: SuggestOption[];
  message: string | null;
}

const SEARCH_LIMIT = 50;
const LIST_LIMIT = 50;
const SEARCH_DELAY_MS = 250;
const LIST_MAX_HEIGHT = 256;
const LIST_MIN_WIDTH = 320;

const matches = (text: string, ...values: (string | null)[]): boolean => {
  const needle = text.trim().toLowerCase();
  return needle === '' || values.some((value) => (value ?? '').toLowerCase().includes(needle));
};

const sameCode = (left: string, right: string): boolean =>
  left.trim().toLowerCase() === right.trim().toLowerCase();

const aliasOf = (location: Location): string => (location.aliasName ?? '').trim();

export const locationCellText = (location: Location): string =>
  aliasOf(location) || location.locationCode;

const nameWithoutAlias = (location: Location): string =>
  isSystemLocation(location) ? locationLabelWithRole(location) : locationShownName(location);

export const locationSuggestOptions = (locations: readonly Location[]): SuggestOption[] =>
  locations
    .filter((location) => location.isActive && location.isLeaf)
    .map((location) => {
      const alias = aliasOf(location);
      if (alias === '') return { code: location.locationCode, name: nameWithoutAlias(location) };
      const shared = locations.filter((other) => aliasOf(other) === alias).length > 1;
      return shared
        ? { code: location.locationCode, name: alias }
        : { code: alias, name: location.locationCode };
    });

const useDelayed = (value: string): string => {
  const [delayed, setDelayed] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDelayed(value), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [value]);
  return delayed;
};

export const useSuggestions = (
  query: SuggestQuery | null,
  itemTypes: readonly string[],
  warehouses: readonly Warehouse[],
): SuggestResult => {
  const { client } = useApiClient();
  const field = query?.field ?? null;
  const text = useDelayed(query?.text.trim() ?? '');
  const searched = text === '' ? {} : { q: text };
  const items = useQuery({
    queryKey: ['stock-direct-registration-batch', 'item-suggest', text, itemTypes],
    enabled: field === 'itemCode',
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/mdm/items', {
          params: {
            query: {
              ...searched,
              itemTypeCode: [...itemTypes],
              includeInactive: false,
              size: SEARCH_LIMIT,
            },
          },
          signal,
        }),
      );
      return data.items.map((item) => ({ code: item.itemCode, name: item.itemName }));
    },
  });
  const warehouse =
    field === 'locationCode' && query !== null
      ? warehouses.find((candidate) => sameCode(candidate.warehouseCode, query.warehouseCode))
      : undefined;
  const warehouseId = warehouse?.warehouseId ?? null;
  const locations = useQuery({
    queryKey: ['stock-direct-registration-batch', 'location-suggest', warehouseId, text],
    enabled: warehouseId !== null,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/mdm/locations', {
          params: {
            query: {
              warehouseId: warehouseId ?? 0,
              ...searched,
              includeInactive: false,
              size: SEARCH_LIMIT,
            },
          },
          signal,
        }),
      );
      return locationSuggestOptions(data.items);
    },
  });

  if (query === null) return { options: [], message: null };
  if (query.field === 'itemCode') {
    const options = items.data ?? [];
    if (items.data === undefined) return { options, message: s.loading };
    return { options, message: options.length === 0 ? s.empty.itemCode : null };
  }
  if (query.field === 'lotTypeCode') {
    const options = LOT_TYPE_OPTIONS.filter((option) => matches(query.text, option.code));
    return {
      options: options.length === 0 ? [...LOT_TYPE_OPTIONS] : options,
      message: null,
    };
  }
  if (query.field === 'warehouseCode') {
    const options = warehouses
      .filter((candidate) => matches(query.text, candidate.warehouseCode, candidate.warehouseName))
      .slice(0, LIST_LIMIT)
      .map((candidate) => ({ code: candidate.warehouseCode, name: candidate.warehouseName }));
    return { options, message: options.length === 0 ? s.empty.warehouseCode : null };
  }
  if (warehouse === undefined) return { options: [], message: s.needWarehouse };
  const options = locations.data ?? [];
  if (locations.data === undefined) return { options, message: s.loading };
  return { options, message: options.length === 0 ? s.empty.locationCode : null };
};

interface Place {
  left: number;
  minWidth: number;
  top?: number;
  bottom?: number;
}

const placeUnder = (anchor: Element): Place => {
  const rect = anchor.getBoundingClientRect();
  const below = window.innerHeight - rect.bottom;
  const base = { left: rect.left, minWidth: Math.max(rect.width, LIST_MIN_WIDTH) };
  return below < LIST_MAX_HEIGHT && rect.top > below
    ? { ...base, bottom: window.innerHeight - rect.top }
    : { ...base, top: rect.bottom };
};

export interface SuggestListProps {
  id: string;
  anchorId: string;
  label: string;
  result: SuggestResult;
  active: number;
  onPick: (option: SuggestOption) => void;
}

export const SuggestList = ({ id, anchorId, label, result, active, onPick }: SuggestListProps) => {
  const [place, setPlace] = useState<Place | null>(null);

  useLayoutEffect(() => {
    const update = (): void => {
      const anchor = document.getElementById(anchorId)?.closest('td');
      if (anchor !== null && anchor !== undefined) setPlace(placeUnder(anchor));
    };
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [anchorId]);

  useEffect(() => {
    if (active < 0) return;
    document.getElementById(`${id}-${String(active)}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [active, id]);

  if (place === null) return null;
  return createPortal(
    <div
      className="sdr-batch-suggest"
      style={place}
      onMouseDown={(event) => event.preventDefault()}
    >
      {result.message !== null && (
        <p className="sdr-batch-suggest-message" role="status">
          {result.message}
        </p>
      )}
      <ul id={id} role="listbox" aria-label={label}>
        {result.options.map((option, order) => (
          <li
            key={option.code}
            id={`${id}-${String(order)}`}
            role="option"
            aria-selected={order === active}
            onClick={() => onPick(option)}
          >
            <span className="sdr-batch-suggest-code">{option.code}</span>
            <span className="sdr-batch-suggest-name">{option.name}</span>
          </li>
        ))}
      </ul>
    </div>,
    document.body,
  );
};
