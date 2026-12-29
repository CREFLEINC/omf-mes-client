import { Button, Checkbox, SearchInput } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type JSX, useEffect, useId, useState } from 'react';

import { DateRangeFields } from '../../patterns/date-range-fields';
import {
  FilterMoreButton,
  HiddenFilterChips,
  hasChangedFilters,
  useFilterMore,
} from '../../patterns/filter-more';
import { PagedSelect, Select, type PagedSource } from '../../patterns/select';
import {
  canFilterByJudgment,
  canPickNotFinalized,
  joinStatusFilter,
  splitStatusFilter,
} from './filter-initialization';
import { canFilterByNeedsCheck } from './material-check-model';

export interface WorkOrderCloseFilterValues {
  productionOrderId: string;
  itemQ: string;
  plannedStartFrom: string;
  plannedStartTo: string;
  statusCode: string;
  judgmentCode: string;
  needsCheckOnly: boolean;
}
export interface WorkOrderCloseFilterBarProps {
  appliedFilters: WorkOrderCloseFilterValues;
  initialFilters: WorkOrderCloseFilterValues;
  productionOrderSource: PagedSource;
  statusOptions: readonly { value: string; label: string }[];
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
  productionOrderSource,
  statusOptions,
  statusDisabled,
  onSearch,
  onReset,
}: WorkOrderCloseFilterBarProps): JSX.Element => {
  const t = messages.workOrderClose.filter;
  const [draft, setDraft] = useState(appliedFilters);
  const productionOrderId = useId();
  const statusId = useId();
  const notFinalizedId = useId();
  const {
    productionOrderId: appliedProductionOrderId,
    itemQ,
    plannedStartFrom,
    plannedStartTo,
    statusCode,
    judgmentCode,
    needsCheckOnly,
  } = appliedFilters;
  const judgmentId = useId();
  const needsCheckId = useId();
  const more = useFilterMore();

  useEffect(() => {
    setDraft({
      productionOrderId: appliedProductionOrderId,
      itemQ,
      plannedStartFrom,
      plannedStartTo,
      statusCode,
      judgmentCode,
      needsCheckOnly,
    });
  }, [
    appliedProductionOrderId,
    itemQ,
    plannedStartFrom,
    plannedStartTo,
    statusCode,
    judgmentCode,
    needsCheckOnly,
  ]);
  const judgmentEnabled = canFilterByJudgment(draft.statusCode);
  const { codes: checkedCodes, notFinalizedOnly } = splitStatusFilter(draft.statusCode);
  const needsCheckEnabled = canFilterByNeedsCheck(draft.statusCode);
  const notFinalizedEnabled = canPickNotFinalized(checkedCodes);
  const updateStatus = (
    next: (current: { codes: string[]; notFinalizedOnly: boolean }) => {
      codes: string[];
      notFinalizedOnly: boolean;
    },
  ): void =>
    setDraft((current) => {
      const picked = next(splitStatusFilter(current.statusCode));
      const ordered = statusOptions
        .map((option) => option.value)
        .filter((code) => picked.codes.includes(code));
      const statusCode = joinStatusFilter(ordered, picked.notFinalizedOnly);
      return {
        ...current,
        statusCode,
        judgmentCode: canFilterByJudgment(statusCode) ? current.judgmentCode : '',
        needsCheckOnly: canFilterByNeedsCheck(statusCode) && current.needsCheckOnly,
      };
    });
  const appliedNotFinalizedOnly = splitStatusFilter(statusCode).notFinalizedOnly;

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
    ...(appliedNotFinalizedOnly
      ? [{ key: 'notFinalizedOnly' as const, label: t.chipNotFinalized(t.notFinalized) }]
      : []),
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
  ];

  return (
    <section className="pane work-order-close-filter-pane filter-field-surface" aria-label={t.pane}>
      <form className="filter-bar work-order-close-filter" onSubmit={submit}>
        <div className="field-cell wide-select">
          <label className="field-label" htmlFor={productionOrderId}>
            {t.productionOrder}
          </label>
          <PagedSelect
            {...productionOrderSource}
            id={productionOrderId}
            leadingOptions={[{ value: '', label: t.all }]}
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
                    notFinalizedOnly: current.notFinalizedOnly,
                  }));
                }}
              >
                {option.label}
              </Checkbox>
            ))}
          </div>
        </div>
        <div className="field-cell" role="group" aria-labelledby={needsCheckId}>
          <span className="field-label" id={needsCheckId}>
            {t.materialCheck}
          </span>
          <div className="check-group check-group-row work-order-close-status-checks">
            <Checkbox
              checked={needsCheckEnabled && draft.needsCheckOnly}
              disabled={!needsCheckEnabled}
              onChange={(event) => {
                const needsCheckOnly = event.target.checked;
                setDraft((current) => ({ ...current, needsCheckOnly }));
              }}
            >
              {t.needsCheckOnly}
            </Checkbox>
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
            <label className="field-label" htmlFor={notFinalizedId}>
              {t.materialUse}
            </label>
            <Select
              disabled={!notFinalizedEnabled}
              id={notFinalizedId}
              options={[
                { value: '', label: t.all },
                { value: 'NOT_FINALIZED', label: t.notFinalized },
              ]}
              value={notFinalizedEnabled && notFinalizedOnly ? 'NOT_FINALIZED' : ''}
              onChange={(value) =>
                updateStatus((current) => ({
                  codes: current.codes,
                  notFinalizedOnly: value === 'NOT_FINALIZED',
                }))
              }
            />
          </div>
        </div>
      </div>

      <HiddenFilterChips
        open={more.isOpen}
        chips={hiddenChips}
        onRemove={(key) =>
          onSearch(
            key === 'notFinalizedOnly'
              ? {
                  ...appliedFilters,
                  statusCode: joinStatusFilter(splitStatusFilter(statusCode).codes, false),
                }
              : { ...appliedFilters, [key]: '' },
          )
        }
      />
    </section>
  );
};
