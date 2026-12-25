import { Button, Checkbox, Icon, TextField } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';

import {
  FIT_PLACEHOLDER_CLASS,
  useFitPlaceholderWidth,
} from '../../patterns/fit-placeholder-width';
import { DateRangeFields } from '../../patterns/date-range-fields';
import {
  FilterMoreButton,
  HiddenFilterChips,
  hasChangedFilters,
  useFilterMore,
  type HiddenFilterChip,
} from '../../patterns/filter-more';
import { ItemSelect } from '../../patterns/item-select';
import { Select } from '../../patterns/select';
import { periodProblem, type InspectionInsightFilters } from './filters';
import { useItemNames } from './item-names';
import { RefreshStatus } from './refresh-status';

const t = messages.inspectionResultInsights.filter;
const chipLabels = {
  process: messages.inspectionResultInsights.detail.fields.process,
  calibration: messages.inspectionResultInsights.measurement.columns.calibration,
  item: messages.inspectionResultInsights.overview.columns.item,
};

export interface InspectionFilterOption {
  value: string;
  label: string;
}

export interface InspectionFilterOptions {
  inspectionType: readonly InspectionFilterOption[];
  process: readonly InspectionFilterOption[];
  judgment: readonly InspectionFilterOption[];
}

interface InspectionInsightFilterBarProps {
  appliedFilters: InspectionInsightFilters;
  defaults: InspectionInsightFilters;
  options: InspectionFilterOptions;
  onSearch: (filters: InspectionInsightFilters) => void;
  onReset: () => void;
  tab?: 'results' | 'analysis';
}

const optional = (options: readonly InspectionFilterOption[]): InspectionFilterOption[] => [
  { value: '', label: t.all },
  ...options,
];

const ALL_ITEMS: InspectionFilterOption[] = [{ value: '', label: t.all }];

type HiddenKey = 'processId' | 'calibrationExpired' | 'itemId' | 'finalRoundOnly';

const chipOf = (key: HiddenKey, label: string, value: string): HiddenFilterChip<HiddenKey> => ({
  key,
  label: `${label}: ${value}`,
  removeLabel: messages.common.filterMore.remove(label),
});

