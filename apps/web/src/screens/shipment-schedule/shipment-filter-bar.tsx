import { AlertBanner, Button, Checkbox, Icon, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';

import { DatePicker } from '../../patterns/date-picker';
import {
  FIT_PLACEHOLDER_CLASS,
  useFitPlaceholderWidth,
} from '../../patterns/fit-placeholder-width';
import {
  FilterMoreButton,
  HiddenFilterChips,
  hasChangedFilters,
  useFilterMore,
} from '../../patterns/filter-more';

import {
  EMPTY_FILTERS,
  toFilterChips,
  type FilterChip,
  type FilterChipNames,
  type ShipmentFilters,
} from './filters';
import {
  defaultPeriod,
  isPeriodEndReason,
  isPeriodRequiredReason,
  validatePeriod,
  type PeriodInput,
} from './period';
import { SelectField } from './select-field';
import { progressLabel } from './status-options';
import { ERP_CHIP_VALUES, type ErpChipValue, type SelectOption } from './types';

const t = messages.shipmentSchedule;

const FOLDED_KEYS: readonly FilterChip['key'][] = [
  'customer',
  'shipToPartner',
  'progress',
  'inspection',
  'ready',
  'replaced',
  'erp',
];

export interface ShipmentFilterBarProps {
  appliedPeriod: PeriodInput;
  appliedFilters: ShipmentFilters;
  customerOptions: SelectOption[];
  shipToPartnerOptions: SelectOption[];
  businessUnitOptions: SelectOption[];
  progressOptions: readonly string[];
  erpCounts: Readonly<Record<string, number>>;
  chipNames: FilterChipNames;
  onSearch: (period: PeriodInput, filters: ShipmentFilters) => void;
  onRemoveFilter: (key: keyof ShipmentFilters) => void;
  onReset: () => void;
}

export const ShipmentFilterBar = ({
  appliedPeriod,
  appliedFilters,
  customerOptions,
  shipToPartnerOptions,
  businessUnitOptions,
  progressOptions,
  erpCounts,
  chipNames,
  onSearch,
  onRemoveFilter,
  onReset,
}: ShipmentFilterBarProps) => {
  const reasonId = useId();
  const periodLabelId = useId();
  const more = useFilterMore();
  const fitSearchRef = useFitPlaceholderWidth(t.filters.qPlaceholder);

  const [period, setPeriod] = useState<PeriodInput>(appliedPeriod);
  const [filters, setFilters] = useState<ShipmentFilters>(appliedFilters);

  const { from: appliedFrom, to: appliedTo } = appliedPeriod;
  const {
    customer: appliedCustomer,
    shipToPartner: appliedShipToPartner,
    progress: appliedProgress,
    inspection: appliedInspection,
    q: appliedQ,
    ready: appliedReady,
    replaced: appliedReplaced,
    businessUnit: appliedBusinessUnit,
    erp: appliedErp,
  } = appliedFilters;

  useEffect(() => {
    setPeriod({ from: appliedFrom, to: appliedTo });
  }, [appliedFrom, appliedTo]);

  useEffect(() => {
    setFilters({
      customer: appliedCustomer,
      shipToPartner: appliedShipToPartner,
      progress: appliedProgress,
      inspection: appliedInspection,
      q: appliedQ,
      ready: appliedReady,
      replaced: appliedReplaced,
      businessUnit: appliedBusinessUnit,
      erp: appliedErp,
    });
  }, [
    appliedBusinessUnit,
    appliedErp,
    appliedCustomer,
    appliedShipToPartner,
    appliedProgress,
    appliedInspection,
    appliedQ,
    appliedReady,
    appliedReplaced,
  ]);

  const searchReason = validatePeriod(period);

  const search = (): void => {
    if (searchReason !== null) return;

    onSearch(period, filters);
  };

  const reset = (): void => {
    setPeriod(defaultPeriod());
    setFilters(EMPTY_FILTERS);
    onReset();
  };

  const hiddenChips = toFilterChips(appliedFilters, chipNames).filter((chip) =>
    FOLDED_KEYS.includes(chip.key),
  );
  const isChanged = hasChangedFilters(
    { ...defaultPeriod(), ...EMPTY_FILTERS },
    { ...period, ...filters },
    { ...appliedPeriod, ...appliedFilters },
  );

  const withAll = (options: SelectOption[]): SelectOption[] => [
    { value: '', label: t.filters.all },
    ...options,
  ];

  const inspectionOptions: SelectOption[] = [
    { value: '', label: t.filters.all },
    { value: 'true', label: t.filters.inspectionRequired },
    { value: 'false', label: t.filters.inspectionNotRequired },
  ];

  return (
    <>
      <div className="filter-bar shipment-schedule-filters">
        <div className="field-cell" role="group" aria-labelledby={periodLabelId}>
          <span className="field-label" id={periodLabelId}>
            {t.fields.period}
            <span className="required-mark" aria-hidden="true">
              {' '}
              *
            </span>
          </span>
          <div className="shipment-schedule-date-range-row">
            <DatePicker
              className="shipment-schedule-date-field"
              aria-label={t.fields.periodFrom}
              placeholder={t.fields.periodFromPlaceholder}
              aria-required="true"
              invalid={period.from === '' || (searchReason !== null && !isPeriodEndReason(period))}
              value={period.from === '' ? null : period.from}
              onChange={(value) => {
                setPeriod((prev) => ({ ...prev, from: value }));
              }}
            />
            <span className="shipment-schedule-date-range-separator" aria-hidden="true">
              {t.fields.periodSeparator}
            </span>
            <DatePicker
              className="shipment-schedule-date-field"
              aria-label={t.fields.periodTo}
              placeholder={t.fields.periodToPlaceholder}
              invalid={isPeriodEndReason(period)}
              clearable
              value={period.to === '' ? null : period.to}
              onChange={(value) => {
                setPeriod((prev) => ({ ...prev, to: value ?? '' }));
              }}
            />
          </div>
        </div>

        <div className={`field-cell shipment-schedule-q ${FIT_PLACEHOLDER_CLASS}`}>
          <TextField
            leadingIcon={<Icon name="search" size={18} />}
            ref={fitSearchRef}
            label={t.filters.q}
            value={filters.q}
            placeholder={t.filters.qPlaceholder}
            onChange={(event) => {
              const q = event.target.value;
              setFilters((prev) => ({ ...prev, q }));
            }}
          />
        </div>
        <SelectField
          wide
          label={t.bu012.businessUnit}
          options={withAll(businessUnitOptions)}
          value={filters.businessUnit}
          onChange={(value) => {
            setFilters((prev) => ({ ...prev, businessUnit: value }));
          }}
        />
        <div className="field-cell field-cell-unlabeled shipment-schedule-filter-actions">
          <div className="filter-actions">
            <Button
              disabled={searchReason !== null}
              aria-describedby={searchReason === null ? undefined : reasonId}
              onClick={search}
            >
              {messages.common.search}
            </Button>
            {isChanged && (
              <Button variant="outlined" onClick={reset}>
                {messages.common.reset}
              </Button>
            )}
            <FilterMoreButton open={more.isOpen} controlsId={more.id} onToggle={more.toggle} />
          </div>
          {searchReason !== null && (
            <span
              id={reasonId}
              className={
                isPeriodRequiredReason(searchReason)
                  ? 'shipment-schedule-visually-hidden'
                  : 'field-note'
              }
            >
              {searchReason}
            </span>
          )}
        </div>
      </div>

      <div id={more.id} hidden={!more.isOpen}>
        <div className="filter-bar shipment-schedule-filters">
          <SelectField
            wide
            fitValue
            label={t.fields.customer}
            options={withAll(customerOptions)}
            value={filters.customer}
            onChange={(value) => {
              setFilters((prev) => ({ ...prev, customer: value }));
            }}
          />
          <SelectField
            wide
            fitValue
            label={t.fields.shipToPartner}
            options={withAll(shipToPartnerOptions)}
            value={filters.shipToPartner}
            onChange={(value) => {
              setFilters((prev) => ({ ...prev, shipToPartner: value }));
            }}
          />
          <SelectField
            wide
            label={t.fields.progress}
            options={withAll(
              progressOptions.map((code) => ({ value: code, label: progressLabel(code) })),
            )}
            value={filters.progress}
            onChange={(value) => {
              setFilters((prev) => ({ ...prev, progress: value as ShipmentFilters['progress'] }));
            }}
          />
          <SelectField
            label={t.bu012.erpSend}
            options={withAll(
              ERP_CHIP_VALUES.filter(
                (value) => (erpCounts[value] ?? 0) > 0 || value === filters.erp,
              ).map((value) => ({
                value,
                label: t.bu012.erpChip(t.bu012.erpStatus[value], erpCounts[value] ?? 0),
              })),
            )}
            value={filters.erp}
            onChange={(value) => {
              setFilters((prev) => ({ ...prev, erp: value as ErpChipValue | '' }));
            }}
          />
          <SelectField
            label={t.fields.inspection}
            options={inspectionOptions}
            value={filters.inspection}
            onChange={(value) => {
              setFilters((prev) => ({ ...prev, inspection: value }));
            }}
          />

          <div className="field-cell field-cell-unlabeled shipment-schedule-flags">
            <Checkbox
              checked={filters.ready === 'true'}
              onChange={(event) => {
                const ready = event.target.checked ? 'true' : '';
                setFilters((prev) => ({ ...prev, ready }));
              }}
            >
              {t.filters.readyOnly}
            </Checkbox>
            <Checkbox
              checked={filters.replaced === 'true'}
              onChange={(event) => {
                const replaced = event.target.checked ? 'true' : '';
                setFilters((prev) => ({ ...prev, replaced }));
              }}
            >
              {t.filters.hasReplacement}
            </Checkbox>
          </div>
        </div>
      </div>

      <HiddenFilterChips open={more.isOpen} chips={hiddenChips} onRemove={onRemoveFilter} />
    </>
  );
};
