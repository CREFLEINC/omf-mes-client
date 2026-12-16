import { Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { hasChangedFilters } from '../../patterns/filter-more';
import { plantIdQuery, useMasterDataPlant } from '../../patterns/master-data-plant';
import { runRequest } from '../../patterns/request';
import { PagedSelect, Select } from '../../patterns/select';

import type { CodeAdapter } from './adapters';
import { DEFAULT_CODE_FILTERS } from './code-options';
import { CodeSelect } from './code-select';
import type { CodeFilters } from './types';

const t = messages.defectCauseCode;

const PROCESS_SELECT_PAGE_SIZE = 20;

const conditionsOf = ({ page: _page, size: _size, ...conditions }: CodeFilters) => conditions;

export interface CodeFilterBarProps {
  adapter: CodeAdapter;
  appliedFilters: CodeFilters;
  onApplyFilters: (next: CodeFilters) => void;
  processLabelOf: (processId: number | null | undefined) => string | null;
}

export const CodeFilterBar = ({
  adapter,
  appliedFilters,
  onApplyFilters,
  processLabelOf,
}: CodeFilterBarProps) => {
  const codeSelectId = useId();
  const processSelectId = useId();
  const usageSelectId = useId();
  const { client } = useApiClient();
  const plant = useMasterDataPlant();
  const processPlantId = plant.plantIds === null ? '' : plant.plantId;
  const processLabel = (id: string): string =>
    id === '' ? '' : (processLabelOf(Number(id)) ?? id);
  const [draft, setDraft] = useState<CodeFilters>(appliedFilters);
  const {
    q: appliedQ,
    includeInactive: appliedIncludeInactive,
    inactiveOnly: appliedInactiveOnly,
    processId: appliedProcessId,
    page: appliedPage,
    size: appliedSize,
  } = appliedFilters;

  useEffect(() => {
    setDraft({
      q: appliedQ,
      includeInactive: appliedIncludeInactive,
      inactiveOnly: appliedInactiveOnly,
      processId: appliedProcessId,
      page: appliedPage,
      size: appliedSize,
    });
  }, [
    appliedQ,
    appliedIncludeInactive,
    appliedInactiveOnly,
    appliedProcessId,
    appliedPage,
    appliedSize,
  ]);

  const isChanged = hasChangedFilters(
    conditionsOf(DEFAULT_CODE_FILTERS),
    conditionsOf(draft),
    conditionsOf(appliedFilters),
  );

  return (
    <>
      <div className="filter-bar">
        <div className="field-cell defect-cause-code-field search-select-cell">
          <span className="field-label">
            <label htmlFor={codeSelectId}>{adapter.labels.searchLabel}</label>
          </span>
          <CodeSelect
            id={codeSelectId}
            adapter={adapter}
            includeInactive={appliedFilters.includeInactive}
            value={draft.q}
            onPick={(code) => setDraft((prev) => ({ ...prev, q: code === null ? '' : code.code }))}
          />
        </div>
        <div className="field-cell defect-cause-process-field search-select-cell">
          <span className="field-label">
            <label htmlFor={processSelectId}>{t.filters.process}</label>
          </span>
          <PagedSelect
            id={processSelectId}
            queryKey={['defect-cause-code', 'process-select', processPlantId]}
            fetchPage={async (q, page) => {
              const data = await runRequest(() =>
                client.GET('/mdm/processes', {
                  params: {
                    query: {
                      ...(q === '' ? {} : { q }),
                      ...plantIdQuery(processPlantId),
                      page,
                      size: PROCESS_SELECT_PAGE_SIZE,
                    },
                  },
                }),
              );
              return {
                options: data.items.map((process) => ({
                  value: String(process.processId),
                  label: `${process.processCode} · ${process.processName}`,
                })),
                total: data.page.total,
              };
            }}
            selectedOption={
              draft.processId === ''
                ? null
                : { value: draft.processId, label: processLabel(draft.processId) }
            }
            leadingOptions={[{ value: '', label: t.filters.all }]}
            value={draft.processId}
            placeholder={t.filters.all}
            onChange={(value) => setDraft((prev) => ({ ...prev, processId: value }))}
          />
        </div>
        <div className="field-cell defect-cause-filter-select">
          <span className="field-label">
            <label htmlFor={usageSelectId}>{t.filters.usage}</label>
          </span>
          <Select
            id={usageSelectId}
            options={[
              { value: 'all', label: t.filters.all },
              { value: 'active', label: t.usage.active },
              { value: 'inactive', label: t.usage.inactive },
            ]}
            value={
              appliedFilters.inactiveOnly
                ? 'inactive'
                : appliedFilters.includeInactive
                  ? 'all'
                  : 'active'
            }
            onChange={(value) => {
              const usage = {
                includeInactive: value !== 'active',
                inactiveOnly: value === 'inactive',
              };
              setDraft((prev) => ({ ...prev, ...usage }));
              onApplyFilters({ ...appliedFilters, ...usage });
            }}
          />
        </div>
        <div className="filter-actions field-cell-unlabeled">
          <Button variant="filled" onClick={() => onApplyFilters(draft)}>
            {messages.common.search}
          </Button>
          {isChanged && (
            <Button
              variant="outlined"
              onClick={() => {
                const next = { ...DEFAULT_CODE_FILTERS, size: appliedFilters.size };
                setDraft(next);
                onApplyFilters(next);
              }}
            >
              {messages.common.reset}
            </Button>
          )}
        </div>
      </div>
    </>
  );
};