export const InspectionInsightFilterBar = ({
  appliedFilters,
  defaults,
  options,
  onSearch,
  onReset,
  tab = 'results',
}: InspectionInsightFilterBarProps) => {
  const isAnalysis = tab === 'analysis';
  const [draft, setDraft] = useState(appliedFilters);
  const id = useId();
  const more = useFilterMore();
  const fitSearchRef = useFitPlaceholderWidth(t.lotNoPlaceholder);
  const {
    from,
    to,
    inspectionTypeCode,
    itemId,
    processId,
    overallJudgmentCode,
    lotNo,
    calibrationExpired,
    finalRoundOnly,
  } = appliedFilters;

  useEffect(() => {
    setDraft({
      from,
      to,
      inspectionTypeCode,
      itemId,
      processId,
      overallJudgmentCode,
      lotNo,
      finalRoundOnly,
      calibrationExpired,
    });
  }, [
    from,
    to,
    inspectionTypeCode,
    itemId,
    processId,
    overallJudgmentCode,
    lotNo,
    calibrationExpired,
    finalRoundOnly,
  ]);

  const problem = periodProblem(draft);
  const reason =
    problem === 'REQUIRED'
      ? t.periodRequired
      : problem === 'PAIR'
        ? t.periodPair
        : problem === 'REVERSED'
          ? t.periodReversed
          : null;
  const note = reason;
  const selects = (
    [
      [t.inspectionType, 'inspectionTypeCode', optional(options.inspectionType)],
      [t.judgment, 'overallJudgmentCode', optional(options.judgment)],
    ] as const
  ).filter(([, key]) => !(isAnalysis && key === 'overallJudgmentCode'));

  const appliedItemId = itemId === '' ? undefined : Number(itemId);
  const itemNames = useItemNames([appliedItemId]);
  const labelIn = (values: readonly InspectionFilterOption[], value: string): string =>
    values.find((option) => option.value === value)?.label ?? value;
  const hiddenChips: HiddenFilterChip<HiddenKey>[] = [
    ...(processId === ''
      ? []
      : [chipOf('processId', chipLabels.process, labelIn(options.process, processId))]),
    ...(calibrationExpired === ''
      ? []
      : [
          chipOf(
            'calibrationExpired',
            chipLabels.calibration,
            calibrationExpired === 'only' ? t.calibrationOnly : t.calibrationExclude,
          ),
        ]),
    ...(appliedItemId === undefined
      ? []
      : [
          chipOf(
            'itemId',
            chipLabels.item,
            itemNames.get(appliedItemId)?.label ?? messages.common.reference.loading,
          ),
        ]),
    ...(finalRoundOnly
      ? []
      : [
          {
            key: 'finalRoundOnly' as const,
            label: t.allRounds,
            removeLabel: messages.common.filterMore.remove(t.finalRoundOnly),
          },
        ]),
  ];

  const isChanged = hasChangedFilters(defaults, draft, appliedFilters);
  const reset = (): void => {
    setDraft(defaults);
    onReset();
  };

  return (
    <div className="filter-bar inspection-results-filter">
      <div className="inspection-results-filter-row">
        <DateRangeFields
          startLabel={t.from}
          endLabel={t.to}
          required={draft.lotNo.trim() === ''}
          from={draft.from}
          to={draft.to}
          onChange={(from, to) => setDraft((current) => ({ ...current, from, to }))}
        />
        {selects.map(([label, key, values]) => (
          <div className="field-cell inspection-results-select" key={key}>
            <label className="field-label" htmlFor={`${id}-${key}`}>
              {label}
            </label>
            <Select
              id={`${id}-${key}`}
              value={draft[key]}
              options={[...values]}
              onChange={(value) => setDraft((current) => ({ ...current, [key]: value }))}
            />
          </div>
        ))}
        {!isAnalysis && (
          <TextField
            leadingIcon={<Icon name="search" size={18} />}
            containerClassName={`${FIT_PLACEHOLDER_CLASS} inspection-results-lot`}
            ref={fitSearchRef}
            label={t.lotNo}
            placeholder={t.lotNoPlaceholder}
            value={draft.lotNo}
            onChange={(event) => setDraft((current) => ({ ...current, lotNo: event.target.value }))}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && reason === null) onSearch(draft);
            }}
          />
        )}
        <div className="form-actions inspection-results-filter-actions">
          <Button disabled={reason !== null} onClick={() => onSearch(draft)}>
            {t.search}
          </Button>
          {isChanged && (
            <Button variant="outlined" onClick={reset}>
              {t.reset}
            </Button>
          )}
          <FilterMoreButton open={more.isOpen} controlsId={more.id} onToggle={more.toggle} />
          <RefreshStatus />
        </div>
      </div>
      <div id={more.id} className="inspection-results-filter-detail" hidden={!more.isOpen}>
        <div className="field-cell inspection-results-filter-item">
          <label className="field-label" htmlFor={`${id}-itemId`}>
            {t.item}
          </label>
          <ItemSelect
            id={`${id}-itemId`}
            includeInactive
            leadingOptions={ALL_ITEMS}
            value={draft.itemId}
            onChange={(itemId) => setDraft((current) => ({ ...current, itemId }))}
          />
        </div>
        <div className="field-cell inspection-results-select">
          <label className="field-label" htmlFor={`${id}-processId`}>
            {t.process}
          </label>
          <Select
            id={`${id}-processId`}
            value={draft.processId}
            options={optional(options.process)}
            onChange={(value) => setDraft((current) => ({ ...current, processId: value }))}
          />
        </div>
        <div className="field-cell inspection-results-select">
          <label className="field-label" htmlFor={`${id}-calibration`}>
            {t.calibration}
          </label>
          <Select
            id={`${id}-calibration`}
            value={draft.calibrationExpired}
            options={[
              { value: '', label: t.all },
              { value: 'only', label: t.calibrationOnly },
              { value: 'exclude', label: t.calibrationExclude },
            ]}
            onChange={(value) =>
              setDraft((current) => ({
                ...current,
                calibrationExpired: value as InspectionInsightFilters['calibrationExpired'],
              }))
            }
          />
        </div>
        <div className="field-cell field-cell-unlabeled inspection-results-final-round">
          <Checkbox
            checked={draft.finalRoundOnly}
            onChange={(event) =>
              setDraft((current) => ({ ...current, finalRoundOnly: event.target.checked }))
            }
          >
            {t.finalRoundOnly}
          </Checkbox>
        </div>
      </div>
      <HiddenFilterChips
        open={more.isOpen}
        chips={hiddenChips}
        onRemove={(key) =>
          onSearch(
            key === 'finalRoundOnly'
              ? { ...appliedFilters, finalRoundOnly: true }
              : { ...appliedFilters, [key]: '' },
          )
        }
      />
      {note !== null && (
        <div className="inspection-results-filter-footer">
          <p className="iqc-inspection-action-note" data-tone="info" role="status">
            <Icon name="info" size={14} aria-hidden />
            {note}
          </p>
        </div>
      )}
    </div>
  );
};
