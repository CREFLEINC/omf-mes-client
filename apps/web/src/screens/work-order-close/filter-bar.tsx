import { Button, Checkbox, SearchInput, type SelectItems } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type JSX, useEffect, useId, useState } from 'react';

import { DateRangeFields } from '../../patterns/date-range-fields';
import {
  FilterMoreButton,
  HiddenFilterChips,
  hasChangedFilters,
  useFilterMore,
} from '../../patterns/filter-more';
import { Select } from '../../patterns/select';
import { autoSettleFilterOptions, canFilterByAutoSettle } from './auto-settle-model';
import {
  CONSUMPTION_MISMATCH_STATUS_FILTER,
  NOT_FINALIZED_STATUS_FILTER,
} from './final-close-model';
import {
  canFilterByJudgment,
  canPickConsumptionMismatch,
  canPickNotFinalized,
  canPickSettlement,
  joinStatusFilter,
  splitStatusFilter,
  type WorkOrderCloseSettlementView,
} from './filter-initialization';

export interface WorkOrderCloseFilterValues {
  productionOrderId: string;
  itemQ: string;
  plannedStartFrom: string;
  plannedStartTo: string;
  statusCode: string;
  judgmentCode: string;
  autoSettle: string;
}
export interface WorkOrderCloseFilterBarProps {
  appliedFilters: WorkOrderCloseFilterValues;
  initialFilters: WorkOrderCloseFilterValues;
  productionOrderOptions: SelectItems;
  statusOptions: readonly { value: string; label: string }[];
  productionOrderDisabled: boolean;
  statusDisabled: boolean;
  onSearch: (filters: WorkOrderCloseFilterValues) => void;
  onReset: () => void;
}
const judgmentLabels = messages.workOrderClose.detailSummary.judgments;
const isJudgmentKey = (code: string): code is keyof typeof judgmentLabels =>
  Object.hasOwn(judgmentLabels, code);

export const WorkOrderCloseFilterBar = ({
  appliedFilters,
  initialFilters,
  productionOrderOptions,
  statusOptions,
  productionOrderDisabled,
  statusDisabled,
  onSearch,
  onReset,
}: WorkOrderCloseFilterBarProps): JSX.Element => {
  const t = messages.workOrderClose.filter;
  const [draft, setDraft] = useState(appliedFilters);
  const productionOrderId = useId();
  const statusId = useId();
  const settlementId = useId();
  const {
    productionOrderId: appliedProductionOrderId,
    itemQ,
    plannedStartFrom,
    plannedStartTo,
    statusCode,
    judgmentCode,
    autoSettle,
  } = appliedFilters;
  const judgmentId = useId();
  const autoSettleId = useId();
  const autoSettleOptions = autoSettleFilterOptions();
  const more = useFilterMore();

  useEffect(() => {
    setDraft({
      productionOrderId: appliedProductionOrderId,
      itemQ,
      plannedStartFrom,
      plannedStartTo,
      statusCode,
      judgmentCode,
      autoSettle,
    });
  }, [
    appliedProductionOrderId,
    itemQ,
    plannedStartFrom,
    plannedStartTo,
    statusCode,
    judgmentCode,
    autoSettle,
  ]);
  const judgmentEnabled = canFilterByJudgment(draft.statusCode);
  const { codes: checkedCodes, settlement } = splitStatusFilter(draft.statusCode);
  const autoSettleEnabled = canFilterByAutoSettle(draft.statusCode);
  const settlementEnabled = canPickSettlement(checkedCodes);
  const updateStatus = (
    next: (current: { codes: string[]; settlement: WorkOrderCloseSettlementView }) => {
      codes: string[];
      settlement: WorkOrderCloseSettlementView;
    },
  ): void =>
    setDraft((current) => {
      const picked = next(splitStatusFilter(current.statusCode));
      const ordered = statusOptions
        .map((option) => option.value)
        .filter((code) => picked.codes.includes(code));
      const statusCode = joinStatusFilter(ordered, picked.settlement);
      return {
        ...current,
        statusCode,
        judgmentCode: canFilterByJudgment(statusCode) ? current.judgmentCode : '',
        autoSettle: canFilterByAutoSettle(statusCode) ? current.autoSettle : '',
      };
    });
  const settlementLabel = (value: string): string =>
    value === NOT_FINALIZED_STATUS_FILTER
      ? t.notFinalized
      : value === CONSUMPTION_MISMATCH_STATUS_FILTER
        ? t.consumptionMismatch
        : value;
  const appliedSettlement = splitStatusFilter(statusCode).settlement;

  const statusLocked = statusDisabled || statusOptions.length === 0;
  const validationReasons: string[] = [];
  if (draft.statusCode === '') validationReasons.push(t.statusRequired);
  if (
    draft.plannedStartFrom !== '' &&
    draft.plannedStartTo !== '' &&
    draft.plannedStartFrom > draft.plannedStartTo
  )
    validationReasons.push(t.dateRange);
  const validationId = `${statusId}-validation`;
  const searchDisabled = validationReasons.length > 0;

  const submit = (event: React.FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (!searchDisabled) onSearch({ ...draft });
  };

  const isChanged = hasChangedFilters(initialFilters, draft, appliedFilters);
  const hiddenChips = [
    ...(appliedSettlement === ''
      ? []
      : [
          {
            key: 'settlement' as const,
            label: t.chipSettlement(settlementLabel(appliedSettlement)),
          },
        ]),
    ...(judgmentCode === ''
      ? []
      : [
          {
            key: 'judgmentCode' as const,
            label: t.chipJudgment(
              isJudgmentKey(judgmentCode) ? judgmentLabels[judgmentCode] : judgmentCode,
            ),
          },
        ]),
    ...(autoSettle === ''
      ? []
      : [
          {
            key: 'autoSettle' as const,
            label: t.chipAutoSettle(
              autoSettleOptions.find((option) => option.value === autoSettle)?.label ?? autoSettle,
            ),
          },
        ]),
  ];

  return (
    <section className="pane work-order-close-filter-pane filter-field-surface" aria-label={t.pane}>
      <form className="filter-bar work-order-close-filter" onSubmit={submit}>
        <div className="field-cell wide-select">
          <label className="field-label" htmlFor={productionOrderId}>
            {t.productionOrder}
          </label>
          <Select
            disabled={productionOrderDisabled}
            id={productionOrderId}
            options={[{ value: '', label: t.all }, ...productionOrderOptions]}
            value={draft.productionOrderId}
            onChange={(productionOrderId) =>
              setDraft((current) => ({ ...current, productionOrderId }))
            }
          />
        </div>
        <SearchInput
          clearLabel={messages.common.clear}
          containerClassName="filter-field-md work-order-close-item-search"
          label={t.itemQ}
          placeholder={t.itemQPlaceholder}
          value={draft.itemQ}
          onChange={(event) => {
            setDraft((current) => ({ ...current, itemQ: event.target.value }));
          }}
          onClear={() => {
            setDraft((current) => ({ ...current, itemQ: '' }));
          }}
        />
        <DateRangeFields
          clearable
          startLabel={t.plannedStartFrom}
          endLabel={t.plannedStartTo}
          placeholder={messages.common.selectDate}
          from={draft.plannedStartFrom}
          to={draft.plannedStartTo}
          onChange={(plannedStartFrom, plannedStartTo) =>
            setDraft((current) => ({ ...current, plannedStartFrom, plannedStartTo }))
          }
        />
        <div
          className="field-cell work-order-close-status-field"
          role="group"
          aria-labelledby={statusId}
        >
          <span className="field-label">
            <span id={statusId}>{t.status}</span>
            <span className="required-mark" aria-hidden="true">
              {' *'}
            </span>
          </span>
          <div className="check-group check-group-row work-order-close-status-checks">
            {statusOptions.map((option) => (
              <Checkbox
                key={option.value}
                checked={checkedCodes.includes(option.value)}
                disabled={statusLocked}
                onChange={(event) => {
                  const { checked } = event.target;
                  updateStatus((current) => ({
                    codes: checked
                      ? [...current.codes, option.value]
                      : current.codes.filter((code) => code !== option.value),
                    settlement: current.settlement,
                  }));
                }}
              >
                {option.label}
              </Checkbox>
            ))}
          </div>
        </div>
        <div className="field-cell field-cell-unlabeled filter-actions-end">
          <div className="filter-actions">
            <Button
              aria-describedby={searchDisabled ? validationId : undefined}
              disabled={searchDisabled}
              type="submit"
            >
              {t.search}
            </Button>
            {isChanged && (
              <Button type="button" variant="outlined" onClick={onReset}>
                {t.reset}
              </Button>
            )}
            <FilterMoreButton open={more.isOpen} controlsId={more.id} onToggle={more.toggle} />
          </div>
          {searchDisabled ? (
            <p className="field-error" id={validationId}>
              {validationReasons.join(' ')}
            </p>
          ) : null}
        </div>
      </form>

      <div id={more.id} hidden={!more.isOpen}>
        <div className="filter-bar work-order-close-filter">
          <div className="field-cell">
            <label className="field-label" htmlFor={judgmentId}>
              {t.judgment}
            </label>
            <Select
              disabled={!judgmentEnabled}
              id={judgmentId}
              options={[
                { value: '', label: t.all },
                { value: 'UNDER', label: messages.workOrderClose.detailSummary.judgments.UNDER },
                { value: 'NORMAL', label: messages.workOrderClose.detailSummary.judgments.NORMAL },
                { value: 'OVER', label: messages.workOrderClose.detailSummary.judgments.OVER },
              ]}
              value={judgmentEnabled ? draft.judgmentCode : ''}
              onChange={(value) => setDraft((current) => ({ ...current, judgmentCode: value }))}
            />
          </div>
          <div className="field-cell">
            <label className="field-label" htmlFor={settlementId}>
              {t.settlement}
            </label>
            <Select
              disabled={!settlementEnabled}
              id={settlementId}
              options={[
                { value: '', label: t.all },
                ...(canPickNotFinalized(checkedCodes)
                  ? [{ value: NOT_FINALIZED_STATUS_FILTER, label: t.notFinalized }]
                  : []),
                ...(canPickConsumptionMismatch(checkedCodes)
                  ? [{ value: CONSUMPTION_MISMATCH_STATUS_FILTER, label: t.consumptionMismatch }]
                  : []),
              ]}
              value={settlementEnabled ? settlement : ''}
              onChange={(value) =>
                updateStatus((current) => ({
                  codes: current.codes,
                  settlement:
                    value === NOT_FINALIZED_STATUS_FILTER ||
                    value === CONSUMPTION_MISMATCH_STATUS_FILTER
                      ? value
                      : '',
                }))
              }
            />
          </div>
          <div className="field-cell">
            <label className="field-label" htmlFor={autoSettleId}>
              {t.autoSettle}
            </label>
            <Select
              disabled={!autoSettleEnabled}
              id={autoSettleId}
              options={[{ value: '', label: t.all }, ...autoSettleOptions]}
              value={autoSettleEnabled ? draft.autoSettle : ''}
              onChange={(value) => setDraft((current) => ({ ...current, autoSettle: value }))}
            />
          </div>
        </div>
      </div>

      <HiddenFilterChips
        open={more.isOpen}
        chips={hiddenChips}
        onRemove={(key) =>
          onSearch(
            key === 'settlement'
              ? {
                  ...appliedFilters,
                  statusCode: joinStatusFilter(splitStatusFilter(statusCode).codes, ''),
                }
              : { ...appliedFilters, [key]: '' },
          )
        }
      />
    </section>
  );
};
